import { useEffect, useState } from 'react'
import { wrap, Badge, Nav, Footer } from '../components/chrome'
import { useMeta } from '../lib/blog'
import { startTracking, isOptedOut, setOptOut } from '../lib/track'
import { legal } from '../content'

// Privacy Policy and Terms for the public site. Written against what the code actually does:
// - contact form -> Supabase table `leads` (src/App.jsx Contact, supabase/schema.sql)
// - first-party, cookie-free analytics -> Supabase table `analytics_events` (src/lib/track.js)
// - hosting on Cloudflare Pages (functions/, public/_redirects); Cloudflare Web Analytics beacon (cookieless)
// - fonts from Google Fonts (index.html)
// If any of that changes, change these pages in the same commit.

/* Visible placeholder for a fact a human still has to confirm. Never replace it with a guess. */
function Todo({ children }) {
  return <mark className="rounded bg-pink/20 px-1.5 py-0.5 text-snow">[TODO: {children}]</mark>
}

const Email = () => (legal.email
  ? <a className="underline underline-offset-2" href={`mailto:${legal.email}`}>{legal.email}</a>
  : <><Todo>contact email to be confirmed</Todo>, or for now the <a className="underline underline-offset-2" href="/#contact">contact form on our homepage</a></>)

const Who = () => (legal.entity
  ? <>{legal.entity} (trading as {legal.brand})</>
  : <>{legal.brand} <Todo>registered legal entity name</Todo></>)

function H({ children }) {
  return <h2 className="mt-12 text-2xl font-semibold text-snow md:text-[1.7rem]">{children}</h2>
}
function P({ children }) {
  return <p className="mt-4 leading-relaxed text-snow/80">{children}</p>
}
function L({ items }) {
  return <ul className="mt-4 list-disc space-y-2 pl-6 leading-relaxed text-snow/80">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
}

function AnalyticsToggle() {
  const [off, setOff] = useState(isOptedOut)
  return (
    <p className="mt-4 leading-relaxed text-snow/80">
      Analytics on this browser are <strong className="text-snow">{off ? 'off' : 'on'}</strong>.{' '}
      <button type="button" onClick={() => { setOptOut(!off); setOff(!off) }} className="underline underline-offset-2 hover:text-snow">
        {off ? 'Turn analytics back on' : 'Turn analytics off'}
      </button>
    </p>
  )
}

function Privacy() {
  return (
    <>
      <P>This policy explains what {legal.brand} collects through digitallegendsagency.com, why, who helps us handle it, how long we keep it, and how to have it deleted. It covers this public website only.</P>

      <H>Who we are</H>
      <P>The website is run by <Who />. Contact: <Email />.{legal.address ? <> Postal address: {legal.address}.</> : null}</P>

      <H>What we collect</H>
      <P><strong className="text-snow">When you use the contact form</strong>, we store the name, email address and message you type. That is all the form asks for. It also has a hidden field that only spam bots fill in; if it is filled in, nothing is saved.</P>
      <P><strong className="text-snow">When you browse the site</strong>, our own simple analytics record:</P>
      <L items={[
        'which page you viewed and which sections of the homepage scrolled into view;',
        'clicks on "contact" buttons, and the website name (not the full address) of external links you click;',
        'a rough device type (mobile, tablet or desktop) based on screen width;',
        'the website that sent you here (its name only), and any campaign tags in the link (utm_source, utm_medium, utm_campaign);',
        'a random session ID kept in your browser\'s session storage. It is deleted when you close the tab and is not linked to your name or email.',
      ]} />
      <P>Our analytics do not use cookies and do not store your IP address. Our hosting providers do see your IP address and browser details when your browser connects to them, as every web server does.</P>

      <H>Why we use it</H>
      <L items={[
        'Contact details: to read your enquiry and reply to it. That is the only use.',
        'Analytics: to see which pages are useful and whether the contact form works.',
      ]} />
      <P>We do not sell your information, share it with advertisers, or use it to build advertising profiles. Your message is not sent to any AI service by the website.</P>

      <H>Who handles it for us</H>
      <L items={[
        <><strong className="text-snow">Supabase</strong>: the database where contact messages and analytics events are stored. Only our team can read them, through a private, login-protected admin area.</>,
        <><strong className="text-snow">Cloudflare</strong>: hosts the website (Cloudflare Pages) and provides Cloudflare Web Analytics, which counts visits without cookies.</>,
        <><strong className="text-snow">Google Fonts</strong>: serves the font the site uses. Your browser downloads it from Google, so Google receives your IP address and browser details.</>,
      ]} />
      <P>Links to Facebook, LinkedIn and Instagram are plain links. Nothing is sent to those sites unless you click one, and then their own privacy policies apply.</P>

      <H>Cookies</H>
      <P>The website does not set cookies and loads no advertising or tracking pixels, so there is no cookie banner. It uses your browser's storage for two things only: the session ID described above, and a note that you turned analytics off, if you do.</P>
      <AnalyticsToggle />

      <H>Email from us</H>
      <P>If you send us a message, we reply by email about your enquiry. Sending the form does not add you to a mailing list. If we ever send marketing emails, every one will include an unsubscribe link, and we will honour an unsubscribe within 10 business days.</P>

      <H>How long we keep it</H>
      <L items={[
        'Contact messages: up to 12 months after our last exchange with you. If your enquiry turns into a project, we keep what the project and our accounting records require.',
        'Analytics events: up to 12 months.',
      ]} />

      <H>Your choices and rights</H>
      <P>You can ask us to show you, correct or delete the information we hold about you, or to stop using it. Write to <Email />. We will reply within 30 days. You can also turn analytics off at any time with the button above.</P>
      <P>Depending on where you live (for example the EU, the UK or California), you may have further rights under local law, including the right to complain to your data protection authority.</P>

      <H>Security</H>
      <P>The database only lets visitors add a message or an analytics event; it does not let them read anything back. Reading requires a team login. No system is perfectly secure, but we limit what we collect so there is less to protect.</P>

      <H>Children</H>
      <P>This site is for businesses and is not aimed at children. We do not knowingly collect information from anyone under 16.</P>

      <H>Changes</H>
      <P>If we change what we collect or who handles it, we will update this page and the date at the top.</P>
    </>
  )
}

