// Donna's AI service failover, with fetch mocked: no real AI service is called.
// Run: npm test
import test from 'node:test'
import assert from 'node:assert/strict'

// A fresh copy of the module for each test, so one test's "cooling" memory cannot change another's order.
let n = 0
const fresh = () => import(`../functions/_models.js?case=${++n}`)

// Routes each request by host. A handler gets the parsed body and returns { status, json } or throws.
function mockFetch(routes) {
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    const { host, pathname } = new URL(url)
    const body = init.body ? JSON.parse(init.body) : null
    calls.push({ host, path: pathname, model: body?.model, auth: init.headers?.authorization, body })
    const handler = routes[host]
    if (!handler) throw new Error(`unexpected call to ${host}`)
    // A handler that never answers is cut off by the request's own signal, like a real fetch.
    const out = await Promise.race([handler(body, pathname, init), new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal.reason), { once: true }))])
    return new Response(JSON.stringify(out.json), { status: out.status ?? 200, headers: { 'content-type': 'application/json' } })
  }
  return calls
}

const answer = (content, extra = {}) => ({ json: { choices: [{ message: { role: 'assistant', content, ...extra }, finish_reason: 'stop' }] } })
const dailyLimit = { status: 429, json: { error: { code: 429, message: 'Rate limit exceeded: free-models-per-day-high-balance. Add credits to raise the daily limit.' } } }
const body = { max_tokens: 100, messages: [{ role: 'user', content: 'hi' }] }
const signal = () => AbortSignal.timeout(10000)

const ENV = { AI_API_KEY: 'or-test', AI_FALLBACK_MODELS: 'or/model-a,or/model-b', NVIDIA_API_KEY: 'nv-test', GROQ_API_KEY: 'gq-test', FREELLMAPI_BASE_URL: 'https://llm.example.test', FREELLMAPI_API_KEY: 'fl-test' }
const { FREELLMAPI_BASE_URL: _u, FREELLMAPI_API_KEY: _k, ...NO_FL } = ENV // FreeLLMAPI not set up, so NVIDIA is next after OpenRouter

test('order: OpenRouter, FreeLLMAPI, NVIDIA, Groq (Vincent, 2026-12-22)', () => {
  return fresh().then((m) => {
    assert.deepEqual(m.providers(ENV).map((p) => p.label), ['OpenRouter', 'FreeLLMAPI', 'NVIDIA', 'Groq'])
    assert.deepEqual(m.privacyPasses({ ...ENV, AI_SHARE_EVERYTHING: 'true' })[0].providers.map((p) => p.label), ['OpenRouter', 'FreeLLMAPI', 'NVIDIA', 'Groq'])
  })
})

test('OpenRouter daily limit: moves straight to the next service, which answers', async () => {
  const m = await fresh()
  const calls = mockFetch({
    'openrouter.ai': () => dailyLimit,
    'integrate.api.nvidia.com': (b) => answer(`hello from ${b.model}`),
  })
  const r = await m.failover(NO_FL, m.providers(NO_FL), body, signal())
  assert.equal(r.failed, undefined)
  assert.equal(r.provider.label, 'NVIDIA')
  assert.equal(r.model, 'nvidia/nemotron-3-ultra-550b-a55b')
  assert.equal(r.choice.message.content, 'hello from nvidia/nemotron-3-ultra-550b-a55b')
  // The daily limit is shared by every free model, so the second OpenRouter model is not tried.
  assert.deepEqual(calls.map((c) => `${c.host} ${c.model}`), ['openrouter.ai or/model-a', 'integrate.api.nvidia.com nvidia/nemotron-3-ultra-550b-a55b'])
  assert.equal(calls[1].auth, 'Bearer nv-test')
  assert.deepEqual(r.tried.map((t) => [t.provider, t.daily]), [['OpenRouter', true]])
  console.log('  answered by', r.provider.label, r.model, '| switched from:', r.switched.join(', '))
})

