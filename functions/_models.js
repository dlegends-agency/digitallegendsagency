// Choosing between AI services and their models, and moving on to the next when one is busy, out of its limit or down.
// Services are tried in order: OpenRouter (or AI_BASE_URL), FreeLLMAPI, NVIDIA, Groq (Vincent, 2026-12-22). One without a key is skipped.
// Unless AI_SHARE_EVERYTHING=true, the ones that keep nothing (OpenRouter, Groq) go first; see privacyPasses.
// With OpenRouter the free models that can use tools are found from its public list.
import { compatSettings } from './_compat.js'

const PREFERRED_STRONG = ['nvidia/nemotron-3-ultra-550b-a55b:free', 'z-ai/glm-5.3:free', 'meta/muse-ember-1.1:free', 'google/gemma-4-31b-it:free']
const PREFERRED_FAST = ['nvidia/nemotron-3.5-lightning:free', 'google/gemma-4-26b-a4b-it:free', 'openrouter/free']
const COOLDOWN = 5 * 60 * 1000
const LIST_LIFE = 60 * 60 * 1000
const PER_CALL = 90 * 1000 // one slow service must not use up the whole answer time
const DAILY_REST = 30 * 60 * 1000 // a service out of its daily allowance is not asked again for a while

// The other services, after the main one. Models are ones the service lists as able to call tools; *_MODELS overrides.
// mayLog: the service may keep or train on what it is sent, so private material is held back from it.
//   NVIDIA API trial terms 3.3(iv): content is collected "to improve NVIDIA products and services, including AI models".
//   Groq (console.groq.com/docs/your-data): no retention by default, no training; abuse logs up to 30 days unless ZDR.
//   FreeLLMAPI: passes requests on to many free services whose terms are unknown.
const OTHERS = [
  { id: 'freellmapi', label: 'FreeLLMAPI', base: (env) => env.FREELLMAPI_BASE_URL, key: 'FREELLMAPI_API_KEY', models: 'FREELLMAPI_MODELS',
    defaults: ['nemotron-3-ultra-550b', 'kilo-auto', 'auto'], mayLog: () => true },
  { id: 'nvidia', label: 'NVIDIA', base: () => 'https://integrate.api.nvidia.com/v1', key: 'NVIDIA_API_KEY', models: 'NVIDIA_MODELS',
    defaults: ['nvidia/nemotron-3-ultra-550b-a55b', 'qwen/qwen4-35b-a3b', 'nvidia/nemotron-3.5-lightning-30b-a3b'], mayLog: () => true },
  { id: 'groq', label: 'Groq', base: () => 'https://api.groq.com/openai/v1', key: 'GROQ_API_KEY', models: 'GROQ_MODELS',
    defaults: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'qwen/qwen3.8-27b'], mayLog: (env) => env.GROQ_MAY_LOG === 'true' },
]

const list = (v) => String(v || '').split(/[\s,]+/).filter(Boolean)

// The services that are set up, in the order they are tried.
export function providers(env) {
  const out = []
  if (env.AI_API_KEY) {
    const s = compatSettings(env)
    out.push({ ...s, id: s.openRouter ? 'openrouter' : 'main', label: s.openRouter ? 'OpenRouter' : new URL(s.base).hostname, mayLog: s.openRouter && env.AI_ALLOW_DATA_COLLECTION === 'true' })
  }
  for (const p of OTHERS) {
    const base = p.base(env)
    if (!env[p.key] || !base) continue
    out.push({ id: p.id, label: p.label, base: base.replace(/\/+$/, '').replace(/^(?!.*\/v1$)(.*)$/, '$1/v1'), openRouter: false, privacy: {},
      headers: { authorization: `Bearer ${env[p.key]}`, 'content-type': 'application/json' }, fixed: list(env[p.models]).length ? list(env[p.models]) : p.defaults, mayLog: p.mayLog(env) })
  }
  return out
}

export const notSetUp = (env) => [...(env.AI_API_KEY ? [] : ['OpenRouter']), ...OTHERS.filter((p) => !env[p.key] || !p.base(env)).map((p) => p.label)]

