import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import BrainGalaxy from './BrainGalaxy'
import MemoryStatus from './MemoryStatus'
import { KINDS, LINK, linksIn, brainError } from './memory'
import { field, label, card, btnWhite, btnGhost, Icon, ErrorNote, PageHeader, fmtDateTime } from './ui'

// Plain text with [[links]] turned into buttons.
export function BrainText({ body, titles, onOpen }) {
  const parts = []
  let last = 0
  for (const m of body.matchAll(LINK)) {
    const target = m[1].trim()
    const exists = titles.has(target.toLowerCase())
    parts.push(body.slice(last, m.index))
    parts.push(<button key={m.index} type="button" onClick={() => onOpen(target)} title={exists ? target : `Create "${target}"`}
      className={`font-semibold underline underline-offset-2 ${exists ? 'text-pink' : 'text-snow/45 decoration-dashed'}`}>{m[2] || target}</button>)
    last = m.index + m[0].length
  }
  parts.push(body.slice(last))
  return <div className="whitespace-pre-wrap break-words leading-relaxed">{parts}</div>
}

// One file of Markdown with the same [[links]], ready to drop into an Obsidian vault.
function download(notes) {
  const text = notes.map((n) => `# ${n.title}\n\ntype: ${n.kind} · updated: ${n.updated_at.slice(0, 10)}\n\n${n.body}`).join('\n\n---\n\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'donna-brain.md' })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Editor({ note, notes, onSaved, onDeleted, onOpen, onClose }) {
  const [draft, setDraft] = useState(note)
  const [editing, setEditing] = useState(!note.id || !note.body)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const titles = new Set(notes.map((n) => n.title.toLowerCase()))
  const backlinks = notes.filter((n) => n.id !== note.id && linksIn(n.body).includes(note.title.toLowerCase()))
  const dirty = draft.title !== note.title || draft.body !== note.body || draft.kind !== note.kind
  const leave = (go) => { if (!dirty || window.confirm('Discard your unsaved changes?')) go() }

  async function save() {
    const row = { title: draft.title.trim(), kind: draft.kind, body: draft.body }
    if (!row.title) { setError('Give the note a title.'); return }
    setBusy(true); setError('')
    // Matching updated_at means nobody else saved this note in the meantime.
    const query = note.id ? supabase.from('brain_notes').update(row).eq('id', note.id).eq('updated_at', note.updated_at) : supabase.from('brain_notes').insert(row)
    const { data, error } = await query.select().maybeSingle()
    setBusy(false)
    if (error) setError(brainError(error))
    else if (!data) setError('Someone else changed this note. Copy your text, then reload the page.')
    else { setEditing(false); onSaved(data) }
  }
  async function remove() {
    if (!window.confirm(`Delete "${note.title}"? Donna will forget it.`)) return
    const { error } = await supabase.from('brain_notes').delete().eq('id', note.id)
    if (error) setError(brainError(error)); else onDeleted(note.id)
  }

  return (
    <div className={`${card} p-5 md:p-7`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <button onClick={() => leave(onClose)} className="text-snow/55 hover:text-snow">← All notes</button>
        <div className="flex gap-4">
          {!editing && <button onClick={() => setEditing(true)} className="text-snow/70 hover:text-snow">Edit</button>}
          {note.id && <button onClick={remove} className="text-pink hover:underline">Delete</button>}
        </div>
      </div>
      <ErrorNote error={error} />
      {editing ? (
        <div className="grid gap-4">
          <label className={label}>Title<input value={draft.title} maxLength={150} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={`${field} mt-2 normal-case tracking-normal`} /></label>
          <label className={label}>Type<select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })} className={`${field} mt-2 normal-case tracking-normal`}>{KINDS.map((k) => <option key={k} value={k} className="bg-ink">{k}</option>)}</select></label>
          <label className={label}>Note<textarea value={draft.body} rows={14} maxLength={20000} placeholder="What should Donna remember? Link other notes with [[Title]]." onChange={(e) => setDraft({ ...draft, body: e.target.value })} className={`${field} mt-2 resize-y normal-case tracking-normal`} /></label>
          <div><button onClick={save} disabled={busy} className={btnWhite}>{busy ? 'Saving...' : 'Save note'}</button></div>
        </div>
      ) : (
        <>
          <h2 className="text-2xl font-bold tracking-[-0.03em]">{note.title}</h2>
          <p className="mt-1 text-xs capitalize text-snow/45">{note.kind} · updated {fmtDateTime(note.updated_at)}</p>
          <div className="mt-5"><BrainText body={note.body} titles={titles} onOpen={(t) => leave(() => onOpen(t))} /></div>
        </>
      )}
      {backlinks.length > 0 && (
        <div className="mt-8 border-t border-white/10 pt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-snow/45">Linked from</p>
          <ul className="mt-2 flex flex-wrap gap-2">{backlinks.map((n) => <li key={n.id}><button onClick={() => leave(() => onOpen(n.title))} className="rounded-full bg-white/10 px-3 py-1 text-sm hover:bg-white/15">{n.title}</button></li>)}</ul>
        </div>
      )}
    </div>
  )
}

