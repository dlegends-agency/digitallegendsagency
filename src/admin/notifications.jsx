import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useTeam } from './data'
import TaskDetail from './TaskDetail'
import { Avatar, Icon, ErrorNote, fmtDateTime } from './ui'

// The signed-in person's notifications, refreshed every 30 seconds and when the tab is shown again.
export function useNotifications(userId) {
  const [items, setItems] = useState([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(50)
    if (error) setError(/schema cache|does not exist|permission denied|PGRST205/i.test(error.message) ? 'Notifications are not set up yet. Run supabase/add-notifications.sql in the Supabase SQL Editor, then refresh.' : error.message)
    else { setError(''); setItems(data) }
  }, [userId])

  useEffect(() => {
    load()
    const id = setInterval(load, 30000)
    document.addEventListener('visibilitychange', load)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', load) }
  }, [load])

  async function markRead(ids) {
    if (!ids.length) return
    const read_at = new Date().toISOString()
    setItems((list) => list.map((n) => (ids.includes(n.id) ? { ...n, read_at } : n)))
    const { error } = await supabase.from('notifications').update({ read_at }).in('id', ids)
    if (error) { setError(error.message); load() }
  }

  return { items, error, unread: items.filter((n) => !n.read_at).length, markRead, reload: load }
}

export function NotificationPanel({ notes, me, isSuper, onClose }) {
  const { team } = useTeam()
  const [task, setTask] = useState(null)
  const [projects, setProjects] = useState([])
  const [error, setError] = useState('')
  const { reload } = notes

  useEffect(() => { reload() }, [reload])
  useEffect(() => {
    // While a task is open, Escape belongs to the task window.
    const onKey = (e) => e.key === 'Escape' && !task && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [task, onClose])

  async function open(n) {
    if (!n.read_at) notes.markRead([n.id])
    if (n.kind === 'brief' || n.kind === 'automation') { onClose(); window.location.hash = n.kind === 'brief' ? '#/today' : '#/ai'; return }
    if (!n.task_id) return
    const [t, p] = await Promise.all([
      supabase.from('tasks').select('*').eq('id', n.task_id).maybeSingle(),
      supabase.from('projects').select('id,name').order('name'),
    ])
    if (!t.data) { setError('That task could not be opened. It may have been deleted.'); return }
    setError(''); setProjects(p.data || []); setTask(t.data)
  }

  const who = (email) => (email === 'donna' ? { full_name: 'Donna', email } : team.find((m) => m.email === email) || (email ? { email } : null))

  return (
    <>
      <div className="fixed inset-0 z-[90] flex justify-end bg-black/70 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <aside role="dialog" aria-modal="true" aria-label="Notifications" className="h-full w-full max-w-md overflow-y-auto border-l border-white/12 bg-[#0a0b22] p-4 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold tracking-[-0.03em]">Notifications</h2>
            <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full text-snow/60 hover:bg-white/10 hover:text-snow"><Icon name="x" /></button>
          </div>
          {notes.unread > 0 && <button onClick={() => notes.markRead(notes.items.filter((n) => !n.read_at).map((n) => n.id))} className="mt-2 text-xs text-snow/55 underline decoration-white/20 underline-offset-4 hover:text-snow">Mark all as read</button>}
          <ErrorNote error={error || notes.error} />
          {!notes.items.length && !notes.error && <p className="mt-6 text-sm text-snow/50">Nothing yet. You will see it here when someone assigns you a task or tags you.</p>}
          <ul className="mt-4 grid gap-2">
            {notes.items.map((n) => {
              const p = who(n.actor_email)
              return (
                <li key={n.id}>
                  <button onClick={() => open(n)} className={`flex w-full gap-3 rounded-2xl border p-3 text-left hover:bg-white/10 ${n.read_at ? 'border-white/10 bg-white/[0.02]' : 'border-pink/50 bg-pink/10'}`}>
                    <Avatar person={p} size="h-9 w-9" text="text-sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm"><span className="font-semibold">{p?.full_name || p?.email || 'Someone'}</span> <span className="text-snow/75">{n.message}</span></span>
                      <span className="mt-1 block text-xs text-snow/45">{fmtDateTime(n.created_at)}</span>
                    </span>
                    {!n.read_at && <span aria-label="Unread" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-pink" />}
                  </button>
                </li>
              )
            })}
          </ul>
        </aside>
      </div>
      {task && <TaskDetail task={task} projects={projects} team={team} me={me} isSuper={isSuper} onClose={() => setTask(null)}
        onChange={() => {}} onDeleted={() => { setTask(null); reload() }} />}
    </>
  )
}
