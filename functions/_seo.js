// Puts the right title, description, canonical address, structured data, and semantic #root HTML
// into the page before it leaves the server.
// index.html carries the home page's tags, so every other page must replace them, not add a second set.
import { esc } from './_shared.js'

export const SITE = 'https://digitallegendsagency.com'
const REPLACED = ['meta[name="description"]', 'meta[name="robots"]', 'link[rel="canonical"]', 'meta[property="og:type"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:url"]', 'meta[property="og:image"]', 'meta[name="twitter:card"]']
export const DEFAULT_IMAGE = `${SITE}/img/team.jpg`

const inlineMd = (s) => esc(s)
  .replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)/g, '<a href="$2">$1</a>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')

// Lightweight, escaped Markdown-to-HTML converter for crawler/AI semantic fallback inside #root.
export function mdToHtml(md = '') {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n')
  const out = []
  let list = ''
  let para = []
  const flushPara = () => { if (para.length) { out.push(`<p>${inlineMd(para.join(' '))}</p>`); para = [] } }
  const flushList = () => { if (list) { out.push(`</${list}>`); list = '' } }
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) { flushPara(); flushList(); continue }
    const h = line.match(/^(#{1,3})\s+(.+)$/)
    if (h) {
      flushPara(); flushList()
      const lvl = Math.min(4, h[1].length + 1) // keep h1 reserved for the page title
      out.push(`<h${lvl}>${inlineMd(h[2])}</h${lvl}>`)
      continue
    }
    const ul = line.match(/^[-*]\s+(.+)$/)
    if (ul) {
      flushPara()
      if (list !== 'ul') { flushList(); list = 'ul'; out.push('<ul>') }
      out.push(`<li>${inlineMd(ul[1])}</li>`)
      continue
    }
    const ol = line.match(/^\d+\.\s+(.+)$/)
    if (ol) {
      flushPara()
      if (list !== 'ol') { flushList(); list = 'ol'; out.push('<ol>') }
      out.push(`<li>${inlineMd(ol[1])}</li>`)
      continue
    }
    flushList()
    para.push(line)
  }
  flushPara(); flushList()
  return out.join('\n')
}

export function shellHtml(mainHtml) {
  return `<div class="seo-shell"><header><a href="/">Digital Legends Agency</a><nav aria-label="Main"><a href="/services">Services</a> <a href="/#approach">How we work</a> <a href="/#principles">Principles</a> <a href="/blog">Blog</a> <a href="/resources">Resources</a> <a href="/#contact">Contact</a></nav></header><main>${mainHtml}</main><footer><a href="/services">Services</a> <a href="/blog">Blog</a> <a href="/resources">Resources</a> <a href="/privacy-policy">Privacy policy</a> <a href="/terms-and-conditions">Terms</a></footer></div>`
}

export async function seoPage(env, url, { title, description = '', path = '', image = DEFAULT_IMAGE, type = 'website', noindex = false, status = 200, extra = [], bodyHtml = '' }) {
  const shell = await env.ASSETS.fetch(new URL('/', url))
  const canonical = path ? `${SITE}${path}` : ''
  const tags = [
    noindex && '<meta name="robots" content="noindex">',
    canonical && `<link rel="canonical" href="${esc(canonical)}">`,
    description && `<meta name="description" content="${esc(description)}">`,
    `<meta property="og:type" content="${esc(type)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    description && `<meta property="og:description" content="${esc(description)}">`,
    canonical && `<meta property="og:url" content="${esc(canonical)}">`,
    image && `<meta property="og:image" content="${esc(image)}">`,
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
    ...extra,
  ].filter(Boolean).join('\n')

  let rewriter = new HTMLRewriter().on('title', { element(e) { e.setInnerContent(title) } })
  const selectors = path === '/' ? REPLACED : [...REPLACED, 'script[type="application/ld+json"]']
  for (const selector of selectors) rewriter = rewriter.on(selector, { element(e) { e.remove() } })
  rewriter = rewriter.on('head', { element(e) { e.append(tags, { html: true }) } })
  if (bodyHtml) rewriter = rewriter.on('#root', { element(e) { e.setInnerContent(bodyHtml, { html: true }) } })
  const page = rewriter.transform(shell)
  const headers = new Headers(page.headers)
  headers.delete('etag') // the body is no longer the file the tag was made for
  return new Response(page.body, { status, headers })
}

export const notFound = (env, url) => seoPage(env, url, { title: 'Page not found | Digital Legends Agency', noindex: true, status: 404, bodyHtml: shellHtml('<h1>Page not found</h1><p>The page you are looking for has moved or no longer exists.</p><p><a href="/">Go to the home page</a></p>') })
