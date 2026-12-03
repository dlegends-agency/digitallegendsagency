import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { renderMarkdown, PROSE } from './markdown'
import Orb from './Orb'
import { field, card, btnGhost, ErrorNote, fmtDateTime } from './ui'

// Philippine time (UTC+8), the same day the 8 AM report uses.
const manila = () => new Date(Date.now() + 8 * 3600e3).toISOString()

// Donna on the dashboard: today's report and a quick way to ask her something.
export default function DonnaCard({ userId, navigate }) {
  const [brief, setBrief] = useState(undefined) // undefined = loading, null = none yet
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [question, setQuestion] = useState('')
  const [open, setOpen] = useState(true)
  const started = useRef(false)

  const generate = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const { data } = await supabase.auth.getSession()
      const res = await fetch('/api/brief', { method: 'POST', headers: { authorization: `Bearer ${data.session?.access_token || ''}` } })
      const out = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null
      if (!out) throw new Error('Donna only works on the deployed site.')
      if (!res.ok || out.error) throw new Error(out.error || 'Something went wrong.')
      setBrief({ content: out.content, created_at: new Date().toISOString() })
      if (!out.saved) setError('This report was not saved. Run supabase/add-daily-brief.sql in the Supabase SQL Editor.')
    } catch (e) { setError(e.message) }
    setBusy(false)
  }, [])

  useEffect(() => {
    supabase.from('daily_briefs').select('content,created_at').eq('user_id', userId).eq('day', manila().slice(0, 10)).maybeSingle().then(({ data, error }) => {
      if (error) { setBrief(null); setError('Daily reports are not set up yet. Run supabase/add-daily-brief.sql in the Supabase SQL Editor.'); return }
      setBrief(data)
      // If the 8 AM report is not there yet when you arrive after 8, it is written now.
      if (!data && !started.current && Number(manila().slice(11, 13)) >= 8) { started.current = true; generate() }
    })
  }, [userId, generate])

  function ask(e) {
    e.preventDefault()
    if (!question.trim()) return
    try { sessionStorage.setItem('dl_donna_question', question.trim()) } catch { /* open Donna without it */ }
    navigate('#/ai')
  }

  return (
    <section className={`${card} flex h-full min-w-0 flex-col p-5 md:p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-bold tracking-[-0.03em]"><Orb state={busy ? 'thinking' : 'idle'} size={64} className="-my-3 -ml-3" />Donna<span className="text-sm font-normal text-snow/45">Your report for today</span></h2>
        <div className="flex gap-2">
          {brief && <button onClick={() => setOpen(!open)} aria-expanded={open} className={`${btnGhost} px-4 py-2 text-sm`}>{open ? 'Hide' : 'Show'}</button>}
          <button onClick={generate} disabled={busy} className={`${btnGhost} px-4 py-2 text-sm`}>{busy ? 'Writing...' : brief ? 'Update' : 'Get my report'}</button>
        </div>
      </div>
      <ErrorNote error={error} />
      {open && (
        <div className="mt-4 flex min-h-0 flex-1 flex-col" aria-live="polite">
          {brief
            ? <><div className={`max-h-[460px] overflow-y-auto xl:max-h-none xl:min-h-0 xl:flex-1 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm ${PROSE} [&_h3]:text-xs [&_h3]:uppercase [&_h3]:tracking-[0.14em] [&_h3]:text-snow/55 [&_h3:first-child]:mt-0 [&_li]:mt-1.5`} dangerouslySetInnerHTML={{ __html: renderMarkdown(brief.content) }} /><p className="mt-3 text-xs text-snow/40">Written {fmtDateTime(brief.created_at)}</p></>
            : <p className="text-sm text-snow/55">{busy ? 'Donna is looking at your tasks...' : brief === undefined ? 'Loading...' : 'Your report arrives every day at 8:00 AM Philippine time.'}</p>}
        </div>
      )}
      <form onSubmit={ask} className="mt-auto flex gap-2 pt-4">
        <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={2000} placeholder="Ask Donna anything..." aria-label="Ask Donna" className={`${field} py-2.5 text-sm`} />
        <button className="pill-white shrink-0 rounded-full px-5 text-sm font-semibold">Ask</button>
      </form>
    </section>
  )
}
