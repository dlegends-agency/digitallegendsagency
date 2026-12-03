import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { syncAll } from './memorySync'
import { card, btnGhost, fmtDateTime } from './ui'

// What Donna's memory holds right now, and a button to pull in the latest meetings.
export default function MemoryStatus({ onSynced }) {
  const [counts, setCounts] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    const count = (q) => q.then(({ count, error }) => (error ? null : count))
    const head = (table) => supabase.from(table).select('*', { count: 'exact', head: true })
    const [projects, tasks, docs, meetings, notes, last] = await Promise.all([
      count(head('projects')), count(head('tasks')), count(head('docs').eq('is_private', false).is('archived_at', null)), count(head('meeting_notes')), count(head('brain_notes')),
      supabase.from('meeting_notes').select('synced_at').order('synced_at', { ascending: false }).limit(1),
    ])
    setCounts({ projects, tasks, docs, meetings, notes, synced: last.data?.[0]?.synced_at })
  }, [])
  useEffect(() => { load() }, [load])

  async function sync() {
    setBusy(true); setMessage('Looking in the meeting folders...')
    try {
      const r = await syncAll((p) => setMessage(`Added ${p.added} meetings, ${p.remaining} to go...`))
      setMessage(`${r.added ? `Added or updated ${r.added}.` : 'Nothing new.'} ${r.total} meetings found.${r.remaining ? ` ${r.remaining} could not be read yet.` : ''} ${r.note || ''}`)
      load(); onSynced?.()
    } catch (e) { setMessage(e.message) }
    setBusy(false)
  }

  const items = counts && [['Projects', counts.projects], ['Tasks', counts.tasks], ['Shared docs', counts.docs], ['Meetings', counts.meetings], ['Brain notes', counts.notes]]
  return (
    <div className={`${card} mb-4 p-4 md:p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold">Donna’s memory</p>
        <button onClick={sync} disabled={busy} className={`${btnGhost} !px-4 !py-2 text-sm`}>{busy ? 'Syncing...' : 'Sync meetings'}</button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {items?.map(([name, n]) => <p key={name} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-snow/55"><span className="block text-2xl font-bold tabular-nums text-snow">{n ?? '–'}</span>{name}</p>)}
      </div>
      <p role="status" className="mt-3 text-xs text-snow/45">
        {message || (counts && counts.meetings === null ? 'Run supabase/add-memory.sql in the Supabase SQL Editor to switch on meeting memory and search.' : counts?.synced ? `Meetings last synced ${fmtDateTime(counts.synced)}. Private docs are not included.` : 'No meetings synced yet. Private docs are not included.')}
      </p>
    </div>
  )
}
