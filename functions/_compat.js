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

// Reports and automations only send task data, which every set-up service may see, so all of them are tried in order.
export async function askText(env, { system, context, user, maxTokens = 3000, timeout = 80000 }) {
  const { providers, failover, failureMessage } = await import('./_models.js')
  const result = await failover(env, providers(env), { max_tokens: maxTokens, messages: [{ role: 'system', content: `${system}\n\n${context}` }, { role: 'user', content: user }] }, AbortSignal.timeout(timeout), { perCall: Math.min(90000, timeout / 2) })
  const text = stripThinking(result.choice?.message?.content)
  if (!text) throw new Error(result.failed ? failureMessage(env, result.tried).error : 'The AI service did not answer')
  return text
}
