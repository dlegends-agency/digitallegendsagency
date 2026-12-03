import { linksIn } from './memory'

// Colour and name of each kind of star.
export const TYPES = {
  client: ['Client', '#34d399'],
  project: ['Project', '#3b82f6'],
  person: ['Person', '#f472b6'],
  decision: ['Decision', '#fbbf24'],
  meeting: ['Meeting', '#a78bfa'],
  note: ['Note', '#e5e7eb'],
  task: ['Task', '#22d3ee'],
  doc: ['Document', '#fb923c'],
  missing: ['Not written yet', '#6b7280'],
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const mentions = (text, name) => name && name.length >= 4 && new RegExp(`(^|[^\\p{L}\\p{N}])${escape(name.toLowerCase())}($|[^\\p{L}\\p{N}])`, 'u').test(text)

// Notes and their [[links]]; with work included, also projects, tasks and people, joined by who and what
// they belong to and by being named in a note.
export function buildGraph({ notes = [], projects = [], tasks = [], team = [], docs = [], meetings = [] }, includeWork) {
  const nodes = []
  const links = []
  const byId = new Map()
  const byTitle = new Map()
  const seen = new Set()
  const add = (node) => { if (!byId.has(node.id)) { byId.set(node.id, node); nodes.push(node) } return node }
  const join = (a, b) => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`
    if (a !== b && byId.has(a) && byId.has(b) && !seen.has(key)) { seen.add(key); links.push([a, b]) }
  }

  for (const n of notes) byTitle.set(n.title.toLowerCase(), add({ id: `n:${n.id}`, type: TYPES[n.kind] ? n.kind : 'note', label: n.title, note: n }).id)

  if (includeWork) {
    // A note about a project or person is the same star as that project or person.
    const same = (label, kind) => notes.find((n) => n.kind === kind && n.title.toLowerCase() === label.toLowerCase())
    const projectNode = new Map()
    const personNode = new Map()
    for (const p of projects) {
      const note = same(p.name, 'project')
      projectNode.set(p.id, note ? `n:${note.id}` : add({ id: `p:${p.id}`, type: 'project', label: p.name, project: p }).id)
      if (note) byId.get(`n:${note.id}`).project = p
    }
    for (const m of team) {
      const label = m.full_name || m.email.split('@')[0]
      const note = same(label, 'person')
      personNode.set(m.user_id, note ? `n:${note.id}` : add({ id: `u:${m.user_id}`, type: 'person', label, person: m }).id)
    }
    // Unfinished tasks first, then the most recently finished.
    const live = tasks.filter((t) => !t.archived_at)
    const chosen = [...live.filter((t) => t.status !== 'done'), ...live.filter((t) => t.status === 'done').sort((a, b) => String(b.completed_at).localeCompare(String(a.completed_at)))].slice(0, 300)
    for (const t of chosen) {
      const id = add({ id: `t:${t.id}`, type: 'task', label: t.title, task: t, dim: t.status === 'done' }).id
      if (projectNode.has(t.project_id)) join(id, projectNode.get(t.project_id))
      for (const who of t.assignee_ids?.length ? t.assignee_ids : [t.assignee_id]) if (personNode.has(who)) join(id, personNode.get(who))
    }
    const written = [
      ...docs.map((d) => ({ node: add({ id: `d:${d.id}`, type: 'doc', label: d.title, doc: d }), text: d.title })),
      ...meetings.map((m) => ({ node: add({ id: `g:${m.drive_id}`, type: 'meeting', label: m.name, meeting: m }), text: `${m.name}\n${m.content || ''}` })),
    ]
    for (const { node, text } of written) {
      const lower = text.toLowerCase()
      for (const p of projects) if (mentions(lower, p.name)) join(node.id, projectNode.get(p.id))
      for (const m of team) if (mentions(lower, m.full_name)) join(node.id, personNode.get(m.user_id))
    }
    for (const n of notes) {
      const text = `${n.title}\n${n.body}`.toLowerCase()
      for (const p of projects) if (mentions(text, p.name)) join(`n:${n.id}`, projectNode.get(p.id))
      for (const m of team) if (mentions(text, m.full_name) || mentions(text, m.full_name?.split(' ')[0])) join(`n:${n.id}`, personNode.get(m.user_id))
    }
  }

  for (const n of notes) {
    for (const title of linksIn(n.body)) {
      const target = byTitle.get(title) || add({ id: `m:${title}`, type: 'missing', label: title }).id
      join(`n:${n.id}`, target)
    }
  }

  const degree = new Map()
  for (const [a, b] of links) { degree.set(a, (degree.get(a) || 0) + 1); degree.set(b, (degree.get(b) || 0) + 1) }
  for (const node of nodes) node.degree = degree.get(node.id) || 0
  return { nodes, links }
}
