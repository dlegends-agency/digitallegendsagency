// Choosing between several models, and moving on to the next when one is busy, out of its limit or unsuitable.
// With OpenRouter the free models that can use tools are found from its public list.
const PREFERRED_STRONG = ['nvidia/nemotron-3-ultra-550b-a55b:free', 'z-ai/glm-5.3:free', 'meta/muse-ember-1.1:free', 'google/gemma-4-31b-it:free']
const PREFERRED_FAST = ['nvidia/nemotron-3.5-lightning:free', 'google/gemma-4-26b-a4b-it:free', 'openrouter/free']
const COOLDOWN = 5 * 60 * 1000
const LIST_LIFE = 60 * 60 * 1000

// Remembered while this copy of the server stays warm: the model list, and models that failed a moment ago.
const memo = { list: null, at: 0 }
const cooling = new Map()

export async function freeModels(env, base) {
  if (memo.list && Date.now() - memo.at < LIST_LIFE) return memo.list
  try {
    const res = await fetch(`${base}/models`, { signal: AbortSignal.timeout(8000) })
    const rows = (await res.json()).data || []
    const found = rows.filter((m) => Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0
      && (m.supported_parameters || []).includes('tools') && (m.context_length || 0) >= 32000
      && (m.architecture?.output_modalities || ['text']).join() === 'text')
      .map((m) => m.id)
    if (found.length) { memo.list = found; memo.at = Date.now() }
    return found
  } catch { return memo.list || [] }
}

// Rough size from the name, such as "31b" or "550b", so bigger models can go first for harder work.
const size = (id) => Number(id.match(/(\d+(?:\.\d+)?)b\b/i)?.[1] || 0)

// The models to try, best first. A named ASSISTANT_MODEL goes first; "auto" (or nothing) lets Donna choose.
export async function modelPlan(env, settings, hard) {
  const named = env.ASSISTANT_MODEL && env.ASSISTANT_MODEL !== 'auto' ? [env.ASSISTANT_MODEL] : []
  const extra = String(env.AI_FALLBACK_MODELS || '').split(/[\s,]+/).filter(Boolean)
  let pool = extra
  if (!extra.length && settings.openRouter) {
    const found = await freeModels(env, settings.base)
    const rest = found.filter((m) => ![...PREFERRED_STRONG, ...PREFERRED_FAST].includes(m)).sort((a, b) => size(b) - size(a))
    const all = [...PREFERRED_STRONG, ...PREFERRED_FAST, ...rest]
    // If the list could not be fetched, the known names are tried as they are.
    const known = found.length ? all.filter((m) => found.includes(m) || m === 'openrouter/free') : all
    pool = hard ? known : [...PREFERRED_FAST, ...known]
  }
  const plan = [...new Set([...named, ...pool])]
  // Models that just failed go to the back, so the next question does not wait on them again.
  const now = Date.now()
  const fresh = plan.filter((m) => !(cooling.get(m) > now))
  return [...fresh, ...plan.filter((m) => !fresh.includes(m))].slice(0, 5)
}

const describe = (status, out, choice) => {
  const failure = out?.error || choice?.error || {}
  const raw = failure.metadata?.raw
  return [failure.metadata?.provider_name, failure.message, typeof raw === 'string' ? raw : raw && JSON.stringify(raw)].filter(Boolean).join(': ').slice(0, 300)
}

// Sends one request to the first model that answers. Returns { choice, model, skipped } or { failed }.
export async function chat(settings, plan, body, signal) {
  const skipped = []
  let last
  for (const model of plan) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const res = await fetch(`${settings.base}/chat/completions`, { method: 'POST', signal, headers: settings.headers, body: JSON.stringify({ ...body, model }) })
      const out = await res.json().catch(() => null)
      const choice = out?.choices?.[0]
      const status = res.ok && choice && !choice.error ? 200 : Number(res.ok ? out?.error?.code || choice?.error?.code || 502 : res.status)
      const detail = describe(status, out, choice)
      const empty = status === 200 && !choice.message?.content?.trim() && !choice.message?.tool_calls?.length
      if (status === 200 && !empty) return { choice, model, skipped }
      last = { status: empty ? 502 : status, detail: empty ? 'The model returned nothing' : detail, model }
      console.error('ai model', model, last.status, last.detail)
      if (status === 401) return { failed: last, fatal: true }
      // Free accounts have one daily allowance shared by every free model, so trying others cannot help.
      if (status === 429 && /per-day|daily|per day/i.test(detail)) return { failed: { ...last, daily: true }, fatal: true }
      // Only a server error is worth one more try on the same model; an empty answer or a limit is not.
      if (empty || ![500, 502, 503].includes(status) || attempt === 2) break
    }
    cooling.set(model, Date.now() + COOLDOWN)
    skipped.push(model)
  }
  return { failed: last, skipped }
}

export const shortName = (id) => String(id).replace(/^[^/]+\//, '').replace(/:free$/, '')
