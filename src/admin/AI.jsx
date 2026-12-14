import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { renderMarkdown, PROSE } from './markdown'
import { supabase } from '../lib/supabase'
import { assigneeColumns, AssigneePicker } from './assignees'
import { useTeam } from './data'
import { remember, brainError } from './memory'
import { useChats } from './chats'
import { syncQuietly } from './memorySync'
import Orb from './Orb'
import { useVoice } from './voice'
import { suggestions } from './suggest'
import { MODES, TaskUpdates, DocProposals, AutomationProposals, AutomationList, Sources } from './donnaWork'
import { checkFiles, uploadFiles, addLinks, FileButton } from './attachments'
import { field, card, btnGhost, ErrorNote, todayStr, fmtDate, fmtDateTime, Icon, PRIORITY } from './ui'

const IDEAS = [
  ['Latest meeting', 'Read the latest meeting document, summarise it, and propose tasks with a project and one assignee for each.', true],
  ['Daily recap', 'Summarise what is in progress and what was finished recently.'],
  ['What is overdue?', 'List overdue tasks and who is on each one.'],
  ['Plan my day', 'Look at the open tasks and suggest what the team should do first today.'],
  ['Plan a project', 'Propose a short task list for launching a new client website.'],
]

const sameName = (member, name) => [member.full_name, member.email.split('@')[0], member.email, member.full_name?.split(' ')[0]]
  .some((x) => x && x.toLowerCase() === name.trim().toLowerCase())

// Saves the extras of a newly created task. Returns a message if something did not make it.
async function addExtras(taskId, { checklist, links, files }, authorId) {
  const problems = []
  if (checklist.length) {
    const { error } = await supabase.from('task_checklist_items').insert(checklist.map((text, position) => ({ task_id: taskId, text: text.slice(0, 300), position })))
    if (error) problems.push(`checklist: ${error.message}`)
  }
  const linked = await addLinks(links, { taskId, authorId })
  if (linked.error) problems.push(`links: ${linked.error.message}`)
  const uploaded = await uploadFiles(files, { taskId, authorId })
  if (uploaded.error) problems.push(`files: ${uploaded.error.message}`)
  return problems.join('; ')
}

const removable = 'flex min-w-0 items-center gap-2 rounded-lg bg-white/[0.05] py-1.5 pl-3 pr-2'

