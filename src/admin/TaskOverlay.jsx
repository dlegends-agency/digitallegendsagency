import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useTeam } from './data'
import TaskDetail from './TaskDetail'

// Opens one task in the usual task window from anywhere, given only its id.
export default function TaskOverlay({ taskId, me, isSuper, onClose }) {
  const [task, setTask] = useState(null)
  const [projects, setProjects] = useState([])
  const [missing, setMissing] = useState(false)
  const { team } = useTeam()
  useEffect(() => {
    let live = true
    Promise.all([supabase.from('tasks').select('*').eq('id', taskId).maybeSingle(), supabase.from('projects').select('id,name').order('name')]).then(([t, p]) => {
      if (!live) return
      if (!t.data) { setMissing(true); return }
      setProjects(p.data || []); setTask(t.data)
    })
    return () => { live = false }
  }, [taskId])
  useEffect(() => { if (missing) { window.alert('That task no longer exists.'); onClose() } }, [missing, onClose])
  if (!task) return null
  return <TaskDetail task={task} projects={projects} team={team} me={me} isSuper={isSuper} onClose={onClose} onChange={() => {}} onDeleted={onClose} />
}
