import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { btnGhost, card, ErrorNote, Icon, PageHeader } from './ui'

const lbl = 'text-xs font-semibold uppercase tracking-[0.16em] text-snow/45'
const RANGES = [[7, '7 days'], [28, '28 days'], [90, '90 days']]
const num = (n) => Math.round(n).toLocaleString('en-GB')
const niceSite = (u) => u.replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').replace(/\/$/, '')

async function api(body) {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/seo', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token || ''}` }, body: JSON.stringify(body) })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error || 'Could not reach Search Console. This only works on the deployed site.')
  return out
}

// Totals for the last n days, and for the n days before that, so each row can show a change.
function summarise(days, n) {
  const sorted = [...days].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  const sum = (rows) => {
    const clicks = rows.reduce((a, r) => a + r[1], 0)
    const impressions = rows.reduce((a, r) => a + r[2], 0)
    const position = impressions ? rows.reduce((a, r) => a + r[3] * r[2], 0) / impressions : 0
    return { clicks, impressions, position, ctr: impressions ? clicks / impressions : 0 }
  }
  const now = sorted.slice(-n)
  const before = sorted.slice(-2 * n, -n)
  return { ...sum(now), prev: sum(before), series: now }
}

function Change({ now, before, invert = false, unit = '%' }) {
  if (!before) return <span className="text-snow/30">–</span>
  const d = unit === '%' ? ((now - before) / before) * 100 : now - before
  if (Math.abs(d) < 0.5) return <span className="text-snow/40">0{unit === '%' ? '%' : ''}</span>
  const good = invert ? d < 0 : d > 0
  return <span className={good ? 'text-emerald-300' : 'text-pink'}>{d > 0 ? '+' : ''}{unit === '%' ? `${Math.round(d)}%` : d.toFixed(1)}</span>
}

function Spark({ series }) {
  if (series.length < 2) return <span className="text-xs text-snow/30">No data</span>
  const W = 150, H = 38
  const line = (i, color) => {
    const vals = series.map((r) => r[i]), max = Math.max(1, ...vals)
    return <polyline fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" points={vals.map((v, k) => `${((k / (vals.length - 1)) * W).toFixed(1)},${(H - 2 - (v / max) * (H - 4)).toFixed(1)}`).join(' ')} />
  }
  return <svg viewBox={`0 0 ${W} ${H}`} className="h-9 w-[150px]" aria-hidden="true">{line(2, 'rgba(255,255,255,.35)')}{line(1, '#5aa9ff')}</svg>
}

