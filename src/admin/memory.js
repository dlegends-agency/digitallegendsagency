import { supabase } from '../lib/supabase'

export const KINDS = ['client', 'project', 'person', 'decision', 'meeting', 'note']
export const brainError = (e) => (/schema cache|does not exist|permission denied|PGRST205/i.test(e?.message || '')
  ? 'The brain is not set up yet. Run supabase/add-brain.sql in the Supabase SQL Editor, then refresh.'
  : e?.code === '23505' ? 'A note with that title already exists.' : e?.message)

// Titles written as [[Title]] or [[Title|shown text]].
export const LINK = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g
export const linksIn = (body) => [...String(body).matchAll(LINK)].map((m) => m[1].trim().toLowerCase())

const today = () => new Date().toLocaleDateString('en-CA')

// Saves an approved memory: a new note, or a dated addition to the note with the same title.
export async function remember({ title, kind, content }, source) {
  title = title.trim().slice(0, 150)
  const entry = `${content.trim()}\n(${today()}${source ? `, from ${source}` : ''})`
  const found = await supabase.from('brain_notes').select('id,title,body,updated_at')
  if (found.error) return found.error
  const same = found.data.find((n) => n.title.toLowerCase() === title.toLowerCase())
  if (!same) {
    const { error } = await supabase.from('brain_notes').insert({ title, kind: KINDS.includes(kind) ? kind : 'note', body: entry, source: source?.slice(0, 300) })
    return error
  }
  const body = `${same.body}\n\n${entry}`.trim()
  if (body.length > 20000) return { message: 'That note is full. Tidy it up in the Brain page first.' }
  const { data, error } = await supabase.from('brain_notes').update({ body }).eq('id', same.id).eq('updated_at', same.updated_at).select('id')
  return error || (data.length ? null : { message: 'Someone else just changed that note. Try again.' })
}