test('a service with no key is skipped (never called)', async () => {
  const m = await fresh()
  const env = { AI_API_KEY: 'or-test', AI_FALLBACK_MODELS: 'or/model-a', GROQ_API_KEY: 'gq-test', FREELLMAPI_API_KEY: 'fl-test' } // no NVIDIA key, FreeLLMAPI has no URL
  assert.deepEqual(m.providers(env).map((p) => p.label), ['OpenRouter', 'Groq'])
  assert.deepEqual(m.notSetUp(env), ['FreeLLMAPI', 'NVIDIA'])
  const calls = mockFetch({
    'openrouter.ai': () => dailyLimit,
    'api.groq.com': (b) => answer(`groq ${b.model}`),
  })
  const r = await m.failover(env, m.providers(env), body, signal())
  assert.equal(r.provider.label, 'Groq')
  assert.equal(r.model, 'openai/gpt-oss-120b')
  assert.ok(!calls.some((c) => c.host.includes('nvidia') || c.host.includes('example')))
  assert.equal(calls.at(-1).path, '/openai/v1/chat/completions')
})

test('no keys at all: nothing is set up, and nothing is called', async () => {
  const m = await fresh()
  const calls = mockFetch({})
  assert.deepEqual(m.providers({}), [])
  assert.deepEqual(m.privacyPasses({}), [])
  const r = await m.failover({}, [], body, signal())
  assert.ok(r.failed)
  assert.equal(calls.length, 0)
  assert.match(m.failureMessage({}, r.tried).error, /No AI service is set up\. Not set up: OpenRouter, FreeLLMAPI, NVIDIA, Groq\./)
})

test('every service fails: one clear error naming each service tried and why', async () => {
  const m = await fresh()
  mockFetch({
    'openrouter.ai': () => dailyLimit,
    'integrate.api.nvidia.com': () => ({ status: 401, json: { error: { message: 'Unauthorized' } } }),
    'api.groq.com': () => ({ status: 429, json: { error: { message: 'Rate limit reached for tokens per minute' } } }),
    'llm.example.test': () => { throw new TypeError('fetch failed') },
  })
  const r = await m.failover(ENV, m.providers(ENV), body, signal())
  assert.ok(r.failed)
  assert.deepEqual(r.tried.map((t) => t.provider), ['OpenRouter', 'FreeLLMAPI', 'NVIDIA', 'Groq'])
  const { error, status } = m.failureMessage(ENV, r.tried)
  console.log('  error shown to the person:', error, `(HTTP ${status})`)
  assert.match(error, /OpenRouter \(free daily allowance used up\)/)
  assert.match(error, /NVIDIA \(key refused\)/)
  assert.match(error, /Groq \(429 Rate limit reached/)
  assert.match(error, /FreeLLMAPI \(could not be reached\)/)
  assert.match(error, /reset at midnight UTC/)
  assert.equal(status, 424)
})

test('a model that hangs past the per-call limit: next model; a second hang: next service', async () => {
  const m = await fresh()
  const hang = () => new Promise(() => {})
  const calls = mockFetch({
    'openrouter.ai': (b) => b.model === 'or/model-a' ? hang() : answer('b answered'),
    'api.groq.com': (b) => answer(`groq ${b.model}`),
  })
  const env = { AI_API_KEY: 'or-test', AI_FALLBACK_MODELS: 'or/model-a,or/model-b', GROQ_API_KEY: 'gq-test' }
  const one = await m.failover(env, m.providers(env), body, signal(), { perCall: 50 })
  assert.equal(one.provider.label, 'OpenRouter')
  assert.equal(one.model, 'or/model-b')
  assert.deepEqual(calls.map((c) => c.model), ['or/model-a', 'or/model-b'])

  const m2 = await fresh()
  mockFetch({ 'openrouter.ai': hang, 'api.groq.com': (b) => answer(`groq ${b.model}`) })
  const two = await m2.failover(env, m2.providers(env), body, signal(), { perCall: 50 })
  assert.equal(two.provider.label, 'Groq')
  assert.equal(two.tried[0].detail, 'did not answer in time')
})

test('the whole request running out of time stops everything (no more services tried)', async () => {
  const m = await fresh()
  const calls = mockFetch({ 'openrouter.ai': () => new Promise(() => {}), 'api.groq.com': () => answer('late') })
  const env = { AI_API_KEY: 'or-test', AI_FALLBACK_MODELS: 'or/model-a', GROQ_API_KEY: 'gq-test' }
  await assert.rejects(m.failover(env, m.providers(env), body, AbortSignal.timeout(50)), { name: 'TimeoutError' })
  assert.ok(!calls.some((c) => c.host === 'api.groq.com'))
})

test('Groq daily limits are per model, and a 403 is one model: both move to the next model, not the next service', async () => {
  const m = await fresh()
  const env = { GROQ_API_KEY: 'gq-test', FREELLMAPI_BASE_URL: 'https://llm.example.test/v1', FREELLMAPI_API_KEY: 'fl' }
  const calls = mockFetch({
    'api.groq.com': (b) => b.model === 'openai/gpt-oss-120b' ? { status: 429, json: { error: { message: 'Rate limit reached for model openai/gpt-oss-120b on tokens per day (TPD)' } } }
      : b.model === 'llama-3.3-70b-versatile' ? { status: 403, json: { error: { message: 'model blocked for this org' } } }
      : answer('qwen answered'),
  })
  // Only Groq here: FreeLLMAPI now comes before it in the real order, and this test is about Groq's per-model limits.
  const r = await m.failover(env, m.providers(env).filter((p) => p.id === 'groq'), body, signal())
  assert.equal(r.provider.label, 'Groq')
  assert.equal(r.model, 'qwen/qwen3.8-27b')
  assert.deepEqual(calls.map((c) => c.model), ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'qwen/qwen3.8-27b'])
})

