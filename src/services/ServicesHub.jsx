import { useEffect } from 'react'
import { useMeta } from '../lib/blog'
import { startTracking } from '../lib/track'
import { wrap, Badge, Button, Nav, Footer } from '../components/chrome'
import { services as allServices, steps } from '../content'
import {
  SERVICE_HUB,
  SERVICE_IMAGE_ALTS,
  SERVICE_PAGE_BY_TITLE,
  buildHubSchema,
} from './data'

export function RichText({ text }) {
  const parts = String(text || '').split(/(\*[^*]+\*)/g)
  return parts.map((p, i) =>
    p.startsWith('*') && p.endsWith('*') && p.length > 2
      ? <em key={i} className="not-italic font-semibold text-snow">{p.slice(1, -1)}</em>
      : <span key={i}>{p}</span>,
  )
}

export default function ServicesHub() {
  useMeta({
    title: SERVICE_HUB.title,
    description: SERVICE_HUB.description,
    image: `${location.origin}${SERVICE_HUB.image}`,
  })

  useEffect(() => startTracking(), [])
  useEffect(() => {
    document.head.querySelectorAll('script[type="application/ld+json"]').forEach((n) => n.remove())
    const el = document.createElement('script')
    el.type = 'application/ld+json'
    el.textContent = JSON.stringify(buildHubSchema())
    document.head.appendChild(el)
    return () => el.remove()
  }, [])

  return (
    <>
      <Nav home={false} />
      <main className="pt-36 md:pt-44">
        <div className={wrap}>
          <Badge>{SERVICE_HUB.badge}</Badge>
          <h1 className="h-display mt-8 max-w-4xl text-[clamp(2.5rem,6vw,5.2rem)]">{SERVICE_HUB.h1}</h1>
          <p className="mt-6 max-w-3xl text-xl leading-relaxed text-snow/85">{SERVICE_HUB.leadAnswer}</p>

          <div className="mt-10 max-w-3xl space-y-4 text-[17px] leading-relaxed text-snow/75">
            {SERVICE_HUB.btbLead.map((line, i) => (
              <p key={i}><RichText text={line} /></p>
            ))}
          </div>

          <section className="mt-16" aria-labelledby="services-grid-heading">
            <h2 id="services-grid-heading" className="h-section text-3xl md:text-4xl">Six capabilities. One niche team.</h2>
            <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {allServices.map(([title, desc], i) => {
                const href = SERVICE_PAGE_BY_TITLE[title]
                return (
                  <article key={title} className="glass flex flex-col overflow-hidden rounded-3xl">
                    <div className="aspect-[4/3] overflow-hidden">
                      <img src={`/img/svc-${['mobile', 'web', 'ai', 'seo', 'content', 'web3'][i]}.jpg`} alt={SERVICE_IMAGE_ALTS[i]} className="h-full w-full object-cover" loading="lazy" />
                    </div>
                    <div className="flex flex-1 flex-col p-7 md:p-8">
                      <h3 className="text-[22px] font-semibold leading-snug tracking-[-0.03em]">{title}</h3>
                      <p className="mt-3 flex-1 leading-relaxed text-snow/70">{desc}</p>
                      <a href={href || '/#contact'} className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-snow underline-offset-4 hover:underline">
                        {href ? 'Explore service →' : 'Discuss this service →'}
                      </a>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>

          <section className="mt-20" aria-labelledby="how-we-work-heading">
            <div className="glass rounded-[2rem] p-8 md:p-12">
              <h2 id="how-we-work-heading" className="h-section text-2xl md:text-3xl">The step most agencies skip</h2>
              <p className="mt-4 max-w-3xl text-[17px] leading-relaxed text-snow/80">{SERVICE_HUB.processNote}</p>
              <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {steps.map(([t, d], i) => (
                  <li key={t} className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
                    <span className="text-sm font-semibold text-pink">0{i + 1}</span>
                    <h3 className="mt-4 text-lg font-semibold">{t}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-snow/70">{d}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <section className="mt-16 pb-24">
            <div className="glass rounded-[2rem] p-8 text-center md:p-14">
              <h2 className="h-section text-[clamp(1.8rem,4vw,3rem)]">{SERVICE_HUB.ctaHeading}</h2>
              <p className="mx-auto mt-4 max-w-xl text-snow/75"><RichText text={SERVICE_HUB.ctaText} /></p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Button href="/#contact">Start a project</Button>
                <Button href="/blog" variant="ghost">Read our guides</Button>
              </div>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
