import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { btnGhost, card, ErrorNote, Icon, Modal, PageHeader } from './ui'

const lbl = 'text-xs font-semibold uppercase tracking-[0.16em] text-snow/45'
const RANGES = [[7, '7 days'], [28, '28 days'], [90, '90 days']]
const num = (n) => Math.round(n).toLocaleString('en-GB')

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

const host = (u = '') => u.replace(/^sc-domain:/, '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[/?#].*$/, '').toLowerCase()
const RANGES2 = [[7, 'Last 7 stored days'], [28, 'Last 28 stored days'], [90, 'Last 90 stored days']]
const RANKS = [['all', 'All rankings'], ['3', 'Average top 3'], ['10', 'Average top 10'], ['20', 'Average top 20'], ['21', 'Average below 20']]
const TRENDS = [['both', 'Trend: clicks + impressions'], ['clicks', 'Trend: clicks'], ['impressions', 'Trend: impressions']]
const selectCls = 'rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2.5 text-sm outline-none focus:border-white/40'
const dayLabel = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '–')

// Clicks and impressions each get their own scale (0 to the labelled peak), like the reference table.
function TrendSpark({ series, mode = 'both', width = 220, height = 54, labels = true }) {
  if (series.length < 2) return <span className="text-xs text-snow/30">No data</span>
  const peak = (i) => Math.max(1, ...series.map((r) => r[i]))
  const line = (i, color, dash) => {
    const max = peak(i)
    return <polyline fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeDasharray={dash} points={series.map((r, k) => `${((k / (series.length - 1)) * width).toFixed(1)},${(height - 3 - (r[i] / max) * (height - 8)).toFixed(1)}`).join(' ')} />
  }
  return (
    <div style={{ width }}>
      {labels && <div className="flex justify-between text-[10px] text-snow/45"><span className={mode === 'impressions' ? 'invisible' : 'text-sky'}>Clicks {num(peak(1))}</span><span className={mode === 'clicks' ? 'invisible' : ''}>Impr. {num(peak(2))}</span></div>}
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
        <line x1="0" x2={width} y1={height - 1} y2={height - 1} stroke="rgba(255,255,255,.12)" />
        {mode !== 'clicks' && line(2, 'rgba(255,255,255,.55)', '2 3')}
        {mode !== 'impressions' && line(1, '#5aa9ff')}
      </svg>
      {labels && <p className="text-[10px] text-snow/40">{dayLabel(series[0][0]).replace(/ \d{4}$/, '')} – {dayLabel(series[series.length - 1][0])}</p>}
    </div>
  )
}

// Large daily chart for the report, with a hover read-out.
function BigChart({ series, names = ['Clicks', 'Impressions'], position = true }) {
  const [hover, setHover] = useState(null)
  if (series.length < 2) return <p className="text-sm text-snow/50">Not enough days stored yet.</p>
  const W = 800, H = 220, P = 6
  const peak = (i) => Math.max(1, ...series.map((r) => r[i]))
  const x = (k) => P + (k / (series.length - 1)) * (W - 2 * P)
  const y = (i, v) => H - 18 - (v / peak(i)) * (H - 34)
  const path = (i) => series.map((r, k) => `${x(k).toFixed(1)},${y(i, r[i]).toFixed(1)}`).join(' ')
  const point = hover === null ? null : series[hover]
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <span className="text-sky">— {names[0]} (peak {num(peak(1))})</span><span className="text-snow/60">··· {names[1]} (peak {num(peak(2))})</span>
        <span className="ml-auto min-h-4 tabular-nums text-snow/70">{point ? `${dayLabel(point[0])} · ${num(point[1])} ${names[0].toLowerCase()} · ${num(point[2])} ${names[1].toLowerCase()}${position ? ` · position ${point[3] || '–'}` : ''}` : 'Move over the chart for a day'}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-56 w-full" role="img" aria-label="Daily clicks and impressions" onMouseLeave={() => setHover(null)} onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(series.length - 1, Math.round(((e.clientX - r.left) / r.width * W - P) / (W - 2 * P) * (series.length - 1))))) }}>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H - 18 - f * (H - 34)} y2={H - 18 - f * (H - 34)} stroke="rgba(255,255,255,.07)" />)}
        <line x1="0" x2={W} y1={H - 18} y2={H - 18} stroke="rgba(255,255,255,.15)" />
        <polyline fill="none" stroke="rgba(255,255,255,.5)" strokeWidth="1.6" strokeDasharray="2 4" points={path(2)} />
        <polyline fill="none" stroke="#5aa9ff" strokeWidth="2" strokeLinejoin="round" points={path(1)} />
        {point && <><line x1={x(hover)} x2={x(hover)} y1="4" y2={H - 18} stroke="rgba(255,255,255,.3)" /><circle cx={x(hover)} cy={y(1, point[1])} r="4" fill="#5aa9ff" /></>}
        <text x="0" y={H - 3} fontSize="11" fill="rgba(255,255,255,.45)">{dayLabel(series[0][0])}</text>
        <text x={W} y={H - 3} fontSize="11" textAnchor="end" fill="rgba(255,255,255,.45)">{dayLabel(series[series.length - 1][0])}</text>
      </svg>
    </div>
  )
}

