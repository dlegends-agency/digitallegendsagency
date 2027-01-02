import { esc, rest } from '../_shared.js'
import { SITE, DEFAULT_IMAGE, seoPage, notFound, shellHtml, mdToHtml } from '../_seo.js'
import { formatSeoTitle } from '../../src/services/data.js'

// Serves the normal page, but with the article's title, description, share image, canonical link,
// structured data, and semantic HTML inside #root already in the first response.
export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url)
  const slug = String(params.slug || '')
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return notFound(env, url)
  const path = `/blog/${slug}`
  try {
    const now = encodeURIComponent(new Date().toISOString())
    const [post] = await rest(env, `blog_posts?select=title,slug,excerpt,content,seo_description,cover_image,category,author_name,published_at,updated_at&slug=eq.${encodeURIComponent(slug)}&status=eq.published&published_at=lte.${now}&limit=1`)
    if (!post) return notFound(env, url)

    const description = (post.seo_description || post.excerpt || '').slice(0, 300)
    const image = post.cover_image ? (/^https?:/i.test(post.cover_image) ? post.cover_image : SITE + post.cover_image) : DEFAULT_IMAGE
    const ld = {
      '@context': 'https://schema.org', '@type': 'Article', headline: post.title, description,
      ...(image && { image: [image] }),
      datePublished: post.published_at, dateModified: post.updated_at || post.published_at,
      author: { '@type': 'Person', name: post.author_name || 'Digital Legends Team' },
      publisher: { '@type': 'Organization', name: 'Digital Legends Agency', logo: { '@type': 'ImageObject', url: `${SITE}/img/logo.webp` } },
      mainEntityOfPage: `${SITE}${path}`,
      ...(post.category && { articleSection: post.category }),
    }
    const bodyHtml = shellHtml(
      `<article>` +
      `<p><a href="/blog">All articles</a></p>` +
      `<h1>${esc(post.title)}</h1>` +
      (post.excerpt ? `<p>${esc(post.excerpt)}</p>` : '') +
      (post.author_name ? `<p>By ${esc(post.author_name)}</p>` : '') +
      mdToHtml(post.content) +
      `<p><a href="/#contact">Start a project</a></p>` +
      `</article>`,
    )
    return seoPage(env, url, {
      title: formatSeoTitle(post.title), description, path, image, type: 'article', bodyHtml,
      extra: [`<meta property="article:published_time" content="${esc(post.published_at)}">`, `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`],
    })
  } catch {
    // The database is unreachable: still serve the page, with its own address as canonical.
    return seoPage(env, url, { title: 'Blog | Digital Legends Agency', path, bodyHtml: shellHtml('<h1>Digital Legends Blog</h1><p><a href="/blog">All articles</a></p>') })
  }
}
