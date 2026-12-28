// Puts the right title, description and canonical address into the page before it leaves the server.
// index.html carries the home page's tags, so every other page must replace them, not add a second set.
import { esc } from './_shared.js'

export const SITE = 'https://digitallegendsagency.com'
const REPLACED = ['meta[name="description"]', 'meta[name="robots"]', 'link[rel="canonical"]', 'meta[property="og:type"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:url"]', 'meta[property="og:image"]', 'meta[name="twitter:card"]']
const DEFAULT_IMAGE = `${SITE}/img/team.jpg`

export async function seoPage(env, url, { title, description = '', path = '', image = DEFAULT_IMAGE, type = 'website', noindex = false, status = 200, extra = [] }) {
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
  for (const selector of REPLACED) rewriter = rewriter.on(selector, { element(e) { e.remove() } })
  const page = rewriter.on('head', { element(e) { e.append(tags, { html: true }) } }).transform(shell)
  const headers = new Headers(page.headers)
  headers.delete('etag') // the body is no longer the file the tag was made for
  return new Response(page.body, { status, headers })
}

export const notFound = (env, url) => seoPage(env, url, { title: 'Page not found | Digital Legends Agency', noindex: true, status: 404 })