function Detail({ site }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { let live = true; api({ action: 'detail', site }).then((d) => live && setData(d)).catch((e) => live && setError(e.message)); return () => { live = false } }, [site])
  const List = ({ title, rows }) => (
    <div className="min-w-0">
      <p className={lbl}>{title}</p>
      <ul className="mt-2 grid gap-1">
        {rows.map((r) => <li key={r.key} className="flex items-center gap-3 rounded-lg bg-white/[0.04] px-3 py-1.5 text-sm"><span className="min-w-0 flex-1 truncate" title={r.key}>{r.key.replace(/^https?:\/\/[^/]+/, '') || '/'}</span><span className="shrink-0 tabular-nums text-sky">{num(r.clicks)}</span><span className="w-14 shrink-0 text-right tabular-nums text-snow/45">#{r.position}</span></li>)}
        {!rows.length && <li className="text-sm text-snow/50">Nothing yet.</li>}
      </ul>
    </div>
  )
  return (
    <div className="border-t border-white/10 bg-white/[0.02] p-4">
      <ErrorNote error={error} />
      {!data && !error ? <p className="text-sm text-snow/50">Loading searches...</p> : data && (
        <div className="grid gap-6 lg:grid-cols-2"><List title="Top searches · clicks · position" rows={data.queries} /><List title="Top pages · clicks · position" rows={data.pages} /></div>
      )}
    </div>
  )
}

export default function SEO() {
  const [sites, setSites] = useState(null)
  const [range, setRange] = useState(28)
  const [find, setFind] = useState('')
  const [open, setOpen] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [help, setHelp] = useState(false)
  const [robot, setRobot] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('seo_sites').select('*').order('site_url')
    if (error) { setError(/schema cache|does not exist|PGRST205|permission denied/i.test(error.message) ? 'The SEO page is not set up yet. Run supabase/add-seo.sql in the Supabase SQL Editor.' : error.message); setSites([]) } else { setError(''); setSites(data) }
  }, [])
  const refresh = useCallback(async () => {
    setBusy(true); setError(''); setNote('')
    try {
      const r = await api({ action: 'refresh' })
      setRobot(r.serviceEmail || '')
      setNote(r.sites ? `Updated ${r.sites} ${r.sites === 1 ? 'property' : 'properties'}.${r.failed?.length ? ` ${r.failed.length} could not be read.` : ''}${r.skipped ? ` ${r.skipped} more were skipped (40 at a time).` : ''}` : 'No properties found yet. Add the Google account below to your Search Console properties.')
      if (!r.sites) setHelp(true)
      await load()
    } catch (e) { setError(e.message) }
    setBusy(false)
  }, [load])
  useEffect(() => { load() }, [load])
  useEffect(() => { calendarRobot().then(setRobot).catch(() => {}) }, [])

  const rows = useMemo(() => (sites || []).filter((s) => !find || s.site_url.toLowerCase().includes(find.toLowerCase())).map((s) => ({ ...s, m: summarise(s.days, range) })).sort((a, b) => b.m.clicks - a.m.clicks), [sites, find, range])
  const total = useMemo(() => rows.reduce((a, r) => ({ clicks: a.clicks + r.m.clicks, impressions: a.impressions + r.m.impressions, pc: a.pc + r.m.prev.clicks }), { clicks: 0, impressions: 0, pc: 0 }), [rows])
  const age = sites?.length ? new Date(Math.min(...sites.map((s) => +new Date(s.fetched_at)))) : null
  const stale = !age || Date.now() - age > 864e5

  // Opening the page refreshes it once a day, so the numbers stay current without anyone pressing a button.
  useEffect(() => { if (sites && stale && !busy && !error) refresh() }, [sites]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <PageHeader title="SEO" sub="Every Google Search Console property in one place.">
        <button onClick={refresh} disabled={busy} className={btnGhost}><Icon name="refresh" className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />{busy ? 'Refreshing...' : 'Refresh'}</button>
      </PageHeader>
      <ErrorNote error={error} />
      {note && <p role="status" className="mb-3 text-sm text-emerald-300">{note}</p>}

      <p className="text-xs text-snow/45">{age ? `Saved ${age.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · refreshes daily when opened` : 'No data yet'} · Google Search Console</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[14rem] flex-1 sm:max-w-sm"><Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-snow/40" /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a website..." aria-label="Find a website" className="w-full rounded-xl border border-white/12 bg-white/[0.04] py-2.5 pl-9 pr-3 text-sm outline-none focus:border-white/40" /></label>
        <div className="flex gap-1 rounded-full border border-white/10 p-1" role="radiogroup" aria-label="Date range">
          {RANGES.map(([n, l]) => <button key={n} role="radio" aria-checked={range === n} onClick={() => setRange(n)} className={`rounded-full px-3 py-1 text-xs font-semibold ${range === n ? 'bg-snow text-ink' : 'text-snow/60 hover:text-snow'}`}>{l}</button>)}
        </div>
        <button onClick={() => setHelp((v) => !v)} className="ml-auto text-sm font-semibold text-sky hover:underline">{help ? 'Hide' : 'Connect a domain'}</button>
      </div>

      {help && (
        <section className={`${card} mt-4 p-5 text-sm text-snow/75`}>
          <p className="font-semibold text-snow">Add a website in 3 steps</p>
          <ol className="mt-2 grid list-decimal gap-1.5 pl-5">
            <li>Open <a className="text-sky underline" href="https://search.google.com/search-console" target="_blank" rel="noreferrer noopener">Google Search Console</a>, pick the property, then <b>Settings → Users and permissions → Add user</b>.</li>
            <li>Add {robot ? <button onClick={() => navigator.clipboard?.writeText(robot)} title="Copy" className="break-all rounded bg-white/10 px-1.5 py-0.5 font-mono text-snow">{robot}</button> : 'the Google account email shown here after the first refresh'} with <b>Restricted</b> (read-only) permission.</li>
            <li>Come back and press <b>Refresh</b>. New properties are found automatically, and removed ones disappear.</li>
          </ol>
          <p className="mt-3 text-xs text-snow/50">A website that is not in Search Console yet must be added and verified there first (use a Domain property to cover every version of the address). The Google Search Console API also has to be turned on in the Google Cloud project.</p>
        </section>
      )}

      {sites && sites.length > 0 && (
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[['Websites', sites.length, null], [`Clicks · ${range} days`, num(total.clicks), <Change now={total.clicks} before={total.pc} />], [`Impressions · ${range} days`, num(total.impressions), null]].map(([l, v, c]) => (
            <div key={l} className={`${card} p-5`}><p className={lbl}>{l}</p><p className="mt-2 flex items-baseline gap-2 text-4xl font-bold tracking-[-0.04em]">{v}{c && <span className="text-sm font-semibold">{c}</span>}</p></div>
          ))}
        </div>
      )}

      <div className={`${card} mt-5 overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead><tr className={`${lbl} border-b border-white/10`}>{['Website', 'Clicks', 'Change', 'Impressions', 'Avg. position', 'Trend (clicks, impressions)'].map((h, i) => <th key={h} className={`px-4 py-3 font-semibold ${i && i < 5 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>
              {sites === null && <tr><td colSpan="6" className="px-4 py-6 text-snow/50">Loading...</td></tr>}
              {sites && !rows.length && <tr><td colSpan="6" className="px-4 py-8 text-center text-snow/55">{sites.length ? 'No website matches.' : 'No websites yet. Press Connect a domain, add the Google account in Search Console, then Refresh.'}</td></tr>}
              {rows.map((r) => (
                <FragmentRow key={r.site_url} r={r} open={open === r.site_url} toggle={() => setOpen(open === r.site_url ? '' : r.site_url)} />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Analytics range={range} find={find} robot={robot} />
    </div>
  )
}

function gaSummary(days, n) {
  const sorted = [...days].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  const sum = (rows) => ({ sessions: rows.reduce((a, r) => a + r[1], 0), users: rows.reduce((a, r) => a + r[2], 0), views: rows.reduce((a, r) => a + r[3], 0) })
  const now = sorted.slice(-n)
  return { ...sum(now), prev: sum(sorted.slice(-2 * n, -n)), series: now.map((r) => [r[0], r[1], r[3]]) }
}

function GADetail({ id }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { let live = true; api({ action: 'ga_detail', property: id }).then((d) => live && setData(d)).catch((e) => live && setError(e.message)); return () => { live = false } }, [id])
  const List = ({ title, rows }) => (
    <div className="min-w-0"><p className={lbl}>{title}</p>
      <ul className="mt-2 grid gap-1">{rows.map((r) => <li key={r.key} className="flex items-center gap-3 rounded-lg bg-white/[0.04] px-3 py-1.5 text-sm"><span className="min-w-0 flex-1 truncate" title={r.key}>{r.key}</span><span className="shrink-0 tabular-nums text-sky">{num(r.value)}</span></li>)}{!rows.length && <li className="text-sm text-snow/50">Nothing yet.</li>}</ul>
    </div>
  )
  return (
    <div className="border-t border-white/10 bg-white/[0.02] p-4">
      <ErrorNote error={error} />
      {!data && !error ? <p className="text-sm text-snow/50">Loading...</p> : data && <div className="grid gap-6 lg:grid-cols-2"><List title="Top pages · views, 28 days" rows={data.pages} /><List title="Where visitors come from · sessions" rows={data.channels} /></div>}
    </div>
  )
}

function Analytics({ range, find, robot }) {
  const [props, setProps] = useState(null)
  const [open, setOpen] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [help, setHelp] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('seo_analytics').select('*').order('name')
    if (error) { setError(/schema cache|does not exist|PGRST205|permission denied/i.test(error.message) ? 'Analytics is not set up yet. Run supabase/add-seo-analytics.sql in the Supabase SQL Editor.' : error.message); setProps([]) } else { setError(''); setProps(data) }
  }, [])
  const refresh = useCallback(async () => {
    setBusy(true); setError(''); setNote('')
    try {
      const r = await api({ action: 'ga_refresh' })
      setNote(r.properties ? `Updated ${r.properties} ${r.properties === 1 ? 'property' : 'properties'}.${r.failed?.length ? ` ${r.failed.length} could not be read.` : ''}` : 'No Analytics properties found yet.')
      if (!r.properties) setHelp(true)
      await load()
    } catch (e) { setError(e.message) }
    setBusy(false)
  }, [load])
  useEffect(() => { load() }, [load])
  const stale = !props?.length || Date.now() - Math.min(...props.map((p) => +new Date(p.fetched_at))) > 864e5
  useEffect(() => { if (props && stale && !busy && !error) refresh() }, [props]) // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => (props || []).filter((p) => !find || `${p.name} ${p.account}`.toLowerCase().includes(find.toLowerCase())).map((p) => ({ ...p, m: gaSummary(p.days, range) })).sort((a, b) => b.m.sessions - a.m.sessions), [props, find, range])

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-2xl font-bold tracking-[-0.03em]">Google Analytics</h2><p className="mt-1 text-sm text-snow/55">Visitors, sessions and page views for every GA4 property shared with the site.</p></div>
        <div className="flex gap-2"><button onClick={() => setHelp((v) => !v)} className="text-sm font-semibold text-sky hover:underline">{help ? 'Hide' : 'Connect Analytics'}</button><button onClick={refresh} disabled={busy} className={btnGhost}><Icon name="refresh" className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />{busy ? 'Refreshing...' : 'Refresh'}</button></div>
      </div>
      <div className="mt-3"><ErrorNote error={error} />{note && <p role="status" className="text-sm text-emerald-300">{note}</p>}</div>
      {help && (
        <div className={`${card} mt-3 p-5 text-sm text-snow/75`}>
          <ol className="grid list-decimal gap-1.5 pl-5">
            <li>Open <a className="text-sky underline" href="https://analytics.google.com" target="_blank" rel="noreferrer noopener">Google Analytics</a> → <b>Admin</b> → <b>Property access management</b> (or Account access management to cover every property at once).</li>
            <li>Click <b>+</b> → Add users, and add {robot ? <button onClick={() => navigator.clipboard?.writeText(robot)} title="Copy" className="break-all rounded bg-white/10 px-1.5 py-0.5 font-mono text-snow">{robot}</button> : 'the Google account email shown under Connect a domain above'} as <b>Viewer</b>.</li>
            <li>In the Google Cloud project, enable <b>Google Analytics Data API</b> and <b>Google Analytics Admin API</b>.</li>
            <li>Press <b>Refresh</b>. Properties are found automatically.</li>
          </ol>
        </div>
      )}
      <div className={`${card} mt-4 overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className={`${lbl} border-b border-white/10`}>{['Property', 'Sessions', 'Change', 'Users', 'Page views', 'Trend (sessions, views)'].map((h, i) => <th key={h} className={`px-4 py-3 font-semibold ${i && i < 5 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>
              {props === null && <tr><td colSpan="6" className="px-4 py-6 text-snow/50">Loading...</td></tr>}
              {props && !rows.length && <tr><td colSpan="6" className="px-4 py-8 text-center text-snow/55">{props.length ? 'No property matches.' : 'No Analytics properties yet. Press Connect Analytics for the steps.'}</td></tr>}
              {rows.map((r) => (
                <FragmentGA key={r.property_id} r={r} open={open === r.property_id} toggle={() => setOpen(open === r.property_id ? '' : r.property_id)} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}

function FragmentGA({ r, open, toggle }) {
  return (
    <>
      <tr onClick={toggle} className="cursor-pointer border-b border-white/5 hover:bg-white/[0.03]">
        <td className="px-4 py-3"><p className="font-semibold">{r.name}</p><p className="text-xs text-snow/40">{r.account} · {r.property_id}</p></td>
        <td className="px-4 py-3 text-right tabular-nums">{num(r.m.sessions)}</td>
        <td className="px-4 py-3 text-right tabular-nums"><Change now={r.m.sessions} before={r.m.prev.sessions} /></td>
        <td className="px-4 py-3 text-right tabular-nums">{num(r.m.users)}</td>
        <td className="px-4 py-3 text-right tabular-nums">{num(r.m.views)}</td>
        <td className="px-4 py-3"><Spark series={r.m.series.map(([d, a, b]) => [d, a, b, 0])} /></td>
      </tr>
      {open && <tr><td colSpan="6" className="p-0"><GADetail id={r.property_id} /></td></tr>}
    </>
  )
}

function FragmentRow({ r, open, toggle }) {
  return (
    <>
      <tr onClick={toggle} className="cursor-pointer border-b border-white/5 hover:bg-white/[0.03]">
        <td className="px-4 py-3"><p className="font-semibold">{niceSite(r.site_url)}</p><p className="text-xs text-snow/40">{r.site_url.startsWith('sc-domain:') ? 'Domain property' : 'URL prefix'}</p></td>
        <td className="px-4 py-3 text-right tabular-nums">{num(r.m.clicks)}</td>
        <td className="px-4 py-3 text-right tabular-nums"><Change now={r.m.clicks} before={r.m.prev.clicks} /></td>
        <td className="px-4 py-3 text-right tabular-nums">{num(r.m.impressions)}</td>
        <td className="px-4 py-3 text-right tabular-nums">{r.m.position ? r.m.position.toFixed(1) : '–'} <span className="text-xs"><Change now={r.m.position} before={r.m.prev.position} invert unit="" /></span></td>
        <td className="px-4 py-3"><Spark series={r.m.series} /></td>
      </tr>
      {open && <tr><td colSpan="6" className="p-0"><Detail site={r.site_url} /></td></tr>}
    </>
  )
}

async function calendarRobot() {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/calendar', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token || ''}` }, body: JSON.stringify({ action: 'status' }) })
  return (await res.json()).serviceEmail || ''
}
