import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'

export const BOOKMARK_LIMIT = 5
const Context = createContext(null)
const notSetUp = (m) => /schema cache|does not exist|PGRST205|PGRST200|permission denied/i.test(m || '')

// The signed-in person's bookmarked tasks (at most five), kept fresh when the tab is used again.
export function BookmarksProvider({ children }) {
  const [items, setItems] = useState([]) // { task_id, task }
  const [message, setMessage] = useState('')
  const [ready, setReady] = useState(true)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('task_bookmarks').select('task_id,created_at,tasks(id,title,status,project_id)').order('created_at')
    if (error) { if (notSetUp(error.message)) setReady(false); return }
    setReady(true)
    setItems(data.filter((b) => b.tasks).map((b) => ({ task_id: b.task_id, task: b.tasks })))
  }, [])
  useEffect(() => {
    load()
    const id = setInterval(load, 60000)
    const seen = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', seen)
    window.addEventListener('dl:bookmarks', load)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', seen); window.removeEventListener('dl:bookmarks', load) }
  }, [load])

  const ids = useMemo(() => new Set(items.map((b) => b.task_id)), [items])
  const toggle = useCallback(async (taskId, task) => {
    setMessage('')
    if (ids.has(taskId)) {
      setItems((list) => list.filter((b) => b.task_id !== taskId))
      const { error } = await supabase.from('task_bookmarks').delete().eq('task_id', taskId)
      if (error) { setMessage(error.message); load() }
      return
    }
    if (items.length >= BOOKMARK_LIMIT) { setMessage(`You can bookmark up to ${BOOKMARK_LIMIT} tasks. Remove one first.`); return }
    if (task) setItems((list) => [...list, { task_id: taskId, task }])
    const { error } = await supabase.from('task_bookmarks').insert({ task_id: taskId })
    if (error) { setMessage(notSetUp(error.message) ? 'Bookmarks are not set up yet. Run supabase/add-bookmarks.sql in the Supabase SQL Editor.' : error.message); load() }
  }, [ids, items.length, load])

  const value = useMemo(() => ({ items, ids, toggle, message, clear: () => setMessage(''), ready, reload: load }), [items, ids, toggle, message, ready, load])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

const none = { items: [], ids: new Set(), toggle: () => {}, message: '', clear: () => {}, ready: false, reload: () => {} }
export const useBookmarks = () => useContext(Context) || none

// A star that adds or removes a task from the bookmarks.
export function BookmarkStar({ task, className = '' }) {
  const { ids, toggle, ready } = useBookmarks()
  if (!ready) return null
  const on = ids.has(task.id)
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); toggle(task.id, { id: task.id, title: task.title, status: task.status, project_id: task.project_id }) }} onPointerDown={(e) => e.stopPropagation()}
      aria-pressed={on} aria-label={on ? 'Remove bookmark' : 'Bookmark this task'} title={on ? 'Remove bookmark' : 'Bookmark this task (up to 5)'}
      className={`grid h-8 w-8 place-items-center rounded-full text-lg leading-none hover:bg-white/10 ${on ? 'text-amber-300' : 'text-snow/35 hover:text-snow'} ${className}`}>{on ? '★' : '☆'}</button>
  )
}
