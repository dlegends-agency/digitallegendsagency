import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { assigneeIds, isAssigned } from './assignees'
import { card, btnGhost, Icon, ErrorNote, todayStr } from './ui'
import { fmtMin, addDays } from './time'
import { useCategories } from './data'

const go = (kind) => {
  document.getElementById('task-calendar')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  window.dispatchEvent(new CustomEvent('dl:calendar', { detail: kind }))
}

function Tile({ icon, className = '' }) {
  return <span className={`grid h-11 w-11 place-items-center rounded-xl ${className}`}><Icon name={icon} className="h-5 w-5" /></span>
}

// A small row of bars; the tallest is the largest value.
function Bars({ values, color, label }) {
  const top = Math.max(1, ...values)
  return (
    <div className="flex h-11 items-end gap-1.5" role="img" aria-label={label}>
      {values.map((v, i) => <span key={i} className={`flex-1 rounded-sm ${v ? color : 'bg-white/10'}`} style={{ height: `${v ? Math.max(18, (v / top) * 100) : 8}%` }} />)}
    </div>
  )
}

function Stat({ title, icon, value, line, action, onAction, children, accent, tone }) {
  return (
    <section className={`relative flex min-w-0 flex-col rounded-3xl border p-5 ${accent ? 'border-transparent bg-gradient-to-br from-pink via-[#c43bc0] to-violet text-white shadow-[0_20px_50px_-20px_rgba(240,58,174,0.7)]' : 'border-white/10 bg-white/[0.04]'}`}>
      <div className="flex items-start justify-between gap-3">
        <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${accent ? 'text-white/80' : 'text-snow/50'}`}>{title}</p>
        <Tile icon={icon} className={accent ? 'bg-white/20 text-white' : tone || 'bg-white/10 text-snow/70'} />
      </div>
      <p className={`mt-3 text-5xl font-bold tabular-nums tracking-[-0.04em] ${accent ? '' : tone ? tone.split(' ').find((c) => c.startsWith('text-')) : ''}`}>{value}</p>
      <p className={`mt-1 text-sm ${accent ? 'text-white/80' : 'text-snow/55'}`}>{line}</p>
      <div className="mt-4 min-h-11">{children}</div>
      <button type="button" onClick={onAction} className={`mt-4 flex items-center gap-1.5 self-start text-sm font-semibold underline decoration-white/25 underline-offset-4 hover:decoration-current ${accent ? 'text-white' : 'text-snow'}`}>{action}<Icon name="arrow" className="h-4 w-4" /></button>
    </section>
  )
}

// The five numbers that say what needs you today. They read the same tasks as the boards.
export function StatCards({ tasks, user, navigate }) {
  const t = todayStr()
  const c = useMemo(() => {
    const live = (tasks || []).filter((x) => !x.archived_at)
    const mine = live.filter((x) => isAssigned(x, user.id))
    const open = mine.filter((x) => x.status !== 'done')
    const dueToday = mine.filter((x) => x.due_date === t)
    const days = Array.from({ length: 7 }, (_, i) => addDays(t, i + 1))
    const late = open.filter((x) => x.due_date && x.due_date < t)
    const age = (x) => Math.round((Date.parse(t) - Date.parse(x.due_date)) / 864e5)
    const started = open.filter((x) => x.status === 'in_progress').length
    const blocked = open.filter((x) => x.status === 'blocked').length
    return {
      todayOpen: dueToday.filter((x) => x.status !== 'done').length, todayDone: dueToday.filter((x) => x.status === 'done').length,
      week: days.map((d) => open.filter((x) => x.due_date === d).length),
      overdue: late.length, lateBuckets: [1, 3, 7, 14, 9999].map((max, i, a) => late.filter((x) => age(x) <= max && age(x) > (a[i - 1] || 0)).length),
      started, blocked,
      waiting: live.filter((x) => x.status !== 'done' && x.created_by_email === user.email && assigneeIds(x).length && !assigneeIds(x).includes(user.id)).length,
    }
  }, [tasks, user.id, user.email, t])
  const total = c.todayOpen + c.todayDone
  const pct = total ? Math.round((c.todayDone / total) * 100) : 0
  const weekTotal = c.week.reduce((a, b) => a + b, 0)

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <Stat accent title="Due today" icon="calendar" value={c.todayOpen} line={c.todayOpen ? 'On your plate today' : total ? 'All done for today' : 'Nothing due today'} action="View today" onAction={() => go('today')}>
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 36 36" className="h-11 w-11 -rotate-90" aria-hidden="true"><circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,.3)" strokeWidth="4" /><circle cx="18" cy="18" r="15" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 94.2} 94.2`} /></svg>
          <p className="text-sm"><strong className="text-base">{pct}%</strong><span className="block text-xs text-white/75">{c.todayDone} of {total} done</span></p>
        </div>
      </Stat>
      <Stat title="This week" icon="calendar" value={weekTotal} line="Due in the next 7 days" action="View week" onAction={() => go('upcoming')}><Bars values={c.week} color="bg-sky" label={`Tasks due each of the next 7 days: ${c.week.join(', ')}`} /></Stat>
      <Stat title="Overdue" icon="alert" value={c.overdue} line="Past their due date" tone="bg-pink/15 text-pink" action="Clear overdue" onAction={() => go('overdue')}><Bars values={c.lateBuckets} color="bg-pink" label="Overdue tasks by how late they are" /></Stat>
      <Stat title="In progress" icon="check" value={c.started + c.blocked} line="Started or blocked" tone="bg-violet/20 text-violet" action="Finish them" onAction={() => navigate('#/projects')}>
        <div className="h-2.5 overflow-hidden rounded-full bg-white/10"><div className="flex h-full"><span className="bg-violet" style={{ width: `${(c.started / Math.max(1, c.started + c.blocked)) * 100}%` }} /><span className="bg-amber-400" style={{ width: `${(c.blocked / Math.max(1, c.started + c.blocked)) * 100}%` }} /></div></div>
        <p className="mt-2 flex gap-4 text-xs text-snow/55"><span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-violet" />Started {c.started}</span><span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-400" />Blocked {c.blocked}</span></p>
      </Stat>
      <Stat title="Waiting" icon="hourglass" value={c.waiting} line="You gave to someone else" tone="bg-white/10 text-snow/80" action="Chase up" onAction={() => navigate('#/projects')}><Bars values={[0, 0, 0, 0, c.waiting]} color="bg-snow/50" label={`${c.waiting} tasks waiting on others`} /></Stat>
    </div>
  )
}

