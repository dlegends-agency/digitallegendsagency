import { esc, rest } from '../_shared.js'
import { SITE, DEFAULT_IMAGE, seoPage, notFound, shellHtml, mdToHtml } from '../_seo.js'
import { formatSeoTitle } from '../../src/services/data.js'

// Same idea as functions/blog/[slug].js: send search engines and link previews the resource's
// title, description, share image, canonical link, structured data, and semantic HTML in the first response.
export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url)
  const slug = String(params.slug || '')
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return notFound(env, url)
  const path = `/resources/${slug}`
  try {
    const now = encodeURIComponent(new Date().toISOString())
    const [r] = await rest(env, `resources?select=title,slug,summary,body,tags,github_url,github_language,published_at,updated_at&slug=eq.${encodeURIComponent(slug)}&status=eq.published&published_at=lte.${now}&limit=1`)
    if (!r) return notFound(env, url)

    const description = (r.summary || '').slice(0, 300)
    const ld = {
      '@context': 'https://schema.org', '@type': 'SoftwareSourceCode', name: r.title, description,
      ...(r.github_url && { codeRepository: r.github_url }),
      ...(r.github_language && { programmingLanguage: r.github_language }),
      ...(r.tags?.length && { keywords: r.tags.join(', ') }),
      datePublished: r.published_at, dateModified: r.updated_at || r.published_at, url: `${SITE}${path}`,
      publisher: { '@type': 'Organization', name: 'Digital Legends Agency' },
    }
    const bodyHtml = shellHtml(
      `<article>` +
      `<p><a href="/resources">All resources</a></p>` +
      `<h1>${esc(r.title)}</h1>` +
      (r.summary ? `<p>${esc(r.summary)}</p>` : '') +
      (r.github_url ? `<p><a href="${esc(r.github_url)}">Open on GitHub</a></p>` : '') +
      mdToHtml(r.body) +
      `<p><a href="/#contact">Start a project</a></p>` +
      `</article>`,
    )
    return seoPage(env, url, {
      title: formatSeoTitle(r.title), description, path, image: DEFAULT_IMAGE, type: 'article', bodyHtml,
      extra: [`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`],
    })
  } catch {
    return seoPage(env, url, { title: 'Resources | Digital Legends Agency', path, image: DEFAULT_IMAGE, bodyHtml: shellHtml('<h1>Resources</h1><p><a href="/resources">All resources</a></p>') })
  }
}
