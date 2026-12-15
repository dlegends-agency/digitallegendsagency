import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '../lib/supabase'
import { checkFiles, uploadFiles, addVideos, FileButton, VideoInput, VideoCard } from './attachments'
import {
  field, label, btnWhite, btnGhost, card, STATUSES, PRIORITY,
  fmtDate, isOverdue, todayStr, Icon, Modal, Ring, Bar, ErrorNote, PageHeader,
} from './ui'
import { assigneeIds, isAssigned, peopleOf, assigneeColumns, assigneeNames, AssigneeStack, AssigneePicker } from './assignees'
import { MentionField } from './mentions'
import { useCategories, useTeam, COLORS, COLOR_NAMES } from './data'
import TaskDetail from './TaskDetail'
import Calendar from './Calendar'
import { BookmarkStar } from './bookmarks'
import { TimerButton } from './timer'

const pctDone = (tasks) => (tasks.length ? Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100) : 0)

/* Checklist and comment counts for the cards. Silent if the tables are not set up yet. */
async function fetchCounts(ids) {
  if (!ids.length) return {}
  const [c, m] = await Promise.all([
    supabase.from('task_checklist_items').select('task_id,done').in('task_id', ids),
    supabase.from('task_comments').select('task_id').in('task_id', ids),
  ])
  const map = {}
  const at = (id) => (map[id] ||= { done: 0, total: 0, comments: 0 })
  c.data?.forEach((r) => { const x = at(r.task_id); x.total++; if (r.done) x.done++ })
  m.data?.forEach((r) => { at(r.task_id).comments++ })
  return map
}

