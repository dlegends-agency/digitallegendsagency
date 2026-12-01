import { useRef, useState } from 'react'
import { Avatar } from './ui'

// The text inserted after "@" for a team member.
const handle = (m) => m.full_name || m.email.split('@')[0]

// A textarea or input that suggests teammates after "@". Stays uncontrolled, so name/defaultValue/onBlur work as usual.
export function MentionField({ as: Tag = 'textarea', team, suffix = ' ', onKeyDown, onBlur, onInput, ...props }) {
  const ref = useRef(null)
  const [query, setQuery] = useState(null) // { at, text } while an "@..." is being typed
  const [index, setIndex] = useState(0)

  const q = query?.text.toLowerCase()
  const matches = query ? team.filter((m) => `${m.full_name || ''} ${m.email}`.toLowerCase().includes(q)).slice(0, 6) : []

  function detect() {
    const el = ref.current
    const found = el.value.slice(0, el.selectionStart).match(/(^|[\s,(])@([^@\s,]{0,30})$/)
    setQuery(found ? { at: el.selectionStart - found[2].length - 1, text: found[2] } : null)
    setIndex(0)
  }
  function pick(m) {
    const el = ref.current
    el.setRangeText(`@${handle(m)}${suffix}`, query.at, el.selectionStart, 'end')
    el.focus()
    setQuery(null)
  }
  function keyDown(e) {
    if (matches.length && !e.ctrlKey && !e.metaKey) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setIndex((i) => (i + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(matches[index]); return }
      // Close only the suggestions, not the window around them.
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQuery(null); return }
    }
    onKeyDown?.(e)
  }

  return (
    <div className="relative">
      <Tag {...props} ref={ref} onKeyDown={keyDown} onClick={detect}
        onInput={(e) => { detect(); onInput?.(e) }}
        onBlur={(e) => { setQuery(null); onBlur?.(e) }} />
      {matches.length > 0 && (
        <ul role="listbox" aria-label="Tag a teammate" className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 max-w-sm overflow-y-auto rounded-2xl border border-white/15 bg-[#12132e] p-1 text-sm normal-case tracking-normal shadow-2xl">
          {matches.map((m, i) => (
            <li key={m.user_id} role="option" aria-selected={i === index}>
              <button type="button" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); pick(m) }} onMouseEnter={() => setIndex(i)}
                className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left font-semibold text-snow ${i === index ? 'bg-white/10' : ''}`}>
                <Avatar person={m} size="h-6 w-6" text="text-[10px]" /><span className="truncate">{m.full_name || m.email}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Highlights "@Name" for known teammates inside plain text.
export function MentionText({ text, team }) {
  const names = team.map((m) => `@${handle(m)}`).sort((a, b) => b.length - a.length)
  if (!names.length) return text
  const pattern = new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g')
  return text.split(pattern).map((part, i) => (i % 2 ? <span key={i} className="font-semibold text-pink">{part}</span> : part))
}
