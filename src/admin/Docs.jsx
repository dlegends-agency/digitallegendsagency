import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import DocTable from './DocTable'
import { importFile, IMPORT_TYPES } from './importDocs'
import { field, btnWhite, btnGhost, card, Icon, ErrorNote, PageHeader, fmtDateTime } from './ui'

const friendly = (m) => (/schema cache|does not exist|permission denied|PGRST205/i.test(m || '') ? 'Docs are not set up yet. Run supabase/add-docs.sql in the Supabase SQL Editor, then refresh.' : m)

const uid = () => crypto.randomUUID()
const text = (t = '') => ({ id: uid(), type: 'text', text: t })
const table = (columns, count = 3) => ({ id: uid(), type: 'table', columns, rows: Array.from({ length: count }, () => columns.map(() => '')) })

const TEMPLATES = [
  ['Blank doc', 'Start from an empty page', () => ({ title: 'Untitled', blocks: [text()] })],
  ['Account Log', 'A table of services and logins', () => ({ title: 'Account Log', blocks: [table(['Category', 'Name', 'URL', 'Username', 'Password'])] })],
  ['Project Overview', 'Goals, scope and milestones', () => ({ title: 'Project Overview', blocks: [text('Goals\n\n\nScope\n'), table(['Milestone', 'Owner', 'Due', 'Status'])] })],
  ['Meeting Notes', 'Agenda, notes and action items', () => ({ title: 'Meeting Notes', blocks: [text('Agenda\n\n\nNotes\n'), table(['Action item', 'Owner', 'Due'])] })],
]

const readStars = () => { try { return JSON.parse(localStorage.getItem('dl_doc_stars')) || [] } catch { return [] } }
function useStars() {
  const [stars, setStars] = useState(readStars)
  const toggle = (id) => setStars((s) => {
    const next = s.includes(id) ? s.filter((x) => x !== id) : [...s, id]
    try { localStorage.setItem('dl_doc_stars', JSON.stringify(next)) } catch { /* not remembered */ }
    return next
  })
  return [stars, toggle]
}

function Star({ on, onClick }) {
  return <button type="button" onClick={onClick} aria-pressed={on} aria-label={on ? 'Remove from favorites' : 'Add to favorites'} className={`text-lg leading-none ${on ? 'text-amber-300' : 'text-snow/25 hover:text-snow'}`}>{on ? '★' : '☆'}</button>
}