// Time logged on one day, by category, with the week's total underneath.
export function MyDay({ m, navigate }) {
  const { colorOf } = useCategories()
  const [back, setBack] = useState(0)
  const day = addDays(todayStr(), -back)
  const entry = m?.all?.get(day)
  const rows = entry ? Object.entries(entry.byCat).sort((a, b) => b[1] - a[1]) : []
  const total = entry?.total || 0
  const top = rows[0]?.[1] || 1
  const label = back === 0 ? 'Today' : back === 1 ? 'Yesterday' : new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <section className={`${card} flex h-full min-w-0 flex-col p-5 md:p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><Tile icon="clock" className="bg-pink/15 text-pink" /><div><h2 className="text-lg font-bold tracking-[-0.03em]">My day</h2><p className="text-xs text-snow/50">Time you logged or tracked</p></div></div>
        <div className="flex items-center gap-1 rounded-full border border-white/10 p-1 text-sm">
          <button onClick={() => setBack((b) => Math.min(13, b + 1))} aria-label="Earlier day" className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10">←</button>
          <span className="min-w-24 text-center font-semibold" aria-live="polite">{label}</span>
          <button onClick={() => setBack((b) => Math.max(0, b - 1))} disabled={back === 0} aria-label="Later day" className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10 disabled:opacity-30">→</button>
        </div>
      </div>
      <div className="mt-5 grid flex-1 gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-snow/45">{back === 0 ? 'Tracked today' : 'Tracked'}</p>
          <p className="mt-2 text-5xl font-bold tabular-nums tracking-[-0.04em]">{m ? (total ? fmtMin(total) : '0m') : '...'}</p>
          <p className="mt-1 text-sm text-snow/50">{rows.length ? `across ${rows.length} ${rows.length === 1 ? 'category' : 'categories'}` : 'Nothing logged yet'}</p>
          <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-white/10" role="img" aria-label="Share of time by category">
            {rows.map(([name, mins]) => <span key={name} className={colorOf(name)} style={{ width: `${(mins / total) * 100}%` }} title={`${name}: ${fmtMin(mins)}`} />)}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-snow/45">By category</p>
          {rows.length ? (
            <ul className="mt-2 grid gap-2.5">
              {rows.slice(0, 6).map(([name, mins]) => (
                <li key={name} className="grid grid-cols-[minmax(0,9rem)_1fr_3.5rem] items-center gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2"><span className={`h-2.5 w-2.5 shrink-0 rounded-full ${colorOf(name)}`} /><span className="truncate">{name}</span></span>
                  <span className="h-2 overflow-hidden rounded-full bg-white/10"><span className={`block h-full rounded-full ${colorOf(name)}`} style={{ width: `${(mins / top) * 100}%` }} /></span>
                  <span className="text-right tabular-nums text-snow/60">{fmtMin(mins)}</span>
                </li>
              ))}
              {rows.length > 6 && <li className="text-xs text-snow/45">{rows.length - 6} more categories</li>}
            </ul>
          ) : <p className="mt-3 text-sm text-snow/50">Start a timer on a task, or log time by hand.</p>}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-sm">
        <p className="text-snow/60">Logged this week <strong className="ml-1 text-base text-snow">{m ? fmtMin(m.weekTotal) : '...'}</strong></p>
        <div className="flex gap-2">
          <button onClick={() => window.dispatchEvent(new CustomEvent('dl:log-time'))} className="pill-white rounded-full px-4 py-2 text-sm font-semibold">+ Log time</button>
          <button onClick={() => navigate('#/insights')} className={`${btnGhost} !px-4 !py-2 text-sm`}>Open timesheet</button>
        </div>
      </div>
    </section>
  )
}

const clock = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const dayStart = (d) => new Date(`${d}T00:00:00`)

// Meetings for the day. Typed in for now; a Google Calendar connection can fill the same list later.
async function calendarApi(body) {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/calendar', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token || ''}` }, body: JSON.stringify(body) })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(out.error || 'Could not reach Google Calendar. This only works on the deployed site.'), { status: res.status, ...out })
  return out
}

