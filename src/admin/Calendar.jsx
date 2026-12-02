import { useState } from 'react'
import { AssigneeStack } from './assignees'
import { card, btnGhost, statusDot, todayStr, fmtDate, isOverdue, Icon } from './ui'

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const PER_DAY = 3

// The whole weeks (Monday first) that cover a month.
export function monthDays(year, month) {
  const first = new Date(year, month, 1)
  const start = 1 - ((first.getDay() + 6) % 7)
  const last = new Date(year, month + 1, 0)
  const end = last.getDate() + (6 - ((last.getDay() + 6) % 7))
  return Array.from({ length: end - start + 1 }, (_, i) => iso(new Date(year, month, start + i)))
}

function Chip({ task, people, onOpen, draggable }) {
  return (
    <button type="button" draggable={draggable} onDragStart={(e) => { e.dataTransfer.setData('text/task', task.id); e.dataTransfer.effectAllowed = 'move' }}
      onClick={() => onOpen(task)} title={task.title}
      className={`flex w-full min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-xs hover:bg-white/10 ${isOverdue(task) ? 'border-pink/50 bg-pink/10' : 'border-white/10 bg-white/[0.05]'} ${draggable ? 'cursor-grab active:cursor-grabbing' : ''}`}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${statusDot[task.status]}`} />
      <span className={`min-w-0 flex-1 truncate font-semibold ${task.status === 'done' ? 'text-snow/45 line-through' : ''}`}>{task.title}</span>
      {people.length > 0 && <AssigneeStack people={people.slice(0, 2)} size="h-5 w-5" />}
    </button>
  )
}

export default function Calendar({ tasks, whoOf, onOpen, onAdd, onReschedule }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [over, setOver] = useState(null)
  const [expanded, setExpanded] = useState(null)
  const today = todayStr()
  const days = monthDays(month.getFullYear(), month.getMonth())
  const prefix = iso(month).slice(0, 7)
  const byDay = {}
  for (const t of tasks) if (t.due_date) (byDay[t.due_date] ||= []).push(t)
  const undated = tasks.filter((t) => !t.due_date)
  const inMonth = days.filter((d) => d.startsWith(prefix) && byDay[d])
  const step = (n) => { setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1)); setExpanded(null) }

  const drop = (day) => ({
    onDragOver: (e) => { if (e.dataTransfer.types.includes('text/task')) { e.preventDefault(); setOver(day) } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null) },
    onDrop: (e) => {
      e.preventDefault(); setOver(null)
      const task = tasks.find((t) => t.id === e.dataTransfer.getData('text/task'))
      if (task && (task.due_date || null) !== day) onReschedule(task, day)
    },
  })
  const chip = (t, draggable = true) => <Chip key={t.id} task={t} people={whoOf(t)} onOpen={onOpen} draggable={draggable} />

  return (
    <div className="grid gap-4">
      <div className={`${card} p-3 md:p-4`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold tracking-[-0.02em]" aria-live="polite">{month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h3>
          <div className="flex gap-2">
            <button onClick={() => step(-1)} aria-label="Previous month" className={`${btnGhost} px-4 py-2`}>←</button>
            <button onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)) }} className={`${btnGhost} px-4 py-2 text-sm`}>Today</button>
            <button onClick={() => step(1)} aria-label="Next month" className={`${btnGhost} px-4 py-2`}>→</button>
          </div>
        </div>

        {/* Month grid on wider screens */}
        <div className="hidden md:block">
          <div className="grid grid-cols-7 text-xs font-semibold uppercase tracking-[0.12em] text-snow/40">
            {WEEKDAYS.map((d) => <div key={d} className="px-2 pb-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 border-l border-t border-white/10">
            {days.map((day) => {
              const list = byDay[day] || []
              const visible = expanded === day ? list : list.slice(0, PER_DAY)
              return (
                <div key={day} data-day={day} {...drop(day)}
                  className={`group min-h-28 min-w-0 border-b border-r border-white/10 p-1.5 ${over === day ? 'bg-pink/15' : day.startsWith(prefix) ? '' : 'bg-black/25'}`}>
                  <div className="mb-1 flex items-center justify-between">
                    <span className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-semibold ${day === today ? 'bg-snow text-ink' : day.startsWith(prefix) ? 'text-snow/70' : 'text-snow/30'}`}>{Number(day.slice(8))}</span>
                    <button onClick={() => onAdd(day)} aria-label={`Add task due ${fmtDate(day)}`} className="rounded p-1 text-snow/40 hover:bg-white/10 hover:text-snow focus:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"><Icon name="plus" className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="grid grid-cols-1 gap-1">
                    {visible.map((t) => chip(t))}
                    {list.length > PER_DAY && <button onClick={() => setExpanded(expanded === day ? null : day)} className="px-1 text-left text-xs text-snow/50 hover:text-snow">{expanded === day ? 'Show less' : `+${list.length - PER_DAY} more`}</button>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* A simple agenda on phones */}
        <ul className="grid gap-4 md:hidden">
          {!inMonth.length && <li className="text-sm text-snow/55">Nothing is due this month.</li>}
          {inMonth.map((day) => (
            <li key={day}>
              <p className={`mb-1.5 text-sm font-semibold ${day === today ? 'text-pink' : 'text-snow/70'}`}>{new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</p>
              <div className="grid grid-cols-1 gap-1.5">{byDay[day].map((t) => chip(t, false))}</div>
            </li>
          ))}
        </ul>
      </div>

      <div {...drop(null)} className={`${card} p-4`}>
        <p className="mb-2 text-sm font-semibold text-snow/70">No due date <span className="text-snow/40">{undated.length}</span></p>
        {undated.length
          ? <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-4">{undated.map((t) => chip(t))}</div>
          : <p className="text-sm text-snow/45">Every task has a date.</p>}
      </div>
    </div>
  )
}
