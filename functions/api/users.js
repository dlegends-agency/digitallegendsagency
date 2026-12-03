// Creates a login and gives it admin access. Super admin only.
// Needs the SUPABASE_SERVICE_ROLE_KEY secret in Cloudflare (Supabase > Project Settings > API keys > secret).
// That key can do anything in the database, so it is only ever used here, after the caller has been checked.
import { SUPABASE_URL, SUPABASE_KEY } from '../_shared.js'

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

// Letters and digits without look-alikes (no 0/O, 1/l/I), so it can be read out or typed.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
function makePassword(length = 16) {
  const out = []
  const limit = 256 - (256 % ALPHABET.length) // skip values that would favour the first letters
  while (out.length < length) {
    for (const n of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (n < limit && out.length < length) out.push(ALPHABET[n % ALPHABET.length])
    }
  }
  return out.join('')
}

export async function onRequestPost(context) {
  try {
    return await handle(context)
  } catch (error) {
    console.error('users', error)
    return json({ error: 'Something went wrong. Try again.' }, 500)
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SUSPENDED = '876000h' // about 100 years: Supabase has no "ban forever"

async function handle({ request, env }) {
  const base = env.SUPABASE_URL || SUPABASE_URL
  const publicKey = env.SUPABASE_PUBLISHABLE_KEY || SUPABASE_KEY
  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '')
  if (!token) return json({ error: 'Please sign in again.' }, 401)

  // Who is asking?
  const who = await fetch(`${base}/auth/v1/user`, { headers: { apikey: publicKey, authorization: `Bearer ${token}` } })
  const caller = who.ok ? await who.json() : null
  if (!caller?.id) return json({ error: 'Please sign in again.' }, 401)

  if (!env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Managing users is not set up yet. Add SUPABASE_SERVICE_ROLE_KEY as a secret in Cloudflare Pages, then redeploy.' }, 503)
  const service = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'content-type': 'application/json' }
  const rest = (path, init = {}) => fetch(`${base}/rest/v1/${path}`, { headers: service, ...init })
  const auth = (path, init = {}) => fetch(`${base}/auth/v1/admin/${path}`, { headers: service, ...init })

  // Only the super admin may manage people. This is checked here, not in the browser.
  const roleRes = await rest(`admins?user_id=eq.${encodeURIComponent(caller.id)}&select=role`)
  const role = roleRes.ok ? (await roleRes.json())[0]?.role : null
  if (role !== 'super_admin') return json({ error: 'Only the super admin can manage users.' }, 403)

  let body
  try { body = await request.json() } catch { return json({ error: 'Bad request.' }, 400) }
  const action = body.action || 'create'
  const log = (summary, kind = 'updated') => rest('activity_log', { method: 'POST', body: JSON.stringify({ actor_email: caller.email, action: kind, entity: 'user', summary }) }).catch(() => {})

  if (action === 'list') {
    const [users, admins] = await Promise.all([auth('users?page=1&per_page=1000'), rest('admins?select=user_id,role')])
    if (!users.ok || !admins.ok) return json({ error: 'Could not read the users.' }, 424)
    const roles = new Map((await admins.json()).map((a) => [a.user_id, a.role]))
    const now = Date.now()
    return json({
      users: ((await users.json()).users || []).map((u) => ({
        user_id: u.id,
        email: u.email,
        full_name: u.user_metadata?.full_name || '',
        job_title: u.user_metadata?.job_title || '',
        responsibilities: u.user_metadata?.responsibilities || '',
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at,
        role: roles.get(u.id) || 'none',
        suspended: !!u.banned_until && Date.parse(u.banned_until) > now,
      })),
    })
  }

  if (action === 'create') {
    const email = String(body.email || '').trim().toLowerCase()
    const name = String(body.name || '').trim().slice(0, 100)
    if (!EMAIL.test(email) || email.length > 254) return json({ error: 'Enter a valid email address.' }, 400)

    const password = makePassword()
    const created = await auth('users', { method: 'POST', body: JSON.stringify({ email, password, email_confirm: true, user_metadata: name ? { full_name: name } : {} }) })
    const user = await created.json().catch(() => ({}))
    if (!created.ok || !user.id) {
      console.error('users create', created.status, user.error_code || user.msg)
      if (user.error_code === 'email_exists' || created.status === 422) return json({ error: 'That email already has an account. Find them in the list and click Give access.' }, 409)
      return json({ error: 'Could not create the account.' }, 424)
    }
    const granted = await rest('admins', { method: 'POST', body: JSON.stringify({ user_id: user.id, role: 'admin' }) })
    if (!granted.ok) {
      console.error('users grant', granted.status)
      // Do not leave a login with no access behind.
      await auth(`users/${user.id}`, { method: 'DELETE' })
      return json({ error: 'The account was created but access could not be given, so it was removed. Try again.' }, 424)
    }
    await log(`Added ${email} as an admin`, 'created')
    return json({ email, password })
  }

  // Everything below changes one existing person.
  const id = String(body.user_id || '')
  if (!UUID.test(id)) return json({ error: 'Bad request.' }, 400)
  if (id === caller.id) return json({ error: 'You cannot change your own account here. Use Account instead.' }, 400)
  const targetRole = (await (await rest(`admins?user_id=eq.${id}&select=role`)).json().catch(() => []))[0]?.role
  if (targetRole === 'super_admin') return json({ error: 'The super admin cannot be changed here.' }, 403)
  const found = await auth(`users/${id}`)
  const target = found.ok ? await found.json() : null
  if (!target?.id) return json({ error: 'That user no longer exists.' }, 404)
  const update = (changes) => auth(`users/${id}`, { method: 'PUT', body: JSON.stringify(changes) })

  if (action === 'update') {
    const changes = {}
    const details = {}
    if (typeof body.name === 'string') details.full_name = body.name.trim().slice(0, 100)
    if (typeof body.job_title === 'string') details.job_title = body.job_title.trim().slice(0, 100)
    if (typeof body.responsibilities === 'string') details.responsibilities = body.responsibilities.trim().slice(0, 1000)
    if (Object.keys(details).length) changes.user_metadata = details
    if (typeof body.email === 'string' && body.email.trim().toLowerCase() !== target.email) {
      const email = body.email.trim().toLowerCase()
      if (!EMAIL.test(email) || email.length > 254) return json({ error: 'Enter a valid email address.' }, 400)
      changes.email = email
      changes.email_confirm = true
    }
    if (!Object.keys(changes).length) return json({ ok: true })
    const res = await update(changes)
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      console.error('users update', res.status, err.error_code)
      return json({ error: err.error_code === 'email_exists' ? 'Another account already uses that email.' : 'Could not save the changes.' }, res.status === 422 ? 409 : 424)
    }
    await log(`Edited the account of ${changes.email || target.email}`)
    return json({ ok: true })
  }

  if (action === 'reset_password') {
    const password = makePassword()
    const res = await update({ password })
    if (!res.ok) return json({ error: 'Could not reset the password.' }, 424)
    await log(`Reset the password of ${target.email}`)
    return json({ email: target.email, password })
  }

  if (action === 'suspend' || action === 'reactivate') {
    const suspend = action === 'suspend'
    // Suspending also removes access right away, so an open session stops working too.
    if (suspend) await rest(`admins?user_id=eq.${id}`, { method: 'DELETE' })
    const res = await update({ ban_duration: suspend ? SUSPENDED : 'none' })
    if (!res.ok) return json({ error: `Could not ${suspend ? 'suspend' : 'reactivate'} the account.` }, 424)
    if (!suspend) await rest('admins', { method: 'POST', headers: { ...service, prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ user_id: id, role: 'admin' }) })
    await log(`${suspend ? 'Suspended' : 'Reactivated'} ${target.email}`)
    return json({ ok: true })
  }

  if (action === 'delete') {
    const res = await auth(`users/${id}`, { method: 'DELETE' })
    if (!res.ok) return json({ error: 'Could not delete the account.' }, 424)
    await log(`Deleted the account of ${target.email}`, 'deleted')
    return json({ ok: true })
  }

  return json({ error: 'Bad request.' }, 400)
}
