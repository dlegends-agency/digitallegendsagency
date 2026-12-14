// Google Search Console through the same service account as Drive and Calendar. A property shows up here once
// its owner adds the service account's email as a user (Settings > Users and permissions in Search Console).
import { accessToken, DriveError } from './_drive.js'

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'
const API = 'https://www.googleapis.com/webmasters/v3/sites'
const DAY = 864e5
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10)

async function call(token, url, body) {
  const res = await fetch(url, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  if (res.ok) return res.json()
  const raw = (await res.text()).slice(0, 500)
  console.error('gsc', res.status, raw)
  let why = ''
  try { const e = JSON.parse(raw).error; why = [e?.errors?.[0]?.reason, e?.message, e?.details?.[0]?.reason].filter(Boolean).join(' / ') } catch { why = raw.slice(0, 160) }
  if (res.status === 403 && /not been used|disabled|SERVICE_DISABLED/i.test(why)) throw new DriveError('The Google Search Console API is not turned on. Enable it in the Google Cloud project (APIs & Services > Library > Google Search Console API).')
  throw new DriveError(`Search Console returned an error (${res.status})${why ? `: ${why.slice(0, 200)}` : ''}.`)
}

export async function listSites(env) {
  const { token, email } = await accessToken(env, SCOPE)
  const out = await call(token, API)
  return { token, email, sites: (out.siteEntry || []).filter((s) => s.permissionLevel !== 'siteUnverifiedUser') }
}

// Daily clicks, impressions and average position for the last `days` days (Search Console lags about 2 days).
export async function siteDays(token, siteUrl, days = 90) {
  const end = ymd(Date.now() - 2 * DAY)
  const out = await call(token, `${API}/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, { startDate: ymd(Date.now() - (days + 2) * DAY), endDate: end, dimensions: ['date'], rowLimit: 200 })
  return (out.rows || []).map((r) => [r.keys[0], r.clicks, r.impressions, Math.round(r.position * 10) / 10])
}

export async function siteDetail(env, siteUrl) {
  const { token } = await accessToken(env, SCOPE)
  const range = { startDate: ymd(Date.now() - 30 * DAY), endDate: ymd(Date.now() - 2 * DAY), rowLimit: 15 }
  const [q, p] = await Promise.all(['query', 'page'].map((d) => call(token, `${API}/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, { ...range, dimensions: [d] })))
  const shape = (o) => (o.rows || []).map((r) => ({ key: r.keys[0], clicks: r.clicks, impressions: r.impressions, position: Math.round(r.position * 10) / 10 }))
  return { queries: shape(q), pages: shape(p) }
}
