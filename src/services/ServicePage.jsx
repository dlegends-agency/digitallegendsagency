import { useEffect } from 'react'
import { useMeta } from '../lib/blog'
import { startTracking } from '../lib/track'
import { wrap, Badge, Button, Nav, Footer } from '../components/chrome'
import { SERVICES_DETAIL, buildServiceSchema } from './data'
import { RichText } from './ServicesHub'
import NotFound from '../NotFound'

export default function ServicePage({ slug }) {
  const svc = SERVICES_DETAIL[slug]

  useMeta({
    title: svc ? svc.title : 'Service not found | Digital Legends',
    description: svc ? svc.description : '',
    image: svc ? `${location.origin}${svc.image}` : undefined,
  })

  useEffect(() => startTracking(), [])
  useEffect(() => {
    if (!svc) return
    document.head.querySelectorAll('script[type="application/ld+json"]').forEach((n) => n.remove())
    const el = document.createElement('script')
    el.type = 'application/ld+json'
    el.textContent = JSON.stringify(buildServiceSchema(svc))
    document.head.appendChild(el)
    return () => el.remove()
  }, [svc])

  if (!svc) return <NotFound />

  return (
    <>
      <Nav home={false} />
      <main className="pt-36 md:pt-44">
        <div className={wrap}>
          <a href="/services" className="text-sm text-snow/70 hover:text-snow">← All services</a>
          <div className="mt-6">
            <Badge>{svc.badge}</Badge>
          </div>
          <h1 className="h-display mt-8 max-w-4xl text-[clamp(2.5rem,6vw,5.2rem)]">{svc.h1}</h1>
          <p className="mt-6 max-w-3xl text-xl leading-relaxed text-snow/85">{svc.leadAnswer}</p>

          <div className="mt-12 grid gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-start">
            <div className="space-y-4 text-[17px] leading-relaxed text-snow/75">
              {svc.btbLead.map((line, i) => (
                <p key={i}><RichText text={line} /></p>
              ))}
            </div>
            <div className="overflow-hidden rounded-[2rem] border border-white/10">
              <img src={svc.image} alt={svc.imageAlt} className="aspect-[4/3] h-full w-full object-cover" />
            </div>
          </div>

          <section className="mt-20" aria-labelledby="deliverables-heading">
            <h2 id="deliverables-heading" className="h-section text-3xl md:text-4xl">{svc.deliverablesTitle}</h2>
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              {svc.deliverables.map(([title, body]) => (
                <article key={title} className="glass rounded-3xl p-7 md:p-8">
                  <h3 className="text-xl font-semibold tracking-[-0.02em]">{title}</h3>
                  <p className="mt-3 leading-relaxed text-snow/70">{body}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="mt-16 grid gap-6 lg:grid-cols-2">
            <div className="glass rounded-3xl p-8">
              <h2 className="h-section text-2xl">{svc.fitTitle}</h2>
              <ul className="mt-5 space-y-3 text-snow/75">
                {svc.fitPoints.map((pt, i) => (
                  <li key={i} className="leading-relaxed"><RichText text={pt} /></li>
                ))}
              </ul>
            </div>
            <div className="glass rounded-3xl p-8">
              <h2 className="h-section text-2xl">Related guides &amp; services</h2>
              <ul className="mt-5 space-y-3">
                {svc.relatedLinks.map(([label, href]) => (
                  <li key={href}>
                    <a href={href} className="inline-flex items-center gap-2 font-medium text-snow/85 underline underline-offset-4 hover:text-snow">
                      {label} →
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="mt-16 pb-24">
            <div className="glass rounded-[2rem] p-8 text-center md:p-14">
              <h2 className="h-section text-[clamp(1.8rem,4vw,3rem)]">{svc.ctaHeading}</h2>
              <p className="mx-auto mt-4 max-w-xl text-snow/75"><RichText text={svc.ctaText} /></p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Button href="/#contact">Start a project</Button>
                <Button href="/services" variant="ghost">See all services</Button>
              </div>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
