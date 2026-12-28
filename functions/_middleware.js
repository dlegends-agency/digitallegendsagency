// One address for each page, so search engines index the right ones:
//   - www and trailing slashes redirect to the single canonical address
//   - addresses from the old WordPress site redirect to their replacement, or say they are gone (410)
//   - anything else unknown is a real 404 instead of a copy of the home page
import { SITE, seoPage, notFound } from './_seo.js'

const PAGES = {
  '/blog': { title: 'Blog | Digital Legends Agency', description: 'Articles from Digital Legends Agency on building AI-powered mobile apps for niche markets.' },
  '/resources': { title: 'Resources | Digital Legends Agency', description: 'Open-source tools and repositories our team likes for building apps, with notes on where each one fits.' },
  '/privacy-policy': { title: 'Privacy Policy | Digital Legends Agency', description: 'What Digital Legends Agency collects on this website, why, and the choices you have.' },
  '/terms-and-conditions': { title: 'Terms and Conditions | Digital Legends Agency', description: 'The terms for using the Digital Legends Agency website.' },
}

const MOVED = {
  '/services': '/#services',
  '/about-us': '/#principles',
  '/contact': '/#contact',
  '/contact-us': '/#contact',
  '/sitemap': '/sitemap.xml',
  '/sitemap_index.xml': '/sitemap.xml',
  '/wp-sitemap.xml': '/sitemap.xml',
  '/seo-for-apps-how-to-rank-higher-and-get-more-downloads-in-2025': '/blog/app-store-optimization-for-niche-apps',
}

// WordPress files, feeds and archives that no longer exist and will not come back.
const GONE = /^\/(wp-[^/]*|cgi-bin|xmlrpc\.php|author|category|tag|comments)(\/|$)|(^|\/)feed$/i

const move = (to) => new Response(null, { status: 301, headers: { location: `${SITE}${to}` } })

export async function onRequest(context) {
  const { request, env, next } = context
  const url = new URL(request.url)
  if (!['GET', 'HEAD'].includes(request.method) || url.pathname.startsWith('/api/')) return next()

  const path = url.pathname.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1')
  if (GONE.test(path)) return new Response('This page has been removed.', { status: 410, headers: { 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex' } })
  const moved = MOVED[path] || (path.startsWith('/ai-powered-digital-services') ? '/#services' : '')
  if (moved) return move(moved)
  // The old site's search box.
  if (path === '/' && url.searchParams.has('s')) return move('/')
  if (url.hostname === 'www.digitallegendsagency.com' || path !== url.pathname) return move(`${path}${url.search}`)

  if (path === '/' || path === '/robots.txt' || path === '/sitemap.xml' || /^\/(blog|resources)\/[^/]+$/.test(path)) return next()
  if (PAGES[path]) return seoPage(env, url, { ...PAGES[path], path })
  if (path === '/admin') return seoPage(env, url, { title: 'Admin | Digital Legends Agency', noindex: true })

  // A real file is served as it is. The catch-all rule hands back the home page for anything missing.
  if (/\.[a-z0-9]{1,8}$/i.test(path)) {
    const file = await next()
    if (path === '/index.html' || !/text\/html/.test(file.headers.get('content-type') || '')) return file
  }
  return notFound(env, url)
}
