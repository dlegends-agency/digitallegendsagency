import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useBookmarks, BOOKMARK_LIMIT } from './bookmarks'
import TaskOverlay from './TaskOverlay'
import { Icon } from './ui'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const clean = (q) => q.replace(/[%,()*\\]/g, ' ').trim()

// Searches the work and the writing in one place and says where each result opens.
async function search(raw) {
  const q = clean(raw)
  if (q.length < 2) return []
  const like = `%${q}%`
  const take = (promise, kind, map) => promise.then(({ data }) => (data || []).map((r) => ({ kind, ...map(r) })))
  const groups = await Promise.all([
    take(supabase.from('tasks').select('id,title,status,projects(name)').or(`title.ilike.${like},description.ilike.${like}`).is('archived_at', null).order('created_at', { ascending: false }).limit(6), 'Tasks', (r) => ({ id: r.id, title: r.title, hint: `${r.status.replace('_', ' ')} · ${r.projects?.name || 'Quick task'}` })),
    take(supabase.from('projects').select('id,name,description').or(`name.ilike.${like},description.ilike.${like}`).limit(4), 'Projects', (r) => ({ id: r.id, title: r.name, hint: (r.description || '').slice(0, 70) })),
    take(supabase.from('docs').select('id,title').ilike('title', like).eq('is_private', false).is('archived_at', null).limit(4), 'Docs', (r) => ({ id: r.id, title: r.title })),
    take(supabase.from('brain_notes').select('id,title,kind').or(`title.ilike.${like},body.ilike.${like}`).limit(4), 'Brain', (r) => ({ id: r.id, title: r.title, hint: r.kind })),
    take(supabase.from('meeting_notes').select('drive_id,name,meeting_date').ilike('name', like).order('meeting_date', { ascending: false }).limit(3), 'Meetings', (r) => ({ id: r.drive_id, title: r.name, hint: r.meeting_date })),
    take(supabase.from('leads').select('id,name,email,message').or(`name.ilike.${like},email.ilike.${like},message.ilike.${like}`).limit(3), 'Enquiries', (r) => ({ id: r.id, title: r.name, hint: r.email })),
  ])
  return groups.flat()
}

