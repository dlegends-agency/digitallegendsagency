// Donna's memory: searching and reading projects, tasks, docs, meeting notes, brain notes and the person's own
// chats. Every read uses the signed-in person's access, and password-like text is removed before Donna sees it.
import { clean } from './_brain.js'
import { driveSearch, driveRead, DriveError } from './_drive.js'

const SECRET_COLUMN = /pass|pwd|secret|pin\b|token|api.?key|key\b|credential/i
export function docText(doc) {
  const parts = (doc.blocks || []).map((b) => {
    if (b.type === 'table') {
      const hidden = b.columns.map((c) => SECRET_COLUMN.test(c))
      return [b.columns.join(' | '), ...b.rows.map((r) => (r.some((v) => SECRET_COLUMN.test(v)) ? '[row hidden]' : r.map((v, i) => (hidden[i] ? '[hidden]' : v)).join(' | ')))].join('\n')
    }
    return String(b.text || '').split('\n').map((line) => (SECRET_COLUMN.test(line) ? '[line hidden]' : line)).join('\n')
  })
  return `## ${doc.title}\n${parts.join('\n\n')}`
}

const KINDS = ['task', 'project', 'doc', 'meeting', 'note', 'chat']
const fn = (name, description, properties) => ({ type: 'function', function: { name, description, loose: true, parameters: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties } } })
export const MEMORY_SEARCH_TOOLS = [
  fn('search_memory', 'Search the company memory (projects, tasks with comments and checklists, docs, meeting notes, brain notes and this person\'s earlier chats with you). Returns matching items with short extracts.', {
    query: { type: 'string', description: 'a few distinctive words, names or topics' },
    kind: { type: 'string', enum: ['all', ...KINDS] },
  }),
  fn('read_memory', 'Read one item from the memory in full, using the kind and id from search_memory or from the catalogue.', {
    kind: { type: 'string', enum: KINDS },
    id: { type: 'string' },
  }),
]

export const DRIVE_TOOLS = [
  fn('search_drive', 'Search the Google Drive files shared with this workspace (project files, meeting notes and transcripts, sheets, slides). Returns file names and ids.', { query: { type: 'string', description: 'a few distinctive words from the file name or its text' } }),
  fn('read_drive', 'Read one Google Drive file in full (Docs, Sheets, Slides or plain text), using an id from search_drive.', { id: { type: 'string' } }),
]

const must = async (query) => { const { data, error } = await query; if (error) throw new Error(error.message); return data || [] }

// Loads items of one kind as { id, title, text }, with as few requests as possible.
async function load(db, kind, ids) {
  if (kind === 'task') {
    const [tasks, comments, steps] = await Promise.all([
      must(db.from('tasks').select('*').in('id', ids)),
      must(db.from('task_comments').select('task_id,body,author_email,created_at').in('task_id', ids).order('created_at')),
      must(db.from('task_checklist_items').select('task_id,text,done').in('task_id', ids)),
    ])
    return tasks.map((t) => ({ id: t.id, title: t.title, text: clean([
      `Status: ${t.status}. Priority: ${t.priority}. Due: ${t.due_date || 'none'}. Created ${t.created_at?.slice(0, 10)}${t.completed_at ? `, completed ${t.completed_at.slice(0, 10)}` : ''}.`,
      t.description || '',
      ...steps.filter((s) => s.task_id === t.id).map((s) => `[${s.done ? 'x' : ' '}] ${s.text}`),
      ...comments.filter((c) => c.task_id === t.id).map((c) => `Comment ${c.created_at?.slice(0, 10)} by ${String(c.author_email || '').split('@')[0]}: ${c.body}`),
    ].join('\n')) }))
  }
  if (kind === 'project') {
    const [projects, tasks] = await Promise.all([must(db.from('projects').select('*').in('id', ids)), must(db.from('tasks').select('project_id,title,status,due_date,completed_at').in('project_id', ids).limit(1000))])
    return projects.map((p) => {
      const own = tasks.filter((t) => t.project_id === p.id)
      const done = own.filter((t) => t.status === 'done').length
      return { id: p.id, title: p.name, text: clean([`Due: ${p.due_date || 'none'}. Progress: ${done} of ${own.length} tasks done.`, p.description || '', ...own.map((t) => `- ${t.title} (${t.status}${t.due_date ? `, due ${t.due_date}` : ''}${t.completed_at ? `, done ${t.completed_at.slice(0, 10)}` : ''})`)].join('\n')) }
    })
  }
  if (kind === 'doc') return (await must(db.from('docs').select('id,title,blocks').in('id', ids).eq('is_private', false))).map((d) => ({ id: d.id, title: d.title, text: docText(d) }))
  if (kind === 'meeting') return (await must(db.from('meeting_notes').select('drive_id,name,meeting_date,content').in('drive_id', ids))).map((m) => ({ id: m.drive_id, title: `${m.name} (${m.meeting_date})`, text: clean(m.content) }))
  if (kind === 'note') return (await must(db.from('brain_notes').select('id,title,body').in('id', ids))).map((n) => ({ id: n.id, title: n.title, text: clean(n.body) }))
  return (await must(db.from('donna_chats').select('id,title,messages,updated_at').in('id', ids))).map((c) => ({ id: c.id, title: `${c.title} (${c.updated_at?.slice(0, 10)})`, text: clean((c.messages || []).map((m) => `${m.role === 'user' ? 'Person' : 'Donna'}: ${m.content}`).join('\n')) }))
}

