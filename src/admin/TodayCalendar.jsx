import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { monthDays } from './Calendar'
import { NewTaskModal } from './Projects'
import TaskDetail from './TaskDetail'
import { useTeam } from './data'
import { isAssigned, peopleOf, AssigneeStack } from './assignees'
import { card, btnGhost, ErrorNote, Icon, STATUSES, todayStr, fmtDate } from './ui'

const STATES = {
  upcoming: ['Upcoming', 'bg-sky', 'border-sky/40 bg-sky/10'],
  ongoing: ['Ongoing', 'bg-violet', 'border-violet/50 bg-violet/10'],
  overdue: ['Overdue', 'bg-pink', 'border-pink/50 bg-pink/10'],
  completed: ['Completed', 'bg-emerald-400', 'border-emerald-400/40 bg-emerald-400/10'],
}
const statusName = Object.fromEntries(STATUSES.map(([k, l]) => [k, l]))

export function stateOf(t, today) {
  if (t.status === 'done') return 'completed'
  if (t.due_date < today) return 'overdue'
  return t.status === 'in_progress' || t.status === 'blocked' ? 'ongoing' : 'upcoming'
}

// Every task with a due date, on the dashboard. Reads the same tasks as the project boards.
export default function TodayCalendar({ tasks, user, isSuper, onChanged }) {
  const today = todayStr()
  const [month, setMonth] = useState(() => new Date(`${today.slice(0, 7)}-01T00:00:00`))
  const [day, setDay] = useState(today)
  const [only, setOnly] = useState(null) // a state to list, instead of one day
  const [mine, setMine] = useState(true)
  const [openTask, setOpenTask] = useState(null)
  const [adding, setAdding] = useState(false)
  const [projects, setProjects] = useState([])
  const [error, setError] = useState('')
  const { team } = useTeam()

  // The cards on the dashboard point here: "today", "upcoming" or "overdue".
  useEffect(() => {
    const show = (e) => {
      setMine(true)
      if (e.detail === 'today') { setOnly(null); setDay(todayStr()); setMonth(new Date(`${todayStr().slice(0, 7)}-01T00:00:00`)) } else setOnly(e.detail === 'upcoming' ? 'upcoming' : 'overdue')
    }
    window.addEventListener('dl:calendar', show)
    return () => window.removeEventListener('dl:calendar', show)
  }, [])

  const dated = (tasks || []).filter((t) => t.due_date && !t.archived_at && (!mine || isAssigned(t, user.id)))
  const byDay = {}
  const counts = { upcoming: 0, ongoing: 0, overdue: 0, completed: 0 }
  for (const t of dated) {
    ;(byDay[t.due_date] ||= []).push(t)
    counts[stateOf(t, today)]++
  }
  const prefix = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`
  let list = only ? dated.filter((t) => stateOf(t, today) === only) : byDay[day] || []
  list = [...list].sort((a, b) => (only === 'completed' ? b.due_date.localeCompare(a.due_date) : a.due_date.localeCompare(b.due_date)))
  const step = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))
  const pick = (d) => { setDay(d); setOnly(null); if (!d.startsWith(prefix)) setMonth(new Date(`${d.slice(0, 7)}-01T00:00:00`)) }

  // The task windows need the project list; the dashboard only fetches it when one is opened.
  async function withProjects(then) {
    const { data, error } = await supabase.from('projects').select('id,name').order('name')
    if (error) { setError(error.message); return }
    setProjects(data); setError(''); then()
  }
  const open = (t) => withProjects(() => { const { projects: _, ...row } = t; setOpenTask(row) })
  const closeTask = () => { setOpenTask(null); onChanged() }

  return (
    <section id="task-calendar" className={`${card} flex h-full min-w-0 scroll-mt-24 flex-col p-4 md:p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold tracking-[-0.03em]">Task calendar</h2>
        <div className="glass flex rounded-full p-1 text-sm font-semibold" role="group" aria-label="Whose tasks">
          {[[true, 'Mine'], [false, 'Everyone']].map(([v, l]) => <button key={l} onClick={() => setMine(v)} aria-pressed={mine === v} className={`rounded-full px-4 py-1.5 ${mine === v ? 'bg-snow text-ink' : 'text-snow/65'}`}>{l}</button>)}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Object.entries(STATES).map(([key, [name, dot, on]]) => (
          <button key={key} onClick={() => setOnly(only === key ? null : key)} aria-pressed={only === key} className={`rounded-2xl border px-3 py-2 text-left ${only === key ? on : 'border-white/10 hover:bg-white/5'}`}>
            <span className="flex items-center gap-2 text-xs text-snow/55"><span className={`h-2 w-2 rounded-full ${dot}`} />{name}</span>
            <span className="text-2xl font-bold tabular-nums">{counts[key]}</span>
          </button>
        ))}
      </div>
      <ErrorNote error={error} />

      <div className="mt-4 grid gap-5 lg:grid-cols-2 xl:min-h-0 xl:flex-1 xl:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="min-w-0 truncate font-semibold" aria-live="polite">{month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h3>
            <div className="flex shrink-0 gap-1 whitespace-nowrap">
              <button onClick={() => step(-1)} aria-label="Previous month" className={`${btnGhost} !px-3 !py-1.5 text-sm`}>←</button>
              <button onClick={() => pick(today)} className={`${btnGhost} !px-3 !py-1.5 text-sm`}>Today</button>
              <button onClick={() => step(1)} aria-label="Next month" className={`${btnGhost} !px-3 !py-1.5 text-sm`}>→</button>
            </div>
          </div>
          <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase text-snow/35">{['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d} className="py-1">{d}</span>)}</div>
          <div className="grid grid-cols-7 gap-1 xl:min-h-0 xl:flex-1 xl:auto-rows-fr">
            {monthDays(month.getFullYear(), month.getMonth()).map((d) => {
              const items = byDay[d] || []
              const states = [...new Set(items.map((t) => stateOf(t, today)))]
              const selected = !only && d === day
              return (
                <button key={d} data-date={d} onClick={() => pick(d)} aria-pressed={selected} aria-label={`${fmtDate(d)}, ${items.length} task${items.length === 1 ? '' : 's'}`}
                  className={`flex aspect-square min-w-0 flex-col items-center justify-center rounded-xl border text-sm sm:aspect-[5/4] xl:aspect-auto ${selected ? 'border-transparent bg-snow text-ink' : d === today ? 'border-white/50' : 'border-transparent hover:bg-white/10'} ${d.startsWith(prefix) || selected ? '' : 'text-snow/25'}`}>
                  <span className="font-semibold">{Number(d.slice(8))}</span>
                  <span className="mt-0.5 flex h-2 items-center gap-0.5">
                    {states.map((s) => <span key={s} className={`h-1.5 w-1.5 rounded-full ${STATES[s][1]}`} />)}
                    {items.length > 1 && <span className={`ml-0.5 text-[10px] leading-none ${selected ? 'text-ink/60' : 'text-snow/50'}`}>{items.length}</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
            <h3 className="font-semibold">{only ? `${STATES[only][0]} tasks` : day === today ? 'Today' : new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} <span className="text-snow/40">{list.length}</span></h3>
            {!only && <button onClick={() => withProjects(() => setAdding(true))} className={`${btnGhost} px-3 py-1.5 text-sm`}><Icon name="plus" className="h-3.5 w-3.5" />Add</button>}
          </div>
          {!tasks ? <p className="text-sm text-snow/55">Loading...</p> : !list.length ? <p className="rounded-2xl border border-dashed border-white/12 p-5 text-center text-sm text-snow/50">{only ? `No ${STATES[only][0].toLowerCase()} tasks.` : 'Nothing is due on this day.'}</p> : (
            <ul className="grid max-h-96 content-start gap-2 overflow-y-auto xl:max-h-none xl:min-h-0 xl:flex-1">
              {list.map((t) => {
                const s = stateOf(t, today)
                return (
                  <li key={t.id}>
                    <button onClick={() => open(t)} className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left hover:brightness-125 ${STATES[s][2]}`}>
                      <span className={`h-8 w-1 shrink-0 rounded-full ${STATES[s][1]}`} />
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-sm font-semibold ${s === 'completed' ? 'text-snow/55 line-through' : ''}`}>{t.title}</span>
                        <span className="block truncate text-xs text-snow/50">{STATES[s][0]}{t.status === 'blocked' ? ' · Blocked' : s === 'overdue' ? ` · ${statusName[t.status]}` : ''}{only ? ` · ${fmtDate(t.due_date)}` : ''} · {t.projects?.name || 'Quick task'}</span>
                      </span>
                      <AssigneeStack people={peopleOf(t, team)} size="h-6 w-6" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      {openTask && <TaskDetail task={openTask} projects={projects} team={team} me={user} isSuper={isSuper} onClose={closeTask} onChange={() => {}} onDeleted={closeTask} />}
      {adding && <NewTaskModal defaults={{ due_date: day }} projects={projects} team={team} me={user} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged() }} />}
    </section>
  )
}