export default function Brain() {
  const [notes, setNotes] = useState(null)
  const [open, setOpen] = useState(null)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('all')
  const [error, setError] = useState('')
  const [view, setView] = useState(() => { try { return localStorage.getItem('dl_brain_view') === 'list' ? 'list' : 'galaxy' } catch { return 'galaxy' } })
  const [synced, setSynced] = useState(0)
  const chooseView = (v) => { setView(v); try { localStorage.setItem('dl_brain_view', v) } catch { /* not remembered */ } }

  useEffect(() => {
    supabase.from('brain_notes').select('*').order('updated_at', { ascending: false }).then(({ data, error }) => {
      if (error) setError(brainError(error))
      setNotes(data || [])
    })
  }, [])

  const blank = (title = '') => ({ title, kind: 'note', body: '' })
  const openTitle = (title) => setOpen((notes || []).find((n) => n.title.toLowerCase() === title.toLowerCase()) || blank(title))
  const needle = q.trim().toLowerCase()
  const shown = (notes || []).filter((n) => (kind === 'all' || n.kind === kind) && (!needle || `${n.title} ${n.body}`.toLowerCase().includes(needle)))

  return (
    <div className="w-full min-w-0">
      <PageHeader title="Brain" sub="What Donna remembers. Edit or delete anything that is wrong.">
        {!open && <div className="glass flex rounded-full p-1 text-sm font-semibold" role="group" aria-label="View">{[['galaxy', 'Galaxy'], ['list', 'List']].map(([v, l]) => <button key={v} onClick={() => chooseView(v)} aria-pressed={view === v} className={`rounded-full px-4 py-1.5 ${view === v ? 'bg-snow text-ink' : 'text-snow/65'}`}>{l}</button>)}</div>}
        {notes?.length > 0 && <button onClick={() => download(notes)} className={btnGhost}>Export Markdown</button>}
        {!open && <button onClick={() => setOpen(blank())} className={btnWhite}><Icon name="plus" className="h-4 w-4" />New note</button>}
      </PageHeader>
      <ErrorNote error={error} />
      {!open && <MemoryStatus onSynced={() => setSynced((n) => n + 1)} />}
      {open ? (
        <Editor key={open.id || open.title || 'new'} note={open} notes={notes || []} onClose={() => setOpen(null)} onOpen={openTitle}
          onSaved={(n) => { setNotes((list) => [n, ...(list || []).filter((x) => x.id !== n.id)]); setOpen(n) }}
          onDeleted={(id) => { setNotes((list) => list.filter((x) => x.id !== id)); setOpen(null) }} />
      ) : view === 'galaxy' ? (
        notes === null ? <p className="text-snow/55">Loading...</p> : <BrainGalaxy key={synced} notes={notes} onOpenNote={setOpen} onNewNote={openTitle} />
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the brain" aria-label="Search the brain" className={`${field} py-2 text-sm sm:max-w-md sm:flex-1`} />
            <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type" className={`${field} py-2 text-sm capitalize sm:!w-52`}>{['all', ...KINDS].map((k) => <option key={k} value={k} className="bg-ink">{k}</option>)}</select>
          </div>
          {notes === null ? <p className="text-snow/55">Loading...</p> : !shown.length ? <p className="text-snow/55">{notes.length ? 'No notes match.' : 'Nothing remembered yet. Add a note, or ask Donna to remember something.'}</p> : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
              {shown.map((n) => (
                <li key={n.id} className="min-w-0">
                  <button onClick={() => setOpen(n)} className={`${card} flex h-full w-full flex-col break-words p-4 text-left hover:border-white/30 md:p-5`}>
                    <span className="block font-semibold">{n.title}</span>
                    <span className="mt-1 block text-xs capitalize text-snow/45">{n.kind}</span>
                    <span className="mt-2 line-clamp-5 text-sm leading-relaxed text-snow/60">{n.body.replace(LINK, (_, t, a) => a || t)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