// Private material goes only to services that do not keep it. Those are tried first with everything;
// if none answers, the ones that may keep data are tried with meetings, docs, chats and Drive held back.
export function privacyPasses(env) {
  const all = providers(env)
  if (env.AI_SHARE_EVERYTHING === 'true') return all.length ? [{ held: false, providers: all }] : []
  return [{ held: false, providers: all.filter((p) => !p.mayLog) }, { held: true, providers: all.filter((p) => p.mayLog) }].filter((x) => x.providers.length)
}

// Earlier replies in a conversation may quote private material, if a service that keeps nothing wrote them.
// So when such a service is set up, a held-back pass gets only the person's own messages.
export const messagesFor = (pass, passes, messages) => pass.held && passes.some((p) => !p.held) ? messages.filter((m) => m.role === 'user') : messages

// Remembered while this copy of the server stays warm: the model list, and models and services that failed a moment ago.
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
const resting = (key) => cooling.get(key) > Date.now()
const backOfQueue = (items, key) => {
  const now = Date.now()
  const fresh = items.filter((m) => !(cooling.get(key(m)) > now))
  return [...fresh, ...items.filter((m) => !fresh.includes(m))]
}

// The models to try on one service, best first. On the main service a named ASSISTANT_MODEL goes first;
// "auto" (or nothing) lets Donna choose.
export async function modelPlan(env, settings, hard) {
  let plan
  if (settings.fixed) plan = settings.fixed
  else {
    const named = env.ASSISTANT_MODEL && env.ASSISTANT_MODEL !== 'auto' ? [env.ASSISTANT_MODEL] : []
    const extra = list(env.AI_FALLBACK_MODELS)
    let pool = extra
    if (!extra.length && settings.openRouter) {
      const found = await freeModels(env, settings.base)
      const rest = found.filter((m) => ![...PREFERRED_STRONG, ...PREFERRED_FAST].includes(m)).sort((a, b) => size(b) - size(a))
      const all = [...PREFERRED_STRONG, ...PREFERRED_FAST, ...rest]
      // If the list could not be fetched, the known names are tried as they are.
      const known = found.length ? all.filter((m) => found.includes(m) || m === 'openrouter/free') : all
      pool = hard ? known : [...PREFERRED_FAST, ...known]
    }
    plan = [...new Set([...named, ...pool])]
  }
  // Models that just failed go to the back, so the next question does not wait on them again.
  return backOfQueue(plan, (m) => `${settings.id || ''} ${m}`).slice(0, 5)
}

const describe = (status, out, choice) => {
  const failure = out?.error || choice?.error || {}
  const raw = failure.metadata?.raw
  return [failure.metadata?.provider_name, failure.message, typeof raw === 'string' ? raw : raw && JSON.stringify(raw)].filter(Boolean).join(': ').slice(0, 300)
}

// The request's own deadline, or this call's, whichever comes first (with a fallback for runtimes without AbortSignal.any).
function within(signal, ms) {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, AbortSignal.timeout(ms)])
  const c = new AbortController()
  const timer = setTimeout(() => c.abort(new DOMException('The call timed out', 'TimeoutError')), ms)
  signal.addEventListener('abort', () => { clearTimeout(timer); c.abort(signal.reason) }, { once: true })
  return c.signal
}

