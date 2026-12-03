import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { card, btnGhost, ErrorNote, Icon } from './ui'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MODES = [
  ['plan', 'Plan', 'What should we plan?'],
  ['research', 'Research', 'What should I look up on the web?'],
  ['analyze', 'Analyze', 'What should I analyse?'],
  ['create', 'Create', 'What should I write or draft?'],
  ['automate', 'Automate', 'What should I do for you on a schedule?'],
]
export const when = (a) => `${a.frequency === 'daily' ? 'Every day' : a.frequency === 'weekdays' ? 'Monday to Friday' : `Every ${DAYS[a.weekday]}`} at 8:00 AM Philippine time${a.research ? ' · searches the web' : ''}`
const setup = (m) => (/schema cache|does not exist|permission denied|PGRST205/i.test(m || '') ? 'Automations are not set up yet. Run supabase/add-automations.sql in the Supabase SQL Editor.' : m)

// A list of suggestions, each acted on only when its button is pressed.
function Approvals({ items, done = [], onDone, action, doneLabel, save, children }) {
  const [status, setStatus] = useState(() => Object.fromEntries(done.map((i) => [i, 'done'])))
  async function run(i) {
    setStatus((s) => ({ ...s, [i]: 'saving' }))
    const error = await save(items[i])
    setStatus((s) => ({ ...s, [i]: error || 'done' }))
    if (!error) onDone(i)
  }
  return (
    <ul className="mt-3 grid gap-2">
      {items.map((item, i) => {
        const state = status[i]
        return (
          <li key={i} className="rounded-2xl border border-white/12 bg-white/[0.04] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">{children(item)}</div>
              <button onClick={() => run(i)} disabled={state === 'saving' || state === 'done'} className={btnGhost}>{state === 'done' ? doneLabel : state === 'saving' ? 'Saving...' : action}</button>
            </div>
            {state && state !== 'saving' && state !== 'done' && <ErrorNote error={state} />}
          </li>
        )
      })}
    </ul>
  )
}

export function DocProposals({ docs, me, done, onDone }) {
  async function save(d) {
    const { error } = await supabase.from('docs').insert({ title: d.title.slice(0, 200), blocks: [{ id: crypto.randomUUID(), type: 'text', text: d.content }], owner_id: me.id })
    return error?.message
  }
  return (
    <Approvals items={docs} done={done} onDone={onDone} save={save} action="Save to Docs" doneLabel="Saved to Docs">
      {(d) => (
        <>
          <p className="font-semibold">{d.title}</p>
          <details className="mt-1 text-sm text-snow/60"><summary className="cursor-pointer">Preview</summary><p className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap">{d.content}</p></details>
        </>
      )}
    </Approvals>
  )
}

export function AutomationProposals({ automations, done, onDone }) {
  async function save(a) {
    const { error } = await supabase.from('donna_automations').insert({ title: a.title, instruction: a.instruction, frequency: a.frequency, weekday: a.weekday, research: a.research })
    return error && setup(error.message)
  }
  return (
    <Approvals items={automations} done={done} onDone={onDone} save={save} action="Turn on" doneLabel="Turned on">
      {(a) => (
        <>
          <p className="font-semibold">{a.title}</p>
          <p className="mt-1 text-sm text-snow/60">{a.instruction}</p>
          <p className="mt-2 text-xs text-snow/45">{when(a)}</p>
        </>
      )}
    </Approvals>
  )
}

export function Sources({ sources }) {
  const safe = (sources || []).filter((s) => /^https?:\/\//i.test(s.url))
  if (!safe.length) return null
  return (
    <div className="mt-2 text-xs text-snow/50">
      <p className="font-semibold">Sources</p>
      <ul className="mt-1 grid gap-0.5">{safe.map((s) => <li key={s.url} className="truncate"><a href={s.url} target="_blank" rel="noreferrer noopener" className="underline decoration-white/20 underline-offset-2 hover:text-snow">{s.title}</a> <span className="text-snow/30">{new URL(s.url).hostname}</span></li>)}</ul>
    </div>
  )
}

export function AutomationList() {
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('donna_automations').select('*').order('created_at', { ascending: false })
    if (error) setError(setup(error.message))
    setList(data || [])
  }, [])
  useEffect(() => { load() }, [load])
  const change = async (query) => { const { error } = await query; if (error) setError(setup(error.message)); else load() }
  return (
    <div className={`${card} mb-6 p-4`}>
      <ErrorNote error={error} />
      {list && !list.length && !error && <p className="text-sm text-snow/55">No automations yet. Choose Automate and tell Donna what to do for you.</p>}
      <ul className="grid gap-2">
        {list?.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
            <div className="min-w-0 flex-1"><p className={`truncate text-sm font-semibold ${a.active ? '' : 'text-snow/45'}`}>{a.title}</p><p className="text-xs text-snow/45">{when(a)}{a.last_run ? ` · last ran ${a.last_run}` : ''}</p></div>
            <button onClick={() => change(supabase.from('donna_automations').update({ active: !a.active }).eq('id', a.id))} className="text-sm text-snow/70 hover:text-snow">{a.active ? 'Pause' : 'Resume'}</button>
            <button onClick={() => window.confirm(`Delete "${a.title}"?`) && change(supabase.from('donna_automations').delete().eq('id', a.id))} aria-label={`Delete ${a.title}`} className="text-snow/30 hover:text-pink"><Icon name="trash" className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
    </div>
  )
}
