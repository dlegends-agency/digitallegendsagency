import { Component, createContext, useContext } from 'react'
import { createLibrary, defineComponent, Renderer } from '@openuidev/react-lang'
import { donnaLibrary } from './schema'
import { card } from '../ui'

const AskContext = createContext(null)
const TONE = { neutral: ['text-snow', 'bg-snow/60', 'border-white/12 bg-white/[0.04]'], good: ['text-emerald-300', 'bg-emerald-400', 'border-emerald-400/40 bg-emerald-400/10'], warn: ['text-amber-300', 'bg-amber-400', 'border-amber-400/40 bg-amber-400/10'], bad: ['text-pink', 'bg-pink', 'border-pink/50 bg-pink/10'], info: ['text-sky', 'bg-sky', 'border-sky/40 bg-sky/10'] }
const toneOf = (t) => TONE[t] || TONE.neutral
const STATUS = { open: ['Open', 'neutral'], in_progress: ['In progress', 'info'], blocked: ['Blocked', 'warn'], done: ['Done', 'good'], overdue: ['Overdue', 'bad'] }
const list = (v) => (Array.isArray(v) ? v : [])
const title = (t) => t && <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.12em] text-snow/55">{t}</h3>
// Items such as stats and tasks arrive as parsed elements; their values are in .props.
const items = (v) => list(v).map((x) => x?.props).filter(Boolean)

const draw = {
  Report: ({ props, renderNode }) => <div className="grid min-w-0 gap-3"><h2 className="text-xl font-bold tracking-[-0.03em]">{props.title}</h2>{renderNode(props.children)}</div>,
  Columns: ({ props, renderNode }) => <div className="grid min-w-0 items-start gap-3 md:grid-cols-2 [&>*]:min-w-0">{renderNode(props.children)}</div>,
  Text: ({ props }) => <p className="whitespace-pre-line leading-relaxed text-snow/80">{props.text}</p>,
  Stats: ({ props }) => (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {items(props.items).map((s, i) => (
        <div key={i} className={`min-w-0 rounded-2xl border p-3 ${toneOf(s.tone)[2]}`}>
          <p className="truncate text-xs text-snow/55">{s.label}</p>
          <p className={`break-words text-2xl font-bold tabular-nums ${toneOf(s.tone)[0]}`}>{s.value}</p>
          {s.note && <p className="text-xs text-snow/45">{s.note}</p>}
        </div>
      ))}
    </div>
  ),
  Progress: ({ props }) => {
    const percent = Math.max(0, Math.min(100, Number(props.percent) || 0))
    return (
      <div className={`${card} p-4`}>
        <div className="flex justify-between gap-3 text-sm font-semibold"><span>{props.label}</span><span className="tabular-nums">{Math.round(percent)}%</span></div>
        <div role="progressbar" aria-label={props.label} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-sky via-violet to-pink" style={{ width: `${percent}%` }} /></div>
        {props.note && <p className="mt-2 text-xs text-snow/50">{props.note}</p>}
      </div>
    )
  },
  BarChart: ({ props }) => {
    const bars = items(props.bars).slice(0, 20)
    const top = Math.max(1, ...bars.map((b) => Math.abs(Number(b.value) || 0)))
    return (
      <div className={`${card} p-4`}>
        {title(props.title)}
        <ul className="grid gap-2">
          {bars.map((b, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm">
              <span className="truncate text-snow/70" title={b.label}>{b.label}</span>
              <span className="h-3 overflow-hidden rounded-full bg-white/[0.07]"><span className={`block h-full rounded-full ${b.tone ? toneOf(b.tone)[1] : 'bg-sky'}`} style={{ width: `${(Math.abs(Number(b.value) || 0) / top) * 100}%` }} /></span>
              <span className="font-semibold tabular-nums">{b.value}</span>
            </li>
          ))}
        </ul>
      </div>
    )
  },
  Table: ({ props }) => (
    <div className={`${card} min-w-0 p-4`}>
      {title(props.title)}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr>{list(props.columns).map((c, i) => <th key={i} className="border-b border-white/15 px-3 py-2 font-semibold text-snow/60">{String(c)}</th>)}</tr></thead>
          <tbody>{list(props.rows).slice(0, 100).map((r, i) => <tr key={i}>{list(r).map((v, j) => <td key={j} className="border-b border-white/10 px-3 py-2 align-top">{String(v ?? '')}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  ),
  TaskList: function TaskList({ props }) {
    const ask = useContext(AskContext)
    return (
      <div className={`${card} p-4`}>
        {title(props.title)}
        <ul className="grid gap-2">
          {items(props.tasks).slice(0, 40).map((t, i) => {
            const [name, tone] = STATUS[t.status] || STATUS.open
            return (
              <li key={i}>
                <button type="button" onClick={() => ask?.(`Tell me more about the task "${t.title}".`)} className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left hover:brightness-125 ${toneOf(tone)[2]}`}>
                  <span className={`h-8 w-1 shrink-0 rounded-full ${toneOf(tone)[1]}`} />
                  <span className="min-w-0 flex-1"><span className={`block break-words text-sm font-semibold ${t.status === 'done' ? 'text-snow/55 line-through' : ''}`}>{t.title}</span><span className="block text-xs text-snow/50">{[name, t.who, t.due && `Due ${t.due}`, t.project].filter(Boolean).join(' · ')}</span></span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    )
  },
  Timeline: ({ props }) => (
    <div className={`${card} p-4`}>
      {title(props.title)}
      <ol className="ml-1.5 border-l border-white/15">
        {items(props.events).slice(0, 40).map((e, i) => (
          <li key={i} className="relative pb-4 pl-5 last:pb-0">
            <span className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ${toneOf(e.tone || 'info')[1]}`} />
            <p className="text-xs text-snow/45">{e.date}</p>
            <p className="text-sm font-semibold">{e.title}</p>
            {e.detail && <p className="text-sm text-snow/60">{e.detail}</p>}
          </li>
        ))}
      </ol>
    </div>
  ),
  Notice: ({ props }) => <div className={`rounded-2xl border p-4 ${toneOf(props.tone || 'warn')[2]}`}><p className={`font-semibold ${toneOf(props.tone || 'warn')[0]}`}>{props.title}</p><p className="mt-1 whitespace-pre-line text-sm text-snow/75">{props.text}</p></div>,
  Suggestions: function Suggestions({ props }) {
    const ask = useContext(AskContext)
    return <div className="flex flex-wrap gap-2">{list(props.questions).slice(0, 4).map((q, i) => <button key={i} type="button" onClick={() => ask?.(String(q))} className="rounded-full border border-white/15 px-4 py-2 text-left text-sm font-semibold hover:bg-white/10">{String(q)}</button>)}</div>
  },
}
// Pieces that are only drawn by their parent.
for (const name of ['Stat', 'Bar', 'Task', 'Event']) draw[name] = () => null

const library = donnaLibrary({ defineComponent, createLibrary }, draw)

// A view that cannot be drawn must never take the chat down with it.
class Safe extends Component {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  render() { return this.state.broken ? <p className="text-sm text-snow/50">This view could not be drawn.</p> : this.props.children }
}

export default function ViewBlock({ code, onAsk }) {
  return (
    <div className="mt-3 min-w-0">
      <Safe key={code}>
        <AskContext.Provider value={onAsk}>
          {/* No tool provider and no action handler: a view cannot fetch, change or open anything. */}
          <Renderer response={code} library={library} isStreaming={false} />
        </AskContext.Provider>
      </Safe>
    </div>
  )
}