function Report({ row, onClose, initialRange }) {
  const [range, setRange] = useState(initialRange)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const site = row.site_url
  useEffect(() => { let live = true; api({ action: 'detail', site }).then((d) => live && setData(d)).catch((e) => live && setError(e.message)); return () => { live = false } }, [site])
  const m = useMemo(() => summarise(row.days, range), [row.days, range])
  const [props, setProps] = useState([])
  const [picked, setPicked] = useState('')
  useEffect(() => { let live = true; supabase.from('seo_analytics').select('property_id,name,account,days').then(({ data }) => live && setProps(data || [])); return () => { live = false } }, [])
  // A Google Analytics property is matched to the site by name (its first word of the domain, e.g. "adlingtonhomes"),
  // and can be chosen by hand when the names differ.
  const guess = useMemo(() => { const key = host(site).split('.')[0].replace(/[^a-z0-9]/g, ''); return key.length > 2 ? props.find((p) => p.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(key)) : null }, [props, site])
  const ga = props.find((p) => p.property_id === picked) || guess
  const List = ({ title, rows }) => (
    <div className="min-w-0">
      <p className={lbl}>{title}</p>
      <ul className="mt-2 grid gap-1">
        <li className="flex items-center gap-3 px-3 text-[11px] uppercase tracking-wider text-snow/35"><span className="flex-1">{title.startsWith('Top searches') ? 'Search' : 'Page'}</span><span className="w-12 text-right">Clicks</span><span className="w-16 text-right">Impr.</span><span className="w-12 text-right">Pos.</span></li>
        {rows.map((r) => <li key={r.key} className="flex items-center gap-3 rounded-lg bg-white/[0.04] px-3 py-1.5 text-sm"><span className="min-w-0 flex-1 truncate" title={r.key}>{r.key.replace(/^https?:\/\/[^/]+/, '') || '/'}</span><span className="w-12 text-right tabular-nums text-sky">{num(r.clicks)}</span><span className="w-16 text-right tabular-nums text-snow/60">{num(r.impressions)}</span><span className="w-12 text-right tabular-nums text-snow/45">{r.position}</span></li>)}
        {!rows.length && <li className="text-sm text-snow/50">Nothing yet.</li>}
      </ul>
    </div>
  )
  const stats = [
    ['Search clicks', num(m.clicks), <Change now={m.clicks} before={m.prev.clicks} />],
    ['Impressions', num(m.impressions), <Change now={m.impressions} before={m.prev.impressions} />],
    ['Click-through rate', `${(m.ctr * 100).toFixed(1)}%`, <Change now={m.ctr * 100} before={m.prev.ctr * 100} unit="" />],
    ['Average position', m.position ? m.position.toFixed(1) : '–', <Change now={m.position} before={m.prev.position} invert unit="" />],
  ]
  return (
    <Modal title={row.project ? `${row.project.name} · SEO report` : `${host(site)} · SEO report`} onClose={onClose} wide="xl">
      <div className="flex flex-wrap items-center gap-3 text-sm text-snow/60">
        <a href={`https://${host(site)}`} target="_blank" rel="noreferrer noopener" className="text-sky hover:underline">{host(site)}</a>
        <span>{site.startsWith('sc-domain:') ? 'Domain property' : 'URL prefix'} · {row.permission || 'access unknown'}</span>
        <span>Stored through {dayLabel(row.days.map((d) => d[0]).sort().pop())}</span>
        {row.project && <a href={`#/projects/${row.project.id}`} onClick={onClose} className="font-semibold text-sky hover:underline">Open project →</a>}
        <div className="ml-auto flex gap-1 rounded-full border border-white/10 p-1" role="radiogroup" aria-label="Report range">
          {RANGES.map(([n, l]) => <button key={n} role="radio" aria-checked={range === n} onClick={() => setRange(n)} className={`rounded-full px-3 py-1 text-xs font-semibold ${range === n ? 'bg-snow text-ink' : 'text-snow/60 hover:text-snow'}`}>{l}</button>)}
        </div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        {stats.map(([l, v, c]) => <div key={l} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><p className={lbl}>{l}</p><p className="mt-2 flex items-baseline gap-2 text-3xl font-bold tracking-[-0.04em]">{v}<span className="text-xs font-semibold">{c}</span></p><p className="mt-1 text-[11px] text-snow/35">vs the {range} days before</p></div>)}
      </div>
      <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4"><BigChart series={m.series} /></div>
      <div className="mt-5"><ErrorNote error={error} />
        {!data && !error ? <p className="text-sm text-snow/50">Loading searches and pages...</p> : data && <div className="grid gap-6 lg:grid-cols-2"><List title="Top searches · last 30 days" rows={data.queries} /><List title="Top pages · last 30 days" rows={data.pages} /></div>}
      </div>
      <GAReport props={props} ga={ga} picked={picked} setPicked={setPicked} range={range} />
    </Modal>
  )
}

