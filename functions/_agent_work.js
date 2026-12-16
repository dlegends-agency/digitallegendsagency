// Projects, tasks and team for the agent API (functions/api/agent.js). Runs with the server key, so every value is
// checked here. There is deliberately no delete.
import { clean } from './_brain.js'
import { teamProfiles } from './_me.js'

export class WorkError extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}
export const READ_ACTIONS = ['projects', 'project', 'tasks', 'task', 'team']
export const WRITE_ACTIONS = ['create_project', 'create_task', 'update_task', 'add_comment', 'check_item']

const STATUS = ['open', 'in_progress', 'blocked', 'done']
const PRIORITY = ['low', 'medium', 'high']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const like = (v) => v.replace(/[\\%_]/g, '\\$&')
const id = (v, name) => { if (!UUID.test(String(v || ''))) throw new WorkError(`Send a valid "${name}".`); return String(v) }
const oneOf = (v, list, name) => { if (!list.includes(v)) throw new WorkError(`"${name}" must be one of: ${list.join(', ')}.`); return v }
const date = (v) => {
  if (v === '' || v === null || v === undefined) return null
  const real = /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
  if (!real) throw new WorkError('"due_date" must be a real date as YYYY-MM-DD.')
  return v
}

async function must(query) {
  const { data, error } = await query
  if (!error) return data
  console.error('agent work', error.message)
  if (/permission denied/i.test(error.message)) throw new WorkError('The database has not allowed this yet. Run supabase/add-agent-api.sql in the Supabase SQL Editor.', 424)
  throw new WorkError('The database request failed. Check the values sent and try again.', 424)
}

async function team(env, db) {
  const admins = await must(db.from('admins').select('user_id,role'))
  const { data, error } = await db.auth.admin.listUsers({ perPage: 200 })
  if (error) throw new WorkError('The team list could not be read.', 424)
  const users = new Map(data.users.map((u) => [u.id, u]))
  const profiles = await teamProfiles(env, admins.map((a) => a.user_id))
  return admins.filter((a) => users.has(a.user_id)).map((a) => {
    const u = users.get(a.user_id)
    const p = profiles.get(a.user_id)
    return { id: a.user_id, name: u.user_metadata?.full_name || u.email.split('@')[0], email: u.email, role: a.role, job_title: p?.job_title || undefined, responsibilities: p?.responsibilities || undefined }
  })
}

// The task columns for an assignee given by email or name; empty means nobody.
async function assignee(env, db, value) {
  const wanted = text(value, 200).toLowerCase()
  if (!wanted) return { assignee_id: null, assignee_email: null, assignee_ids: [] }
  const people = await team(env, db)
  const found = people.filter((m) => m.email.toLowerCase() === wanted || m.name.toLowerCase() === wanted)
  if (found.length !== 1) throw new WorkError(`No single team member matches "${text(value, 200)}". Use one of these emails: ${people.map((m) => m.email).join(', ')}.`)
  return { assignee_id: found[0].id, assignee_email: found[0].email, assignee_ids: [found[0].id] }
}

// Databases without the multiple-assignee column simply save the single assignee.
async function save(build, row) {
  let res = await build(row)
  if (res.error && /assignee_ids/.test(res.error.message)) { const { assignee_ids: _unused, ...rest } = row; res = await build(rest) }
  return must(Promise.resolve(res))
}

const shape = (t, names, max = 300) => ({
  id: t.id, title: t.title, status: t.status, priority: t.priority, due_date: t.due_date,
  project_id: t.project_id, project: names.get(t.project_id), assignee: t.assignee_email || null,
  description: t.description ? clean(t.description).slice(0, max) : null,
  created_at: t.created_at, completed_at: t.completed_at,
})
const projectNames = async (db) => new Map((await must(db.from('projects').select('id,name').limit(1000))).map((p) => [p.id, p.name]))
const findTask = async (db, value) => {
  const [task] = await must(db.from('tasks').select('*').eq('id', id(value, 'id')).limit(1))
  if (!task) throw new WorkError('That task was not found.', 404)
  return task
}