// The part of a text around the first words searched for.
export function extract(text, query, size = 600) {
  const lower = text.toLowerCase()
  const hits = (query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).map((w) => lower.indexOf(w)).filter((i) => i >= 0)
  const start = Math.max(0, (hits.length ? Math.min(...hits) : 0) - 150)
  return `${start ? '…' : ''}${text.slice(start, start + size)}${start + size < text.length ? '…' : ''}`
}

// Runs Donna's memory tools for one request and remembers what she opened.
export function memory(db, blocked = new Set(), env = null) {
  const drive = !!env?.GOOGLE_SERVICE_ACCOUNT && !blocked.has('drive')
  const used = new Set()
  const setup = (m) => (/donna_search|meeting_notes|schema cache|PGRST/i.test(m) ? 'The memory search is not set up yet. Tell the person to run supabase/add-memory.sql.' : 'The memory could not be read.')
  return {
    used,
    drive,
    names: [...MEMORY_SEARCH_TOOLS, ...(drive ? DRIVE_TOOLS : [])].map((t) => t.function.name),
    async run(name, input) {
      try {
        if (name === 'search_drive') { const out = await driveSearch(env, input.query); return out }
        if (name === 'read_drive') { const out = await driveRead(env, input.id); used.add(out.split('\n')[0]); return out }
        if (name === 'search_memory') {
          const query = String(input.query || '').slice(0, 300)
          if (blocked.has(input.kind)) return `Items of this kind are not shared with this assistant.`
          const found = (await must(db.rpc('donna_search', { q: query, only_kind: KINDS.includes(input.kind) ? input.kind : 'all', max_results: blocked.size ? 24 : 12 }))).filter((f) => !blocked.has(f.kind)).slice(0, 12)
          if (!found.length) return 'Nothing matched. Try other words.'
          const items = new Map()
          await Promise.all([...new Set(found.map((f) => f.kind))].map(async (kind) => {
            for (const item of await load(db, kind, found.filter((f) => f.kind === kind).map((f) => f.id))) items.set(`${kind}:${item.id}`, item)
          }))
          return found.map((f) => { const item = items.get(`${f.kind}:${f.id}`); return item && `[${f.kind} id=${f.id}] ${item.title}\n${extract(item.text, query)}` }).filter(Boolean).join('\n\n')
        }
        if (blocked.has(input.kind)) return 'Items of this kind are not shared with this assistant.'
        const [item] = await load(db, input.kind, [String(input.id)])
        if (!item) return 'That item was not found.'
        used.add(item.title)
        return `${item.title}\n${item.text.slice(0, 60000)}${item.text.length > 60000 ? '\n[the rest did not fit]' : ''}`
      } catch (error) {
        console.error('memory', name, error)
        if (error instanceof DriveError) return error.message
        return setup(String(error.message))
      }
    },
  }
}
