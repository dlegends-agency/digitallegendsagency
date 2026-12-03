import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { field, Icon } from './ui'

const BUCKET = 'task-files'
const MAX_MB = 10
const TYPES = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf', csv: 'text/csv', xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}
export const ACCEPT = Object.keys(TYPES).map((x) => `.${x}`).join(',')
const ext = (name) => name.split('.').pop().toLowerCase()
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

// Returns a message for the first file that cannot be uploaded, or '' if all are fine.
export function checkFiles(files) {
  for (const f of files) {
    if (!TYPES[ext(f.name)]) return `"${f.name}" is not supported. Use an image, PDF, Word, Excel or CSV file.`
    if (f.size > MAX_MB * 1048576) return `"${f.name}" is larger than ${MAX_MB} MB.`
  }
  return ''
}

// YouTube links are stored as task_files rows too (nothing goes to storage): path ends with the video id.
const YT = 'video/youtube'
const isVideo = (f) => f.mime === YT
const videoId = (f) => f.path.split('/').pop()
export function youtubeId(link) {
  try {
    const u = new URL(/^https?:/i.test(link) ? link : `https://${link}`)
    const host = u.hostname.replace(/^(www|m|music)\./, '')
    const id = host === 'youtu.be' ? u.pathname.split('/')[1]
      : host === 'youtube.com' ? (u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1])
        : null
    return /^[\w-]{11}$/.test(id || '') ? id : null
  } catch { return null }
}
const thumb = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`
const watch = (id) => `https://www.youtube.com/watch?v=${id}`

export async function addVideos(ids, { taskId, authorId }) {
  if (!ids.length) return { rows: [], error: null }
  const { data, error } = await supabase.from('task_files')
    .insert(ids.map((id) => ({ task_id: taskId, name: `YouTube video ${id}`, path: `youtube/${taskId}/${id}`, mime: YT, author_id: authorId }))).select()
  return { rows: await withUrls(data || []), error }
}

// Web links are rows too: the address is the rest of the path after "link/<task>/".
const LINK = 'text/uri-list'
const isLink = (f) => f.mime === LINK
const isStored = (f) => !isVideo(f) && !isLink(f)
const address = (f) => f.path.split('/').slice(2).join('/')

export async function addLinks(links, { taskId, authorId }) {
  if (!links.length) return { error: null }
  const unique = [...new Map(links.map((l) => [l.url, l])).values()]
  const { error } = await supabase.from('task_files')
    .insert(unique.map((l) => ({ task_id: taskId, name: (l.label || l.url).slice(0, 300), path: `link/${taskId}/${l.url}`, mime: LINK, author_id: authorId })))
  return { error }
}

