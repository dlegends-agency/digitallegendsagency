// Links a person's Google Calendar and syncs it. Reads use the Google service account; the calendar_links table
// is only written here, using the server key, so people cannot link a calendar that is not theirs.
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_KEY } from '../_shared.js'
import { DriveError } from '../_drive.js'
import { syncCalendar, serviceEmail, validCalendar } from '../_calendar.js'

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const client = (env, key, token) => createClient(env.SUPABASE_URL || SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false }, ...(token ? { global: { headers: { Authorization: `Bearer ${token}` } } } : {}) })

async function handle({ request, env }) {
  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '')
  if (!token) return json({ error: 'Please sign in again.' }, 401)
  const asUser = client(env, env.SUPABASE_PUBLISHABLE_KEY || SUPABASE_KEY, token)
  const { data: auth } = await asUser.auth.getUser(token)
  if (!auth?.user) return json({ error: 'Please sign in again.' }, 401)
  const { data: admin } = await asUser.from('admins').select('user_id,role').eq('user_id', auth.user.id).maybeSingle()
  if (!admin) return json({ error: 'Only admins can use this.' }, 403)
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Calendar sync is not set up yet. Add SUPABASE_SERVICE_ROLE_KEY in Cloudflare, then redeploy.' }, 503)
  const service = client(env, env.SUPABASE_SERVICE_ROLE_KEY)
  const robot = await serviceEmail(env)
  if (!robot) return json({ error: 'Google is not connected yet. Add GOOGLE_SERVICE_ACCOUNT in Cloudflare, then redeploy.' }, 503)

  let body = {}
  try { body = await request.json() } catch { /* an empty request means "sync me" */ }
  const action = body.action || 'sync'
  const isSuper = admin.role === 'super_admin'
  // A super admin may act for someone else; everyone else acts for themselves.
  const target = isSuper && body.user_id ? String(body.user_id) : auth.user.id
  if (!/^[0-9a-f-]{36}$/i.test(target)) return json({ error: 'Bad request.' }, 400)
  const current = (await service.from('calendar_links').select('calendar_id,last_synced').eq('user_id', target).maybeSingle()).data

  if (action === 'status') return json({ serviceEmail: robot, calendar: current?.calendar_id || null, lastSynced: current?.last_synced || null, yourEmail: auth.user.email })

  if (action === 'link') {
    const calendar = String(body.calendar || '').trim().toLowerCase()
    if (!validCalendar(calendar)) return json({ error: 'Enter the email address of the Google calendar.' }, 400)
    // Your own address can be linked by you. Any other address needs the super admin, who knows whose it is.
    if (!isSuper && calendar !== String(auth.user.email).toLowerCase()) return json({ error: `You can link ${auth.user.email}. For a different Google address, ask the super admin to link it for you under Users > Manage.` }, 403)
    const taken = (await service.from('calendar_links').select('user_id').eq('calendar_id', calendar).maybeSingle()).data
    if (taken && taken.user_id !== target) return json({ error: 'That calendar is already linked to someone else.' }, 409)
    const saved = await service.from('calendar_links').upsert({ user_id: target, calendar_id: calendar, linked_by: auth.user.id }, { onConflict: 'user_id' })
    if (saved.error) return json({ error: /calendar_links/i.test(saved.error.message) ? 'Calendar sync is not set up yet. Run supabase/add-calendar-sync.sql in the Supabase SQL Editor.' : 'Could not save the link.' }, 424)
    // Meetings are read for the person the calendar belongs to, but saved with their own access.
    return json({ linked: calendar, ...(await syncCalendar(env, service, target, calendar)), serviceEmail: robot })
  }

  if (action === 'unlink') {
    await service.from('calendar_links').delete().eq('user_id', target)
    await service.from('calendar_events').delete().eq('user_id', target).eq('source', 'google')
    return json({ ok: true })
  }

  if (!current) return json({ error: 'No Google calendar is linked yet.', needsLink: true, serviceEmail: robot }, 404)
  return json({ ...(await syncCalendar(env, service, target, current.calendar_id)), serviceEmail: robot })
}

export async function onRequestPost(context) {
  try {
    return await handle(context)
  } catch (error) {
    console.error('calendar', error)
    if (error instanceof DriveError) return json({ error: error.message }, 424)
    return json({ error: 'Could not sync the calendar. Try again.' }, 500)
  }
}