export async function work(env, db, agent, action, body) {
  const author = `${agent}@api`

  if (action === 'team') return { team: await team(env, db) }

  if (action === 'projects') {
    const query = text(body.query, 200)
    let q = db.from('projects').select('*').order('created_at', { ascending: false }).limit(500)
    if (query) q = q.ilike('name', `%${like(query)}%`)
    const projects = await must(q)
    const tasks = []
    for (let from = 0; from < 5000; from += 1000) {
      const page = await must(db.from('tasks').select('project_id,status').is('archived_at', null).order('created_at').range(from, from + 999))
      tasks.push(...page)
      if (page.length < 1000) break
    }
    return { projects: projects.map((p) => {
      const own = tasks.filter((t) => t.project_id === p.id)
      return { id: p.id, name: p.name, category: p.category, due_date: p.due_date, description: p.description ? clean(p.description).slice(0, 500) : null, total_tasks: own.length, open_tasks: own.filter((t) => t.status !== 'done').length }
    }) }
  }

  if (action === 'project') {
    const [p] = await must(db.from('projects').select('*').eq('id', id(body.id, 'id')).limit(1))
    if (!p) throw new WorkError('That project was not found.', 404)
    const tasks = await must(db.from('tasks').select('*').eq('project_id', p.id).is('archived_at', null).order('created_at', { ascending: false }).limit(500))
    const names = new Map([[p.id, p.name]])
    return { project: { id: p.id, name: p.name, category: p.category, due_date: p.due_date, description: p.description ? clean(p.description) : null }, tasks: tasks.map((t) => shape(t, names)) }
  }

  if (action === 'tasks') {
    const limit = Math.min(Math.max(Number.parseInt(body.limit, 10) || 50, 1), 200)
    const offset = Math.max(Number.parseInt(body.offset, 10) || 0, 0)
    let q = db.from('tasks').select('*').is('archived_at', null).order('created_at', { ascending: false }).range(offset, offset + limit - 1)
    if (body.project_id) q = q.eq('project_id', id(body.project_id, 'project_id'))
    if (body.status) q = q.eq('status', oneOf(body.status, STATUS, 'status'))
    else if (body.include_done !== true) q = q.neq('status', 'done')
    if (body.priority) q = q.eq('priority', oneOf(body.priority, PRIORITY, 'priority'))
    if (body.due_before) q = q.lte('due_date', date(body.due_before))
    if (text(body.query, 200)) q = q.ilike('title', `%${like(text(body.query, 200))}%`)
    if (body.assignee) q = q.eq('assignee_id', (await assignee(env, db, body.assignee)).assignee_id)
    const [tasks, names] = await Promise.all([must(q), projectNames(db)])
    return { tasks: tasks.map((t) => shape(t, names)), limit, offset, more: tasks.length === limit }
  }

  if (action === 'task') {
    const task = await findTask(db, body.id)
    const [steps, comments, names] = await Promise.all([
      must(db.from('task_checklist_items').select('id,text,done').eq('task_id', task.id).order('position')),
      must(db.from('task_comments').select('body,author_email,created_at').eq('task_id', task.id).order('created_at')),
      projectNames(db),
    ])
    return { task: { ...shape(task, names, 5000), checklist: steps.map((s) => ({ id: s.id, text: clean(s.text), done: s.done })), comments: comments.map((c) => ({ author: c.author_email, at: c.created_at, body: clean(c.body) })) } }
  }

  if (action === 'create_project') {
    const name = text(body.name, 200)
    if (!name) throw new WorkError('Send a project "name".')
    const [same] = await must(db.from('projects').select('id').ilike('name', like(name)).limit(1))
    if (same) return { id: same.id, created: false, note: 'A project with this name already exists.' }
    const row = await must(db.from('projects').insert({ name, description: clean(text(body.description, 5000)) || null, category: text(body.category, 60) || null, due_date: date(body.due_date), created_by_email: author }).select('id').single())
    return { id: row.id, created: true }
  }

  if (action === 'create_task') {
    const title = text(body.title, 300)
    if (!title) throw new WorkError('Send a task "title".')
    const status = body.status ? oneOf(body.status, STATUS, 'status') : 'open'
    const project_id = body.project_id ? id(body.project_id, 'project_id') : null
    if (project_id && !(await must(db.from('projects').select('id').eq('id', project_id).limit(1))).length) throw new WorkError('That project was not found.', 404)
    // An agent that retries after a timeout must not create the same task twice.
    let recent = db.from('tasks').select('id').eq('title', title).eq('created_by_email', author).gte('created_at', new Date(Date.now() - 10 * 60e3).toISOString())
    recent = project_id ? recent.eq('project_id', project_id) : recent.is('project_id', null)
    const [again] = await must(recent.limit(1))
    if (again) return { id: again.id, created: false, note: 'The same task was created in the last 10 minutes.' }
    const row = {
      title, status, project_id,
      description: clean(text(body.description, 5000)) || null,
      priority: body.priority ? oneOf(body.priority, PRIORITY, 'priority') : 'medium',
      due_date: date(body.due_date),
      completed_at: status === 'done' ? new Date().toISOString() : null,
      created_by_email: author,
      ...(body.assignee ? await assignee(env, db, body.assignee) : {}),
    }
    const task = await save((r) => db.from('tasks').insert(r).select('id').single(), row)
    const steps = (Array.isArray(body.checklist) ? body.checklist : []).map((x) => clean(text(x, 300))).filter(Boolean).slice(0, 30)
    let warning
    if (steps.length) {
      const { error } = await db.from('task_checklist_items').insert(steps.map((s, position) => ({ task_id: task.id, text: s, position })))
      if (error) { console.error('agent checklist', error.message); warning = 'The task was created, but its checklist was not saved.' }
    }
    return { id: task.id, created: true, warning }
  }

  if (action === 'update_task') {
    const task = await findTask(db, body.id)
    const row = {}
    if ('title' in body) { row.title = text(body.title, 300); if (!row.title) throw new WorkError('"title" cannot be empty.') }
    if ('description' in body) row.description = clean(text(body.description, 5000)) || null
    if ('status' in body) { row.status = oneOf(body.status, STATUS, 'status'); if (row.status !== task.status) row.completed_at = row.status === 'done' ? new Date().toISOString() : null }
    if ('priority' in body) row.priority = oneOf(body.priority, PRIORITY, 'priority')
    if ('due_date' in body) row.due_date = date(body.due_date)
    if ('project_id' in body) row.project_id = body.project_id ? id(body.project_id, 'project_id') : null
    if ('assignee' in body) Object.assign(row, await assignee(env, db, body.assignee))
    if (!Object.keys(row).length) throw new WorkError('Send at least one field to change.')
    await save((r) => db.from('tasks').update(r).eq('id', task.id).select('id'), row)
    return { id: task.id, updated: Object.keys(row).filter((k) => !['completed_at', 'assignee_id', 'assignee_ids'].includes(k)).map((k) => (k === 'assignee_email' ? 'assignee' : k)) }
  }

  if (action === 'add_comment') {
    const task = await findTask(db, body.id)
    const comment = clean(text(body.body, 5000))
    if (!comment) throw new WorkError('Send the comment as "body".')
    await must(db.from('task_comments').insert({ task_id: task.id, body: comment, author_email: author }))
    return { id: task.id, commented: true }
  }

  if (action === 'check_item') {
    if (typeof body.done !== 'boolean') throw new WorkError('Send "done" as true or false.')
    const rows = await must(db.from('task_checklist_items').update({ done: body.done }).eq('id', id(body.item_id, 'item_id')).select('id'))
    if (!rows.length) throw new WorkError('That checklist item was not found.', 404)
    return { item_id: body.item_id, done: body.done }
  }

  throw new WorkError('Unknown action.')
}
