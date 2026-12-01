// Read-only access to the meetings folder in Google Drive through a service account.
// Cloudflare settings: GOOGLE_SERVICE_ACCOUNT (secret, the whole JSON key file) and MEETINGS_FOLDER_ID.
// The folder must be shared with the service account's email address as Viewer.
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly'
const FILES = 'https://www.googleapis.com/drive/v3/files'
const DOC = 'application/vnd.google-apps.document'
const FOLDER = 'application/vnd.google-apps.folder'
const MAX_CHARS = 60000

// Messages thrown as DriveError are safe to show to the person.
export class DriveError extends Error {}

const b64url = (data) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function accessToken(env) {
  let account
  try { account = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT) } catch { throw new DriveError('GOOGLE_SERVICE_ACCOUNT is not valid JSON. Paste the whole key file.') }
  const pem = String(account.private_key || '').replace(/-----[^-]+-----|\s/g, '')
  if (!pem || !account.client_email) throw new DriveError('GOOGLE_SERVICE_ACCOUNT is missing its email or key.')
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const now = Math.floor(Date.now() / 1000)
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: account.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))}`
  const signature = b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)))
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  })
  const out = await res.json().catch(() => ({}))
  if (!out.access_token) throw new DriveError('Google rejected the service account key.')
  return out.access_token
}

async function google(token, url) {
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } })
  if (res.ok) return res
  console.error('drive', res.status, (await res.text()).slice(0, 300))
  if (res.status === 403 || res.status === 404) throw new DriveError('Google Drive refused access. Check that the Drive API is on and the folder is shared with the service account.')
  throw new DriveError(`Google Drive returned an error (${res.status}).`)
}

const list = async (token, q) => {
  const params = new URLSearchParams({ q, orderBy: 'createdTime desc', pageSize: '50', fields: 'files(id,name,mimeType,createdTime,parents)', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })
  return (await (await google(token, `${FILES}?${params}`)).json()).files || []
}

// The meeting document to read: the one linked, or the newest. Only documents in the meetings folder
// (or one level of subfolders) are ever returned, whatever else has been shared with the service account.
export async function meetingDoc(env, linkedId) {
  if (!env.GOOGLE_SERVICE_ACCOUNT || !env.MEETINGS_FOLDER_ID) throw new DriveError('Meetings are not connected yet. Add GOOGLE_SERVICE_ACCOUNT and MEETINGS_FOLDER_ID in Cloudflare, then redeploy.')
  const root = env.MEETINGS_FOLDER_ID.trim()
  if (!/^[\w-]+$/.test(root)) throw new DriveError('MEETINGS_FOLDER_ID should be only the ID from the end of the folder link.')
  const token = await accessToken(env)
  const top = await list(token, `'${root}' in parents and trashed = false`)
  const folders = [root, ...top.filter((f) => f.mimeType === FOLDER).slice(0, 20).map((f) => f.id)]
  const docs = await list(token, `(${folders.map((id) => `'${id}' in parents`).join(' or ')}) and mimeType = '${DOC}' and trashed = false`)
  const doc = linkedId ? docs.find((d) => d.id === linkedId) : docs[0]
  if (!doc) throw new DriveError(linkedId ? 'That document is not among the recent ones in the meetings folder.' : 'No documents found in the meetings folder. Check that it is shared with the service account.')
  const text = await (await google(token, `${FILES}/${doc.id}/export?mimeType=text/plain`)).text()
  return {
    name: doc.name,
    date: doc.createdTime?.slice(0, 10),
    text: text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n[the rest of the document did not fit]` : text,
    cut: text.length > MAX_CHARS,
  }
}
