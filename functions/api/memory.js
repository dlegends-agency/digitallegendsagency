// Brings new and changed meeting notes from Drive into Donna's memory. Admins only.
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_KEY } from '../_shared.js'
import { syncMeetings, DriveError } from '../_drive.js'

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function onRequestPost({ request, env }) {
  try {
    const token = request.headers.get('authorization')?.replace(/^Bearer /i, '')
    if (!token) return json({ error: 'Please sign in again.' }, 401)
    const db = createClient(env.SUPABASE_URL || SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY || SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } })
    const { data: auth } = await db.auth.getUser(token)
    if (!auth?.user) return json({ error: 'Please sign in again.' }, 401)
    const { data: admin } = await db.from('admins').select('user_id').eq('user_id', auth.user.id).maybeSingle()
    if (!admin) return json({ error: 'Only admins can do this.' }, 403)
    return json(await syncMeetings(env, db))
  } catch (error) {
    console.error('memory', error)
    if (error instanceof DriveError) return json({ error: error.message }, 424)
    return json({ error: 'Could not sync the meetings. Try again.' }, 500)
  }
}