test('a service that just hit its daily limit is skipped on the next question (no wasted call), and named', async () => {
  const m = await fresh()
  const env = { AI_API_KEY: 'or-test', AI_FALLBACK_MODELS: 'or/model-a', GROQ_API_KEY: 'gq-test' }
  const calls = mockFetch({ 'openrouter.ai': () => dailyLimit, 'api.groq.com': () => ({ status: 503, json: { error: { message: 'over capacity' } } }) })
  await m.failover(env, m.providers(env), body, signal())
  const before = calls.filter((c) => c.host === 'openrouter.ai').length
  const again = await m.failover(env, m.providers(env), body, signal())
  assert.equal(calls.filter((c) => c.host === 'openrouter.ai').length, before)
  assert.match(m.failureMessage(env, again.tried).error, /OpenRouter \(resting after: free daily allowance used up\)/)
})

test('privacy: earlier replies are not passed to a service that may keep data, when a private one could have written them', async () => {
  const m = await fresh()
  const messages = [{ role: 'user', content: 'summarise the meeting' }, { role: 'assistant', content: 'PRIVATE meeting summary' }, { role: 'user', content: 'and next steps?' }]
  const passes = m.privacyPasses(ENV)
  assert.deepEqual(m.messagesFor(passes[0], passes, messages), messages)
  assert.deepEqual(m.messagesFor(passes[1], passes, messages).map((x) => x.role), ['user', 'user'])
  assert.ok(!JSON.stringify(m.messagesFor(passes[1], passes, messages)).includes('PRIVATE'))
  // Only services that may keep data: earlier replies were written by them too, so the history is kept.
  const onlyHeld = m.privacyPasses({ FREELLMAPI_BASE_URL: 'https://x.test', FREELLMAPI_API_KEY: 'k' })
  assert.equal(m.messagesFor(onlyHeld[0], onlyHeld, messages).length, 3)
})

test('5xx on one model: tried once more, then the next model on the same service', async () => {
  const m = await fresh()
  const calls = mockFetch({ 'openrouter.ai': (b) => b.model === 'or/model-a' ? { status: 503, json: { error: { message: 'busy' } } } : answer('b answered') })
  const r = await m.failover(ENV, m.providers(ENV).slice(0, 1), body, signal())
  assert.equal(r.model, 'or/model-b')
  assert.deepEqual(calls.map((c) => c.model), ['or/model-a', 'or/model-a', 'or/model-b'])
})

