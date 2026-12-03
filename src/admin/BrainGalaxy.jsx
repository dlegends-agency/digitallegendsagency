import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import Galaxy from './Galaxy'
import { buildGraph, TYPES } from './graph'
import { useTeam } from './data'
import { LINK } from './memory'
import { field, card, btnGhost, btnWhite, ErrorNote, STATUSES, fmtDate } from './ui'

const statusName = Object.fromEntries(STATUSES.map(([k, l]) => [k, l]))

// The memory as a galaxy, with filters and a panel about the star you click.
export default function BrainGalaxy({ notes, onOpenNote, onNewNote }) {
  const [work, setWork] = useState({ projects: [], tasks: [], docs: [], meetings: [] })
  const [includeWork, setIncludeWork] = useState(true)
  const [hidden, setHidden] = useState(() => new Set())
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState('')
  const { team } = useTeam()

  useEffect(() => {
    Promise.all([
      supabase.from('projects').select('id,name,description,due_date'),
      supabase.from('tasks').select('*').limit(1000),
      supabase.from('docs').select('id,title').eq('is_private', false).is('archived_at', null).limit(200),
      supabase.from('meeting_notes').select('drive_id,name,meeting_date,content').order('meeting_date', { ascending: false }).limit(40),
    ]).then(([p, t, d, m]) => {
      if (p.error || t.error) setError((p.error || t.error).message)
      // Docs and meetings may not be set up yet; the map works without them.
      setWork({ projects: p.data || [], tasks: t.data || [], docs: d.data || [], meetings: m.data || [] })
    })
  }, [])

  const full = useMemo(() => buildGraph({ notes, ...work, team }, includeWork), [notes, work, team, includeWork])
  const graph = useMemo(() => {
    const nodes = full.nodes.filter((n) => !hidden.has(n.type))
    const keep = new Set(nodes.map((n) => n.id))
    return { nodes, links: full.links.filter(([a, b]) => keep.has(a) && keep.has(b)) }
  }, [full, hidden])

  const needle = q.trim().toLowerCase()
  const matches = useMemo(() => (needle ? new Set(graph.nodes.filter((n) => `${n.label} ${n.note?.body || ''}`.toLowerCase().includes(needle)).map((n) => n.id)) : null), [graph, needle])
  const node = graph.nodes.find((n) => n.id === selected)
  const neighbours = node ? graph.links.flatMap(([a, b]) => (a === node.id ? [b] : b === node.id ? [a] : [])).map((id) => graph.nodes.find((n) => n.id === id)) : []
  const counts = full.nodes.reduce((m, n) => ((m[n.type] = (m[n.type] || 0) + 1), m), {})
  const toggle = (type) => setHidden((h) => { const next = new Set(h); if (next.has(type)) next.delete(type); else next.add(type); return next })

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the memory" aria-label="Search the memory" className={`${field} max-w-xs py-2 text-sm`} />
        <label className="flex items-center gap-2 text-sm text-snow/65"><input type="checkbox" checked={includeWork} onChange={(e) => { setIncludeWork(e.target.checked); setSelected(null) }} className="accent-pink" />Show projects, tasks and people</label>
        {matches && <span role="status" className="text-sm text-snow/50">{matches.size} found</span>}
      </div>
      <ErrorNote error={error} />
      <div className={`grid gap-3 ${node ? 'xl:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
        {graph.nodes.length ? <Galaxy graph={graph} selected={selected} matches={matches} onSelect={setSelected} />
          : <p className={`${card} p-8 text-center text-snow/55`}>{full.nodes.length ? 'Everything is filtered out. Switch a colour back on below.' : 'Nothing to map yet. Add a note, or ask Donna to remember something.'}</p>}
        {node && (
          <aside className={`${card} min-w-0 self-start p-5`} aria-live="polite">
            <div className="flex items-start justify-between gap-3">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-snow/55"><span className="h-2.5 w-2.5 rounded-full" style={{ background: TYPES[node.type][1] }} />{TYPES[node.type][0]}</p>
              <button onClick={() => setSelected(null)} aria-label="Close details" className="text-snow/45 hover:text-snow">✕</button>
            </div>
            <h2 className="mt-2 break-words text-lg font-semibold">{node.label}</h2>
            {node.note && <p className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-sm text-snow/70">{node.note.body.replace(LINK, (_, t, a) => a || t) || 'This note is empty.'}</p>}
            {node.task && <p className="mt-2 text-sm text-snow/70">{statusName[node.task.status]} · {node.task.priority} priority{node.task.due_date ? ` · Due ${fmtDate(node.task.due_date)}` : ''}</p>}
            {!node.note && node.project?.description && <p className="mt-2 line-clamp-6 text-sm text-snow/70">{node.project.description}</p>}
            {node.meeting && <><p className="mt-1 text-xs text-snow/45">{node.meeting.meeting_date}</p><p className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-sm text-snow/70">{node.meeting.content?.slice(0, 2000)}</p></>}
            {node.type === 'missing' && <p className="mt-2 text-sm text-snow/60">A note links to this, but nobody has written it yet.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {node.note && <button onClick={() => onOpenNote(node.note)} className={`${btnWhite} !px-4 !py-2 text-sm`}>Open note</button>}
              {node.doc && <a href={`#/docs/${node.doc.id}`} className={`${btnWhite} !px-4 !py-2 text-sm`}>Open doc</a>}
              {node.meeting && <a href={`https://docs.google.com/document/d/${node.meeting.drive_id}/edit`} target="_blank" rel="noreferrer noopener" className={`${btnWhite} !px-4 !py-2 text-sm`}>Open in Drive</a>}
              {node.type === 'missing' && <button onClick={() => onNewNote(node.label)} className={`${btnWhite} !px-4 !py-2 text-sm`}>Write this note</button>}
              {(node.project || node.task?.project_id) && <a href={`#/projects/${node.project?.id || node.task.project_id}`} className={`${btnGhost} !px-4 !py-2 text-sm`}>Open project</a>}
            </div>
            {neighbours.length > 0 && (
              <div className="mt-4 border-t border-white/10 pt-3">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-snow/45">Connected to {neighbours.length}</p>
                <ul className="mt-2 grid max-h-60 gap-0.5 overflow-y-auto">
                  {neighbours.map((n) => <li key={n.id}><button onClick={() => setSelected(n.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/10"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TYPES[n.type][1] }} /><span className="truncate">{n.label}</span></button></li>)}
                </ul>
              </div>
            )}
          </aside>
        )}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show or hide kinds">
        {Object.entries(TYPES).filter(([k]) => counts[k]).map(([k, [name, colour]]) => (
          <button key={k} onClick={() => toggle(k)} aria-pressed={!hidden.has(k)} className={`flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold ${hidden.has(k) ? 'text-snow/30 line-through' : 'text-snow/80'}`}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: colour, opacity: hidden.has(k) ? 0.3 : 1 }} />{name} {counts[k]}
          </button>
        ))}
      </div>
      <p className="text-xs text-snow/40">Drag to turn, scroll to zoom, click a star to see it. Bigger stars have more connections; faded ones are finished tasks.</p>
    </div>
  )
}