/* Lets a person link their Google Calendar. They share it with the site's Google account, then press Connect. */
function CalendarConnect({ onSynced }) {
  const [info, setInfo] = useState(null)
  const [open, setOpen] = useState(false)
  const [calendar, setCalendar] = useState('')
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [offline, setOffline] = useState('')

  useEffect(() => {
    let live = true
    calendarApi({ action: 'status' }).then((r) => { if (live) { setInfo(r); setCalendar(r.calendar || r.yourEmail || '') } }).catch((e) => { if (live) setOffline(e.message) })
    return () => { live = false }
  }, [])

  async function run(label, body, done) {
    setBusy(label); setError(''); setNote('')
    try { const r = await calendarApi(body); setNote(done(r)); setInfo((i) => ({ ...i, ...r, calendar: body.action === 'unlink' ? null : (r.linked || i?.calendar) })); onSynced() } catch (e) { setError(e.message) }
    setBusy('')
  }
  const plural = (n) => `${n} meeting${n === 1 ? '' : 's'}`
  const linked = info?.calendar

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {linked ? (
        <>
          <button onClick={() => run('sync', { action: 'sync' }, (r) => `Synced ${plural(r.events)}.`)} disabled={!!busy} className="text-xs font-semibold text-sky hover:underline disabled:opacity-50">{busy === 'sync' ? 'Syncing...' : 'Sync Google Calendar'}</button>
          <button onClick={() => setOpen((v) => !v)} className="text-xs text-snow/45 hover:text-snow">{linked}</button>
        </>
      ) : <button onClick={() => setOpen((v) => !v)} className="text-xs font-semibold text-sky hover:underline">Connect Google Calendar</button>}
      {note && <span role="status" className="text-xs text-emerald-300">{note}</span>}
      {error && <span role="alert" className="basis-full text-xs text-amber-300">{error}</span>}
      {open && (
        <div className="basis-full rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-xs text-snow/70">
          {info?.serviceEmail ? (
            <ol className="grid list-decimal gap-1 pl-4">
              <li>In Google Calendar, open <b>Settings</b> for your calendar, then <b>Share with specific people</b>.</li>
              <li>Add <button onClick={() => navigator.clipboard?.writeText(info.serviceEmail)} title="Copy" className="break-all rounded bg-white/10 px-1.5 py-0.5 font-mono text-snow">{info.serviceEmail}</button> with <b>See all event details</b>.</li>
              <li>Enter your calendar's email below and press Connect.</li>
            </ol>
          ) : <p>{offline || 'Google is not connected on this site yet (GOOGLE_SERVICE_ACCOUNT is missing).'}</p>}
          <form onSubmit={(e) => { e.preventDefault(); run('link', { action: 'link', calendar }, (r) => `Connected. Synced ${plural(r.events)}.`) }} className="mt-2 flex flex-wrap gap-2">
            <input value={calendar} onChange={(e) => setCalendar(e.target.value)} type="email" required placeholder="you@gmail.com" aria-label="Google Calendar email" className="min-w-0 flex-1 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-1.5 outline-none focus:border-white/40" />
            <button disabled={!!busy || !info?.serviceEmail} className="pill-white rounded-full px-4 py-1.5 font-semibold disabled:opacity-50">{busy === 'link' ? 'Connecting...' : linked ? 'Change' : 'Connect'}</button>
            {linked && <button type="button" disabled={!!busy} onClick={() => window.confirm('Disconnect Google Calendar and remove its meetings from here?') && run('unlink', { action: 'unlink' }, () => 'Disconnected.')} className="rounded-full border border-white/15 px-4 py-1.5 hover:bg-white/10">Disconnect</button>}
          </form>
        </div>
      )}
    </div>
  )
}