// Adds a link to each row: YouTube for videos, the address for web links, a temporary signed link for files (the bucket is private).
async function withUrls(rows) {
  const stored = rows.filter(isStored)
  const { data } = stored.length ? await supabase.storage.from(BUCKET).createSignedUrls(stored.map((r) => r.path), 3600) : {}
  return rows.map((r) => ({ ...r, url: isVideo(r) ? watch(videoId(r)) : isLink(r) ? (/^https?:\/\//i.test(address(r)) ? address(r) : undefined) : data?.find((d) => d.path === r.path)?.signedUrl }))
}

export async function loadFiles(taskId) {
  const { data, error } = await supabase.from('task_files').select('*').eq('task_id', taskId).order('created_at')
  return { data: error ? [] : await withUrls(data), error }
}

// Uploads one by one. Returns the rows that succeeded, plus the first error.
export async function uploadFiles(files, { taskId, commentId = null, authorId }) {
  const rows = []
  for (const f of files) {
    const mime = TYPES[ext(f.name)]
    const path = `${taskId}/${crypto.randomUUID()}-${f.name.replace(/[^\w.-]+/g, '_').slice(-100)}`
    const up = await supabase.storage.from(BUCKET).upload(path, f, { contentType: mime })
    if (up.error) return { rows: await withUrls(rows), error: up.error }
    const { data, error } = await supabase.from('task_files')
      .insert({ task_id: taskId, comment_id: commentId, name: f.name.slice(-300), path, mime, size: f.size, author_id: authorId }).select().single()
    if (error) { await removeStored([{ path }]); return { rows: await withUrls(rows), error } }
    rows.push(data)
  }
  return { rows: await withUrls(rows), error: null }
}

export async function removeStored(files) {
  const paths = files.filter((f) => !f.mime || isStored(f)).map((f) => f.path)
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths)
}

export function VideoCard({ id, onRemove }) {
  return (
    <li className="relative w-48 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
      <a href={watch(id)} target="_blank" rel="noreferrer" aria-label="Watch on YouTube" className="block">
        <img src={thumb(id)} alt="YouTube video thumbnail" className="aspect-video w-full object-cover" />
        <span className="block px-3 py-2 text-xs font-semibold text-snow/70">Watch on YouTube</span>
      </a>
      {onRemove && <button type="button" onClick={onRemove} aria-label="Remove video" className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1.5 text-white hover:text-pink"><Icon name="trash" className="h-4 w-4" /></button>}
    </li>
  )
}

// Not a <form>, so it can sit inside the New task form.
export function VideoInput({ onAdd }) {
  const [link, setLink] = useState('')
  const [bad, setBad] = useState(false)
  function add() {
    if (!link.trim()) return
    const id = youtubeId(link.trim())
    if (!id) { setBad(true); return }
    setLink(''); setBad(false); onAdd(id)
  }
  return (
    <div>
      <div className="flex gap-2">
        <input value={link} onChange={(e) => { setLink(e.target.value); setBad(false) }} onPaste={(e) => { const id = youtubeId(e.clipboardData.getData('text').trim()); if (id) { e.preventDefault(); setLink(''); setBad(false); onAdd(id) } }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} placeholder="Paste a YouTube link" aria-label="YouTube link" className={`${field} py-2.5 text-sm font-normal normal-case tracking-normal`} />
        <button type="button" onClick={add} className="shrink-0 rounded-full border border-white/15 px-5 text-sm font-semibold hover:bg-white/10">Add</button>
      </div>
      {bad && <p className="mt-1.5 text-xs text-pink">That does not look like a YouTube video link.</p>}
    </div>
  )
}

export function FileList({ files, onRemove }) {
  if (!files.length) return null
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {files.map((f) => (isVideo(f) ? <VideoCard key={f.id} id={videoId(f)} onRemove={onRemove && (() => onRemove(f))} /> : (
        <li key={f.id} className="flex max-w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-2 text-sm">
          <a href={f.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-3 hover:text-pink">
            {f.mime?.startsWith('image/') && f.url
              ? <img src={f.url} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
              : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-white/10 text-[10px] font-bold uppercase">{isLink(f) ? 'link' : ext(f.name).slice(0, 4)}</span>}
            <span className="min-w-0"><span className="block max-w-48 truncate font-semibold">{f.name}</span><span className="block max-w-48 truncate text-xs text-snow/45">{isLink(f) ? address(f).replace(/^https?:\/\//i, '') : fmtSize(f.size || 0)}</span></span>
          </a>
          {onRemove && <button type="button" onClick={() => onRemove(f)} aria-label={`Delete ${f.name}`} className="shrink-0 p-1 text-snow/35 hover:text-pink"><Icon name="trash" className="h-4 w-4" /></button>}
        </li>
      )))}
    </ul>
  )
}

export function FileButton({ label, onPick, disabled }) {
  return (
    <label className={`inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-sm font-semibold text-snow/75 normal-case tracking-normal hover:bg-white/10 hover:text-snow focus-within:border-white/40 ${disabled ? 'pointer-events-none opacity-50' : ''}`}>
      <Icon name="plus" className="h-4 w-4" />{label}
      <input type="file" multiple accept={ACCEPT} disabled={disabled} className="sr-only"
        onChange={(e) => { const list = [...e.target.files]; e.target.value = ''; if (list.length) onPick(list) }} />
    </label>
  )
}
