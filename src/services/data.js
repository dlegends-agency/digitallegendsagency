// Canonical data for /services and dedicated service landing pages.
// Consumed by both Cloudflare Pages Functions (functions/_middleware.js, sitemap.xml.js)
// and the React SPA (src/services/*, src/App.jsx).

export const SITE_URL = 'https://digitallegendsagency.com'

export const SERVICE_IMAGE_ALTS = [
  'Hand holding a smartphone displaying a dark-mode mobile app analytics chart and action cards',
  'Desktop monitor with a dark-mode web dashboard displaying line charts, bar graphs, and status metrics',
  'Engineer wearing glasses studying a glowing pink-and-blue neural network visualization on a monitor',
  'Laptop on a dark desk showing an upward-trending pink growth chart next to a coffee cup',
  'Creator speaking into a camera lit by a ring light at a desk with a notebook and laptop',
  'Laptop displaying a glowing decentralized node network next to a hardware crypto wallet',
]

export const SERVICE_PAGE_BY_TITLE = {
  'Mobile App Development': '/services/mobile-app-development',
  'AI Solutions': '/services/ai-solutions',
  'SEO Strategy': '/services/seo-strategy',
}

export const SERVICE_HUB = {
  path: '/services',
  badge: 'Services',
  image: '/img/team.jpg',
  imageAlt: 'A team planning app screens around a wall of wireframes',
  title: 'Niche App & AI Services | Digital Legends',
  description: 'Stop paying for bloated builds nobody uses. See how we study your niche, ship your app, and add useful AI—explore our services and start a project today.',
  h1: 'Built for one niche. Never built for everyone.',
  leadAnswer: 'Digital Legends Agency designs, builds, and grows custom mobile apps, web applications, and practical AI features for hyper-niche markets—starting with audience research before a single screen is designed.',
  btbLead: [
    'You are probably thinking another dev agency is going to nod at your idea, hand you a bloated feature list, and vanish into a long, expensive build.',
    'It seems like every founder we speak with has felt that knot in their stomach—watching a blank analytics chart sit still in a quiet room while competitors serve the exact audience they wanted to help.',
    'Here is the good news: you do not need a massive, generic app to win a real market. When you *picture your niche opening an app* made only for their daily work, you feel why focus beats scale.',
    'Built narrow. Shipped clean.',
    'As you *explore each service below*, you will *discover the one step* most agencies skip before writing a single line of code.',
  ],
  processNote: 'That skipped step is simple: we research the niche and map the real market gap before we design a screen or wire a prompt.',
  ctaHeading: 'Got a niche? Let us build for it.',
  ctaText: 'Tell us who your product is for, what frustrates them today, and *start your project* with a focused scope.',
}

export const SERVICE_SLUGS = ['mobile-app-development', 'ai-solutions', 'seo-strategy']