test('tool calls work through the fallback service, and tools are passed on', async () => {
  const m = await fresh()
  const tools = [{ type: 'function', function: { name: 'search_memory', parameters: { type: 'object', properties: { query: { type: 'string' } } } } }]
  const calls = mockFetch({
    'openrouter.ai': () => dailyLimit,
    'integrate.api.nvidia.com': () => answer('', { tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search_memory', arguments: '{"query":"x"}' } }] }),
  })
  const r = await m.failover(NO_FL, m.providers(NO_FL), { ...body, tools }, signal())
  assert.equal(r.provider.label, 'NVIDIA')
  assert.equal(r.choice.message.tool_calls[0].function.name, 'search_memory')
  assert.deepEqual(calls.at(-1).body.tools, tools)
})

test('privacy: services that may keep data are asked last, with private material held back', async () => {
  const m = await fresh()
  const passes = m.privacyPasses(ENV)
  assert.deepEqual(passes.map((p) => [p.held, p.providers.map((x) => x.label)]), [[false, ['OpenRouter', 'Groq']], [true, ['FreeLLMAPI', 'NVIDIA']]])
  // OpenRouter is sent its "no data collection" provider rule unless collection is allowed.
  assert.deepEqual(m.providers(ENV)[0].privacy, { provider: { data_collection: 'deny' } })
  const allowed = m.privacyPasses({ ...ENV, AI_ALLOW_DATA_COLLECTION: 'true' })
  assert.deepEqual(allowed.map((p) => [p.held, p.providers.map((x) => x.label)]), [[false, ['Groq']], [true, ['OpenRouter', 'FreeLLMAPI', 'NVIDIA']]])
  const groqLogs = m.privacyPasses({ ...ENV, GROQ_MAY_LOG: 'true' })
  assert.deepEqual(groqLogs.map((p) => p.held), [false, true])
  assert.deepEqual(groqLogs[1].providers.map((x) => x.label), ['FreeLLMAPI', 'NVIDIA', 'Groq'])
  const everything = m.privacyPasses({ ...ENV, AI_SHARE_EVERYTHING: 'true' })
  assert.deepEqual(everything.map((p) => [p.held, p.providers.length]), [[false, 4]])
  // Only a may-keep service configured (OpenRouter out for the day is not the point here): one held-back pass.
  assert.deepEqual(m.privacyPasses({ FREELLMAPI_BASE_URL: 'https://x.test/v1', FREELLMAPI_API_KEY: 'k' }).map((p) => p.held), [true])
})

test('FreeLLMAPI base URL works with or without /v1', async () => {
  const m = await fresh()
  for (const base of ['https://llm.example.test', 'https://llm.example.test/', 'https://llm.example.test/v1']) {
    assert.equal(m.providers({ FREELLMAPI_BASE_URL: base, FREELLMAPI_API_KEY: 'k' })[0].base, 'https://llm.example.test/v1')
  }
})

test('Donna (askCompatible): a memory tool round, then the answer, all on the fallback; no service left: { failed, tried }', async () => {
  const { askCompatible } = await import('../functions/api/ai.js')
  const { privacyPasses } = await import('../functions/_models.js')
  let groqRound = 0
  mockFetch({
    'openrouter.ai': () => dailyLimit,
    'api.groq.com': (b) => ++groqRound === 1
      ? answer('', { tool_calls: [{ id: 't1', type: 'function', function: { name: 'search_memory', arguments: '{"query":"launch"}' } }] })
      : answer(`Found it: ${b.messages.at(-1).content}`),
  })
  const env = { AI_API_KEY: 'or-test', AI_FALLBACK_MODELS: 'or/model-a', GROQ_API_KEY: 'gq-test', NVIDIA_API_KEY: 'nv-test' }
  const memory = { names: ['search_memory'], run: async () => 'launch is on Friday', used: [] }
  const tools = [{ type: 'function', function: { name: 'search_memory', loose: true, parameters: { type: 'object', properties: {} } } }]
  const [privatePass, heldPass] = privacyPasses(env)
  const ok = await askCompatible(env, { system: 's', context: 'c', messages: [{ role: 'user', content: 'when is launch?' }], tools, memory, hard: false, providers: privatePass.providers })
  assert.equal(ok.provider, 'Groq')
  assert.equal(ok.reply, 'Found it: launch is on Friday')
  console.log('  Donna answered via', ok.provider, ok.model, '| switched from:', ok.switched.join(', '))

  mockFetch({ 'integrate.api.nvidia.com': () => ({ status: 500, json: { error: { message: 'down' } } }) })
  const no = await askCompatible(env, { system: 's', context: 'c', messages: [{ role: 'user', content: 'hi' }], tools, memory, hard: false, providers: heldPass.providers })
  assert.ok(no.failed)
  assert.deepEqual(no.tried.map((t) => t.provider), ['NVIDIA'])
})
