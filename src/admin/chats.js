import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

const problem = (m) => (/schema cache|does not exist|permission denied|PGRST205/i.test(m || '')
  ? 'Chats are not being saved yet. Run supabase/add-chats.sql in the Supabase SQL Editor, then refresh.'
  : `This chat was not saved: ${m}`)
const titleOf = (messages) => (messages.find((m) => m.role === 'user')?.content || 'Chat').replace(/\s+/g, ' ').slice(0, 80)

// The open conversation plus the saved ones. Every change is stored as it happens.
export function useChats() {
  const [list, setList] = useState([])
  const [open, setOpen] = useState(() => ({ id: crypto.randomUUID(), messages: [] }))
  const [error, setError] = useState('')
  const current = useRef(open.id)
  const cache = useRef(new Map()) // latest messages of each chat touched, even after switching away
  const queue = useRef(Promise.resolve())

  const refresh = useCallback(async () => {
    const { data, error } = await supabase.from('donna_chats').select('id,title,updated_at').order('updated_at', { ascending: false }).limit(100)
    if (error) setError(problem(error.message)); else setList(data || [])
  }, [])
  useEffect(() => { refresh() }, [refresh])

  const show = (id, messages) => { current.current = id; setOpen({ id, messages }) }

  // Sets the messages of one chat and saves them, one write at a time.
  const commit = useCallback((id, messages) => {
    cache.current.set(id, messages)
    if (current.current === id) setOpen({ id, messages })
    queue.current = queue.current.then(async () => {
      const latest = cache.current.get(id)
      if (!latest) return // deleted meanwhile
      const { error } = await supabase.from('donna_chats').upsert({ id, title: titleOf(latest), messages: latest })
      if (error) setError(problem(error.message)); else { setError(''); await refresh() }
    })
  }, [refresh])

  // Records that a suggestion was acted on, so reopening the chat does not offer it again.
  const mark = useCallback((id, index, key, n) => {
    const messages = cache.current.get(id)
    if (!messages) return
    commit(id, messages.map((m, i) => (i === index ? { ...m, [key]: [...new Set([...(m[key] || []), n])] } : m)))
  }, [commit])

  async function load(id) {
    if (cache.current.has(id)) { show(id, cache.current.get(id)); return }
    const { data, error } = await supabase.from('donna_chats').select('messages').eq('id', id).maybeSingle()
    if (error || !data) { setError(error ? problem(error.message) : 'That chat no longer exists.'); return }
    cache.current.set(id, data.messages)
    show(id, data.messages)
  }
  const start = () => show(crypto.randomUUID(), [])
  async function remove(id) {
    const { error } = await supabase.from('donna_chats').delete().eq('id', id)
    if (error) { setError(problem(error.message)); return }
    cache.current.delete(id)
    setList((l) => l.filter((c) => c.id !== id))
    if (current.current === id) start()
  }

  return { list, open, error, commit, mark, load, start, remove }
}