export function TodaysMeetings() {
  const [back, setBack] = useState(0) // days from today (negative = earlier)
  const [events, setEvents] = useState(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [tick, setTick] = useState(0)
  const day = addDays(todayStr(), back)

  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(id) }, [])
  useEffect(() => {
    let live = true
    supabase.from('calendar_events').select('*').gte('starts_at', dayStart(day).toISOString()).lt('starts_at', dayStart(addDays(day, 1)).toISOString()).order('starts_at').then(({ data, error }) => {
      if (!live) return
      if (error) { setError(/schema cache|does not exist|PGRST205|permission denied/i.test(error.message) ? 'Meetings are not set up yet. Run supabase/add-calendar.sql in the Supabase SQL Editor.' : error.message); setEvents([]) } else { setError(''); setEvents(data) }
    })
    return () => { live = false }
  }, [day, tick])

  async function add(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const start = new Date(`${f.get('date')}T${f.get('start')}`)
    const end = f.get('end') ? new Date(`${f.get('date')}T${f.get('end')}`) : null
    if (end && end <= start) { setError('The meeting must end after it starts.'); return }
    const link = String(f.get('link') || '').trim()
    if (link && !/^https:\/\//i.test(link)) { setError('The meeting link should start with https://'); return }
    const { error } = await supabase.from('calendar_events').insert({ title: String(f.get('title')).trim(), starts_at: start.toISOString(), ends_at: end?.toISOString() || null, attendees: String(f.get('attendees') || '').trim() || null, link: link || null })
    if (error) { setError(error.message); return }
    setError(''); setAdding(false); setTick((n) => n + 1)
  }
  async function remove(ev) {
    if (!window.confirm(`Remove "${ev.title}"?`)) return
    const { error } = await supabase.from('calendar_events').delete().eq('id', ev.id)
    if (error) setError(error.message); else setEvents((list) => list.filter((x) => x.id !== ev.id))
  }

  const next = back === 0 ? events?.find((e) => new Date(e.ends_at || new Date(e.starts_at).getTime() + 36e5) > now) : null
  const heading = back === 0 ? 'Today' : back === 1 ? 'Tomorrow' : back === -1 ? 'Yesterday' : dayStart(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  const input = 'w-full rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-sm outline-none focus:border-white/40'

  return (
    <section className={`${card} flex h-full min-w-0 flex-col p-5 md:p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Tile icon="calendar" className="bg-sky/15 text-sky" />
          <div><h2 className="flex items-center gap-2 text-lg font-bold tracking-[-0.03em]">{back === 0 ? 'Today’s meetings' : `${heading}’s meetings`}{events?.length > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-snow px-1.5 text-xs font-bold text-ink">{events.length}</span>}</h2><p className="text-xs text-snow/50">{dayStart(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · from your calendar</p></div>
        </div>
        <div className="flex items-center gap-1 rounded-full border border-white/10 p-1 text-sm">
          <button onClick={() => setBack((b) => b - 1)} aria-label="Earlier day" className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10">←</button>
          <button onClick={() => setBack(0)} className="px-2 text-xs font-semibold text-snow/70 hover:text-snow">Today</button>
          <button onClick={() => setBack((b) => b + 1)} aria-label="Later day" className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10">→</button>
        </div>
      </div>
      <ErrorNote error={error} />

      <div className="mt-4 min-h-0 flex-1">
        {events === null ? <p className="text-sm text-snow/50">Loading...</p> : !events.length ? (
          <p className="rounded-2xl border border-dashed border-white/12 p-6 text-center text-sm text-snow/55">No meetings {back === 0 ? 'today' : 'on this day'}.</p>
        ) : (
          <ul className="grid gap-2">
            {events.map((e) => {
              const isNext = next?.id === e.id
              return (
                <li key={e.id} className={`flex items-center gap-3 rounded-2xl border px-3 py-3 ${isNext ? 'border-sky/50 bg-sky/10' : 'border-white/10 bg-white/[0.03]'}`}>
                  <span className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums ${isNext ? 'bg-sky text-white' : 'bg-pink/15 text-pink'}`}>{e.all_day ? 'All day' : clock(e.starts_at)}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{e.title}{isNext && <span className="ml-2 text-xs font-normal text-sky">Next</span>}</span><span className="block truncate text-xs text-snow/50">{[!e.all_day && e.ends_at && `until ${clock(e.ends_at)}`, e.attendees && `with ${e.attendees}`, e.source === 'google' && 'Google Calendar'].filter(Boolean).join(' · ')}</span></span>
                  {e.link && <a href={e.link} target="_blank" rel="noreferrer noopener" className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-white/10">Join</a>}
                  {e.source === 'manual' && <button onClick={() => remove(e)} aria-label={`Remove ${e.title}`} className="shrink-0 p-1 text-snow/30 hover:text-pink"><Icon name="x" className="h-4 w-4" /></button>}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {adding ? (
        <form onSubmit={add} className="mt-4 grid gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <input name="title" required maxLength={200} placeholder="Meeting title" aria-label="Meeting title" className={input} autoFocus />
          <div className="grid grid-cols-3 gap-2">
            <input name="date" type="date" required defaultValue={day} aria-label="Date" className={input} />
            <input name="start" type="time" required defaultValue="09:00" aria-label="Starts" className={input} />
            <input name="end" type="time" aria-label="Ends (optional)" className={input} />
          </div>
          <input name="attendees" maxLength={300} placeholder="With (optional)" aria-label="Attendees" className={input} />
          <input name="link" type="url" maxLength={500} placeholder="Meeting link, https://... (optional)" aria-label="Meeting link" className={input} />
          <div className="flex gap-2"><button className="pill-white rounded-full px-4 py-2 text-sm font-semibold">Add meeting</button><button type="button" onClick={() => setAdding(false)} className={`${btnGhost} !px-4 !py-2 text-sm`}>Cancel</button></div>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
          <button onClick={() => setAdding(true)} className={`${btnGhost} !px-4 !py-2 text-sm`}><Icon name="plus" className="h-4 w-4" />Add meeting</button>
          <CalendarConnect onSynced={() => setTick((n) => n + 1)} />
        </div>
      )}
    </section>
  )
}