// The brief, checklist and attachments of one suggestion, all editable before it is created.
function Details({ value, onChange }) {
  const { description, checklist, links, files } = value
  const [step, setStep] = useState('')
  const [bad, setBad] = useState('')
  const drop = (key, i) => onChange({ [key]: value[key].filter((_, n) => n !== i) })
  const X = ({ onClick, what }) => <button type="button" onClick={onClick} aria-label={`Remove ${what}`} className="shrink-0 p-1 text-snow/35 hover:text-pink"><Icon name="x" className="h-3.5 w-3.5" /></button>
  function addStep() {
    if (step.trim()) onChange({ checklist: [...checklist, step.trim()] })
    setStep('')
  }
  return (
    <div className="mt-3 grid gap-3 text-sm">
      <textarea value={description} onChange={(e) => onChange({ description: e.target.value })} rows={Math.min(18, Math.max(5, description.split('\n').length + 2))} maxLength={5000} aria-label="Description" className={`${field} resize-y text-sm leading-relaxed`} />
      <div>
        <p className="mb-1.5 font-semibold">Checklist <span className="text-snow/45">{checklist.length}</span></p>
        <ul className="grid gap-1">{checklist.map((c, i) => <li key={`${i}-${c}`} className={removable}><span className="min-w-0 flex-1">{c}</span><X what="step" onClick={() => drop('checklist', i)} /></li>)}</ul>
        <input value={step} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addStep() } }} onBlur={addStep} maxLength={300} placeholder="Add a step" aria-label="Add a checklist step" className={`${field} mt-1.5 py-2 text-sm`} />
      </div>
      <div>
        <p className="mb-1.5 font-semibold">Attachments <span className="text-snow/45">{links.length + files.length}</span></p>
        <ul className="grid gap-1">
          {links.map((l, i) => <li key={l.url} className={removable}><a href={l.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 hover:text-pink"><span className="block truncate">{l.label || l.url}</span><span className="block truncate text-xs text-snow/40">{l.url}</span></a><X what="link" onClick={() => drop('links', i)} /></li>)}
          {files.map((f, i) => <li key={`${f.name}-${i}`} className={removable}><span className="min-w-0 flex-1 truncate">{f.name}</span><X what="file" onClick={() => drop('files', i)} /></li>)}
        </ul>
        <div className="mt-1.5"><FileButton label="Add files or images" onPick={(list) => { const problem = checkFiles(list); setBad(problem); if (!problem) onChange({ files: [...files, ...list] }) }} /></div>
        {bad && <p className="mt-1 text-xs text-pink">{bad}</p>}
      </div>
    </div>
  )
}

// Donna's suggestions. Everything can be changed before anything is created.
function Proposals({ tasks, me, team, projects, meeting, created = [], onCreated }) {
  const [edits, setEdits] = useState({})
  const [warnings, setWarnings] = useState({})
  const [status, setStatus] = useState(() => Object.fromEntries(created.map((i) => [i, 'done']))) // index -> 'saving' | 'done' | error message
  const idsFor = (names) => [...new Set((names || []).map((n) => team.find((m) => sameName(m, n))?.user_id).filter(Boolean))].slice(0, 1) // one owner per task
  const get = (t, i) => ({
    project_id: projects.some((p) => p.id === t.project_id) ? t.project_id : '',
    assignees: idsFor(t.assignees),
    description: t.description || '',
    checklist: t.checklist || [],
    // The meeting the task came from is attached to it.
    links: [...(meeting?.url ? [{ label: `Meeting notes: ${meeting.name}`, url: meeting.url }] : []), ...(t.links || []).filter((l) => l.url !== meeting?.url)],
    files: [],
    ...edits[i],
  })
  const set = (i, patch) => setEdits((e) => ({ ...e, [i]: { ...e[i], ...patch } }))

  async function create(i) {
    if (status[i] === 'saving' || status[i] === 'done') return
    const task = tasks[i]
    const { project_id, assignees, description, checklist, links, files } = get(task, i)
    setStatus((s) => ({ ...s, [i]: 'saving' }))
    // A task with no project and nobody on it would be invisible in quick tasks, so it goes to whoever approved it.
    const ids = assignees.length || project_id ? assignees : [me.id]
    const row = {
      title: task.title.slice(0, 300),
      description: description.trim().slice(0, 5000) || null,
      priority: PRIORITY[task.priority] ? task.priority : 'medium',
      due_date: /^\d{4}-\d{2}-\d{2}$/.test(task.due_date) ? task.due_date : null,
      project_id: project_id || null,
      ...assigneeColumns(ids, team, ids.length > 1),
    }
    const insert = (r) => supabase.from('tasks').insert(r).select('id').single()
    let { data, error } = await insert({ ...row, created_via: 'donna' })
    // Until the notifications SQL has been updated there is no created_via column.
    if (error && /created_via/.test(error.message)) ({ data, error } = await insert(row))
    if (error) { setStatus((s) => ({ ...s, [i]: error.message })); return }
    // The task exists from here on, so a problem with its extras must not offer to create it again.
    const problem = await addExtras(data.id, { checklist, links, files }, me.id)
    setStatus((s) => ({ ...s, [i]: 'done' }))
    if (problem) setWarnings((w) => ({ ...w, [i]: `The task was created, but not everything was saved (${problem}). Open the task to add it.` }))
    onCreated(i)
  }
  async function createAll() {
    for (let i = 0; i < tasks.length; i++) await create(i)
  }
  const left = tasks.filter((_, i) => status[i] !== 'done').length

  return (
    <div className="mt-3">
      {tasks.length > 1 && left > 0 && <button onClick={createAll} className={`${btnGhost} mb-3`}>Create all {left} tasks</button>}
      <ul className="grid gap-2">
        {tasks.map((task, i) => {
          const value = get(task, i)
          const { project_id, assignees } = value
          const state = status[i]
          const failed = state && state !== 'saving' && state !== 'done'
          return (
            <li key={i} className="rounded-2xl border border-white/12 bg-white/[0.04] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{task.title}</p>
                  <p className="mt-2 text-xs capitalize text-snow/45">{task.priority} priority{task.due_date ? ` · Due ${fmtDate(task.due_date)}` : ''}</p>
                </div>
                <button onClick={() => create(i)} disabled={state === 'saving' || state === 'done'} className={btnGhost}>{state === 'done' ? 'Created' : state === 'saving' ? 'Creating...' : 'Create task'}</button>
              </div>
              {state !== 'done' && (
                <div className="mt-3 border-t border-white/10 pt-3">
                  <select value={project_id} onChange={(e) => set(i, { project_id: e.target.value })} aria-label="Project" className={`${field} py-2 text-sm`}>
                    <option value="" className="bg-ink">No project (quick task)</option>
                    {projects.map((p) => <option key={p.id} value={p.id} className="bg-ink">{p.name}</option>)}
                  </select>
                  <AssigneePicker value={assignees} team={team} me={me} onChange={(ids) => set(i, { assignees: ids })} />
                  <Details value={value} onChange={(patch) => set(i, patch)} />
                  {!assignees.length && <p className="mt-2 text-xs text-amber-300">{project_id ? 'Nobody is picked, so nobody will be notified.' : 'Nobody is picked, so this will be assigned to you.'}</p>}
                </div>
              )}
              {failed && <ErrorNote error={state} />}
              {warnings[i] && <ErrorNote error={warnings[i]} />}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// Facts Donna suggests keeping. The wording can be fixed before saving.
function Memories({ memories, source, saved = [], onSaved }) {
  const [text, setText] = useState({})
  const [status, setStatus] = useState(() => Object.fromEntries(saved.map((i) => [i, 'done']))) // index -> 'saving' | 'done' | error message
  async function save(i) {
    setStatus((s) => ({ ...s, [i]: 'saving' }))
    const error = await remember({ ...memories[i], content: text[i] ?? memories[i].content }, source)
    setStatus((s) => ({ ...s, [i]: error ? brainError(error) : 'done' }))
    if (!error) onSaved(i)
  }
  return (
    <ul className="mt-3 grid gap-2">
      {memories.map((m, i) => {
        const state = status[i]
        return (
          <li key={i} className="rounded-2xl border border-white/12 bg-white/[0.04] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 text-sm"><span className="text-snow/45">Remember in </span><span className="font-semibold">{m.title}</span></p>
              <button onClick={() => save(i)} disabled={state === 'saving' || state === 'done'} className={btnGhost}>{state === 'done' ? 'Remembered' : state === 'saving' ? 'Saving...' : 'Remember this'}</button>
            </div>
            <textarea value={text[i] ?? m.content} onChange={(e) => setText((t) => ({ ...t, [i]: e.target.value }))} disabled={state === 'done'} rows={2} aria-label={`Memory for ${m.title}`} className={`${field} mt-2 resize-y text-sm`} />
            {state && state !== 'saving' && state !== 'done' && <ErrorNote error={state} />}
          </li>
        )
      })}
    </ul>
  )
}

function useWidth() {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const f = () => setWidth(window.innerWidth)
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return width
}

// The view library is only downloaded when an answer has a view.
const ViewBlock = lazy(() => import('./views/ViewBlock'))

const hasCards = (m) => !!(m.views?.length || m.tasks?.length || m.updates?.length || m.memories?.length || m.docs?.length || m.automations?.length)
const readTranscript = () => { try { return localStorage.getItem('dl_donna_transcript') === 'on' } catch { return false } }

export default function AI({ me }) {
  const width = useWidth()
  const [transcript, setTranscript] = useState(readTranscript) // hidden unless switched on
  const toggleTranscript = () => setTranscript((on) => { try { localStorage.setItem('dl_donna_transcript', on ? 'off' : 'on') } catch { /* not remembered */ } return !on })
  const chats = useChats()
  const { id: chatId, messages } = chats.open
  const [showHistory, setShowHistory] = useState(false)
  const [asking, setAsking] = useState(null) // the question waiting for an answer
  const [input, setInput] = useState('')
  // New meeting notes are picked up when Donna opens, then every 10 minutes while she stays open.
  useEffect(() => { syncQuietly(true); const id = setInterval(() => syncQuietly(true), 10 * 60e3); return () => clearInterval(id) }, [])
  const [includeMeeting, setIncludeMeeting] = useState(false)
  const [projects, setProjects] = useState([])
  const { team } = useTeam()
  const voice = useVoice()
  const [mode, setMode] = useState(null)
  const [tasks, setTasks] = useState([])
  const [showAutomations, setShowAutomations] = useState(false)

  useEffect(() => { supabase.from('tasks').select('*').neq('status', 'done').then(({ data }) => setTasks(data || [])) }, [])
  useEffect(() => { supabase.from('projects').select('id,name').order('name').then(({ data }) => setProjects(data || [])) }, [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const end = useRef(null)

  useEffect(() => { if (messages.length || asking) end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages, asking])

  async function ask(question, meeting = includeMeeting, using = mode, spoken = false) {
    question = question.trim()
    if (!question || busy) return
    voice.stopSpeaking()
    setIncludeMeeting(meeting)
    setMode(using)
    const next = [...messages, { role: 'user', content: question }]
    setAsking({ chatId, question }); setInput(''); setBusy(true); setError('')
    try {
      const { data } = await supabase.auth.getSession()
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token || ''}` },
        body: JSON.stringify({
          today: todayStr(),
          includeMeeting: meeting,
          mode: using,
          spoken: spoken || voice.voiceOn,
          // Earlier proposals go back as text so follow-up questions make sense.
          messages: next.map((m) => ({ role: m.role, content: [m.content, m.tasks?.length ? `Proposed tasks: ${m.tasks.map((t) => t.title).join('; ')}` : '', m.memories?.length ? `Suggested memories: ${m.memories.map((x) => x.content).join('; ')}` : '', m.views?.length ? `Showed this view:\n${m.views.join('\n').slice(0, 2000)}` : '', m.docs?.length ? `Proposed documents:\n${m.docs.map((d) => `${d.title}\n${d.content.slice(0, 2000)}`).join('\n\n')}` : '', m.automations?.length ? `Proposed automations: ${m.automations.map((a) => a.title).join('; ')}` : '', m.updates?.length ? `Proposed task changes (${m.applied?.length || 0} applied): ${m.updates.map((u) => u.title).join('; ')}` : ''].filter(Boolean).join('\n\n') })),
        }),
      })
      const out = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null
      if (!out) {
        throw new Error(['localhost', '127.0.0.1'].includes(window.location.hostname)
          ? 'Donna only works on the deployed site, not on this local server.'
          : `The server did not send an answer (error ${res.status}). Try again. If it keeps happening, check the function logs in Cloudflare.`)
      }
      // Long answers are streamed, so a late failure arrives as an error inside a successful response.
      if (!res.ok || out.error) throw new Error(out.error || 'Something went wrong.')
      // Saved to the chat it was asked in, even if you have moved to another one or left the page.
      chats.commit(chatId, [...next, { role: 'assistant', content: out.reply, tasks: out.tasks, memories: out.memories, docs: out.docs, automations: out.automations, updates: out.updates, views: out.views, model: out.model, sources: out.sources, recalled: out.recalled, meeting: out.meeting }])
      // She answers aloud when you spoke to her, or when her voice is switched on.
      if (spoken || voice.voiceOn) voice.speak(out.reply || 'I have some suggestions for you to review.')
    } catch (e) {
      // Put the question back so it can be sent again.
      setInput(question); setError(e.message)
    }
    setAsking(null)
    setBusy(false)
  }

  // A question typed on the Today page is asked as soon as this page opens.
  const askRef = useRef(null)
  askRef.current = ask
  useEffect(() => {
    let waiting = null
    try { waiting = sessionStorage.getItem('dl_donna_question'); sessionStorage.removeItem('dl_donna_question') } catch { /* nothing waiting */ }
    if (waiting) askRef.current(waiting, false, null)
  }, [])

  const mine = team.find((m) => m.user_id === me.id)
  const mood = voice.listening ? 'listening' : busy ? 'thinking' : voice.speaking ? 'speaking' : 'idle'
  const first = (me.user_metadata?.full_name || me.email || '').split(/[ @]/)[0]
  const hour = new Date().getHours()
  const ideas = suggestions(tasks, me.id)
  const status = voice.listening ? (transcript && voice.heard) || 'I am listening. Take your time...'
    : busy ? (mode === 'research' ? 'Searching and reading...' : 'Thinking... Detailed work can take a minute or two.')
      : voice.speaking ? 'Tap me to stop.'
        : messages.length ? 'Tap me to talk.' : `Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${first}. ${ideas.length ? 'Here is what I noticed.' : 'What are we working on?'}`
  function talk() {
    if (voice.speaking) { voice.stopSpeaking(); return }
    if (voice.listening) { voice.finishListening(); return }
    if (!busy) voice.listen((said) => askRef.current(said, includeMeeting, mode, true), (kept) => setInput(kept))
  }

  const talking = messages.length > 0 || asking?.chatId === chatId
  const last = messages.at(-1)
  const reviewing = talking && !transcript && last?.role === 'assistant' && hasCards(last)
  const side = talking && transcript // orb beside the conversation on wide screens
  // The orb is the centre of the page: large on its own, still prominent next to cards or the transcript.
  const orb = width < 640 ? (talking ? 150 : Math.min(330, width - 40))
    : width < 1024 ? (talking ? 250 : 400)
      : side ? Math.min(400, Math.round(width * 0.26)) : reviewing ? 300 : 440
  const chip = `${btnGhost} px-4 py-2 text-sm`

  return (
    <div className="w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-[-0.045em] md:text-4xl">Donna</h1>
        <div className="flex flex-wrap gap-2">
          <button onClick={toggleTranscript} aria-pressed={transcript} className={`${chip} ${transcript ? 'ring-1 ring-snow/60' : ''}`}>{transcript ? 'Hide transcript' : 'Show transcript'}</button>
          <button onClick={() => setShowAutomations((v) => !v)} aria-expanded={showAutomations} className={chip}>Automations</button>
          <button onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory} className={chip}>History</button>
          {messages.length > 0 && <button onClick={() => { voice.stopSpeaking(); chats.start(); setError('') }} className={chip}>New chat</button>}
        </div>
      </div>

      <ErrorNote error={chats.error} />
      {showAutomations && <AutomationList />}
      {showHistory && (
        <div className={`${card} mb-6 max-h-96 overflow-y-auto p-2`}>
          {!chats.list.length && <p className="p-3 text-sm text-snow/55">No saved chats yet.</p>}
          <ul>
            {chats.list.map((c) => (
              <li key={c.id} className={`flex items-center gap-2 rounded-xl ${c.id === chatId ? 'bg-white/10' : 'hover:bg-white/[0.05]'}`}>
                <button onClick={() => { chats.load(c.id); setShowHistory(false); setError('') }} className="min-w-0 flex-1 px-3 py-2.5 text-left">
                  <span className="block truncate text-sm font-semibold">{c.title}</span>
                  <span className="block text-xs text-snow/45">{fmtDateTime(c.updated_at)}</span>
                </button>
                <button onClick={() => window.confirm('Delete this chat?') && chats.remove(c.id)} aria-label={`Delete chat ${c.title}`} className="p-3 text-snow/30 hover:text-pink"><Icon name="trash" className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={side ? 'lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-8' : ''}>
      {/* Donna stays in view for the whole conversation. */}
      <div className={`flex min-w-0 flex-col items-center py-3 text-center ${talking ? `sticky top-[65px] z-30 bg-ink ${side ? 'lg:top-4 lg:bg-transparent ' : 'lg:top-0'}` : 'pt-6'}`}>
        <button type="button" onClick={talk} disabled={!voice.canListen && !voice.speaking} aria-label={voice.speaking ? 'Stop Donna speaking' : voice.listening ? 'I have finished speaking' : 'Talk to Donna'} className="max-w-full rounded-full disabled:cursor-default">
          <Orb state={mood} pulse={voice.pulse} size={orb} />
        </button>
        <p role="status" className={`-mt-1 max-w-2xl text-snow/75 md:text-lg ${talking ? 'line-clamp-1 text-sm sm:line-clamp-3' : 'line-clamp-3'}`}>{status}</p>
        {mine && <p className={`mt-1 text-xs text-snow/40 ${talking ? 'hidden sm:block' : ''}`}>Signed in as {mine.full_name || me.email}{me.user_metadata?.job_title ? ` · ${me.user_metadata.job_title}` : ''} · {mine.role === 'super_admin' ? 'Super admin' : 'Admin'}</p>}
        <div className="mt-2 flex flex-wrap justify-center gap-2 sm:mt-3">
          {voice.canListen && <button onClick={talk} disabled={busy} className="pill-white rounded-full px-6 py-2 text-sm font-semibold disabled:opacity-50">{voice.listening ? 'Done, answer me' : 'Talk'}</button>}
          {voice.listening && <button onClick={voice.cancelListening} className={chip}>Cancel</button>}
          {voice.canSpeak && <button onClick={voice.toggleVoice} aria-pressed={voice.voiceOn} className={chip}>{voice.voiceOn ? 'Voice on' : 'Voice off'}</button>}
          {voice.speaking && <button onClick={voice.stopSpeaking} className={chip}>Stop</button>}
        </div>
        {voice.problem && <p className="mt-2 text-sm text-amber-300">{voice.problem}</p>}
        {!transcript && !busy && !voice.listening && last?.role === 'assistant' && last.content && (
          <button onClick={toggleTranscript} className="mt-2 text-sm text-snow/55 underline decoration-white/25 underline-offset-4 hover:text-snow">Read her answer</button>
        )}
      </div>

      <div className={`min-w-0 ${side ? '' : 'mx-auto w-full max-w-4xl'}`}>
      {!talking && ideas.length > 0 && (
        <ul className="mb-4 grid gap-2 xl:grid-cols-3">
          {ideas.map((x) => <li key={x.text}><button onClick={() => ask(x.prompt, false, x.mode)} disabled={busy} className={`${card} h-full w-full px-4 py-3 text-left text-sm font-semibold hover:border-white/30`}>{x.text}</button></li>)}
        </ul>
      )}

      <div className="grid gap-4" aria-live="polite">
        {messages.map((m, i) => (m.role === 'user'
          ? <p key={`${chatId}-${i}`} hidden={!transcript} className="justify-self-end whitespace-pre-wrap rounded-2xl rounded-br-sm bg-white/10 px-4 py-3">{m.content}</p>
          : (
            // Kept in place when hidden, so edits to suggestions survive switching the transcript.
            <div key={`${chatId}-${i}`} hidden={!transcript && !(i === messages.length - 1 && hasCards(m))} className="min-w-0">
              {m.meeting && <p className="mb-2 text-xs text-snow/45">Read: {m.meeting.name} ({m.meeting.date}){m.meeting.cut ? ' · only the first part fit' : ''}{m.meeting.note && <span className="mt-1 block text-amber-300">{m.meeting.note}</span>}</p>}
              {m.content && <div hidden={!transcript} className={`${card} overflow-x-auto p-5 ${PROSE}`} dangerouslySetInnerHTML={{ __html: renderMarkdown(m.content) }} />}
              {m.views?.length > 0 && <Suspense fallback={<p className="mt-3 text-sm text-snow/50">Drawing...</p>}>{m.views.map((code, n) => <ViewBlock key={n} code={code} onAsk={(q) => askRef.current(q)} />)}</Suspense>}
              {m.tasks?.length > 0 && <Proposals meeting={m.meeting} tasks={m.tasks} me={me} team={team} projects={projects} created={m.created} onCreated={(n) => chats.mark(chatId, i, 'created', n)} />}
              {m.updates?.length > 0 && <TaskUpdates updates={m.updates} me={me} team={team} done={m.applied} onDone={(n) => chats.mark(chatId, i, 'applied', n)} />}
              {m.memories?.length > 0 && <Memories memories={m.memories} source={m.meeting ? `${m.meeting.name} (${m.meeting.date})` : 'a chat with Donna'} saved={m.saved} onSaved={(n) => chats.mark(chatId, i, 'saved', n)} />}
              {m.docs?.length > 0 && <DocProposals docs={m.docs} me={me} done={m.savedDocs} onDone={(n) => chats.mark(chatId, i, 'savedDocs', n)} />}
              {m.automations?.length > 0 && <AutomationProposals automations={m.automations} done={m.turnedOn} onDone={(n) => chats.mark(chatId, i, 'turnedOn', n)} />}
              <Sources sources={m.sources} />
              {m.model && <p hidden={!transcript} className="mt-2 text-xs text-snow/35">Answered by {m.model.name}{m.model.switched?.length ? `, after ${m.model.switched.join(' and ')} could not` : ''}</p>}
              {m.recalled?.length > 0 && <p className="mt-2 text-xs text-snow/40">Read from memory: {m.recalled.slice(0, 8).join(', ')}{m.recalled.length > 8 ? ` and ${m.recalled.length - 8} more` : ''}</p>}
            </div>
          )))}
        {asking?.chatId === chatId && (
          <>
            <p hidden={!transcript} className="justify-self-end whitespace-pre-wrap rounded-2xl rounded-br-sm bg-white/10 px-4 py-3">{asking.question}</p>
          </>
        )}
        <div ref={end} />
      </div>

      <ErrorNote error={error} />

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="What should Donna do">
        {MODES.map(([key, name]) => <button key={key} type="button" onClick={() => setMode(mode === key ? null : key)} aria-pressed={mode === key} className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${mode === key ? 'border-transparent bg-snow text-ink' : 'border-white/12 text-snow/65 hover:text-snow'}`}>{name}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(input) }} className={`${card} mt-3 p-3`}>
        <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={3} maxLength={8000} aria-label="Ask Donna" placeholder={MODES.find((m) => m[0] === mode)?.[2] || 'Ask Donna, or paste a meeting document link. Enter sends.'}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(input) } }}
          className={`${field} resize-y border-transparent bg-transparent`} />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <label className="mr-auto flex items-center gap-2 text-sm text-snow/60"><input type="checkbox" checked={includeMeeting} onChange={(e) => setIncludeMeeting(e.target.checked)} className="accent-pink" />Include latest meeting</label>
          <button disabled={busy || !input.trim()} className="pill-white rounded-full px-5 py-2 text-sm font-semibold disabled:opacity-50">Ask</button>
        </div>
      </form>
      <p className="mt-2 text-xs text-snow/40">Your question and the parts of the company memory Donna reads (tasks, projects, shared docs, meetings, notes and your own chats) are sent to an external AI service. Voice uses your browser’s speech service. Donna can be wrong, so check before approving anything.</p>

      {!talking && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {IDEAS.map(([name, prompt, meeting]) => (
            <button key={name} onClick={() => ask(prompt, !!meeting, null)} disabled={busy} className={`${card} p-4 text-left hover:border-white/30`}>
              <span className="block font-semibold">{name}</span><span className="mt-1 block text-sm text-snow/50">{prompt}</span>
            </button>
          ))}
        </div>
      )}
      </div>
      </div>
    </div>
  )
}