/* ---------------- List ---------------- */
function DocList({ me, navigate }) {
  const [docs, setDocs] = useState(null)
  const [error, setError] = useState('')
  const [view, setView] = useState('all')
  const [q, setQ] = useState('')
  const [stars, toggleStar] = useStars()
  const [busy, setBusy] = useState(false)
  const [asPrivate, setAsPrivate] = useState(false)
  const [report, setReport] = useState([]) // lines about the last import
  const [importing, setImporting] = useState('')
  const [dragging, setDragging] = useState(false)
  const [round, setRound] = useState(0)

  async function importFiles(files) {
    if (busy || !files.length) return
    setBusy(true); setError(''); setReport([])
    const lines = []
    let last = null
    let failed = 0
    for (const file of files.slice(0, 20)) {
      setImporting(file.name)
      try {
        const { title, blocks, notes } = await importFile(file)
        const { data, error } = await supabase.from('docs').insert({ title, blocks, owner_id: me.id, is_private: asPrivate }).select('id').single()
        if (error) throw new Error(friendly(error.message))
        last = data.id
        lines.push(`${file.name}: imported.${notes.length ? ` ${notes.join(' ')}` : ''}`)
      } catch (e) { failed++; lines.push(`${file.name}: not imported. ${e.message}`) }
    }
    if (files.length > 20) lines.push('Only 20 files can be imported at a time.')
    setBusy(false); setImporting(''); setReport(lines); setRound((n) => n + 1)
    // One clean import opens straight away; anything worth reading stays on this page.
    if (files.length === 1 && !failed && !lines[0].includes('imported. ')) navigate(`#/docs/${last}`)
  }

  useEffect(() => {
    supabase.from('docs').select('id,title,tags,is_private,archived_at,owner_id,created_by_email,updated_at').order('updated_at', { ascending: false }).then(({ data, error }) => {
      if (error) setError(friendly(error.message))
      setDocs(data || [])
    })
  }, [round])

  async function create(make) {
    if (busy) return
    setBusy(true)
    const { data, error } = await supabase.from('docs').insert({ ...make(), owner_id: me.id }).select('id').single()
    setBusy(false)
    if (error) setError(friendly(error.message)); else navigate(`#/docs/${data.id}`)
  }

  const views = [
    ['all', 'All docs', (d) => !d.archived_at],
    ['mine', 'My docs', (d) => !d.archived_at && d.owner_id === me.id],
    ['private', 'Private', (d) => !d.archived_at && d.is_private],
    ['favorites', 'Favorites', (d) => !d.archived_at && stars.includes(d.id)],
    ['archived', 'Archived', (d) => !!d.archived_at],
  ]
  const filter = views.find((v) => v[0] === view)[2]
  const needle = q.trim().toLowerCase()
  const shown = (docs || []).filter(filter).filter((d) => !needle || `${d.title} ${d.tags.join(' ')}`.toLowerCase().includes(needle))

  const hasFiles = (e) => e.dataTransfer.types.includes('Files')
  return (
    <div className={`rounded-3xl ${dragging ? 'outline-dashed outline-2 outline-offset-8 outline-pink/70' : ''}`}
      onDragOver={(e) => { if (hasFiles(e)) { e.preventDefault(); setDragging(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false) }}
      onDrop={(e) => { if (hasFiles(e)) { e.preventDefault(); setDragging(false); importFiles([...e.dataTransfer.files]) } }}>
      <PageHeader title="Docs" sub="Shared notes, lists and tables for the team.">
        <label className={`${btnGhost} cursor-pointer focus-within:ring-1 focus-within:ring-snow/60 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          {importing ? 'Importing...' : 'Import files'}
          <input type="file" multiple accept={`${IMPORT_TYPES},.doc,.xls`} disabled={busy} className="sr-only" onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; importFiles(files) }} />
        </label>
        <button onClick={() => create(TEMPLATES[0][2])} disabled={busy} className={btnWhite}><Icon name="plus" className="h-4 w-4" />New doc</button>
      </PageHeader>
      <ErrorNote error={error} />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-white/15 px-4 py-3 text-sm text-snow/60">
        <span>{importing ? `Reading ${importing}...` : 'Drop files here, or use Import files: HTML, Word (.docx), Excel (.xlsx), CSV, PDF or text, up to 10 MB each.'}</span>
        <label className="flex items-center gap-2"><input type="checkbox" checked={asPrivate} onChange={(e) => setAsPrivate(e.target.checked)} className="accent-pink" />Import as private</label>
      </div>
      {report.length > 0 && <ul role="status" className={`${card} mb-6 grid gap-1 p-4 text-sm`}>{report.map((line, i) => <li key={i} className={line.includes('not imported') ? 'text-pink' : 'text-snow/75'}>{line}</li>)}</ul>}

      <p className="mb-3 text-sm text-snow/50">Templates</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {TEMPLATES.slice(1).concat([TEMPLATES[0]]).map(([name, sub, make]) => (
          <button key={name} onClick={() => create(make)} disabled={busy} className={`${card} p-4 text-left hover:border-white/30`}>
            <span className="block font-semibold">{name}</span><span className="mt-1 block text-sm text-snow/50">{sub}</span>
          </button>
        ))}
      </div>

      <div className="mb-4 mt-8 flex flex-wrap items-center justify-between gap-3">
        <div className="glass flex max-w-full overflow-x-auto rounded-full p-1 text-sm font-semibold" role="group" aria-label="Filter docs">
          {views.map(([v, l, f]) => <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 ${view === v ? 'bg-snow text-ink' : 'text-snow/65 hover:text-snow'}`}>{l} <span className="opacity-55">{(docs || []).filter(f).length}</span></button>)}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search docs" aria-label="Search docs" className={`${field} max-w-64 py-2 text-sm`} />
      </div>

      {docs === null ? <p className="text-snow/55">Loading...</p> : !shown.length ? <p className="text-snow/55">No docs here yet.</p> : (
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-snow/45"><tr><th className="p-4 font-semibold">Name</th><th className="p-4 font-semibold">Tags</th><th className="p-4 font-semibold">Date updated</th><th className="p-4 font-semibold">Sharing</th></tr></thead>
            <tbody>
              {shown.map((d) => (
                <tr key={d.id} className="border-t border-white/10 hover:bg-white/[0.03]">
                  <td className="p-4"><span className="flex items-center gap-3"><Star on={stars.includes(d.id)} onClick={() => toggleStar(d.id)} /><button onClick={() => navigate(`#/docs/${d.id}`)} className="text-left font-semibold hover:text-pink">{d.title}</button></span></td>
                  <td className="p-4 text-snow/60">{d.tags.join(', ') || '–'}</td>
                  <td className="p-4 text-snow/60">{fmtDateTime(d.updated_at)}</td>
                  <td className="p-4 text-snow/60">{d.is_private ? 'Only you' : 'Team'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/* ---------------- Editor ---------------- */
function DocEditor({ id, me, isSuper, navigate }) {
  const [doc, setDoc] = useState(undefined)
  const [error, setError] = useState('')
  const [state, setState] = useState('Saved')
  const [stars, toggleStar] = useStars()
  // Changes are queued here and saved one request at a time.
  const queue = useRef({ changes: {}, version: null, saving: false, timer: null, stopped: false })

  useEffect(() => {
    supabase.from('docs').select('*').eq('id', id).maybeSingle().then(({ data, error }) => {
      if (error) setError(friendly(error.message))
      if (data) queue.current.version = data.updated_at
      setDoc(data || null)
    })
  }, [id])

  const flush = useCallback(async () => {
    const s = queue.current
    clearTimeout(s.timer)
    if (s.saving || s.stopped || !Object.keys(s.changes).length) return
    s.saving = true
    const changes = s.changes
    s.changes = {}
    setState('Saving...')
    // Matching updated_at means nobody else has saved since we last did.
    const { data, error } = await supabase.from('docs').update(changes).eq('id', id).eq('updated_at', s.version).select('updated_at').maybeSingle()
    s.saving = false
    if (error) { s.changes = { ...changes, ...s.changes }; setState('Not saved'); setError(friendly(error.message)); return }
    if (!data) { s.stopped = true; setState('Not saved'); setError('Someone else changed this doc. Copy anything you need, then reload the page to get their version.'); return }
    s.version = data.updated_at
    setError('')
    if (Object.keys(s.changes).length) flush(); else setState('Saved')
  }, [id])

  function change(patch) {
    setDoc((d) => ({ ...d, ...patch }))
    const s = queue.current
    Object.assign(s.changes, patch)
    if ('title' in patch && !patch.title.trim()) s.changes.title = 'Untitled'
    setState('Unsaved changes')
    clearTimeout(s.timer)
    s.timer = setTimeout(flush, 800)
  }

  useEffect(() => {
    const warn = (e) => { if (Object.keys(queue.current.changes).length || queue.current.saving) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => { window.removeEventListener('beforeunload', warn); flush() }
  }, [flush])

  async function remove() {
    if (!window.confirm('Delete this doc permanently?')) return
    const { data, error } = await supabase.from('docs').delete().eq('id', id).select('id')
    if (error || !data.length) { setError(error ? friendly(error.message) : 'Only the owner or the super admin can delete this doc.'); return }
    queue.current.stopped = true
    navigate('#/docs')
  }

  if (doc === undefined) return <p className="text-snow/55">Loading...</p>
  if (!doc) return <div><ErrorNote error={error} /><p className="text-snow/70">Doc not found.</p><button onClick={() => navigate('#/docs')} className={`${btnGhost} mt-4`}>Back to docs</button></div>

  const blocks = doc.blocks
  const setBlock = (b) => change({ blocks: blocks.map((x) => (x.id === b.id ? b : x)) })
  const removeBlock = (b) => {
    const filled = b.type === 'text' ? b.text.trim() : b.rows.some((r) => r.some(Boolean))
    if (!filled || window.confirm('Delete this section?')) change({ blocks: blocks.filter((x) => x.id !== b.id) })
  }
  const mine = doc.owner_id === me.id

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm">
        <button onClick={() => navigate('#/docs')} className="text-snow/55 hover:text-snow">← Docs</button>
        <div className="flex flex-wrap items-center gap-4 text-snow/55">
          <span role="status">{state}</span>
          <Star on={stars.includes(id)} onClick={() => toggleStar(id)} />
          {mine && <label className="flex items-center gap-2"><input type="checkbox" checked={doc.is_private} onChange={(e) => change({ is_private: e.target.checked })} className="accent-pink" />Private</label>}
          <button onClick={() => change({ archived_at: doc.archived_at ? null : new Date().toISOString() })} className="hover:text-snow">{doc.archived_at ? 'Restore' : 'Archive'}</button>
          {(mine || isSuper) && <button onClick={remove} className="text-pink hover:underline">Delete</button>}
        </div>
      </div>
      <ErrorNote error={error} />

      <input value={doc.title} maxLength={200} onChange={(e) => change({ title: e.target.value })} aria-label="Doc title" placeholder="Untitled"
        className="w-full bg-transparent text-4xl font-bold tracking-[-0.04em] outline-none" />
      <p className="mt-2 text-sm text-snow/45">{doc.created_by_email} · Last updated {fmtDateTime(doc.updated_at)}{doc.archived_at ? ' · Archived' : ''}</p>
      <input defaultValue={doc.tags.join(', ')} placeholder="Add tags, separated by commas" aria-label="Tags"
        onBlur={(e) => { const tags = e.target.value.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 10); if (tags.join() !== doc.tags.join()) change({ tags }) }}
        className="mt-3 w-full max-w-md bg-transparent text-sm text-snow/70 outline-none placeholder:text-snow/25" />

      <div className="mt-6 grid gap-6">
        {blocks.map((b) => (
          <section key={b.id} className="min-w-0">
            <div className="mb-1 flex justify-end"><button type="button" onClick={() => removeBlock(b)} className="text-xs text-snow/30 hover:text-pink">Remove {b.type}</button></div>
            {b.type === 'table'
              ? <DocTable block={b} onChange={setBlock} />
              : <textarea value={b.text} onChange={(e) => setBlock({ ...b, text: e.target.value })} rows={Math.max(3, b.text.split('\n').length + 1)} placeholder="Write something..." aria-label="Text"
                  className={`${field} resize-y leading-relaxed`} />}
          </section>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <button onClick={() => change({ blocks: [...blocks, text()] })} className={btnGhost}><Icon name="plus" className="h-4 w-4" />Text</button>
        <button onClick={() => change({ blocks: [...blocks, table(['Name', 'URL', 'Notes'])] })} className={btnGhost}><Icon name="plus" className="h-4 w-4" />Table</button>
      </div>
    </div>
  )
}

export default function Docs({ seg, me, isSuper, navigate }) {
  return seg[1] ? <DocEditor id={seg[1]} me={me} isSuper={isSuper} navigate={navigate} /> : <DocList me={me} navigate={navigate} />
}
