// Brings a person's Google Calendar events into "Today's meetings". Uses the same Google service account as the
// meeting notes: the person shares their calendar with its email address ("See all event details"), and the
// site reads it. The Google Calendar API must be turned on in the same Google Cloud project.
import { accessToken, DriveError } from './_drive.js'

const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'
const API = 'https://www.googleapis.com/calendar/v3/calendars'
const DAY = 864e5

export const validCalendar = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim()) && String(v).length <= 320

export async function serviceEmail(env) {
  if (!env.GOOGLE_SERVICE_ACCOUNT) return null
  try { return JSON.parse(env.GOOGLE_SERVICE_ACCOUNT).client_email || null } catch { return null }
}

const visible = (event) => event.status !== 'cancelled'
const first = (name, email) => name || String(email || '').split('@')[0]

export function toRow(event, calendarOwner, zone) {
  const allDay = !!event.start?.date && !event.start?.dateTime
  const start = allDay ? new Date(`${event.start.date}T12:00:00Z`) : new Date(event.start?.dateTime)
  if (Number.isNaN(start.getTime())) return null
  const end = event.end?.dateTime ? new Date(event.end.dateTime) : null
  const video = event.hangoutLink || event.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri
  const others = (event.attendees || []).filter((a) => !a.self && !a.resource && a.email?.toLowerCase() !== calendarOwner.toLowerCase())
  return {
    title: String(event.summary || 'Busy').slice(0, 200),
    starts_at: start.toISOString(),
    ends_at: end ? end.toISOString() : null,
    all_day: allDay,
    attendees: others.map((a) => first(a.displayName, a.email)).join(', ').slice(0, 300) || null,
    link: video && /^https:\/\//i.test(video) ? String(video).slice(0, 500) : null,
    source: 'google',
    external_id: String(event.id).slice(0, 200),
    _zone: zone,
  }
}

// Copies the next few weeks of one calendar into calendar_events for one person.
export async function syncCalendar(env, db, userId, calendarId) {
  const { token, email: robot } = await accessToken(env, SCOPE)
  const from = new Date(Date.now() - DAY)
  const to = new Date(Date.now() + 21 * DAY)
  const events = []
  let page = ''
  for (let i = 0; i < 4; i++) {
    const params = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250', ...(page ? { pageToken: page } : {}) })
    const res = await fetch(`${API}/${encodeURIComponent(calendarId)}/events?${params}`, { headers: { authorization: `Bearer ${token}` } })
    if (!res.ok) {
      const raw = (await res.text()).slice(0, 600)
      console.error('calendar', res.status, raw)
      let why = ''
      try { const e = JSON.parse(raw).error; why = [e?.errors?.[0]?.reason, e?.message].filter(Boolean).join(': ') } catch { /* keep the generic message */ }
      if (res.status === 404) throw new DriveError(`Google cannot find ${calendarId}, or it is not shared with ${robot}. In Google Calendar, open that calendar's settings, choose "Share with specific people", and add ${robot} with "See all event details".`)
      if (res.status === 403) throw new DriveError(`Google refused access to ${calendarId}${why ? ` (${why.slice(0, 220)})` : ''}. If it says the API is disabled, turn on the Google Calendar API in the Google Cloud project. Otherwise share the calendar with ${robot} using "See all event details".`)
      throw new DriveError(`Google Calendar returned an error (${res.status}).`)
    }
    const body = await res.json()
    events.push(...(body.items || []))
    page = body.nextPageToken
    if (!page) break
  }

  const rows = events.filter(visible).map((e) => toRow(e, calendarId)).filter(Boolean).map(({ _zone, ...row }) => ({ ...row, user_id: userId }))
  if (rows.length) {
    const { error } = await db.from('calendar_events').upsert(rows, { onConflict: 'user_id,source,external_id' })
    if (error) throw new DriveError(`Could not save the meetings: ${error.message}`)
  }
  // Meetings that were moved away or cancelled in Google disappear here too.
  const keep = new Set(rows.map((r) => r.external_id))
  const have = await db.from('calendar_events').select('id,external_id').eq('user_id', userId).eq('source', 'google').gte('starts_at', from.toISOString()).lte('starts_at', to.toISOString())
  const stale = (have.data || []).filter((r) => !keep.has(r.external_id)).map((r) => r.id)
  if (stale.length) await db.from('calendar_events').delete().in('id', stale)
  await db.from('calendar_links').update({ last_synced: new Date().toISOString() }).eq('user_id', userId)
  return { events: rows.length, removed: stale.length }
}
