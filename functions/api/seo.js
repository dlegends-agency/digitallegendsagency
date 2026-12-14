// SEO page backend. "refresh" reads every Search Console property the site's Google account can see and stores
// 90 days of daily numbers; "detail" fetches the top searches and pages for one property.
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_KEY } from '../_shared.js'
import { DriveError } from '../_drive.js'
import { listSites, siteDays, siteDetail } from '../_gsc.js'
import { listProperties, propertyDays, propertyDetail } from '../_ga.js'

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const client = (env, key, token) => createClient(env.SUPABASE_URL || SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false }, ...(token ? { global: { headers: { Authorization: `Bearer ${token}` } } } : {}) })
const MAX_SITES = 40 // stays inside the 50 outside requests a function may make

async function handle({ request, env }) {
  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '')
  if (!token) return json({ error: 'Please sign in again.' }, 401)
  const asUser = client(env, env.SUPABASE_PUBLISHABLE_KEY || SUPABASE_KEY, token)
  const { data: auth } = await asUser.auth.getUser(token)
  if (!auth?.user) return json({ error: 'Please sign in again.' }, 401)
  const { data: admin } = await asUser.from('admins').select('user_id').eq('user_id', auth.user.id).maybeSingle()
  if (!admin) return json({ error: 'Only admins can use this.' }, 403)
  if (!env.GOOGLE_SERVICE_ACCOUNT) return json({ error: 'Google is not connected yet. Add GOOGLE_SERVICE_ACCOUNT in Cloudflare, then redeploy.' }, 503)

  let body = {}
  try { body = await request.json() } catch { /* default action */ }

  if (body.action === 'detail') {
    const site = String(body.site || '')
    const known = (await asUser.from('seo_sites').select('site_url').eq('site_url', site).maybeSingle()).data
    if (!known) return json({ error: 'Unknown property.' }, 404)
    return json(await siteDetail(env, site))
  }

  if (body.action === 'ga_detail') {
    const id = String(body.property || '')
    const known = (await asUser.from('seo_analytics').select('property_id').eq('property_id', id).maybeSingle()).data
    if (!known) return json({ error: 'Unknown property.' }, 404)
    return json(await propertyDetail(env, id))
  }

  if (!env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Add SUPABASE_SERVICE_ROLE_KEY in Cloudflare, then redeploy.' }, 503)
  const service = client(env, env.SUPABASE_SERVICE_ROLE_KEY)

  if (body.action === 'ga_refresh') {
    const { token: gt, email, props } = await listProperties(env)
    const used = props.slice(0, MAX_SITES)
    const rows = []
    const failed = []
    for (const p of used) {
      try { rows.push({ property_id: p.id, name: p.name, account: p.account, days: await propertyDays(gt, p.id), fetched_at: new Date().toISOString() }) } catch (error) { failed.push(p.name); console.error('ga property', p.id, error.message) }
    }
    if (rows.length) {
      const { error } = await service.from('seo_analytics').upsert(rows, { onConflict: 'property_id' })
      if (error) return json({ error: `Could not save the results: ${error.message}. Run supabase/add-seo-analytics.sql in the Supabase SQL Editor.` }, 424)
    }
    const keep = props.map((p) => p.id)
    if (keep.length) await service.from('seo_analytics').delete().not('property_id', 'in', `(${keep.join(',')})`)
    else await service.from('seo_analytics').delete().neq('property_id', '')
    return json({ properties: rows.length, failed, skipped: Math.max(0, props.length - used.length), serviceEmail: email })
  }
  const { token: gtoken, email, sites } = await listSites(env)
  const used = sites.slice(0, MAX_SITES)
  const rows = []
  const failed = []
  for (const s of used) {
    try { rows.push({ site_url: s.siteUrl, permission: s.permissionLevel, days: await siteDays(gtoken, s.siteUrl), fetched_at: new Date().toISOString() }) } catch (error) { failed.push(s.siteUrl); console.error('seo site', s.siteUrl, error.message) }
  }
  if (rows.length) {
    const { error } = await service.from('seo_sites').upsert(rows, { onConflict: 'site_url' })
    if (error) return json({ error: `Could not save the results: ${error.message}. Run supabase/add-seo.sql in the Supabase SQL Editor.` }, 424)
  }
  // Properties that were removed from Search Console, or no longer shared with us, drop off the page.
  const keep = sites.map((s) => s.siteUrl)
  if (keep.length) await service.from('seo_sites').delete().not('site_url', 'in', `(${keep.map((u) => `"${u.replace(/"/g, '')}"`).join(',')})`)
  else await service.from('seo_sites').delete().neq('site_url', '')
  return json({ sites: rows.length, failed, skipped: Math.max(0, sites.length - used.length), serviceEmail: email })
}

export async function onRequestPost(context) {
  try {
    return await handle(context)
  } catch (error) {
    console.error('seo', error)
    if (error instanceof DriveError) return json({ error: error.message }, 424)
    return json({ error: 'Could not reach Search Console. Try again.' }, 500)
  }
}
