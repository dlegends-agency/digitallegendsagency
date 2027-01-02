// One address for each page, so search engines index the right ones:
//   - www and trailing slashes redirect to the single canonical address
//   - addresses from the old WordPress site redirect to their replacement, or say they are gone (410)
//   - anything else unknown is a real 404 instead of a copy of the home page
import { esc } from './_shared.js'
import { SITE, seoPage, notFound, shellHtml } from './_seo.js'
import { services as allServices, steps as allSteps } from '../src/content.js'
import {
  SERVICE_HUB,
  SERVICES_DETAIL,
  SERVICE_PAGE_BY_TITLE,
  buildHubSchema,
  buildServiceSchema,
} from '../src/services/data.js'

const richTextHtml = (s) => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>')

const HOME_META = {
  title: 'Launch Your AI Niche Mobile App | Digital Legends Agency',
  description: 'Most apps are built for everyone and ignored by all. We study one audience, add useful AI, and ship fast. Picture your app live and start a project today.',
  path: '/',
  bodyHtml: shellHtml(
    '<h1>Apps for niche markets. Built with AI.</h1>' +
    '<p>Digital Legends is a mobile app agency. We study a specialized audience, then design and build the product around it, from first idea to launch.</p>' +
    '<section id="services"><h2>What we do</h2><p><a href="/services">View all services</a></p><ul>' +
    '<li><a href="/services/mobile-app-development"><strong>Mobile App Development</strong></a>: Fast, simple apps for one specific audience, from first idea to launch.</li>' +
    '<li><strong>Web Application Development</strong>: Web products for niche audiences, built to handle growth.</li>' +
    '<li><a href="/services/ai-solutions"><strong>AI Solutions</strong></a>: Personalization, task automation and behavior prediction where it earns its place.</li>' +
    '<li><a href="/services/seo-strategy"><strong>SEO Strategy</strong></a>: So your app and business show up when the right people search.</li>' +
    '<li><strong>Content Marketing</strong>: Articles, in-app content and social posts that make you the voice of your niche.</li>' +
    '<li><strong>Web3 Solutions</strong>: Modular products built on emerging web3 technology.</li>' +
    '</ul></section>' +
    '<section id="approach"><h2>Research first. Then build.</h2><ol>' +
    '<li>Learn the niche</li><li>Find the gap</li><li>Design for them</li><li>Add AI</li>' +
    '</ol></section>' +
    '<section id="principles"><h2>What we stand on</h2><ul>' +
    '<li>Quality</li><li>Experience</li><li>Innovation</li><li>Strategy</li><li>Personalization</li><li>Scalability</li>' +
    '</ul></section>' +
    '<section id="contact"><h2>Got a niche? Let us build for it.</h2><p>Tell us about your project and who it is for.</p></section>',
  ),
}

const serviceHubPage = () => ({
  title: SERVICE_HUB.title,
  description: SERVICE_HUB.description,
  image: `${SITE}${SERVICE_HUB.image}`,
  bodyHtml: shellHtml(
    `<article>` +
    `<h1>${esc(SERVICE_HUB.h1)}</h1>` +
    `<p>${esc(SERVICE_HUB.leadAnswer)}</p>` +
    SERVICE_HUB.btbLead.map((p) => `<p>${richTextHtml(p)}</p>`).join('') +
    `<section><h2>Six capabilities. One niche team.</h2><ul>` +
    allServices.map(([t, d]) => {
      const href = SERVICE_PAGE_BY_TITLE[t]
      return `<li>${href ? `<a href="${href}"><strong>${esc(t)}</strong></a>` : `<strong>${esc(t)}</strong>`}: ${esc(d)}</li>`
    }).join('') +
    `</ul></section>` +
    `<section><h2>The step most agencies skip</h2><p>${esc(SERVICE_HUB.processNote)}</p><ol>` +
    allSteps.map(([t, d]) => `<li><strong>${esc(t)}</strong>: ${esc(d)}</li>`).join('') +
    `</ol></section>` +
    `<p><a href="/#contact">Start a project</a> <a href="/blog">Read our guides</a></p>` +
    `</article>`,
  ),
  extra: [`<script type="application/ld+json">${JSON.stringify(buildHubSchema()).replace(/</g, '\\u003c')}</script>`],
})

