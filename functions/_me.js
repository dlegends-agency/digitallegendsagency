// Who Donna is talking to: their role, responsibilities and own recent activity, taken from the signed-in
// account. Reads use that person's own access, so they only ever include what they may see themselves.
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL } from './_shared.js'
import { clean } from './_brain.js'

const text = (v, max = 600) => (typeof v === 'string' && v.trim() ? clean(v.trim()).slice(0, max) : undefined)
export const profileOf = (user) => ({
  name: user.user_metadata?.full_name || user.email.split('@')[0],
  job_title: text(user.user_metadata?.job_title, 100),
  responsibilities: text(user.user_metadata?.responsibilities, 1000),
})
export const isOn = (t, id) => (t.assignee_ids?.length ? t.assignee_ids.includes(id) : t.assignee_id === id)

const serviceClient = (env) => (env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(env.SUPABASE_URL || SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : null)

// Job titles and responsibilities of the team, so work goes to the right person. Nothing else about them is read.
export async function teamProfiles(env, ids) {
  const service = serviceClient(env)
  if (!service) return new Map()
  const found = await Promise.all(ids.slice(0, 25).map(async (id) => {
    try {
      const { data } = await service.auth.admin.getUserById(id)
      return data?.user ? [id, profileOf(data.user)] : null
    } catch { return null }
  }))
  return new Map(found.filter(Boolean))
}

export async function aboutMe(env, db, user, role, { tasks, projects }, today) {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 14 * 864e5).toISOString().slice(0, 10)
  const service = serviceClient(env)
  // Regular admins cannot open the activity log, so only their own entries are fetched for them.
  const log = role === 'super_admin' || !service ? db : service
  const rows = async (query) => { try { const { data } = await query; return data || [] } catch { return [] } }
  const [time, timer, comments, notes, jobs, activity] = await Promise.all([
    rows(db.from('time_entries').select('entry_date,minutes,category,note,task_id').eq('user_id', user.id).gte('entry_date', since).order('entry_date', { ascending: false }).limit(100)),
    rows(db.from('timers').select('task_title,started_at').eq('user_id', user.id).limit(1)),
    rows(db.from('task_comments').select('task_id,body,created_at').eq('author_id', user.id).order('created_at', { ascending: false }).limit(10)),
    rows(db.from('notifications').select('message,actor_email,created_at').eq('user_id', user.id).is('read_at', null).order('created_at', { ascending: false }).limit(10)),
    rows(db.from('donna_automations').select('title,frequency,active').eq('user_id', user.id).limit(20)),
    rows(log.from('activity_log').select('summary,created_at').eq('actor_email', user.email).order('created_at', { ascending: false }).limit(20)),
  ])

  const title = new Map(tasks.map((t) => [t.id, t.title]))
  const mine = tasks.filter((t) => !t.archived_at && isOn(t, user.id))
  const open = mine.filter((t) => t.status !== 'done')
  const projectName = new Map(projects.map((p) => [p.id, p.name]))
  const me = {
    ...profileOf(user),
    about: text(user.user_metadata?.bio, 500),
    email: user.email,
    access: role === 'super_admin' ? 'super admin' : 'admin',
    my_open_task_ids: open.map((t) => t.id).slice(0, 100),
    my_numbers: { open: open.length, overdue: open.filter((t) => t.due_date && t.due_date < today).length, due_today: open.filter((t) => t.due_date === today).length, blocked: open.filter((t) => t.status === 'blocked').length },
    my_projects: [...new Set(open.map((t) => projectName.get(t.project_id)).filter(Boolean))],
    finished_last_14_days: mine.filter((t) => t.status === 'done' && t.completed_at >= since).map((t) => t.title).slice(0, 30),
    running_timer: timer[0] ? { task: timer[0].task_title, started: timer[0].started_at } : undefined,
    time_logged_last_14_days: time.map((e) => ({ date: e.entry_date, minutes: e.minutes, category: e.category, task: title.get(e.task_id), note: text(e.note, 100) })).slice(0, 60),
    my_recent_comments: comments.map((c) => ({ task: title.get(c.task_id), when: c.created_at, said: text(c.body, 200) })),
    unread_notifications: notes.map((n) => `${n.actor_email || 'someone'} ${n.message}`),
    my_automations: jobs,
    my_recent_actions: activity.map((a) => `${a.created_at?.slice(0, 10)} ${a.summary}`),
  }
  return `\n<current_user>\n${JSON.stringify(me)}\n</current_user>`
}