function Palette({ onClose, onOpenTask, navigate }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  const [busy, setBusy] = useState(false)
  const [at, setAt] = useState(0)
  const list = useRef(null)

  useEffect(() => {
    if (clean(q).length < 2) { setResults([]); return }
    setBusy(true)
    let live = true
    const id = setTimeout(() => search(q).then((r) => { if (live) { setResults(r); setAt(0); setBusy(false) } }), 220)
    return () => { live = false; clearTimeout(id) }
  }, [q])
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [at])

  const go = (r) => {
    onClose()
    if (r.kind === 'Tasks') onOpenTask(r.id)
    else if (r.kind === 'Projects') navigate(`#/projects/${r.id}`)
    else if (r.kind === 'Docs') navigate(`#/docs/${r.id}`)
    else if (r.kind === 'Enquiries') navigate('#/enquiries')
    else navigate('#/brain')
  }
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose() } else if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(results.length - 1, i + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)) } else if (e.key === 'Enter' && results[at]) { e.preventDefault(); go(results[at]) }
  }

  let last = ''
  return (
    <div className="fixed inset-0 z-[110] grid place-items-start justify-items-center bg-black/80 px-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Search" onKeyDown={onKey} className="w-full max-w-xl overflow-hidden rounded-3xl border border-white/12 bg-[#0a0b22] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/10 px-4">
          <Icon name="insights" className="h-5 w-5 shrink-0 text-snow/45" />
          <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus role="combobox" aria-expanded aria-controls="search-results" placeholder="Search tasks, projects, docs, meetings, notes and enquiries" aria-label="Search" className="w-full bg-transparent py-4 text-base outline-none placeholder:text-snow/35" />
          <kbd className="shrink-0 rounded-md border border-white/15 px-1.5 py-0.5 text-[11px] text-snow/45">Esc</kbd>
        </div>
        <div ref={list} id="search-results" role="listbox" className="max-h-[55vh] overflow-y-auto p-2">
          {clean(q).length < 2 ? <p className="px-3 py-8 text-center text-sm text-snow/45">Type at least two letters.</p>
            : !results.length ? <p className="px-3 py-8 text-center text-sm text-snow/45">{busy ? 'Searching...' : 'Nothing found.'}</p>
              : results.map((r, i) => {
                const heading = r.kind !== last && (last = r.kind)
                return (
                  <div key={`${r.kind}-${r.id}`}>
                    {heading && <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-snow/40">{r.kind}</p>}
                    <button role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onClick={() => go(r)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${i === at ? 'bg-white/10' : ''}`}>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{r.title}</span>{r.hint && <span className="block truncate text-xs capitalize text-snow/45">{r.hint}</span>}</span>
                      {i === at && <kbd className="shrink-0 rounded-md border border-white/15 px-1.5 py-0.5 text-[11px] text-snow/45">Enter</kbd>}
                    </button>
                  </div>
                )
              })}
        </div>
      </div>
    </div>
  )
}

function StatusDot({ status }) {
  if (status === 'done') return <span className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full bg-emerald-400 text-ink"><Icon name="check" className="h-2.5 w-2.5" /></span>
  const ring = status === 'in_progress' ? 'border-violet' : status === 'blocked' ? 'border-amber-400' : 'border-sky'
  return <span className={`relative h-3.5 w-3.5 shrink-0 rounded-full border-2 ${ring}`}>{status === 'in_progress' && <span className="absolute inset-0.5 rounded-full bg-violet" style={{ clipPath: 'inset(0 50% 0 0)' }} />}{status === 'blocked' && <span className="absolute inset-x-0.5 top-1/2 h-0.5 -translate-y-1/2 bg-amber-400" />}</span>
}

// The bar across the top: search, and the tasks you bookmarked to keep close ("Active").
export default function TopBar({ me, isSuper, navigate }) {
  const { items, toggle, message, clear, ready, reload } = useBookmarks()
  const [searching, setSearching] = useState(false)
  const [openId, setOpenId] = useState(null)
  const closeTask = useCallback(() => { setOpenId(null); reload() }, [reload])

  useEffect(() => {
    const key = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearching((s) => !s) } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => { if (!message) return; const id = setTimeout(clear, 4500); return () => clearTimeout(id) }, [message, clear])

  return (
    <div className="sticky top-[65px] z-30 transform-gpu border-b border-white/10 bg-ink px-4 py-1.5 md:px-10 lg:top-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 lg:flex-nowrap">
        <button onClick={() => setSearching(true)} aria-label="Search" className="glass flex w-full min-w-0 items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs text-snow/45 hover:bg-white/[0.07] lg:w-64 lg:shrink-0">
          <Icon name="insights" className="h-3.5 w-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate">Search</span>
          <kbd className="hidden shrink-0 rounded border border-white/15 px-1 py-px text-[10px] sm:block">{isMac ? '⌘' : 'Ctrl'} K</kbd>
        </button>
        {ready && (
          <div className="flex min-w-0 flex-1 items-center gap-2" aria-label="Bookmarked tasks">
            <span className="shrink-0 text-[11px] font-semibold text-snow/50" title={`You can bookmark up to ${BOOKMARK_LIMIT} tasks`}>Active {items.length}/{BOOKMARK_LIMIT}</span>
            {items.length ? (
              <ul className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none]">
                {items.map(({ task_id: id, task }) => (
                  <li key={id} className={`flex min-w-0 max-w-[12rem] shrink-0 items-center gap-1.5 rounded-full border bg-white/[0.04] py-0.5 pl-2 pr-1 text-xs ${task.status === 'done' ? 'border-emerald-400/30' : 'border-white/12'}`}>
                    <StatusDot status={task.status} />
                    <button onClick={() => setOpenId(id)} title={task.title} className={`min-w-0 truncate ${task.status === 'done' ? 'text-snow/50 line-through' : ''}`}>{task.title}</button>
                    <button onClick={() => toggle(id)} aria-label={`Remove bookmark ${task.title}`} className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-snow/40 hover:bg-white/10 hover:text-snow"><Icon name="x" className="h-2.5 w-2.5" /></button>
                  </li>
                ))}
              </ul>
            ) : <p className="truncate text-[11px] text-snow/40">Press the ☆ on a task to keep it here.</p>}
          </div>
        )}
      </div>
      {message && <p role="status" className="mt-1 text-xs text-amber-300">{message}</p>}
      {searching && <Palette onClose={() => setSearching(false)} onOpenTask={setOpenId} navigate={navigate} />}
      {openId && <TaskOverlay taskId={openId} me={me} isSuper={isSuper} onClose={closeTask} />}
    </div>
  )
}