export const SERVICES_DETAIL = {
  'mobile-app-development': {
    slug: 'mobile-app-development',
    path: '/services/mobile-app-development',
    badge: 'Mobile App Development',
    shortName: 'Mobile App Development',
    image: '/img/svc-mobile.jpg',
    imageAlt: SERVICE_IMAGE_ALTS[0],
    title: 'Niche Mobile App Development | Digital Legends',
    description: 'Most niche apps fail because they copy generic templates. Discover how we study your audience, build fast mobile apps, and launch with confidence.',
    h1: 'Mobile apps built for one specific audience.',
    leadAnswer: 'Digital Legends Agency is a niche mobile app development company that takes your product from initial audience research and gap analysis through UX design, engineering, and App Store launch.',
    btbLead: [
      'You might be thinking an agency will pad your MVP with twenty screens you never asked for and burn your runway before real users ever touch it.',
      'It feels exhausting to carry a clear picture of the people you want to serve, only to hear generic pitch decks that treat your niche like every other consumer app.',
      'Picture this: a user in your niche taps open your app on a quiet morning commute, hits zero clutter, and finishes the exact job they opened it for in three taps.',
      'Here is the good news: winning a specialized category does not require competing with tech giants feature-for-feature.',
      'One niche. One sharp promise.',
      'As you *read how we scope and build* below, *notice how cutting the wrong half* of an app before launch helps you *earn real user retention* from day one.',
    ],
    deliverablesTitle: 'What our mobile app build covers',
    deliverables: [
      ['Niche audience & gap research', 'Before designing a single screen, we study the exact habits, workarounds, and frustrations of your target users so every feature earns its place.'],
      ['Focused MVP scoping', 'We separate must-have workflows from dead-weight backlog items—closing the loop on launch speed without sacrificing core product quality.'],
      ['End-to-end UX, engineering & launch', 'From wireframes and native or cross-platform mobile architecture to App Store and Google Play launch readiness, one hands-on team builds the whole product.'],
      ['Practical AI inside the workflow', 'Where personalization, task automation, or behavior prediction genuinely saves the user time, we wire it cleanly into the mobile experience.'],
    ],
    fitTitle: 'Is a dedicated mobile app right first?',
    fitPoints: [
      'Your users rely on push notifications, offline access, camera or device sensors, or fast daily check-ins in their pocket.',
      'You want to own a focused vertical where incumbents feel clumsy, slow, or overly broad.',
      'Would it be crazy to validate the core workflow on one real user need before funding a bloated multi-product suite?',
    ],
    relatedLinks: [
      ['How to Build a Niche Mobile App: A Step-by-Step Guide', '/blog/how-to-build-a-niche-mobile-app'],
      ['Mobile App vs Web App: Which Should You Build First?', '/blog/mobile-app-vs-web-app-which-to-build-first'],
      ['What Does It Cost to Build a Mobile App? Key Price Drivers', '/blog/how-much-does-it-cost-to-build-a-mobile-app'],
      ['Explore AI Solutions', '/services/ai-solutions'],
    ],
    ctaHeading: 'Ready to scope your niche mobile app?',
    ctaText: 'Share your audience and the core problem you want to solve, and *start your mobile project* today.',
  },
  'ai-solutions': {
    slug: 'ai-solutions',
    path: '/services/ai-solutions',
    badge: 'AI Solutions',
    shortName: 'AI Solutions',
    image: '/img/svc-ai.jpg',
    imageAlt: SERVICE_IMAGE_ALTS[2],
    title: 'AI App Development Services | Digital Legends',
    description: 'Skip gimmicky chatbots users ignore after day one. See how we embed useful personalization, automation, and predictions—build AI your niche uses.',
    h1: 'AI where it earns its place.',
    leadAnswer: 'Digital Legends Agency delivers AI app development services focused on three practical outcomes inside mobile and web products: personalization, task automation, and behavior prediction.',
    btbLead: [
      'You are probably tired of hearing vendors slap "AI-powered" on a wrapper that feels slow, invents answers, and leaves your users reaching back for their old spreadsheet.',
      'It seems like everyone promises magic while leaving you holding the bill—watching support tickets pile up because the automation broke the moment a real customer touched it.',
      'Here is the good news: when AI stays quiet behind the interface, removing steps instead of adding chat boxes, people feel the relief immediately.',
      'No hype. Just saved hours.',
      'Take a moment to *picture your users opening their workspace* with the next step already prepared—then *read the simple rule* we use below to decide where AI actually belongs.',
    ],
    deliverablesTitle: 'Where we integrate AI in your product',
    deliverables: [
      ['Adaptive personalization', 'Interfaces, recommendations, and workflows that adjust to each user\'s behavior and context instead of forcing everyone down one rigid path.'],
      ['Workflow & task automation', 'Eliminating repetitive data entry, triage, drafting, and routing so small teams and busy customers reclaim hours every week.'],
      ['Behavior prediction & timing', 'Surfacing patterns and next-best actions before churn or bottlenecks hit—built directly into your app\'s data model.'],
      ['Failover & cost-aware model routing', 'Production-minded integration that avoids single-provider lock-in, validates inputs and outputs, and keeps response latency tight.'],
    ],
    fitTitle: 'Our rule for AI features',
    fitPoints: [
      'That rule is simple: if a deterministic button solves the job faster and cheaper than a prompt, we ship the button.',
      'Every AI capability is tied to a measurable user friction—faster onboarding, less manual admin, or smarter retention.',
      'When you are ready to *build AI features that stick*, explore our published engineering guides and open-source tools.',
    ],
    relatedLinks: [
      ['AI Features for Mobile Apps: 6 Practical Uses That Help Users', '/blog/ai-features-for-mobile-apps'],
      ['Niche Market Research for App Ideas: A Practical Guide', '/blog/niche-market-research-for-app-ideas'],
      ['Open-Source AI & App Tools', '/resources'],
      ['Explore Mobile App Development', '/services/mobile-app-development'],
    ],
    ctaHeading: 'Put practical AI inside your product.',
    ctaText: 'Tell us which manual step slows your users down most, and *map your AI build* with our team.',
  },
  'seo-strategy': {
    slug: 'seo-strategy',
    path: '/services/seo-strategy',
    badge: 'SEO & ASO Strategy',
    shortName: 'SEO Strategy',
    image: '/img/svc-seo.jpg',
    imageAlt: SERVICE_IMAGE_ALTS[3],
    title: 'Niche App SEO & ASO Strategy | Digital Legends',
    description: 'Stop watching great apps sit unfound in empty search results. See how we pair technical web SEO and App Store optimization to grow niche demand.',
    h1: 'Show up when the right people search.',
    leadAnswer: 'Digital Legends Agency builds technical SEO, content architecture, and App Store Optimization (ASO) systems so niche apps and web products capture high-intent organic buyers.',
    btbLead: [
      'Nothing stings quite like shipping a product you poured months into, only to hear silence while bloated competitors with weaker apps sit above you in search.',
      'You might be thinking SEO means churning out generic blog fluff that sounds like a template and never brings a single real buyer to your contact page.',
      'Here is the good news: in a hyper-niche market, you do not need millions of random clicks—you need the exact searches high-intent buyers type right before they download or hire.',
      'Owned intent. Compounding reach.',
      'As you *look at how we align App Store keywords*, clean crawl architecture, and niche content below, you will *discover why fixing technical foundations* comes before publishing a single post.',
    ],
    deliverablesTitle: 'How we grow organic discovery',
    deliverables: [
      ['Technical SEO & crawl architecture', 'Clean canonical URLs, semantic server HTML, XML sitemaps, structured data (JSON-LD), and fast page loads so search engines and AI answers read every page accurately.'],
      ['App Store Optimization (ASO)', 'Keyword positioning, title and subtitle clarity, screenshot framing, and category alignment built around how niche users actually search the App Store and Google Play.'],
      ['Buyer-intent keyword mapping', 'Targeting problem, comparison, and category queries—never chasing vanity traffic that never converts.'],
      ['Authority content & niche hubs', 'Deep guides and resource pages engineered to answer buyer questions in the first two sentences and link cleanly to your core product pages.'],
    ],
    fitTitle: 'Why technical foundations come first',
    fitPoints: [
      'Fixing crawl traps, empty SPA shells, and duplicate canonicals ensures every new page you publish gets indexed cleanly instead of competing with itself.',
      'Would it be crazy to turn your app\'s hardest-won niche insights into pages that *bring qualified buyers in* while you focus on product?',
      'Pair SEO Strategy with our Mobile App Development and Content Marketing teams for one unified launch loop.',
    ],
    relatedLinks: [
      ['App Store Optimization for Niche Apps: A Practical Checklist', '/blog/app-store-optimization-for-niche-apps'],
      ['Open SEO (Open-Source SEO Tool)', '/resources/open-seo'],
      ['Niche Market Research for App Ideas: A Practical Guide', '/blog/niche-market-research-for-app-ideas'],
      ['Explore Mobile App Development', '/services/mobile-app-development'],
    ],
    ctaHeading: 'Turn search intent into real users.',
    ctaText: 'Tell us about your app or site, and *start building your organic engine* around your niche.',
  },
}

export function formatSeoTitle(baseTitle, suffix = 'Digital Legends') {
  const clean = String(baseTitle || '').trim()
  if (!clean) return suffix
  const full = `${clean} | ${suffix}`
  if (full.length <= 60) return full
  const short = `${clean} | DL`
  return short.length <= 60 ? short : clean
}

export function buildHubSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: SERVICE_HUB.title,
    description: SERVICE_HUB.description,
    url: `${SITE_URL}${SERVICE_HUB.path}`,
    publisher: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'Digital Legends Agency' },
  }
}

export function buildServiceSchema(svc) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        name: svc.shortName,
        description: svc.leadAnswer,
        url: `${SITE_URL}${svc.path}`,
        image: `${SITE_URL}${svc.image}`,
        provider: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: 'Digital Legends Agency', url: `${SITE_URL}/` },
        areaServed: 'Worldwide',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Services', item: `${SITE_URL}/services` },
          { '@type': 'ListItem', position: 3, name: svc.shortName, item: `${SITE_URL}${svc.path}` },
        ],
      },
    ],
  }
}
