// Addresses on the public site: which ones serve, redirect, are gone or do not exist.
import { test } from 'node:test'
import assert from 'node:assert/strict'

// Cloudflare's HTMLRewriter, reduced to what functions/_seo.js uses.
globalThis.HTMLRewriter = class {
  ops = []
  on(selector, handler) { this.ops.push([selector, handler]); return this }
  transform(res) {
    const log = []
    for (const [selector, handler] of this.ops) handler.element({ remove: () => log.push(`remove ${selector}`), setInnerContent: (t) => log.push(`title ${t}`), append: (h) => log.push(h) })
    return new Response(log.join('\n'), res)
  }
}

const { onRequest } = await import('../functions/_middleware.js')
const html = () => new Response('<html></html>', { headers: { 'content-type': 'text/html', etag: '"x"' } })
const get = async (address) => {
  const url = new URL(address, 'https://digitallegendsagency.com')
  const file = /\.(js|xml)$/.test(url.pathname) && !url.pathname.includes('missing')
  const res = await onRequest({ request: new Request(url), env: { ASSETS: { fetch: async () => html() } }, next: async () => (file ? new Response('x', { headers: { 'content-type': 'text/javascript' } }) : html()) })
  return { status: res.status, to: res.headers.get('location'), body: await res.text() }
}
const SITE = 'https://digitallegendsagency.com'

test('one canonical address: www and trailing slashes redirect', async () => {
  assert.equal((await get('https://www.digitallegendsagency.com/')).to, `${SITE}/`)
  assert.equal((await get('https://www.digitallegendsagency.com/blog/')).to, `${SITE}/blog`)
  assert.equal((await get('/privacy-policy/')).to, `${SITE}/privacy-policy`)
  assert.equal((await get('/?s={search_term_string}')).to, `${SITE}/`)
})

test('list and legal pages name themselves as canonical, not the home page', async () => {
  for (const path of ['/blog', '/resources', '/privacy-policy', '/terms-and-conditions']) {
    const res = await get(path)
    assert.equal(res.status, 200)
    assert.match(res.body, /remove link\[rel="canonical"\]/)
    assert.ok(res.body.includes(`<link rel="canonical" href="${SITE}${path}">`), path)
  }
})

test('old WordPress addresses redirect or are gone', async () => {
  for (const [from, to] of [['/services/', '/#services'], ['/ai-powered-digital-services/seo-strategy/', '/#services'], ['/contact-us/', '/#contact'], ['/sitemap/', '/sitemap.xml']]) assert.equal((await get(from)).to, `${SITE}${to}`, from)
  for (const path of ['/wp-admin/', '/wp-content/plugins/*', '/wp-includes/js/wp-emoji-release.min.js?ver=7.1', '/cgi-bin/', '/feed/', '/comments/feed/', '/author/team/', '/author/team/feed/']) assert.equal((await get(path)).status, 410, path)
})

test('unknown addresses are a real 404 and real files are untouched', async () => {
  for (const path of ['/faq', '/content-marketing-that-converts', '/missing-file.js', '/blog/a/b']) {
    const res = await get(path)
    assert.equal(res.status, 404, path)
    assert.ok(!res.body.includes('rel="canonical" href'), path)
  }
  assert.equal((await get('/sitemap.xml')).status, 200)
  assert.equal((await get('/some.js')).body, 'x')
  assert.equal((await get('/')).status, 200)
  assert.equal((await get('/admin')).status, 200)
  assert.match((await get('/admin')).body, /noindex/)
})
