// Addresses on the public site: which ones serve, redirect, are gone or do not exist.
import { test } from 'node:test'
import assert from 'node:assert/strict'

// Cloudflare's HTMLRewriter, reduced to what functions/_seo.js uses.
globalThis.HTMLRewriter = class {
  ops = []
  on(selector, handler) { this.ops.push([selector, handler]); return this }
  transform(res) {
    const log = []
    for (const [selector, handler] of this.ops) {
      handler.element({
        remove: () => log.push(`remove ${selector}`),
        setInnerContent: (t) => log.push(`${selector}: ${t}`),
        append: (h) => log.push(h),
      })
    }
    return new Response(log.join('\n'), res)
  }
}

const { onRequest } = await import('../functions/_middleware.js')
const { mdToHtml, DEFAULT_IMAGE } = await import('../functions/_seo.js')
const { onRequestGet: getResource } = await import('../functions/resources/[slug].js')
const { onRequestGet: getBlog } = await import('../functions/blog/[slug].js')
const { onRequestGet: getSitemap } = await import('../functions/sitemap.xml.js')
const { formatSeoTitle } = await import('../src/services/data.js')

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

test('home page renders semantic fallback HTML and preserves index JSON-LD', async () => {
  const res = await get('/')
  assert.equal(res.status, 200)
  assert.ok(res.body.includes('#root: <div class="seo-shell">'))
  assert.ok(res.body.includes('<h1>Apps for niche markets. Built with AI.</h1>'))
  assert.ok(res.body.includes('<a href="/blog">Blog</a>'))
  assert.ok(!res.body.includes('remove script[type="application/ld+json"]'))
})

test('list and legal pages name themselves as canonical and strip home JSON-LD', async () => {
  for (const path of ['/blog', '/resources', '/privacy-policy', '/terms-and-conditions']) {
    const res = await get(path)
    assert.equal(res.status, 200)
    assert.match(res.body, /remove link\[rel="canonical"\]/)
    assert.match(res.body, /remove script\[type="application\/ld\+json"\]/)
    assert.ok(res.body.includes(`<link rel="canonical" href="${SITE}${path}">`), path)
    assert.ok(res.body.includes('#root: <div class="seo-shell">'), path)
  }
})

test('old WordPress addresses redirect or are gone', async () => {
  for (const [from, to] of [
    ['/services/niche-mobile-app-development', '/services/mobile-app-development'],
    ['/ai-powered-digital-services/seo-strategy/', '/services/seo-strategy'],
    ['/ai-powered-digital-services/custom-ai/', '/services'],
    ['/contact-us/', '/#contact'],
    ['/sitemap/', '/sitemap.xml'],
  ]) assert.equal((await get(from)).to, `${SITE}${to}`, from)
  for (const path of ['/wp-admin/', '/wp-content/plugins/*', '/wp-includes/js/wp-emoji-release.min.js?ver=7.1', '/cgi-bin/', '/feed/', '/comments/feed/', '/author/team/', '/author/team/feed/']) assert.equal((await get(path)).status, 410, path)
})

test('dedicated service pages serve 200 with Service JSON-LD, semantic fallback, and 404 on unknown slugs', async () => {
  for (const path of ['/services', '/services/mobile-app-development', '/services/ai-solutions', '/services/seo-strategy']) {
    const res = await get(path)
    assert.equal(res.status, 200, path)
    assert.ok(res.body.includes(`<link rel="canonical" href="${SITE}${path}">`), path)
    assert.ok(res.body.includes('#root: <div class="seo-shell">'), path)
    assert.ok(res.body.includes('application/ld+json'), path)
    assert.ok(res.body.includes('<h1>'), path)
  }
  assert.equal((await get('/services/unknown-service')).status, 404)
})

