import { useEffect, useRef, useState } from 'react'
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { supabase } from '../lib/supabase'
import { field, card, btnGhost, ErrorNote, PageHeader, todayStr, fmtDate, PRIORITY } from './ui'

const IDEAS = [
  ['Daily recap', 'Summarise what is in progress and what was finished recently.'],
  ['What is overdue?', 'List overdue tasks and who is on each one.'],
  ['Plan my day', 'Look at the open tasks and suggest what the team should do first today.'],
  ['Plan a project', 'Propose a short task list for launching a new client website.'],
]

// Replies are shown as formatted text only: no images or other things that could load from elsewhere.
const render = (md) => DOMPurify.sanitize(marked.parse(md), { ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'del', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'code', 'pre', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr'], ALLOWED_ATTR: [] })

function Proposal({ task, me }) {
  const [state, setState] = useState('')
  const [error, setError] = useState('')
  async function create() {
    setState('saving'); setError('')
    const { error } = await supabase.from('tasks').insert({
      title: task.title.slice(0, 300),
      description: task.description?.slice(0, 5000) || null,
      priority: PRIORITY[task.priority] ? task.priority : 'medium',
      due_date: /^\d{4}-\d{2}-\d{2}$/.test(task.due_date) ? task.due_date : null,
      project_id: task.project_id || null,
      // A task with no project is a quick task, so give it to the person who approved it.
      ...(task.project_id ? {} : { assignee_id: me.id, assignee_email: me.email }),
    })
    if (error) { setState(''); setError(error.message) } else setState('done')
  }
  return (
    <li className="rounded-2xl border border-white/12 bg-white/[0.04] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{task.title}</p>
          {task.description && <p className="mt-1 text-sm text-snow/60">{task.description}</p>}
          <p className="mt-2 text-xs capitalize text-snow/45">{task.priority} priority{task.due_date ? ` · Due ${fmtDate(task.due_date)}` : ''}</p>
        </div>
        <button onClick={create} disabled={!!state} className={btnGhost}>{state === 'done' ? 'Created' : state === 'saving' ? 'Creating...' : 'Create task'}</button>
      </div>
      <ErrorNote error={error} />
    </li>
  )
}

export default function AI({ me }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [includeDocs, setIncludeDocs] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const end = useRef(null)

  useEffect(() => { if (messages.length) end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages, busy])

  async function ask(question) {
    question = question.trim()
    if (!question || busy) return
    const next = [...messages, { role: 'user', content: question }]
    setMessages(next); setInput(''); setBusy(true); setError('')
    try {
      const { data } = await supabase.auth.getSession()
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token || ''}` },
        body: JSON.stringify({
          today: todayStr(),
          includeDocs,
          // Earlier proposals go back as text so follow-up questions make sense.
          messages: next.map((m) => ({ role: m.role, content: [m.content, m.tasks?.length ? `Proposed tasks: ${m.tasks.map((t) => t.title).join('; ')}` : ''].filter(Boolean).join('\n\n') })),
        }),
      })
      const out = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null
      if (!out) throw new Error('The AI service is only available on the deployed site, not on this server.')
      if (!res.ok) throw new Error(out.error || 'Something went wrong.')
      setMessages([...next, { role: 'assistant', content: out.reply, tasks: out.tasks }])
    } catch (e) {
      // Put the question back so it can be sent again.
      setMessages(messages); setInput(question); setError(e.message)
    }
    setBusy(false)
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="AI" sub="Ask about your projects and tasks, or have it draft new ones.">
        {messages.length > 0 && <button onClick={() => { setMessages([]); setError('') }} disabled={busy} className={btnGhost}>New chat</button>}
      </PageHeader>

      <div className="grid gap-4" aria-live="polite">
        {messages.map((m, i) => (m.role === 'user'
          ? <p key={i} className="justify-self-end whitespace-pre-wrap rounded-2xl rounded-br-sm bg-white/10 px-4 py-3">{m.content}</p>
          : (
            <div key={i} className="min-w-0">
              {m.content && <div className={`${card} overflow-x-auto p-5 leading-relaxed [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-bold [&_h3]:font-bold [&_li]:ml-5 [&_ol]:list-decimal [&_p+p]:mt-3 [&_td]:border [&_td]:border-white/15 [&_td]:px-3 [&_td]:py-1.5 [&_th]:border [&_th]:border-white/15 [&_th]:px-3 [&_th]:py-1.5 [&_ul]:list-disc`} dangerouslySetInnerHTML={{ __html: render(m.content) }} />}
              {m.tasks?.length > 0 && <ul className="mt-3 grid gap-2">{m.tasks.map((t, n) => <Proposal key={n} task={t} me={me} />)}</ul>}
            </div>
          )))}
        {busy && <p className="text-sm text-snow/55">Thinking...</p>}
        <div ref={end} />
      </div>

      <ErrorNote error={error} />

      <form onSubmit={(e) => { e.preventDefault(); ask(input) }} className={`${card} mt-4 p-3`}>
        <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={3} maxLength={8000} aria-label="Ask the assistant" placeholder="Ask a question, or say what tasks you need. Enter sends."
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(input) } }}
          className={`${field} resize-y border-transparent bg-transparent`} />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm text-snow/60"><input type="checkbox" checked={includeDocs} onChange={(e) => setIncludeDocs(e.target.checked)} className="accent-pink" />Include team docs</label>
          <button disabled={busy || !input.trim()} className="pill-white rounded-full px-5 py-2 text-sm font-semibold disabled:opacity-50">Ask</button>
        </div>
      </form>
      <p className="mt-2 text-xs text-snow/40">Your question and workspace tasks are sent to OpenRouter and the AI model provider to get an answer. Answers can be wrong, so check them.</p>

      {!messages.length && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {IDEAS.map(([name, prompt]) => (
            <button key={name} onClick={() => ask(prompt)} disabled={busy} className={`${card} p-4 text-left hover:border-white/30`}>
              <span className="block font-semibold">{name}</span><span className="mt-1 block text-sm text-snow/50">{prompt}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
