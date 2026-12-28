import { rest } from '../_shared.js'
import { SITE, seoPage, notFound } from '../_seo.js'

// Same idea as functions/blog/[slug].js: send search engines and link previews the resource's
// title, description, canonical link and structured data in the very first response.
export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url)
  const slug = String(params.slug || '')
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return notFound(env, url)
  const path = `/resources/${slug}`
  try {
    const now = encodeURIComponent(new Date().toISOString())
    const [r] = await rest(env, `resources?select=title,slug,summary,tags,github_url,github_language,published_at,updated_at&slug=eq.${encodeURIComponent(slug)}&status=eq.published&published_at=lte.${now}&limit=1`)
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
    return seoPage(env, url, {
      title: `${r.title} | Digital Legends Agency`, description, path, image: '', type: 'article',
      extra: [`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`],
    })
  } catch {
    return seoPage(env, url, { title: 'Resources | Digital Legends Agency', path })
  }
}
