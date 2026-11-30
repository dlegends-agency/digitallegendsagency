import { supabase } from '../lib/supabase'
import { Icon } from './ui'

const BUCKET = 'task-files'
const MAX_MB = 10
const TYPES = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', csv: 'text/csv', xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}
export const ACCEPT = Object.keys(TYPES).map((x) => `.${x}`).join(',')
const ext = (name) => name.split('.').pop().toLowerCase()
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

// Returns a message for the first file that cannot be uploaded, or '' if all are fine.
export function checkFiles(files) {
  for (const f of files) {
    if (!TYPES[ext(f.name)]) return `"${f.name}" is not supported. Use an image, PDF, Excel or CSV file.`
    if (f.size > MAX_MB * 1048576) return `"${f.name}" is larger than ${MAX_MB} MB.`
  }
  return ''
}

// Adds a temporary signed link to each row (the bucket is private).
async function withUrls(rows) {
  if (!rows.length) return rows
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.path), 3600)
  return rows.map((r) => ({ ...r, url: data?.find((d) => d.path === r.path)?.signedUrl }))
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

export const removeStored = (files) => (files.length ? supabase.storage.from(BUCKET).remove(files.map((f) => f.path)) : Promise.resolve({}))

export function FileList({ files, onRemove }) {
  if (!files.length) return null
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id} className="flex max-w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-2 text-sm">
          <a href={f.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-3 hover:text-pink">
            {f.mime?.startsWith('image/') && f.url
              ? <img src={f.url} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
              : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-white/10 text-[10px] font-bold uppercase">{ext(f.name).slice(0, 4)}</span>}
            <span className="min-w-0"><span className="block max-w-48 truncate font-semibold">{f.name}</span><span className="text-xs text-snow/45">{fmtSize(f.size || 0)}</span></span>
          </a>
          {onRemove && <button type="button" onClick={() => onRemove(f)} aria-label={`Delete ${f.name}`} className="shrink-0 p-1 text-snow/35 hover:text-pink"><Icon name="trash" className="h-4 w-4" /></button>}
        </li>
      ))}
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