test('formatSeoTitle keeps blog titles concise without 24-char truncation suffix', () => {
  assert.equal(formatSeoTitle('Open SEO'), 'Open SEO | Digital Legends')
  assert.equal(formatSeoTitle('How to Build a Niche Mobile App: A Step-by-Step Guide'), 'How to Build a Niche Mobile App: A Step-by-Step Guide | DL')
  assert.equal(formatSeoTitle('AI Features for Mobile Apps: 6 Practical Uses That Help Users'), 'AI Features for Mobile Apps: 6 Practical Uses That Help Users')
})

test('sitemap includes /services and dedicated service URLs', async () => {
  const origFetch = globalThis.fetch
  try {
    globalThis.fetch = async () => new Response('[]', { status: 200 })
    const res = await getSitemap({ env: {} })
    const xml = await res.text()
    assert.equal(res.status, 200)
    for (const p of ['/services', '/services/mobile-app-development', '/services/ai-solutions', '/services/seo-strategy']) {
      assert.ok(xml.includes(`<loc>${SITE}${p}</loc>`), p)
    }
  } finally {
    globalThis.fetch = origFetch
  }
})

test('unknown addresses are a real 404 and real files are untouched', async () => {
  for (const path of ['/faq', '/content-marketing-that-converts', '/missing-file.js', '/blog/a/b']) {
    const res = await get(path)
    assert.equal(res.status, 404, path)
    assert.ok(!res.body.includes('rel="canonical" href'), path)
  }
  assert.equal((await get('/sitemap.xml')).status, 200)
  assert.equal((await get('/some.js')).body, 'x')
  assert.equal((await get('/admin')).status, 200)
  assert.match((await get('/admin')).body, /noindex/)
})

test('mdToHtml escapes raw HTML and formats headings and lists', () => {
  const out = mdToHtml('# Heading\n\nHello **world** <script>alert(1)</script>\n\n- One\n- [Two](https://example.com)')
  assert.ok(out.includes('<h2>Heading</h2>'))
  assert.ok(out.includes('<strong>world</strong>'))
  assert.ok(out.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(out.includes('<ul>\n<li>One</li>\n<li><a href="https://example.com">Two</a></li>\n</ul>'))
})

test('blog and resource endpoints populate #root body and default og:image', async () => {
  const origFetch = globalThis.fetch
  try {
    globalThis.fetch = async (u) => {
      if (String(u).includes('/blog_posts')) {
        return new Response(JSON.stringify([{ title: 'Test Post', slug: 'test-post', excerpt: 'Short excerpt', content: '## Section\n\nBody paragraph.', seo_description: 'Desc', cover_image: '', category: 'Guides', author_name: 'Team', published_at: '2026-12-01T00:00:00Z' }]), { status: 200 })
      }
      return new Response(JSON.stringify([{ title: 'Open SEO', slug: 'open-seo', summary: 'Open source SEO tool', body: '## Features\n\nFast audit.', tags: ['seo'], github_url: 'https://github.com/example/open-seo', github_language: 'TypeScript', published_at: '2026-12-01T00:00:00Z' }]), { status: 200 })
    }
    const env = { ASSETS: { fetch: async () => html() } }
    const bRes = await getBlog({ request: new Request(`${SITE}/blog/test-post`), env, params: { slug: 'test-post' } })
    const bBody = await bRes.text()
    assert.equal(bRes.status, 200)
    assert.ok(bBody.includes('<h1>Test Post</h1>'))
    assert.ok(bBody.includes('<h3>Section</h3>'))
    assert.ok(bBody.includes(DEFAULT_IMAGE))

    const rRes = await getResource({ request: new Request(`${SITE}/resources/open-seo`), env, params: { slug: 'open-seo' } })
    const rBody = await rRes.text()
    assert.equal(rRes.status, 200)
    assert.ok(rBody.includes(`<meta property="og:image" content="${DEFAULT_IMAGE}">`))
    assert.ok(rBody.includes('<meta name="twitter:card" content="summary_large_image">'))
    assert.ok(rBody.includes('<h1>Open SEO</h1>'))
  } finally {
    globalThis.fetch = origFetch
  }
})
