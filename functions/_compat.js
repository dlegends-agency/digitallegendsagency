// One plain question to an OpenAI-compatible service such as OpenRouter (no tools). Used by the scheduled
// reports and automations when no Claude key is set. Returns the text, or throws.
export const BASE_URL = 'https://openrouter.ai/api/v1'
export const DEFAULT_MODEL = 'openrouter/free'

// Some models think out loud inside <think> tags; that is not part of the answer.
export const stripThinking = (text) => String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*<\/think>/i, '').trim()

export function compatSettings(env) {
  const base = (env.AI_BASE_URL || BASE_URL).replace(/\/+$/, '')
  const openRouter = new URL(base).hostname === 'openrouter.ai'
  return {
    base,
    openRouter,
    model: env.ASSISTANT_MODEL || DEFAULT_MODEL,
    headers: { authorization: `Bearer ${env.AI_API_KEY}`, 'content-type': 'application/json', ...(openRouter ? { 'x-title': 'DLA Admin' } : {}) },
    // Unless explicitly allowed, only use providers that do not keep or train on the data.
    privacy: openRouter && env.AI_ALLOW_DATA_COLLECTION !== 'true' ? { provider: { data_collection: 'deny' } } : {},
  }
}

export async function askText(env, { system, context, user, maxTokens = 3000, timeout = 80000 }) {
  const s = compatSettings(env)
  const signal = AbortSignal.timeout(timeout)
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(`${s.base}/chat/completions`, { method: 'POST', signal, headers: s.headers, body: JSON.stringify({ model: s.model, max_tokens: maxTokens, ...s.privacy, messages: [{ role: 'system', content: `${system}\n\n${context}` }, { role: 'user', content: user }] }) })
    const out = await res.json().catch(() => null)
    const text = stripThinking(out?.choices?.[0]?.message?.content)
    if (res.ok && text) return text
    if (![500, 502, 503].includes(res.status) && res.ok !== true) throw new Error(`AI service error ${res.status}`)
  }
  throw new Error('The AI service did not answer')
}
