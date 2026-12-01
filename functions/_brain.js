// Picks which brain notes Donna reads for a question.
const BUDGET = 24000
// Lines that look like they hold a password or key are never sent to the model.
const SECRET = /password|passwd|\bpwd\b|api[ _-]?key|secret key|access token|\bsk-[\w-]{10,}/i
export const clean = (text) => String(text).split('\n').map((l) => (SECRET.test(l) ? '[line hidden]' : l)).join('\n')

const words = (text) => new Set(String(text).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || [])

export function pickNotes(notes, question) {
  const asked = words(question)
  const lower = question.toLowerCase()
  const score = new Map(notes.map((n) => {
    const title = words(n.title)
    const body = words(n.body)
    let s = lower.includes(n.title.toLowerCase()) ? 20 : 0
    for (const w of asked) s += (title.has(w) ? 5 : 0) + (body.has(w) ? 1 : 0)
    return [n, s]
  }))
  // Notes linked from the best matches come along too.
  for (const [n] of [...score].sort((a, b) => b[1] - a[1]).slice(0, 3).filter(([, s]) => s > 0)) {
    for (const m of n.body.matchAll(/\[\[([^\]|\n]+)/g)) {
      const linked = notes.find((x) => x.title.toLowerCase() === m[1].trim().toLowerCase())
      if (linked) score.set(linked, score.get(linked) + 3)
    }
  }
  // Best matches first; the notes arrive newest first, so ties go to recent ones.
  const picked = []
  let used = 0
  for (const n of [...notes].sort((a, b) => score.get(b) - score.get(a))) {
    const size = n.title.length + n.body.length
    if (used + size > BUDGET) continue
    picked.push(n)
    used += size
  }
  return picked
}

export function brainContext(notes, question) {
  if (!notes.length) return { text: '', titles: [] }
  const picked = pickNotes(notes, question)
  const body = picked.map((n) => `## ${n.title} (${n.kind}, updated ${n.updated_at?.slice(0, 10)})\n${clean(n.body)}`).join('\n\n')
  const others = notes.filter((n) => !picked.includes(n)).slice(0, 200).map((n) => clean(n.title))
  return {
    text: `\n<brain>\n${body}${others.length ? `\n\nOther notes not shown: ${others.join('; ')}` : ''}\n</brain>`,
    titles: picked.map((n) => n.title),
  }
}
