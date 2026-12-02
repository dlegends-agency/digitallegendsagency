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

async function handle({ request, env }) {
  const base = env.SUPABASE_URL || SUPABASE_URL
  const publicKey = env.SUPABASE_PUBLISHABLE_KEY || SUPABASE_KEY
  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '')
  if (!token) return json({ error: 'Please sign in again.' }, 401)

  // Who is asking?
  const who = await fetch(`${base}/auth/v1/user`, { headers: { apikey: publicKey, authorization: `Bearer ${token}` } })
  const caller = who.ok ? await who.json() : null
  if (!caller?.id) return json({ error: 'Please sign in again.' }, 401)

  if (!env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Adding users is not set up yet. Add SUPABASE_SERVICE_ROLE_KEY as a secret in Cloudflare Pages, then redeploy.' }, 503)
  const service = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'content-type': 'application/json' }

  // Only the super admin may add people. This is checked here, not in the browser.
  const roleRes = await fetch(`${base}/rest/v1/admins?user_id=eq.${encodeURIComponent(caller.id)}&select=role`, { headers: service })
  const role = roleRes.ok ? (await roleRes.json())[0]?.role : null
  if (role !== 'super_admin') return json({ error: 'Only the super admin can add users.' }, 403)

  let body
  try { body = await request.json() } catch { return json({ error: 'Bad request.' }, 400) }
  const email = String(body.email || '').trim().toLowerCase()
  const name = String(body.name || '').trim().slice(0, 100)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: 'Enter a valid email address.' }, 400)

  const password = makePassword()
  const created = await fetch(`${base}/auth/v1/admin/users`, {
    method: 'POST',
    headers: service,
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: name ? { full_name: name } : {} }),
  })
  const user = await created.json().catch(() => ({}))
  if (!created.ok || !user.id) {
    console.error('users create', created.status, user.error_code || user.msg)
    if (user.error_code === 'email_exists' || created.status === 422) return json({ error: 'That email already has an account. Find them in the list and click Give access.' }, 409)
    return json({ error: 'Could not create the account.' }, 424)
  }

  const granted = await fetch(`${base}/rest/v1/admins`, { method: 'POST', headers: service, body: JSON.stringify({ user_id: user.id, role: 'admin' }) })
  if (!granted.ok) {
    console.error('users grant', granted.status)
    // Do not leave a login with no access behind.
    await fetch(`${base}/auth/v1/admin/users/${user.id}`, { method: 'DELETE', headers: service })
    return json({ error: 'The account was created but access could not be given, so it was removed. Try again.' }, 424)
  }
  return json({ email, password })
}