const serviceDetailPage = (svc) => ({
  title: svc.title,
  description: svc.description,
  path: svc.path,
  image: `${SITE}${svc.image}`,
  bodyHtml: shellHtml(
    `<article>` +
    `<p><a href="/services">All services</a></p>` +
    `<h1>${esc(svc.h1)}</h1>` +
    `<p>${esc(svc.leadAnswer)}</p>` +
    svc.btbLead.map((p) => `<p>${richTextHtml(p)}</p>`).join('') +
    `<section><h2>${esc(svc.deliverablesTitle)}</h2><ul>` +
    svc.deliverables.map(([t, b]) => `<li><strong>${esc(t)}</strong>: ${esc(b)}</li>`).join('') +
    `</ul></section>` +
    `<section><h2>${esc(svc.fitTitle)}</h2><ul>` +
    svc.fitPoints.map((pt) => `<li>${richTextHtml(pt)}</li>`).join('') +
    `</ul></section>` +
    `<section><h2>Related guides and services</h2><ul>` +
    svc.relatedLinks.map(([label, href]) => `<li><a href="${href}">${esc(label)}</a></li>`).join('') +
    `</ul></section>` +
    `<p><a href="/#contact">Start a project</a></p>` +
    `</article>`,
  ),
  extra: [`<script type="application/ld+json">${JSON.stringify(buildServiceSchema(svc)).replace(/</g, '\\u003c')}</script>`],
})

const PAGES = {
  '/services': serviceHubPage(),
  '/blog': {
    title: 'Niche App & AI Product Guides | Digital Legends Agency',
    description: 'Skip guesswork that drains your app budget. Read real guides on niche research, AI features, ASO and build costs, then apply what works to your launch.',
    bodyHtml: shellHtml('<h1>Ideas for niche apps.</h1><p>Guides and notes from the Digital Legends team on building apps for specialized audiences.</p>'),
    extra: [`<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Blog | Digital Legends Agency', url: `${SITE}/blog` })}</script>`],
  },
  '/resources': {
    title: 'Open-Source AI & App Tools | Digital Legends Agency',
    description: 'Stop hunting through bloated repos. Browse open-source AI and app tools our team actually uses, see where each fits, and ship your next niche build faster.',
    bodyHtml: shellHtml('<h1>Tools worth knowing.</h1><p>Open-source repositories and tools our team likes for building apps, with notes on where each one fits.</p>'),
    extra: [`<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Resources | Digital Legends Agency', url: `${SITE}/resources` })}</script>`],
  },
  '/privacy-policy': {
    title: 'Privacy Policy | Digital Legends Agency',
    description: 'What Digital Legends Agency collects on this website, why, and the choices you have.',
    bodyHtml: shellHtml('<h1>Privacy Policy</h1><p>This policy explains what Digital Legends Agency collects through digitallegendsagency.com, why, who handles it, and how to delete it.</p>'),
  },
  '/terms-and-conditions': {
    title: 'Terms and Conditions | Digital Legends Agency',
    description: 'The terms for using the Digital Legends Agency website.',
    bodyHtml: shellHtml('<h1>Terms and Conditions</h1><p>Terms for using the Digital Legends Agency website at digitallegendsagency.com.</p>'),
  },
}

const MOVED = {
  '/services/niche-mobile-app-development': '/services/mobile-app-development',
  '/ai-powered-digital-services/seo-strategy': '/services/seo-strategy',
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
  const moved = MOVED[path] || (path.startsWith('/ai-powered-digital-services') ? '/services' : '')
  if (moved) return move(moved)
  // The old site's search box.
  if (path === '/' && url.searchParams.has('s')) return move('/')
  if (url.hostname === 'www.digitallegendsagency.com' || path !== url.pathname) return move(`${path}${url.search}`)

  if (path === '/') return seoPage(env, url, HOME_META)
  if (path === '/robots.txt' || path === '/sitemap.xml' || /^\/(blog|resources)\/[^/]+$/.test(path)) return next()
  if (PAGES[path]) return seoPage(env, url, { ...PAGES[path], path })
  if (path.startsWith('/services/')) {
    const svc = SERVICES_DETAIL[path.slice(10)]
    if (svc) return seoPage(env, url, serviceDetailPage(svc))
  }
  if (path === '/admin') return seoPage(env, url, { title: 'Admin | Digital Legends Agency', noindex: true })

  // A real file is served as it is. The catch-all rule hands back the home page for anything missing.
  if (/\.[a-z0-9]{1,8}$/i.test(path)) {
    const file = await next()
    if (path === '/index.html' || !/text\/html/.test(file.headers.get('content-type') || '')) return file
  }
  return notFound(env, url)
}