// Sends one request to the first model on one service that answers. Returns { choice, model, skipped } or { failed, skipped }.
// fatal means the rest of this service's models cannot help either (key refused, shared daily limit, unreachable,
// or a second model that did not answer in time).
export async function chat(settings, plan, body, signal, perCall = PER_CALL) {
  const skipped = []
  let last
  let slow = 0
  for (const model of plan) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      let res, out
      const callSignal = within(signal, perCall)
      try {
        res = await fetch(`${settings.base}/chat/completions`, { method: 'POST', signal: callSignal, headers: settings.headers, body: JSON.stringify({ ...body, ...settings.privacy, model }) })
        const raw = await res.text() // a stall while reading the answer is a timeout, not bad JSON
        try { out = JSON.parse(raw) } catch { out = null }
      } catch (error) {
        if (signal.aborted) throw error // the whole answer is out of time
        const timedOut = callSignal.aborted
        last = { status: timedOut ? 504 : 502, detail: timedOut ? 'did not answer in time' : 'could not be reached', model, down: true }
        console.error('ai model', settings.label, model, last.status, last.detail, timedOut ? '' : error.message)
        // Unreachable means the whole service; one slow model does not, but two do.
        if (!timedOut || ++slow >= 2) return { failed: last, fatal: true, skipped: [...skipped, model] }
        break
      }
      const choice = out?.choices?.[0]
      const status = res.ok && choice && !choice.error ? 200 : Number(res.ok ? out?.error?.code || choice?.error?.code || 502 : res.status)
      const detail = describe(status, out, choice)
      const empty = status === 200 && !choice.message?.content?.trim() && !choice.message?.tool_calls?.length
      if (status === 200 && !empty) return { choice, model, skipped }
      last = { status: empty ? 502 : status, detail: empty ? 'The model returned nothing' : detail, model }
      console.error('ai model', settings.label, model, last.status, last.detail)
      // 401 is the key itself; a 403 can be one model's moderation or access, so the next model is tried.
      if (status === 401) return { failed: { ...last, auth: true }, fatal: true, skipped: [...skipped, model] }
      // OpenRouter's free models share one daily allowance, so trying others there cannot help.
      // (Groq's daily limits are per model, so there the next model is tried.)
      if (status === 429 && /per-day|daily|per day/i.test(detail) && settings.openRouter) return { failed: { ...last, daily: true }, fatal: true, skipped: [...skipped, model] }
      // Only a server error is worth one more try on the same model; an empty answer or a limit is not.
      if (empty || ![500, 502, 503].includes(status) || attempt === 2) break
    }
    cooling.set(`${settings.id || ''} ${model}`, Date.now() + COOLDOWN)
    skipped.push(model)
  }
  return { failed: last, skipped }
}

const rested = new Map() // why a service is resting, to say so when it is skipped

// Tries each service in turn until one answers. `first` ({ id, model }) keeps one conversation on the service
// and model that answered before. Returns { choice, model, provider, switched, tried } or { failed, switched, tried }.
export async function failover(env, services, body, signal, { hard = false, first, perCall } = {}) {
  const tried = []
  const switched = []
  const ordered = first ? [...services.filter((p) => p.id === first.id), ...services.filter((p) => p.id !== first.id)] : services
  for (const p of ordered) {
    // A service that failed a moment ago is skipped while it rests, and named in the error.
    if (p.id !== first?.id && resting(p.id)) { tried.push({ provider: p.label, ...rested.get(p.id), resting: true }); continue }
    const plan = await modelPlan(env, p, hard)
    const result = await chat(p, first?.id === p.id ? [first.model, ...plan.filter((m) => m !== first.model)] : plan, body, signal, perCall)
    switched.push(...(result.skipped || []).map((m) => `${shortName(m)} (${p.label})`))
    if (!result.failed) return { choice: result.choice, model: result.model, provider: p, switched, tried }
    tried.push({ provider: p.label, ...result.failed })
    // A daily limit rests the service half an hour; one that is down or refuses the key, a few minutes.
    if (result.fatal) { cooling.set(p.id, Date.now() + (result.failed.daily ? DAILY_REST : COOLDOWN)); rested.set(p.id, result.failed) }
  }
  return { failed: tried.at(-1) || { status: 503, detail: 'No AI service is set up' }, switched, tried }
}

const reason = (t) => (t.resting ? 'resting after: ' : '') + (t.daily ? 'free daily allowance used up'
  : t.auth ? 'key refused'
  : t.down ? t.detail
  : `${t.status}${t.detail ? ` ${t.detail.slice(0, 120)}` : ''}`)

// One clear message naming every service that was tried and why it did not answer.
export function failureMessage(env, tried) {
  const missing = notSetUp(env)
  const said = tried.length ? `Tried ${tried.map((t) => `${t.provider} (${reason(t)})`).join(', ')}.` : 'No AI service is set up.'
  const hint = tried.some((t) => t.daily) ? ' Daily allowances reset at midnight UTC.' : ''
  return {
    error: `None of the AI services could answer. ${said}${hint}${missing.length ? ` Not set up: ${missing.join(', ')}.` : ''}`,
    status: tried.length && tried.every((t) => t.status === 429) ? 429 : 424,
  }
}

export const shortName = (id) => String(id).replace(/^[^/]+\//, '').replace(/:free$/, '')
