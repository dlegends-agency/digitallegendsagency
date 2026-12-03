// Donna talking to the Claude API directly. Used when ANTHROPIC_API_KEY is set in Cloudflare.
// Optional: CLAUDE_MODEL, for example claude-sonnet-5-5 or claude-haiku-5-5.
import Anthropic from '@anthropic-ai/sdk'

const MODEL = 'claude-opus-5-5'
// Models that can hand a declined request to another model on the server.
const HAS_FALLBACK = /^claude-(opus-5-5|sonnet-5-5|opus-5$|fable-)/

// A ClaudeError message is safe to show to the person.
export class ClaudeError extends Error {
  constructor(message, status = 424) {
    super(message)
    this.status = status
  }
}

export async function askClaude(env, { system, context, messages, tools = [], search = false, memory = null, maxTokens = 32000, effort = 'medium', timeout = 280000 }) {
  const model = env.CLAUDE_MODEL?.trim() || MODEL
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY.trim() })
  const asked = tools.map(({ function: f }) => ({ name: f.name, description: f.description, ...(f.loose ? {} : { strict: true }), input_schema: f.parameters }))
  // Web search runs on Anthropic's side. Smaller older models only have the basic version.
  if (search) asked.push({ type: /haiku/.test(model) ? 'web_search_20250305' : 'web_search_20260209', name: 'web_search', max_uses: 5 })
  const turns = [...messages]
  const content = []
  let response
  try {
    // A limit on everything, retries and search rounds included.
    const signal = AbortSignal.timeout(timeout)
    const rounds = memory ? 8 : 4
    for (let round = 0; round < rounds; round++) {
      // Streaming allows long answers; only the finished one is used.
      response = await client.beta.messages.stream({
        model,
        max_tokens: maxTokens,
        output_config: { effort },
        ...(HAS_FALLBACK.test(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
        system: [{ type: 'text', text: system }, { type: 'text', text: context, cache_control: { type: 'ephemeral' } }],
        ...(asked.length ? { tools: asked } : {}),
        messages: turns,
      }, { signal }).finalMessage()
      const calls = response.content.filter((b) => b.type === 'tool_use')
      const looking = memory && response.stop_reason === 'tool_use' && calls.some((b) => memory.names.includes(b.name))
      // Remarks made on the way to looking something up are not part of the answer.
      content.push(...(looking && calls.every((b) => memory.names.includes(b.name)) ? response.content.filter((b) => b.type !== 'text') : response.content))
      if (looking) {
        const results = await Promise.all(calls.map(async (b) => ({ type: 'tool_result', tool_use_id: b.id, content: memory.names.includes(b.name) ? await memory.run(b.name, b.input) : 'Noted. The person will be asked to approve it.' })))
        turns.push({ role: 'assistant', content: response.content }, { role: 'user', content: results })
        continue
      }
      // A long search pauses; sending the reply back lets it carry on.
      if (response.stop_reason !== 'pause_turn') break
      turns.push({ role: 'assistant', content: response.content })
    }
  } catch (error) {
    console.error('claude', error)
    if (error instanceof Anthropic.AuthenticationError) throw new ClaudeError('The Claude API key was rejected. Check ANTHROPIC_API_KEY in Cloudflare.')
    if (error instanceof Anthropic.PermissionDeniedError) throw new ClaudeError('This Claude API key is not allowed to do that. Check its workspace permissions.')
    if (error instanceof Anthropic.NotFoundError) throw new ClaudeError(`Claude does not know the model "${model}". Check CLAUDE_MODEL.`)
    if (error instanceof Anthropic.RateLimitError) throw new ClaudeError('Claude is rate limiting this key. Try again in a minute.', 429)
    if (error instanceof Anthropic.APIUserAbortError || error instanceof Anthropic.APIConnectionTimeoutError) throw new ClaudeError('Claude took too long to answer. Try again, or set a faster CLAUDE_MODEL.')
    if (error instanceof Anthropic.APIError) throw new ClaudeError(`Claude returned an error (${error.status}): ${String(error.error?.error?.message || error.message).slice(0, 300)}`)
    throw error
  }
  if (response.stop_reason === 'refusal') throw new ClaudeError('Claude could not help with that request.', 422)
  // The pages Donna actually quoted or found.
  const cited = content.flatMap((b) => (b.type === 'text' ? b.citations || [] : [])).filter((c) => c.url)
  const found = content.flatMap((b) => (b.type === 'web_search_tool_result' && Array.isArray(b.content) ? b.content : [])).filter((r) => r.url)
  const sources = [...new Map((cited.length ? cited : found).map((c) => [c.url, { url: c.url, title: c.title || c.url }])).values()].slice(0, 8)
  return {
    // With search, one answer arrives in many pieces around the citations, so they are joined without gaps.
    reply: content.filter((b) => b.type === 'text').map((b) => b.text).join(search ? '' : '\n').trim(),
    // Same shape as the other provider, so tool input is checked by the same code.
    calls: content.filter((b) => b.type === 'tool_use').map((b) => ({ function: { name: b.name, arguments: JSON.stringify(b.input) } })),
    cut: response.stop_reason === 'max_tokens' || response.stop_reason === 'pause_turn',
    unfinished: !!memory && response.stop_reason === 'tool_use' && response.content.some((b) => b.type === 'tool_use' && memory.names.includes(b.name)),
    sources,
    found: found.map((r) => r.url),
  }
}