export default function SEO() {
  const [sites, setSites] = useState(null)
  const [projects, setProjects] = useState([])
  const [range, setRange] = useState(28)
  const [find, setFind] = useState('')
  const [scope, setScope] = useState('all')
  const [rank, setRank] = useState('all')
  const [trend, setTrend] = useState('both')
  const [report, setReport] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [help, setHelp] = useState(false)
  const [robot, setRobot] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('seo_sites').select('*').order('site_url')
    if (error) { setError(/schema cache|does not exist|PGRST205|permission denied/i.test(error.message) ? 'The SEO page is not set up yet. Run supabase/add-seo.sql in the Supabase SQL Editor.' : error.message); setSites([]) } else { setError(''); setSites(data) }
    // A project is linked to a site by its Website field. Before add-project-website.sql is run, nothing is linked.
    const withSite = await supabase.from('projects').select('id,name,website')
    if (!withSite.error) setProjects(withSite.data || [])
    else { const plain = await supabase.from('projects').select('id,name'); setProjects(plain.data || []) }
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

  const all = useMemo(() => {
    const byHost = new Map(projects.filter((p) => p.website).map((p) => [host(p.website), p]))
    return (sites || []).map((s) => ({ ...s, project: byHost.get(host(s.site_url)) || null, m: summarise(s.days, range) }))
  }, [sites, projects, range])
  const rows = useMemo(() => all.filter((r) => {
    if (find && !`${r.site_url} ${r.project?.name || ''}`.toLowerCase().includes(find.toLowerCase())) return false
    if (scope === 'linked' && !r.project) return false
    if (scope === 'unlinked' && r.project) return false
    const pos = r.m.position
    if (rank === '21') return pos > 20
    if (rank !== 'all') return pos > 0 && pos <= Number(rank)
    return true
  }).sort((a, b) => (a.project?.name || host(a.site_url)).localeCompare(b.project?.name || host(b.site_url))), [all, find, scope, rank])
  const totals = useMemo(() => rows.reduce((a, r) => ({ clicks: a.clicks + r.m.clicks, impressions: a.impressions + r.m.impressions, pc: a.pc + r.m.prev.clicks }), { clicks: 0, impressions: 0, pc: 0 }), [rows])
  const age = sites?.length ? new Date(Math.min(...sites.map((s) => +new Date(s.fetched_at)))) : null
  const stale = !age || Date.now() - age > 864e5
  const linked = all.filter((r) => r.project).length

  // Opening the page refreshes it once a day, so the numbers stay current without anyone pressing a button.
  useEffect(() => { if (sites && stale && !busy && !error) refresh() }, [sites]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <PageHeader title="SEO" sub="Search trends across your clients and projects.">
        <button onClick={refresh} disabled={busy} className={btnGhost}><Icon name="refresh" className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />{busy ? 'Refreshing...' : 'Refresh'}</button>
      </PageHeader>
      <ErrorNote error={error} />
      {note && <p role="status" className="mb-3 text-sm text-emerald-300">{note}</p>}

      <p className="text-xs text-snow/45">{age ? `Saved overview ${age.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })} · Shared across staff · refreshes daily when opened.` : 'No data yet.'} Link a project to its website (Edit project → Website) to show its name here.</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[14rem] flex-1 sm:max-w-sm"><Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-snow/40" /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a client or website..." aria-label="Find a client or website" className="w-full rounded-xl border border-white/12 bg-white/[0.04] py-2.5 pl-9 pr-3 text-sm outline-none focus:border-white/40" /></label>
        <select value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Which sites" className={selectCls}><option value="all" className="bg-ink">All sites ({all.length})</option><option value="linked" className="bg-ink">Linked to a project ({linked})</option><option value="unlinked" className="bg-ink">Not linked ({all.length - linked})</option></select>
        <select value={range} onChange={(e) => setRange(Number(e.target.value))} aria-label="Date range" className={selectCls}>{RANGES2.map(([n, l]) => <option key={n} value={n} className="bg-ink">{l}</option>)}</select>
        <select value={rank} onChange={(e) => setRank(e.target.value)} aria-label="Rankings" className={selectCls}>{RANKS.map(([v, l]) => <option key={v} value={v} className="bg-ink">{l}</option>)}</select>
        <select value={trend} onChange={(e) => setTrend(e.target.value)} aria-label="Trend" className={selectCls}>{TRENDS.map(([v, l]) => <option key={v} value={v} className="bg-ink">{l}</option>)}</select>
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

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-xs text-snow/50">
        <span>{rows.length} {rows.length === 1 ? 'site' : 'sites'} · {num(totals.clicks)} clicks <Change now={totals.clicks} before={totals.pc} /> · {num(totals.impressions)} impressions</span>
        <span>Google Search Console · stored data · separate scales: 0 to each labelled peak</span>
      </div>

      <div className={`${card} mt-3 overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead><tr className={`${lbl} border-b border-white/10 text-[11px]`}>
              <th className="px-4 py-3 font-semibold">Client</th>
              <th className="px-3 py-3 text-right font-semibold">Search<br />clicks</th>
              <th className="px-3 py-3 text-right font-semibold">Impressions</th>
              <th className="px-3 py-3 text-right font-semibold">Avg.<br />position</th>
              <th className="px-3 py-3 font-semibold">Clicks + impressions<br />trend</th>
              <th className="px-3 py-3 font-semibold">Stored<br />through</th>
              <th className="px-4 py-3" />
            </tr></thead>
            <tbody>
              {sites === null && <tr><td colSpan="7" className="px-4 py-6 text-snow/50">Loading...</td></tr>}
              {sites && !rows.length && <tr><td colSpan="7" className="px-4 py-8 text-center text-snow/55">{sites.length ? 'No site matches these filters.' : 'No websites yet. Press Connect a domain, add the Google account in Search Console, then Refresh.'}</td></tr>}
              {rows.map((r) => (
                <tr key={r.site_url} className="border-b border-white/5 align-middle hover:bg-white/[0.03]">
                  <td className="px-4 py-4"><p className="font-semibold">{r.project?.name || host(r.site_url)}</p><p className="text-xs text-snow/45">{host(r.site_url)}{r.project ? '' : ' · not linked to a project'}</p></td>
                  <td className="px-3 py-4 text-right tabular-nums">{num(r.m.clicks)}</td>
                  <td className="px-3 py-4 text-right tabular-nums">{num(r.m.impressions)}</td>
                  <td className="px-3 py-4 text-right tabular-nums">{r.m.position ? r.m.position.toFixed(1) : '–'}</td>
                  <td className="px-3 py-4"><TrendSpark series={r.m.series} mode={trend} /></td>
                  <td className="whitespace-nowrap px-3 py-4 text-snow/70">{dayLabel(r.days.map((d) => d[0]).sort().pop())}</td>
                  <td className="px-4 py-4 text-right"><button onClick={() => setReport(r)} className="whitespace-nowrap font-semibold hover:text-sky hover:underline">View report</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {report && <Report row={report} initialRange={range} onClose={() => setReport(null)} />}

      <Analytics range={range} find={find} robot={robot} />
    </div>
  )
}

function GAReport({ props, ga, picked, setPicked, range }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const id = ga?.property_id
  useEffect(() => { if (!id) return undefined; let live = true; api({ action: 'ga_detail', property: id }).then((d) => live && (setData(d), setError(''))).catch((e) => live && setError(e.message)); return () => { live = false } }, [id])
  const g = useMemo(() => (ga ? gaSummary(ga.days, range) : null), [ga, range])
  const List = ({ title, rows }) => (
    <div className="min-w-0"><p className={lbl}>{title}</p>
      <ul className="mt-2 grid gap-1">{rows.map((r) => <li key={r.key} className="flex items-center gap-3 rounded-lg bg-white/[0.04] px-3 py-1.5 text-sm"><span className="min-w-0 flex-1 truncate" title={r.key}>{r.key}</span><span className="shrink-0 tabular-nums text-sky">{num(r.value)}</span></li>)}{!rows.length && <li className="text-sm text-snow/50">Nothing yet.</li>}</ul>
    </div>
  )
  return (
    <section className="mt-8 border-t border-white/10 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold tracking-[-0.02em]">Google Analytics{ga ? ` · ${ga.name}` : ''}</h3>
        {props.length > 0 && <select value={ga?.property_id || ''} onChange={(e) => { setData(null); setPicked(e.target.value) }} aria-label="Google Analytics property" className={selectCls}>{!ga && <option value="" className="bg-ink">Choose a property...</option>}{props.map((p) => <option key={p.property_id} value={p.property_id} className="bg-ink">{p.name}</option>)}</select>}
      </div>
      {!props.length && <p className="mt-2 text-sm text-snow/55">No Google Analytics properties yet. Use Connect Analytics further down this page, then Refresh.</p>}
      {props.length > 0 && !ga && <p className="mt-2 text-sm text-snow/55">No Analytics property matches this site's name. Choose one above.</p>}
      {ga && g && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[['Sessions', g.sessions, g.prev.sessions], ['Users', g.users, g.prev.users], ['Page views', g.views, g.prev.views]].map(([l, v, b]) => <div key={l} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><p className={lbl}>{l}</p><p className="mt-2 flex items-baseline gap-2 text-3xl font-bold tracking-[-0.04em]">{num(v)}<span className="text-xs font-semibold"><Change now={v} before={b} /></span></p><p className="mt-1 text-[11px] text-snow/35">vs the {range} days before</p></div>)}
          </div>
          <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] p-4"><BigChart series={g.series} names={['Sessions', 'Page views']} position={false} /></div>
          <div className="mt-4"><ErrorNote error={error} />
            {!data && !error ? <p className="text-sm text-snow/50">Loading...</p> : data && <div className="grid gap-6 lg:grid-cols-2"><List title="Top pages · views, 28 days" rows={data.pages} /><List title="Where visitors come from · sessions" rows={data.channels} /></div>}
          </div>
        </>
      )}
    </section>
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

async function calendarRobot() {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/calendar', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token || ''}` }, body: JSON.stringify({ action: 'status' }) })
  return (await res.json()).serviceEmail || ''
}