/* ---------------- Categories ---------------- */
function CategoryManager({ cats, onClose }) {
  const [error, setError] = useState('')
  const [color, setColor] = useState('sky')
  async function add(e) {
    e.preventDefault()
    const form = e.currentTarget
    const name = String(new FormData(form).get('name')).trim()
    if (!name) return
    const err = await cats.add(name, color)
    if (err) setError(/duplicate|unique/i.test(err.message) ? 'That category already exists.' : err.message); else { setError(''); form.reset() }
  }
  async function remove(c) {
    if (!window.confirm(`Delete the category "${c.name}"? Projects already using it keep the label.`)) return
    const err = await cats.remove(c.id)
    if (err) setError(err.message)
  }
  return (
    <Modal title="Categories" onClose={onClose}>
      <ul className="grid gap-1">
        {cats.categories.map((c) => (
          <li key={c.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-white/[0.04]">
            <span className={`h-3 w-3 rounded-full ${COLORS[c.color]}`} />
            <span className="flex-1">{c.name}</span>
            <button onClick={() => remove(c)} aria-label={`Delete ${c.name}`} className="text-snow/40 hover:text-pink"><Icon name="trash" className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-5 grid gap-3 border-t border-white/10 pt-5">
        <div className="flex gap-2">
          <input name="name" maxLength={60} placeholder="New category" aria-label="New category name" className={`${field} py-2.5 text-sm`} />
          <button className={`${btnWhite} shrink-0`}>Add</button>
        </div>
        <div className="flex items-center gap-2" role="radiogroup" aria-label="Colour">
          {COLOR_NAMES.map((n) => <button type="button" key={n} onClick={() => setColor(n)} role="radio" aria-checked={color === n} aria-label={n}
            className={`h-6 w-6 rounded-full ${COLORS[n]} ${color === n ? 'ring-2 ring-snow ring-offset-2 ring-offset-[#0a0b22]' : ''}`} />)}
        </div>
        <ErrorNote error={error} />
      </form>
    </Modal>
  )
}

/* ---------------- Project + task modals ---------------- */
function ProjectModal({ project, cats, onClose, onSaved, onDeleted }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [manage, setManage] = useState(false)
  const names = cats.categories.map((c) => c.name)
  async function submit(e) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const row = {
      name: String(f.get('name')).trim(),
      description: String(f.get('description')).trim() || null,
      category: String(f.get('category')) || null,
      due_date: f.get('due_date') || null,
    }
    // Only sent when used, so projects still save before supabase/add-project-website.sql has been run.
    const website = String(f.get('website') || '').trim()
    if (website || project?.website) row.website = website || null
    setBusy(true); setError('')
    const q = project ? supabase.from('projects').update(row).eq('id', project.id).select().single() : supabase.from('projects').insert(row).select().single()
    const { data, error } = await q
    setBusy(false)
    if (error) setError(/column .*website|website.*column/i.test(error.message) ? 'To save a website, run supabase/add-project-website.sql in the Supabase SQL Editor.' : /projects_description_check/.test(error.message) ? 'To save more than 5,000 characters, run supabase/longer-project-description.sql in the Supabase SQL Editor.' : error.message); else onSaved(data)
  }
  async function remove() {
    if (!window.confirm('Delete this project and all of its tasks permanently?')) return
    const { error } = await supabase.from('projects').delete().eq('id', project.id)
    if (error) setError(error.message); else onDeleted(project.id)
  }
  return (
    <>
      <Modal title={project ? 'Edit project' : 'New project'} onClose={onClose}>
        <form onSubmit={submit} className="grid gap-4">
          <label className={label}>Name<input name="name" required maxLength={200} defaultValue={project?.name} placeholder="e.g. Client website" autoFocus className={`${field} mt-2 normal-case tracking-normal`} /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between"><span className={label}>Category</span><button type="button" onClick={() => setManage(true)} className="text-xs text-snow/55 underline decoration-white/20 underline-offset-4 hover:text-snow">Edit</button></div>
              <select name="category" defaultValue={project?.category || names[0] || ''} className={`${field} mt-2 normal-case tracking-normal`}>
                {project?.category && !names.includes(project.category) && <option value={project.category} className="bg-ink">{project.category}</option>}
                {names.map((n) => <option key={n} value={n} className="bg-ink">{n}</option>)}
              </select>
            </div>
            <label className={label}>Due date<input name="due_date" type="date" defaultValue={project?.due_date || ''} className={`${field} mt-2 normal-case tracking-normal`} /></label>
          </div>
          <label className={label}>Website (for the SEO report)<input name="website" maxLength={300} defaultValue={project?.website || ''} placeholder="e.g. clientsite.com" className={`${field} mt-2 normal-case tracking-normal`} /></label>
          <label className={label}>Description<textarea name="description" rows={12} maxLength={20000} defaultValue={project?.description || ''} className={`${field} mt-2 resize-y normal-case leading-relaxed tracking-normal`} /></label>
          <ErrorNote error={error} />
          <div className="mt-2 flex items-center justify-between gap-3">
            {project ? <button type="button" onClick={remove} className="text-sm text-pink hover:underline">Delete project</button> : <span />}
            <button disabled={busy} className={btnWhite}>{busy ? 'Saving...' : project ? 'Save project' : 'Create project'}</button>
          </div>
        </form>
      </Modal>
      {manage && <CategoryManager cats={cats} onClose={() => setManage(false)} />}
    </>
  )
}

export function NewTaskModal({ defaults = {}, projects, team, me, onClose, onSaved }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [files, setFiles] = useState([])
  const [videos, setVideos] = useState([])
  const [assignees, setAssignees] = useState([])
  function pick(list) {
    const bad = checkFiles(list)
    setError(bad)
    if (!bad) setFiles((x) => [...x, ...list])
  }
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const f = new FormData(e.currentTarget)
    const status = String(f.get('status'))
    const row = {
      title: String(f.get('title')).trim(),
      description: String(f.get('description')).trim() || null,
      status,
      priority: String(f.get('priority')),
      due_date: f.get('due_date') || null,
      project_id: f.get('project_id') || null,
      ...assigneeColumns(assignees, team, assignees.length > 1), // one person fits in assignee_id alone
      tags: String(f.get('tags')).split(',').map((t) => t.trim()).filter(Boolean).slice(0, 10),
      completed_at: status === 'done' ? new Date().toISOString() : null,
    }
    setBusy(true); setError('')
    const { data, error } = await supabase.from('tasks').insert(row).select().single()
    if (error) { setBusy(false); setError(error.message); return }
    // The task exists now, so an attachment failure must not leave the form open (it would create a duplicate).
    const opts = { taskId: data.id, authorId: me.id }
    const v = await addVideos(videos, opts)
    const u = await uploadFiles(files, opts)
    const failed = v.error || u.error
    if (failed) window.alert(`The task was created, but some attachments were not saved: ${failed.message}. Open the task to add them again.`)
    setBusy(false)
    onSaved(data)
  }
  const sel = `${field} mt-2 normal-case tracking-normal`
  return (
    <Modal title="New task" onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-4">
        <label className={label}>Title<input name="title" required maxLength={300} autoFocus className={sel} /></label>
        <label className={label}>Description<MentionField team={team} name="description" rows={10} maxLength={5000} placeholder="Type @ to tag a teammate" className={`${sel} resize-y`} /></label>
        <div>
          <p className={label}>YouTube links</p>
          <div className="mt-2"><VideoInput onAdd={(id) => setVideos((x) => (x.includes(id) ? x : [...x, id]))} /></div>
          {videos.length > 0 && <ul className="mt-3 flex flex-wrap gap-2">{videos.map((id) => <VideoCard key={id} id={id} onRemove={() => setVideos((x) => x.filter((v) => v !== id))} />)}</ul>}
        </div>
        <div>
          <p className={label}>Instruction files</p>
          {files.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {files.map((file, i) => (
                <li key={`${file.name}-${i}`} className="flex max-w-full items-center gap-2 rounded-full bg-white/10 py-1 pl-3 pr-2 text-xs">
                  <span className="max-w-48 truncate">{file.name}</span>
                  <button type="button" onClick={() => setFiles((x) => x.filter((_, n) => n !== i))} aria-label={`Remove ${file.name}`} className="text-snow/50 hover:text-pink"><Icon name="x" className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-3"><FileButton label="Add files or images" onPick={pick} disabled={busy} /><span className="text-xs text-snow/45">PDF, Word, Excel, CSV or images, 10 MB each</span></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className={label}>Status
            <select name="status" defaultValue={defaults.status || 'open'} className={sel}>{STATUSES.map(([k, l]) => <option key={k} value={k} className="bg-ink">{l}</option>)}</select>
          </label>
          <label className={label}>Priority
            <select name="priority" defaultValue="medium" className={sel}>{['high', 'medium', 'low'].map((p) => <option key={p} value={p} className="bg-ink capitalize">{p}</option>)}</select>
          </label>
          <label className={label}>Due date<input name="due_date" type="date" defaultValue={defaults.due_date || ''} className={sel} /></label>
        </div>
        <div>
          <p className={label}>Assign to <span className="font-normal normal-case tracking-normal">(pick one)</span></p>
          <AssigneePicker value={assignees} team={team} me={me} onChange={setAssignees} />
        </div>
        <div>
          <label className={label}>Project
            <select name="project_id" defaultValue={defaults.project_id || ''} className={sel}>
              <option value="" className="bg-ink">No project (quick task)</option>
              {projects.map((p) => <option key={p.id} value={p.id} className="bg-ink">{p.name}</option>)}
            </select>
          </label>
        </div>
        <label className={label}>Tags<MentionField as="input" suffix=", " team={team} name="tags" placeholder="design, content, or @ to tag a teammate" autoComplete="off" className={sel} /></label>
        <ErrorNote error={error} />
        <div className="mt-2 flex justify-end"><button disabled={busy} className={btnWhite}>{busy ? 'Saving...' : 'Create task'}</button></div>
      </form>
    </Modal>
  )
}

/* ---------------- Task card + board ---------------- */
// Cards are physical: they lift and tilt while dragged, spring into the column they are dropped on,
// and neighbouring cards slide to fill the gap. Pointer-based, so it also works with touch.
// Touch screens: dragging would block page scrolling, so cards there get a status picker instead.
function useCoarse() {
  const [c, setC] = useState(() => window.matchMedia('(pointer: coarse)').matches)
  useEffect(() => {
    const m = window.matchMedia('(pointer: coarse)')
    const f = () => setC(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return c
}

// Board order: saved position, falling back to creation time.
const rank = (t) => t.position ?? Date.parse(t.created_at) / 1000
const byRank = (a, b) => rank(a) - rank(b)

function TaskCard({ t, who, counts, onOpen, onLift, onDrag, onDrop, onMove, onArchive }) {
  const moved = useRef(false)
  const coarse = useCoarse()
  return (
    <motion.div
      layout layoutId={t.id} data-task={t.id} drag={!coarse} dragSnapToOrigin dragMomentum={false} dragElastic={0.12}
      initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
      whileHover={{ y: -2 }}
      whileDrag={{ scale: 1.05, rotate: 2, zIndex: 60, boxShadow: '0 28px 50px -14px rgba(0,0,0,.75)' }}
      transition={{ type: 'spring', stiffness: 520, damping: 38 }}
      onDragStart={() => { moved.current = true; onLift() }}
      onDrag={(_, info) => onDrag(info.point)}
      onDragEnd={(_, info) => { onDrop(t, info.point); setTimeout(() => { moved.current = false }, 80) }}
      onClick={() => { if (!moved.current) onOpen(t) }}
      role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(t)}
      className="glass relative cursor-grab select-none rounded-2xl p-4 hover:border-white/30 active:cursor-grabbing">
      <p className="font-semibold leading-snug">{t.title}</p>
      {t.description && <p className="mt-1.5 line-clamp-2 text-sm text-snow/55">{t.description}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${PRIORITY[t.priority]}`}>{t.priority}</span>
        {t.due_date && <span className={`rounded-full px-2.5 py-1 text-xs ${isOverdue(t) ? 'bg-pink/20 text-pink' : 'bg-white/10 text-snow/65'}`}>Due {fmtDate(t.due_date)}</span>}
        {t.tags?.map((g) => <span key={g} className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-snow/65">{g}</span>)}
      </div>
      <div className="mt-3 flex items-center gap-3 text-xs text-snow/50">
        {counts?.total > 0 && <span className={`flex items-center gap-1 ${counts.done === counts.total ? 'text-emerald-300' : ''}`}><Icon name="check" className="h-3.5 w-3.5" />{counts.done}/{counts.total}</span>}
        {counts?.comments > 0 && <span className="flex items-center gap-1"><Icon name="comment" className="h-3.5 w-3.5" />{counts.comments}</span>}
        <span className="ml-auto flex items-center gap-1"><BookmarkStar task={t} /><TimerButton task={t} /></span>
      </div>
      <div className="mt-3 flex min-w-0 items-center gap-2 border-t border-white/10 pt-3 text-xs">
        <AssigneeStack people={who} />
        <span className="min-w-0 truncate text-snow/50">Assigned to <span className={who.length ? 'font-semibold text-snow/85' : 'text-snow/45'}>{who.length ? assigneeNames(who) : 'nobody yet'}</span></span>
      </div>
      {(t.status === 'done' || t.archived_at) && (
        <button onClick={(e) => { e.stopPropagation(); onArchive(t, !t.archived_at) }} onPointerDown={(e) => e.stopPropagation()}
          className="mt-3 w-full rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-snow/75 hover:bg-white/10 hover:text-snow">
          {t.archived_at ? 'Restore' : 'Archive'}
        </button>
      )}
      {coarse && (
        <select value={t.status} onClick={(e) => e.stopPropagation()} onChange={(e) => onMove(t.id, e.target.value)} aria-label="Move to" className="mt-3 w-full rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-sm">
          {STATUSES.map(([k, l]) => <option key={k} value={k} className="bg-ink">{l}</option>)}
        </select>
      )}
    </motion.div>
  )
}

function Board({ tasks, whoOf, counts, onMove, onOpen, onAdd, onArchive }) {
  const [over, setOver] = useState(null)
  const [from, setFrom] = useState(null) // column of the card being dragged, kept above the others
  // The task the dragged card should land in front of, or null for the bottom of the column.
  const taskBelow = (col, dragged, pt) => {
    const y = pt.y - window.scrollY
    const el = [...document.querySelectorAll(`[data-col="${col}"] [data-task]`)]
      .find((c) => { if (c.dataset.task === dragged) return false; const r = c.getBoundingClientRect(); return y < r.top + r.height / 2 })
    return el ? el.dataset.task : null
  }
  const colAt = (pt) => {
    const hit = document.elementsFromPoint(pt.x - window.scrollX, pt.y - window.scrollY).find((el) => el.dataset?.col)
    return hit ? hit.dataset.col : null
  }
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {STATUSES.map(([key, name, dot]) => {
        const col = tasks.filter((t) => t.status === key).sort(byRank)
        return (
          <motion.div layout key={key} data-col={key} style={{ position: 'relative', zIndex: from === key ? 50 : 0 }}
            animate={{ scale: over === key ? 1.015 : 1 }} transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className={`${card} min-h-[240px] p-4 transition-colors ${over === key ? 'border-pink/60 bg-pink/[0.07]' : ''}`}>
            <div className="mb-4 flex items-center gap-2 px-1 text-sm font-semibold">
              <span className={`h-2 w-2 rounded-full ${dot}`} />{name}<span className="font-normal text-snow/45">{col.length}</span>
            </div>
            <div className="grid gap-3">
              {col.map((t) => (
                <TaskCard key={t.id} t={t} who={whoOf(t)} counts={counts[t.id]} onOpen={onOpen} onMove={onMove} onArchive={onArchive}
                  onLift={() => setFrom(key)}
                  onDrag={(pt) => setOver(colAt(pt))}
                  onDrop={(task, pt) => { setOver(null); setFrom(null); const c = colAt(pt); if (c) onMove(task.id, c, taskBelow(c, task.id, pt)) }} />
              ))}
              <button onClick={() => onAdd(key)} className="flex items-center gap-2 rounded-xl px-2 py-2 text-sm text-snow/55 hover:bg-white/5 hover:text-snow"><Icon name="plus" className="h-4 w-4" />Add</button>
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}

function TaskList({ tasks, whoOf, counts, onMove, onOpen, onArchive }) {
  if (!tasks.length) return <p className="text-snow/55">No tasks to show.</p>
  return (
    <ul className={`${card} divide-y divide-white/10`}>
      {tasks.map((t) => {
        const c = counts[t.id]
        return (
          <li key={t.id} className="flex flex-wrap items-center gap-3 p-4">
            <input type="checkbox" checked={t.status === 'done'} onChange={(e) => onMove(t.id, e.target.checked ? 'done' : 'open')} aria-label={`Mark ${t.title} done`} className="h-4 w-4 accent-pink" />
            <button onClick={() => onOpen(t)} className={`min-w-40 flex-1 text-left font-semibold ${t.status === 'done' ? 'text-snow/45 line-through' : ''}`}>{t.title}</button>
            {c?.total > 0 && <span className="flex items-center gap-1 text-xs text-snow/50"><Icon name="check" className="h-3.5 w-3.5" />{c.done}/{c.total}</span>}
            {c?.comments > 0 && <span className="flex items-center gap-1 text-xs text-snow/50"><Icon name="comment" className="h-3.5 w-3.5" />{c.comments}</span>}
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${PRIORITY[t.priority]}`}>{t.priority}</span>
            {t.due_date && <span className={`text-xs ${isOverdue(t) ? 'text-pink' : 'text-snow/55'}`}>Due {fmtDate(t.due_date)}</span>}
            <TimerButton task={t} />
            <span className="flex min-w-0 items-center gap-2 text-xs text-snow/60"><AssigneeStack people={whoOf(t)} /><span className="max-w-32 truncate">{whoOf(t).length ? assigneeNames(whoOf(t)) : 'Unassigned'}</span></span>
            {(t.status === 'done' || t.archived_at) && <button onClick={() => onArchive(t, !t.archived_at)} className="rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-sm font-semibold text-snow/75 hover:bg-white/10 hover:text-snow">{t.archived_at ? 'Restore' : 'Archive'}</button>}
            <select value={t.status} onChange={(e) => onMove(t.id, e.target.value)} aria-label="Status" className="rounded-lg border border-white/12 bg-white/[0.04] px-2 py-1.5 text-sm">
              {STATUSES.map(([k, l]) => <option key={k} value={k} className="bg-ink">{l}</option>)}
            </select>
          </li>
        )
      })}
    </ul>
  )
}

// A long description shows its first lines, with the rest one click away.
function Description({ text }) {
  const [open, setOpen] = useState(false)
  const long = text.length > 600 || text.split('\n').length > 6
  return (
    <div className="mt-3">
      <p className={`whitespace-pre-line break-words leading-relaxed text-snow/75 ${long && !open ? 'line-clamp-6' : ''}`}>{text}</p>
      {long && <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-2 text-sm font-semibold text-snow/55 underline decoration-white/25 underline-offset-4 hover:text-snow">{open ? 'Show less' : 'Show more'}</button>}
    </div>
  )
}

/* ---------------- Project detail ---------------- */
export function ProjectDetail({ id, navigate, me, isSuper }) {
  const [project, setProject] = useState(undefined)
  const [tasks, setTasks] = useState([])
  const [projects, setProjects] = useState([])
  const [counts, setCounts] = useState({})
  const [error, setError] = useState('')
  const [view, setView] = useState(() => localStorage.getItem('dl_task_view') || 'board')
  const [who, setWho] = useState(me.id) // default: only tasks assigned to you
  const [showArchived, setShowArchived] = useState(false)
  const [newTask, setNewTask] = useState(null)
  const [openTask, setOpenTask] = useState(null)
  const [editing, setEditing] = useState(false)
  const cats = useCategories()
  const { team } = useTeam()

  useEffect(() => {
    setProject(undefined)
    Promise.all([
      supabase.from('projects').select('*').eq('id', id).maybeSingle(),
      supabase.from('tasks').select('*').eq('project_id', id).order('created_at'),
      supabase.from('projects').select('id,name').order('name'),
    ]).then(async ([p, t, all]) => {
      const err = p.error || t.error || all.error
      if (err) setError(err.message)
      setProject(p.data || null); setTasks(t.data || []); setProjects(all.data || [])
      setCounts(await fetchCounts((t.data || []).map((x) => x.id)))
    })
  }, [id])

  // beforeId: undefined = status change only; a task id = place above it; null = place at the bottom.
  const move = useCallback(async (taskId, status, beforeId) => {
    const prev = tasks
    const task = tasks.find((t) => t.id === taskId)
    if (!task) return
    const changes = {}
    if (status !== task.status) {
      changes.status = status
      changes.completed_at = status === 'done' ? new Date().toISOString() : null
    }
    if (beforeId !== undefined && 'position' in task) { // skipped until the position column exists
      const col = tasks.filter((t) => t.status === status && !t.archived_at).sort(byRank)
      const was = col.findIndex((t) => t.id === taskId)
      const others = col.filter((t) => t.id !== taskId)
      const found = others.findIndex((t) => t.id === beforeId)
      const at = found < 0 ? others.length : found
      if (at !== was && others.length) {
        const above = others[at - 1], below = others[at]
        changes.position = above && below ? (rank(above) + rank(below)) / 2 : above ? rank(above) + 1 : rank(below) - 1
      }
    }
    if (!Object.keys(changes).length) return
    setTasks((ts) => ts.map((t) => (t.id === taskId ? { ...t, ...changes } : t)))
    const { error } = await supabase.from('tasks').update(changes).eq('id', taskId)
    if (error) { setTasks(prev); setError(error.message) }
  }, [tasks])

  const archive = useCallback(async (task, on) => {
    const prev = tasks
    const archived_at = on ? new Date().toISOString() : null
    setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, archived_at } : t)))
    const { error } = await supabase.from('tasks').update({ archived_at }).eq('id', task.id)
    if (error) { setTasks(prev); setError(error.message) }
  }, [tasks])

  const reschedule = useCallback(async (task, due_date) => {
    const prev = tasks
    setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, due_date } : t)))
    const { error } = await supabase.from('tasks').update({ due_date }).eq('id', task.id)
    if (error) { setTasks(prev); setError(error.message) }
  }, [tasks])

  const setViewPersist = (v) => { setView(v); localStorage.setItem('dl_task_view', v) }
  // The filter numbers count work still to do: open, in progress and blocked, never archived.
  const active = tasks.filter((t) => !t.archived_at && t.status !== 'done')
  const archivedCount = tasks.filter((t) => t.archived_at).length
  const shown = tasks.filter((t) => (showArchived ? !!t.archived_at : !t.archived_at)).filter((t) => who === 'all' || (who === 'none' ? !assigneeIds(t).length : isAssigned(t, who)))

  if (project === undefined) return <p className="text-snow/55">Loading...</p>
  if (!project) return <div><ErrorNote error={error} /><p className="text-snow/70">Project not found.</p><button onClick={() => navigate('#/projects')} className={`${btnGhost} mt-4`}>Back to projects</button></div>

  const pct = pctDone(tasks)
  const count = (s) => tasks.filter((t) => t.status === s).length
  const overdueDays = project.due_date && project.due_date < todayStr() && pct < 100 ? Math.round((new Date(todayStr()) - new Date(project.due_date)) / 864e5) : 0

  return (
    <div>
      <button onClick={() => navigate('#/projects')} className="mb-6 inline-flex items-center gap-2 text-sm text-snow/65 hover:text-snow"><Icon name="back" className="h-4 w-4" />Projects</button>
      <ErrorNote error={error} />
      <section className={`${card} mt-2 overflow-hidden`}>
        <div className="flex flex-wrap items-start justify-between gap-5 p-5 md:p-8">
          <div className="flex min-w-0 flex-1 basis-72 flex-col gap-4 sm:flex-row sm:items-start sm:gap-6">
            <Ring pct={pct} />
            <div className="min-w-0 flex-1">
              {project.category && <p className="flex items-center gap-2 text-sm text-snow/65"><span className={`h-2 w-2 rounded-full ${cats.colorOf(project.category)}`} />{project.category}</p>}
              <h1 className="text-3xl font-bold tracking-[-0.04em] md:text-4xl">{project.name}</h1>
              <p className="mt-1 text-sm text-snow/55">
                {overdueDays > 0 ? <span className="text-pink">Overdue {fmtDate(project.due_date)}</span> : project.due_date ? `Due ${fmtDate(project.due_date)}` : 'No due date'} · {count('done')} / {tasks.length} tasks done
              </p>
              {project.created_by_email && <p className="mt-1 text-xs text-snow/45">Created by {project.created_by_email} on {fmtDate(project.created_at.slice(0, 10))}</p>}
              {project.description && <Description key={project.id} text={project.description} />}
            </div>
          </div>
          <button onClick={() => setEditing(true)} className={btnGhost}><Icon name="pencil" className="h-4 w-4" />Edit</button>
        </div>
        <div className="grid divide-y divide-white/10 border-t border-white/10 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[
            ['Tasks done', `${count('done')} / ${tasks.length}`, <Bar pct={pct} className="mt-3" />],
            ['In progress', String(count('in_progress')), <p className="mt-1 text-sm text-snow/50">{count('blocked')} blocked · {count('open')} open</p>],
            ['Due', overdueDays > 0 ? `${overdueDays} days late` : project.due_date ? fmtDate(project.due_date) : 'None', null],
          ].map(([k, v, extra]) => (
            <div key={k} className="p-5 sm:p-6">
              <p className={label}>{k}</p>
              <p className={`mt-2 text-2xl font-bold ${k === 'Due' && overdueDays > 0 ? 'text-pink' : ''}`}>{v}</p>
              {extra}
            </div>
          ))}
        </div>
      </section>

      <div className="mb-5 mt-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-[-0.03em]">Tasks <span className="text-snow/45">{shown.length}{shown.length !== tasks.length ? ` of ${tasks.length}` : ''}</span></h2>
          <p className="mt-1 text-sm text-snow/55">{view === 'board' ? 'Drag a card to reorder it or change its status (on a phone, use its menu). Click a card for details, checklist and comments.' : view === 'calendar' ? 'Tasks by due date. Drag a task to another day to reschedule it, or click it for details.' : 'Tick a task to mark it done. Click a title for details.'}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="glass flex max-w-full overflow-x-auto rounded-full p-1 text-sm font-semibold [scrollbar-width:none]" role="group" aria-label="Filter tasks by assignee">
            {[[me.id, 'Assigned to me', active.filter((t) => isAssigned(t, me.id)).length], ['all', 'Everyone', active.length], ['none', 'Unassigned', active.filter((t) => !assigneeIds(t).length).length]].map(([v, l, n]) => (
              <button key={v} onClick={() => setWho(v)} aria-pressed={who === v} className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 sm:px-4 ${who === v ? 'bg-snow text-ink' : 'text-snow/65 hover:text-snow'}`}>{l}<span className={`text-xs ${who === v ? 'text-ink/55' : 'text-snow/40'}`}>{n}</span></button>
            ))}
          </div>
          {team.some((m) => m.user_id !== me.id) && (
            <select value={team.some((m) => m.user_id === who && m.user_id !== me.id) ? who : ''} onChange={(e) => e.target.value && setWho(e.target.value)} aria-label="Show a teammate's tasks" className="glass rounded-full bg-transparent px-4 py-2 text-sm font-semibold outline-none">
              <option value="" className="bg-ink">A teammate...</option>
              {team.filter((m) => m.user_id !== me.id).map((m) => <option key={m.user_id} value={m.user_id} className="bg-ink">{m.full_name || m.email}</option>)}
            </select>
          )}
          <div className="glass flex rounded-full p-1 text-sm font-semibold">
            {['list', 'board', 'calendar'].map((v) => <button key={v} onClick={() => setViewPersist(v)} className={`rounded-full px-4 py-1.5 capitalize ${view === v ? 'bg-snow text-ink' : 'text-snow/65'}`}>{v}</button>)}
          </div>
          {(archivedCount > 0 || showArchived) && <button onClick={() => setShowArchived((v) => !v)} aria-pressed={showArchived} className="glass rounded-full px-4 py-2 text-sm font-semibold">{showArchived ? 'Back to tasks' : `Archived (${archivedCount})`}</button>}
          <button onClick={() => setNewTask({ project_id: id })} className={btnWhite}><Icon name="plus" className="h-4 w-4" />New task</button>
        </div>
      </div>

      {!shown.length && tasks.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4">
          <p className="text-sm text-snow/70">{who === me.id ? 'No tasks in this project are assigned to you.' : 'No tasks match this filter.'}</p>
          <button onClick={() => setWho('all')} className="pill-white rounded-full px-4 py-2 text-sm font-semibold">Show everyone's tasks</button>
        </div>
      )}
      {view === 'calendar'
        ? <Calendar tasks={shown} whoOf={(t) => peopleOf(t, team)} onOpen={setOpenTask} onReschedule={reschedule} onAdd={(due_date) => setNewTask({ project_id: id, due_date })} />
        : view === 'board'
        ? <Board tasks={shown} whoOf={(t) => peopleOf(t, team)} counts={counts} onMove={move} onArchive={archive} onOpen={setOpenTask} onAdd={(status) => setNewTask({ project_id: id, status })} />
        : <TaskList tasks={shown} whoOf={(t) => peopleOf(t, team)} counts={counts} onMove={move} onArchive={archive} onOpen={setOpenTask} />}

      {newTask && <NewTaskModal defaults={newTask} projects={projects} team={team} me={me} onClose={() => setNewTask(null)}
        onSaved={(t) => { if (t.project_id === id) setTasks((ts) => [...ts, t]); setNewTask(null) }} />}
      {openTask && <TaskDetail task={openTask} projects={projects} team={team} me={me} isSuper={isSuper} onClose={() => setOpenTask(null)}
        onChange={(t) => { setTasks((ts) => (t.project_id === id ? ts.map((x) => (x.id === t.id ? t : x)) : ts.filter((x) => x.id !== t.id))) }}
        onDeleted={(tid) => { setTasks((ts) => ts.filter((t) => t.id !== tid)); setOpenTask(null) }}
        onCounts={(tid, c) => setCounts((m) => ({ ...m, [tid]: c }))} />}
      {editing && <ProjectModal project={project} cats={cats} onClose={() => setEditing(false)} onSaved={(p) => { setProject(p); setEditing(false) }} onDeleted={() => navigate('#/projects')} />}
    </div>
  )
}

/* ---------------- Projects list ---------------- */
export function Projects({ navigate, openNew, me, isSuper }) {
  const [projects, setProjects] = useState(null)
  const [tasks, setTasks] = useState([])
  const [error, setError] = useState('')
  const [cat, setCat] = useState('All')
  const [modal, setModal] = useState(openNew === 'project' ? 'project' : openNew === 'task' ? 'task' : null)
  const [openTask, setOpenTask] = useState(null)
  const [quickAll, setQuickAll] = useState(false)
  const cats = useCategories()
  const { team } = useTeam()

  const load = useCallback(async () => {
    const [p, t] = await Promise.all([
      supabase.from('projects').select('*').order('created_at', { ascending: false }),
      supabase.from('tasks').select('*').order('created_at'),
    ])
    if (p.error || t.error) setError((p.error || t.error).message)
    setProjects(p.data || []); setTasks(t.data || [])
  }, [])
  useEffect(() => { load() }, [load])

  const catNames = useMemo(() => ['All', ...new Set((projects || []).map((p) => p.category).filter(Boolean))], [projects])
  const shown = (projects || []).filter((p) => cat === 'All' || p.category === cat)
  const allQuick = tasks.filter((t) => !t.project_id)
  const quick = quickAll ? allQuick : allQuick.filter((t) => isAssigned(t, me.id))
  const openCount = tasks.filter((t) => t.status !== 'done').length

  async function toggleQuick(t) {
    const status = t.status === 'done' ? 'open' : 'done'
    setTasks((ts) => ts.map((x) => (x.id === t.id ? { ...x, status } : x)))
    const { error } = await supabase.from('tasks').update({ status, completed_at: status === 'done' ? new Date().toISOString() : null }).eq('id', t.id)
    if (error) { setError(error.message); load() }
  }
  async function addQuick(e) {
    e.preventDefault()
    const form = e.currentTarget
    const title = new FormData(form).get('title').toString().trim()
    if (!title) return
    const { data, error } = await supabase.from('tasks').insert({ title, assignee_id: me.id, assignee_email: me.email }).select().single()
    if (error) setError(error.message); else { setTasks((ts) => [...ts, data]); form.reset() }
  }

  return (
    <div>
      <PageHeader title="Projects" sub={projects ? `${projects.length} project${projects.length === 1 ? '' : 's'} · ${openCount} open task${openCount === 1 ? '' : 's'}` : 'Loading...'}>
        <button onClick={() => setModal('task')} className={btnGhost}><Icon name="plus" className="h-4 w-4" />New task</button>
        <button onClick={() => setModal('project')} className={btnWhite}><Icon name="plus" className="h-4 w-4" />New project</button>
      </PageHeader>
      <ErrorNote error={error} />

      {catNames.length > 2 && (
        <div className="mb-6 flex flex-wrap gap-2">
          {catNames.map((c) => (
            <button key={c} onClick={() => setCat(c)} className={`flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${cat === c ? 'border-snow bg-snow text-ink' : 'border-white/15 text-snow/75 hover:border-white/40'}`}>
              {c !== 'All' && <span className={`h-2 w-2 rounded-full ${cats.colorOf(c)}`} />}{c}
            </button>
          ))}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map((p) => {
            const pt = tasks.filter((t) => t.project_id === p.id)
            const pct = pctDone(pt)
            const late = p.due_date && p.due_date < todayStr() && pct < 100
            return (
              <button key={p.id} onClick={() => navigate(`#/projects/${p.id}`)} className={`${card} p-6 text-left transition-colors hover:border-white/30 hover:bg-white/[0.06]`}>
                <div className="flex items-center justify-between gap-2 text-xs text-snow/60">
                  <span className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${cats.colorOf(p.category)}`} />{p.category || 'Project'}</span>
                  {p.due_date && <span className={`rounded-full px-2.5 py-1 ${late ? 'bg-pink/20 text-pink' : 'bg-white/10'}`}>Due {fmtDate(p.due_date)}</span>}
                </div>
                <h3 className="mt-5 text-2xl font-bold tracking-[-0.03em]">{p.name}</h3>
                <Bar pct={pct} className="mt-6" />
                <p className="mt-3 flex justify-between text-xs text-snow/55"><span>{pt.length ? (pct === 100 ? 'All tasks done' : `${pt.filter((t) => t.status !== 'done').length} open`) : 'No tasks yet'}</span><span>{pt.filter((t) => t.status === 'done').length}/{pt.length}</span></p>
                {p.created_by_email && <p className="mt-4 truncate border-t border-white/10 pt-3 text-xs text-snow/45" title={p.created_by_email}>Created by {p.created_by_email}</p>}
              </button>
            )
          })}
          <button onClick={() => setModal('project')} className="grid min-h-[170px] place-items-center rounded-3xl border border-dashed border-white/15 text-snow/55 hover:border-white/40 hover:text-snow">
            <span className="grid place-items-center gap-2"><Icon name="plus" className="h-6 w-6" />New project</span>
          </button>
        </div>

        <aside className={`${card} p-6`}>
          <h2 className="text-xl font-bold tracking-[-0.03em]">Quick tasks <span className="text-snow/45">{quick.length}</span></h2>
          <div className="mt-3 flex items-center justify-between gap-2">
            <p className="text-sm text-snow/55">Tasks without a project</p>
            <div className="glass flex rounded-full p-0.5 text-xs font-semibold">
              {[[false, 'Mine'], [true, 'All']].map(([v, l]) => <button key={l} onClick={() => setQuickAll(v)} aria-pressed={quickAll === v} className={`rounded-full px-3 py-1 ${quickAll === v ? 'bg-snow text-ink' : 'text-snow/65'}`}>{l}</button>)}
            </div>
          </div>
          <ul className="mt-5 grid gap-1">
            {quick.map((t) => (
              <li key={t.id} className="flex items-center gap-3 rounded-lg py-1.5">
                <input type="checkbox" checked={t.status === 'done'} onChange={() => toggleQuick(t)} aria-label={`Mark ${t.title} done`} className="h-4 w-4 accent-pink" />
                <button onClick={() => setOpenTask(t)} className={`flex-1 text-left ${t.status === 'done' ? 'text-snow/45 line-through' : ''}`}>{t.title}</button>
              </li>
            ))}
          </ul>
          <form onSubmit={addQuick} className="mt-4 flex gap-2">
            <input name="title" maxLength={300} placeholder="Add a quick task" aria-label="Quick task title" className={`${field} py-2 text-sm`} />
            <button className={`${btnWhite} px-4`} aria-label="Add"><Icon name="plus" className="h-4 w-4" /></button>
          </form>
        </aside>
      </div>

      {modal === 'project' && <ProjectModal cats={cats} onClose={() => setModal(null)} onSaved={(p) => { setModal(null); navigate(`#/projects/${p.id}`) }} />}
      {modal === 'task' && <NewTaskModal projects={projects || []} team={team} me={me} onClose={() => setModal(null)} onSaved={() => { setModal(null); load() }} />}
      {openTask && <TaskDetail task={openTask} projects={projects || []} team={team} me={me} isSuper={isSuper} onClose={() => { setOpenTask(null); load() }}
        onChange={(t) => setTasks((ts) => ts.map((x) => (x.id === t.id ? t : x)))}
        onDeleted={(tid) => { setTasks((ts) => ts.filter((t) => t.id !== tid)); setOpenTask(null) }} />}
    </div>
  )
}
