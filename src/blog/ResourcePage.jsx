import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useMeta } from '../lib/blog'
import { startTracking } from '../lib/track'
import { wrap, Nav, Footer } from '../components/chrome'
import ResourceView, { RepoCard, resourceQuery } from './ResourceView'

const side = 'text-[11px] font-semibold uppercase tracking-[0.18em] text-snow/45'

/* Right-hand column: repository facts, headings in this article, and other resources. */
function Sidebar({ r, body }) {
  const [heads, setHeads] = useState([])
  const [more, setMore] = useState([])

  // Give each section heading an id so the "On this page" links can jump to it.
  useEffect(() => {
    const found = [...(body.current?.querySelectorAll('.prose-blog h2') || [])].map((h, i) => {
      h.id = `section-${i + 1}`
      return { id: h.id, text: h.textContent }
    })
    setHeads(found)
  }, [r, body])

  useEffect(() => {
    supabase.from('resources').select(resourceQuery.list).eq('status', 'published').lte('published_at', new Date().toISOString()).order('published_at', { ascending: false }).limit(30)
      .then(({ data }) => {
        // Resources sharing the most tags come first.
        const shared = (x) => (x.tags || []).filter((t) => r.tags?.includes(t)).length
        setMore((data || []).filter((x) => x.slug !== r.slug).sort((a, b) => shared(b) - shared(a)).slice(0, 4))
      })
  }, [r])

  return (
    <aside className="grid content-start gap-4 lg:sticky lg:top-28 lg:max-h-[calc(100svh-8rem)] lg:overflow-y-auto" aria-label="Resource details">
      {r.github_url && (
        <div className="hidden gap-3 lg:grid">
          <RepoCard r={r} compact />
          <a href={r.github_url} target="_blank" rel="noopener noreferrer" className="pill-white rounded-full px-7 py-3.5 text-center text-[15px] font-semibold">Open on GitHub ↗</a>
        </div>
      )}
      {heads.length > 1 && (
        <nav className="glass hidden rounded-2xl p-5 lg:block" aria-label="On this page">
          <p className={side}>On this page</p>
          <ul className="mt-3 grid gap-2.5 text-[15px]">
            {heads.map((h) => <li key={h.id}><a href={`#${h.id}`} className="text-snow/70 transition-colors hover:text-pink">{h.text}</a></li>)}
          </ul>
        </nav>
      )}
      <div className="glass rounded-2xl p-5">
        <p className={side}>{more.length ? 'More resources' : 'Resources'}</p>
        {more.length > 0 && (
          <ul className="mt-2 divide-y divide-white/10">
            {more.map((x) => (
              <li key={x.id}>
                <a href={`/resources/${x.slug}`} className="group block py-3">
                  <span className="block font-semibold transition-colors group-hover:text-pink">{x.title}</span>
                  {x.summary && <span className="mt-1 line-clamp-2 block text-sm text-snow/55">{x.summary}</span>}
                </a>
              </li>
            ))}
          </ul>
        )}
        <a href="/resources" className="mt-3 inline-block text-sm text-snow/70 hover:text-snow">Browse all resources →</a>
      </div>
    </aside>
  )
}

export default function ResourcePage({ slug }) {
  const [r, setR] = useState(undefined)
  const body = useRef(null)
  useEffect(() => startTracking(), [])
  useEffect(() => {
    supabase.from('resources').select(resourceQuery.full).eq('slug', slug).eq('status', 'published').lte('published_at', new Date().toISOString()).maybeSingle()
      .then(({ data }) => setR(data || null))
  }, [slug])
  useMeta({ title: r ? `${r.title} | Digital Legends Agency` : 'Resources | Digital Legends Agency', description: r?.summary || '', type: 'article' })

  return (
    <>
      <Nav home={false} />
      <main className="pt-36 md:pt-44">
        {r === undefined && <div className={`${wrap} min-h-[60vh] text-snow/55`}>Loading...</div>}
        {r === null && (
          <div className={`${wrap} min-h-[60vh]`}>
            <h1 className="h-display text-5xl">Resource not found</h1>
            <p className="mt-4 max-w-md text-snow/65">It may have been moved or is not published yet.</p>
            <a href="/resources" className="pill-white mt-8 inline-block rounded-full px-7 py-3.5 text-[15px] font-semibold">Back to resources</a>
          </div>
        )}
        {r && (
          <>
            <div className={`${wrap} grid gap-12 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-16`}>
              <div ref={body} className="min-w-0 max-w-3xl">
                <a href="/resources" className="text-sm text-snow/60 hover:text-snow">← All resources</a>
                <div className="mt-8"><ResourceView r={r} aside /></div>
                {r.github_url && <a href={r.github_url} target="_blank" rel="noopener noreferrer" className="pill-white mt-10 inline-block rounded-full px-7 py-3.5 text-[15px] font-semibold lg:hidden">Open on GitHub ↗</a>}
              </div>
              <Sidebar r={r} body={body} />
            </div>
            <section className={`${wrap} mt-20 pb-24`}>
              <div className="glass rounded-[2rem] p-8 text-center md:p-14">
                <h2 className="h-section text-[clamp(1.8rem,4vw,3rem)]">Got a niche? Let's build for it.</h2>
                <p className="mx-auto mt-4 max-w-md text-snow/65">Tell us about your project and who it is for.</p>
                <a href="/#contact" className="pill-white mt-7 inline-block rounded-full px-7 py-3.5 text-[15px] font-semibold">Start a project</a>
              </div>
            </section>
          </>
        )}
      </main>
      <Footer />
    </>
  )
}
