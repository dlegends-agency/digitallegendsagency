import { supabase } from '../lib/supabase'

async function once() {
  const { data } = await supabase.auth.getSession()
  const res = await fetch('/api/memory', { method: 'POST', headers: { authorization: `Bearer ${data.session?.access_token || ''}` } })
  const out = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null
  if (!out) throw new Error('Syncing only works on the deployed site.')
  if (!res.ok || out.error) throw new Error(out.error || 'Something went wrong.')
  return out
}

// Keeps going until every meeting is in (or nothing more can be added).
export async function syncAll(onProgress, rounds = 15) {
  let added = 0
  let last
  for (let i = 0; i < rounds; i++) {
    last = await once()
    added += last.added
    onProgress?.({ ...last, added })
    if (!last.remaining || !last.added) break
  }
  return { ...last, added }
}

// A quiet catch-up, at most once per browser session.
export function syncQuietly(force = false) {
  try { if (!force && sessionStorage.getItem('dl_memory_synced')) return; sessionStorage.setItem('dl_memory_synced', '1') } catch { return }
  once().catch(() => {})
}