function Terms() {
  return (
    <>
      <P>These terms cover your use of digitallegendsagency.com, which is run by <Who />. By using the site you agree to them. If you do not agree, please do not use the site.</P>

      <H>Using the site</H>
      <P>You may browse the site and read and share its articles. Please do not:</P>
      <L items={[
        'use the site or its contact form to send spam, abuse, or anything unlawful;',
        'try to break, overload or get around the security of the site or its database;',
        'copy large parts of the site, or scrape it automatically, without our permission.',
      ]} />

      <H>Enquiries and projects</H>
      <P>Sending us a message through the contact form does not create a contract or commit either of us to anything. Any work we do for you will be covered by a separate written agreement, and if that agreement conflicts with these terms, the agreement wins.</P>

      <H>Content on the site</H>
      <P>The text, design, images and logo on this site belong to {legal.brand} or are used with permission. Our blog posts and guides are general information, not professional, legal or financial advice for your situation. Prices and timelines mentioned in articles are examples, not quotes.</P>
      <P>The Resources section lists open-source projects made by other people. They belong to their authors and are covered by their own licences. We do not control or guarantee them.</P>

      <H>Links to other sites</H>
      <P>We link to other websites, such as our social media pages and GitHub. We are not responsible for their content or how they handle your information.</P>

      <H>No guarantees</H>
      <P>We work to keep the site accurate and available, but it is provided "as is". We do not promise it will always be available, error-free, or up to date.</P>

      <H>Limitation of liability</H>
      <P>As far as the law allows, we are not liable for any indirect or consequential loss arising from your use of the site, or for relying on its general content. Nothing in these terms limits liability that cannot be limited by law.</P>

      <H>Privacy</H>
      <P>How we handle information sent through the site is explained in our <a className="underline underline-offset-2" href="/privacy-policy/">Privacy Policy</a>.</P>

      <H>Changes and governing law</H>
      <P>We may update these terms. The date at the top shows the latest version. These terms are governed by the laws of {legal.governingLaw || <Todo>governing state or country</Todo>}.</P>

      <H>Contact</H>
      <P>Questions about these terms: <Email />.</P>
    </>
  )
}

const DOCS = {
  'privacy-policy': { title: 'Privacy Policy', Body: Privacy, description: 'How Digital Legends Agency handles the information you send through digitallegendsagency.com: what we collect, who handles it, how long we keep it, and how to have it deleted.' },
  'terms-and-conditions': { title: 'Terms and Conditions', Body: Terms, description: 'The terms for using the Digital Legends Agency website.' },
}

export default function Legal({ doc }) {
  const { title, Body, description } = DOCS[doc]
  useMeta({ title: `${title} | Digital Legends Agency`, description, image: 'https://digitallegendsagency.com/img/team.jpg' })
  useEffect(() => startTracking(), [])
  return (
    <>
      <Nav home={false} />
      <main className="pt-36 md:pt-44">
        <article className={`${wrap} pb-24`}><div className="max-w-3xl">
          <Badge>Legal</Badge>
          <h1 className="h-display mt-8 text-[clamp(2.5rem,6vw,4.5rem)]">{title}</h1>
          <p className="mt-5 text-snow/70">Last updated: {legal.updated}</p>
          <Body />
        </div></article>
      </main>
      <Footer />
    </>
  )
}
