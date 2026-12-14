// Google Analytics 4 through the same service account. A property appears once someone adds the service account's
// email as a Viewer in Analytics (Admin > Property access management).
import { accessToken, DriveError } from './_drive.js'

const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
const ADMIN = 'https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200'
const DATA = (id) => `https://analyticsdata.googleapis.com/v1beta/properties/${id}:runReport`

async function call(token, url, body) {
  const res = await fetch(url, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  if (res.ok) return res.json()
  const raw = (await res.text()).slice(0, 500)
  console.error('ga', res.status, raw)
  let why = ''
  try { const e = JSON.parse(raw).error; why = [e?.message, e?.details?.[0]?.reason].filter(Boolean).join(' / ') } catch { why = raw.slice(0, 160) }
  if (/not been used|disabled|SERVICE_DISABLED/i.test(why)) throw new DriveError('A Google Analytics API is not turned on. In the Google Cloud project, enable both "Google Analytics Data API" and "Google Analytics Admin API".')
  throw new DriveError(`Google Analytics returned an error (${res.status})${why ? `: ${why.slice(0, 200)}` : ''}.`)
}

export async function listProperties(env) {
  const { token, email } = await accessToken(env, SCOPE)
  const out = await call(token, ADMIN)
  const props = (out.accountSummaries || []).flatMap((a) => (a.propertySummaries || []).map((p) => ({ id: String(p.property).replace('properties/', ''), name: p.displayName, account: a.displayName })))
  return { token, email, props }
}

// Daily sessions, users and page views: [date, sessions, users, views]
export async function propertyDays(token, id, days = 90) {
  const out = await call(token, DATA(id), { dateRanges: [{ startDate: `${days}daysAgo`, endDate: 'today' }], dimensions: [{ name: 'date' }], metrics: [{ name: 'sessions' }, { name: 'activeUsers' }, { name: 'screenPageViews' }], orderBys: [{ dimension: { dimensionName: 'date' } }], limit: 200 })
  return (out.rows || []).map((r) => [`${r.dimensionValues[0].value.slice(0, 4)}-${r.dimensionValues[0].value.slice(4, 6)}-${r.dimensionValues[0].value.slice(6)}`, ...r.metricValues.map((m) => Number(m.value))])
}

export async function propertyDetail(env, id) {
  const { token } = await accessToken(env, SCOPE)
  const range = [{ startDate: '28daysAgo', endDate: 'today' }]
  const top = (dim, metric) => call(token, DATA(id), { dateRanges: range, dimensions: [{ name: dim }], metrics: [{ name: metric }], orderBys: [{ metric: { metricName: metric }, desc: true }], limit: 10 })
  const [pages, channels] = await Promise.all([top('pagePath', 'screenPageViews'), top('sessionDefaultChannelGroup', 'sessions')])
  const shape = (o) => (o.rows || []).map((r) => ({ key: r.dimensionValues[0].value, value: Number(r.metricValues[0].value) }))
  return { pages: shape(pages), channels: shape(channels) }
}
