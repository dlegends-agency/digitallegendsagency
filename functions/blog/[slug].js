import { rest } from '../_shared.js'
import { SITE, seoPage, notFound } from '../_seo.js'

// Serves the normal page, but with the article's title, description, share image, canonical link and
// structured data already in the HTML. Search engines and link previews (WhatsApp, LinkedIn, Facebook,
// X) do not run the site's JavaScript, so they need these tags in the first response.
export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url)
  const slug = String(params.slug || '')
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return notFound(env, url)
  const path = `/blog/${slug}`
  try {
    const now = encodeURIComponent(new Date().toISOString())
    const [post] = await rest(env, `blog_posts?select=title,slug,excerpt,seo_description,cover_image,category,author_name,published_at,updated_at&slug=eq.${encodeURIComponent(slug)}&status=eq.published&published_at=lte.${now}&limit=1`)
    if (!post) return notFound(env, url)

    const description = (post.seo_description || post.excerpt || '').slice(0, 300)
    const image = post.cover_image ? (/^https?:/i.test(post.cover_image) ? post.cover_image : SITE + post.cover_image) : ''
    const ld = {
      '@context': 'https://schema.org', '@type': 'Article', headline: post.title, description,
      ...(image && { image: [image] }),
      datePublished: post.published_at, dateModified: post.updated_at || post.published_at,
      author: { '@type': 'Person', name: post.author_name || 'Digital Legends Team' },
      publisher: { '@type': 'Organization', name: 'Digital Legends Agency', logo: { '@type': 'ImageObject', url: `${SITE}/img/logo.webp` } },
      mainEntityOfPage: `${SITE}${path}`,
      ...(post.category && { articleSection: post.category }),
    }
    return seoPage(env, url, {
      title: `${post.title} | Digital Legends Agency`, description, path, image, type: 'article',
      extra: [`<meta property="article:published_time" content="${post.published_at}">`, `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`],
    })
  } catch {
    // The database is unreachable: still serve the page, with its own address as canonical.
    return seoPage(env, url, { title: 'Blog | Digital Legends Agency', path })
  }
}
