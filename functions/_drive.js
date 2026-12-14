// Read-only access to the meeting folders in Google Drive through a service account.
// Cloudflare settings: GOOGLE_SERVICE_ACCOUNT (secret, the whole JSON key file) and MEETINGS_FOLDER_ID
// (one or more folder IDs or links, separated by commas).
// Each folder must be shared with the service account's email address as Viewer.
import { clean } from './_brain.js'

const SCOPE = 'https://www.googleapis.com/auth/drive.readonly'
const FILES = 'https://www.googleapis.com/drive/v3/files'
const DOC = 'application/vnd.google-apps.document'
const FOLDER = 'application/vnd.google-apps.folder'
const SHORTCUT = 'application/vnd.google-apps.shortcut'

// Messages thrown as DriveError are safe to show to the person.
export class DriveError extends Error {}

const b64url = (data) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function accessToken(env, scope = SCOPE) {
  let account
  try { account = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT) } catch { throw new DriveError('GOOGLE_SERVICE_ACCOUNT is not valid JSON. Paste the whole key file.') }
  const pem = String(account.private_key || '').replace(/-----[^-]+-----|\s/g, '')
  if (!pem || !account.client_email) throw new DriveError('GOOGLE_SERVICE_ACCOUNT is missing its email or key.')
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const now = Math.floor(Date.now() / 1000)
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: account.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))}`
  const signature = b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)))
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  })
  const out = await res.json().catch(() => ({}))
  if (!out.access_token) throw new DriveError('Google rejected the service account key.')
  return { token: out.access_token, email: account.client_email }
}

async function google(token, url) {
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } })
  if (res.ok) return res
  console.error('drive', res.status, (await res.text()).slice(0, 300))
  if (res.status === 403 || res.status === 404) throw new DriveError('Google Drive refused access. Check that the Drive API is on and the folder is shared with the service account.')
  throw new DriveError(`Google Drive returned an error (${res.status}).`)
}

const list = async (token, q) => {
  const params = new URLSearchParams({ q, orderBy: 'createdTime desc', pageSize: '100', fields: 'files(id,name,mimeType,createdTime,modifiedTime,shortcutDetails)', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })
  return (await (await google(token, `${FILES}?${params}`)).json()).files || []
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const iso = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null)

// The date written in some text: "Dec 2, 2026", "December 2", "2026/12/02", "12/2/2026", "today", "yesterday".
export function dateIn(text, today) {
  const t = String(text).toLowerCase()
  let m = t.match(/\b(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/)
  if (m) return iso(+m[1], +m[2], +m[3])
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/)
  if (m) return iso(+m[3], +m[1], +m[2])
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s*(20\d\d))?/)
  if (m) return iso(+(m[3] || today?.slice(0, 4)), MONTHS.indexOf(m[1].slice(0, 3)) + 1, +m[2])
  if (today && /\btoday\b/.test(t) && /meeting|notes/.test(t)) return today
  if (today && /\byesterday\b/.test(t) && /meeting|notes/.test(t)) return new Date(Date.parse(`${today}T00:00:00Z`) - 864e5).toISOString().slice(0, 10)
  return null
}

const timeIn = (text) => String(text).match(/\b(\d{1,2}):(\d{2})\b/)?.slice(1).map(Number).join(':')

// Documents in the meeting folders and one level of subfolders. Only these are ever read,
// whatever else has been shared with the service account.
async function meetingList(token, roots) {
  const unshared = []
  const folders = []
  for (const id of roots) {
    // Drive answers an unshared folder's listing with nothing, so each folder is checked first.
    const res = await fetch(`${FILES}/${id}?fields=id&supportsAllDrives=true`, { headers: { authorization: `Bearer ${token}` } })
    if (!res.ok) { unshared.push(id); continue }
    // The folder, its subfolders, and their subfolders (Meet and Drive often nest notes by month or by meeting).
    const level1 = (await list(token, `'${id}' in parents and mimeType = '${FOLDER}' and trashed = false`)).slice(0, 40).map((f) => f.id)
    const level2 = level1.length ? (await list(token, `(${level1.map((x) => `'${x}' in parents`).join(' or ')}) and mimeType = '${FOLDER}' and trashed = false`)).slice(0, 40).map((f) => f.id) : []
    folders.push(id, ...level1, ...level2)
  }
  if (!folders.length) return { docs: [], unshared }
  const found = (await Promise.all(Array.from({ length: Math.ceil(folders.length / 25) }, (_, i) => list(token, `(${folders.slice(i * 25, i * 25 + 25).map((id) => `'${id}' in parents`).join(' or ')}) and (mimeType = '${DOC}' or mimeType = '${SHORTCUT}') and trashed = false`)))).flat()
  const docs = found
    // Meet often files notes as a shortcut to the document.
    .map((f) => (f.mimeType === SHORTCUT ? (f.shortcutDetails?.targetMimeType === DOC ? { ...f, id: f.shortcutDetails.targetId, shortcut: true } : null) : f))
    .filter(Boolean)
    .map((f) => ({ id: f.id, name: f.name, created: f.createdTime, modified: f.modifiedTime, shortcut: f.shortcut, date: dateIn(f.name, f.createdTime?.slice(0, 10)) || f.createdTime?.slice(0, 10) }))
  const unique = [...new Map(docs.map((d) => [d.id, d])).values()]
  unique.sort((a, b) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created))
  return { docs: unique, unshared }
}

const rootsOf = (env) => {
  if (!env.GOOGLE_SERVICE_ACCOUNT || !env.MEETINGS_FOLDER_ID) throw new DriveError('Meetings are not connected yet. Add GOOGLE_SERVICE_ACCOUNT and MEETINGS_FOLDER_ID in Cloudflare, then redeploy.')
  const roots = env.MEETINGS_FOLDER_ID.split(/[\s,;]+/).filter(Boolean).map((x) => x.match(/folders\/([\w-]+)/)?.[1] || x).slice(0, 8)
  if (!roots.every((id) => /^[\w-]+$/.test(id))) throw new DriveError('MEETINGS_FOLDER_ID should be folder IDs or folder links, separated by commas.')
  return roots
}

// Is the saved copy of a meeting out of date? Notes reached through a shortcut do not report their own
// changes, so recent ones are read again twice a day.
export function needsSync(doc, saved, now = Date.now()) {
  if (!saved) return true
  const at = Date.parse(saved)
  if (!doc.shortcut) return Date.parse(doc.modified) > at
  return now - at > 12 * 3600e3 && now - Date.parse(doc.created) < 7 * 864e5
}

// Copies new or changed meeting notes into the database, a few per call to stay within Cloudflare's limits.
export async function syncMeetings(env, db, batch = 8) {
  const roots = rootsOf(env)
  const { token, email } = await accessToken(env)
  const { docs, unshared } = await meetingList(token, roots)
  const saved = await db.from('meeting_notes').select('drive_id,synced_at')
  if (saved.error) throw new DriveError('Meeting memory is not set up yet. Run supabase/add-memory.sql in the Supabase SQL Editor.')
  const when = new Map(saved.data.map((m) => [m.drive_id, m.synced_at]))
  const pending = docs.filter((d) => needsSync(d, when.get(d.id)))
  let added = 0
  for (const doc of pending.slice(0, batch)) {
    try {
      const text = await (await google(token, `${FILES}/${doc.id}/export?mimeType=text/plain`)).text()
      const { error } = await db.from('meeting_notes').upsert({ drive_id: doc.id, name: doc.name.slice(0, 400), meeting_date: doc.date, content: clean(text).slice(0, 250000), synced_at: new Date().toISOString() })
      if (error) throw new Error(error.message)
      added++
    } catch (error) {
      console.error('sync', doc.id, error)
    }
  }
  const note = unshared.length ? `Some folders are not shared with ${email}.` : ''
  return { added, remaining: pending.length - added, total: docs.length, note }
}

// The meeting to read: the one linked, else the one matching a date in the question, else the newest.
export async function meetingDoc(env, { linkedId, question = '', today, maxChars = 60000 } = {}) {
  const roots = rootsOf(env)
  const { token, email } = await accessToken(env)
  const { docs, unshared } = await meetingList(token, roots)
  const share = unshared.length ? ` These folders are not shared with ${email}: ${unshared.map((id) => `…${id.slice(-6)}`).join(', ')}.` : ''
  if (!docs.length) throw new DriveError(`No meeting documents found.${share || ` Check that the notes are in the folder and it is shared with ${email}.`}`)

  const wanted = linkedId ? null : dateIn(question, today)
  const sameDay = wanted ? docs.filter((d) => d.date === wanted) : []
  const doc = linkedId ? docs.find((d) => d.id === linkedId) : sameDay.find((d) => timeIn(question) && timeIn(d.name) === timeIn(question)) || sameDay[0] || docs[0]
  if (!doc) throw new DriveError(`That document is not in the meeting folders.${share}`)

  const text = await (await google(token, `${FILES}/${doc.id}/export?mimeType=text/plain`)).text()
  const notes = []
  if (wanted && !sameDay.length) notes.push(`No meeting document dated ${wanted} was found. This is the newest one instead.`)
  if (unshared.length) notes.push(share.trim())
  return {
    id: doc.id,
    name: doc.name,
    date: doc.date,
    text: text.length > maxChars ? `${text.slice(0, maxChars)}\n[the rest of the document did not fit]` : text,
    cut: text.length > maxChars,
    note: notes.join(' '),
    recent: docs.slice(0, 15).map((d) => `${d.date}: ${d.name}`),
  }
}

// ---- Anything else in the Drive that has been shared with the service account (project files, folders, sheets) ----
const SHEET = 'application/vnd.google-apps.spreadsheet'
const SLIDES = 'application/vnd.google-apps.presentation'
const TEXTY = /^text\//

const quoted = (v) => String(v).replace(/\\/g, ' ').replace(/'/g, ' ').slice(0, 200)

export async function driveSearch(env, query) {
  if (!env.GOOGLE_SERVICE_ACCOUNT) throw new DriveError('Google Drive is not connected yet. Add GOOGLE_SERVICE_ACCOUNT in Cloudflare, then redeploy.')
  const { token, email } = await accessToken(env)
  const words = String(query || '').match(/[\p{L}\p{N}._-]{2,}/gu)?.slice(0, 6) || []
  const text = words.map((w) => `fullText contains '${quoted(w)}'`).join(' and ')
  const q = `trashed = false and mimeType != '${FOLDER}'${text ? ` and (${text})` : ''}`
  const params = new URLSearchParams({ q, orderBy: 'modifiedTime desc', pageSize: '15', fields: 'files(id,name,mimeType,modifiedTime,owners(displayName))', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', corpora: 'allDrives' })
  const files = (await (await google(token, `${FILES}?${params}`)).json()).files || []
  if (!files.length) return `Nothing found. Only files and folders shared with ${email} can be searched.`
  return files.map((f) => `[drive id=${f.id}] ${f.name} (${f.mimeType.replace('application/vnd.google-apps.', '')}, changed ${f.modifiedTime?.slice(0, 10)})`).join('\n')
}

export async function driveRead(env, id, max = 60000) {
  if (!/^[\w-]{10,}$/.test(String(id))) throw new DriveError('That is not a Drive file id.')
  const { token, email } = await accessToken(env)
  const meta = await (await google(token, `${FILES}/${id}?fields=id,name,mimeType,size&supportsAllDrives=true`)).json()
  let url
  if (meta.mimeType === DOC || meta.mimeType === SLIDES) url = `${FILES}/${id}/export?mimeType=text/plain`
  else if (meta.mimeType === SHEET) url = `${FILES}/${id}/export?mimeType=text/csv`
  else if (TEXTY.test(meta.mimeType) || meta.mimeType === 'application/json') { if (Number(meta.size) > 2e6) return `${meta.name} is too large to read.`; url = `${FILES}/${id}?alt=media&supportsAllDrives=true` }
  else return `${meta.name} is a ${meta.mimeType} file. Donna can read Google Docs, Sheets, Slides and plain text files; open this one in Drive (shared with ${email}).`
  const text = clean(await (await google(token, url)).text())
  return `${meta.name}\n${text.slice(0, max)}${text.length > max ? '\n[the rest did not fit]' : ''}`
}
