# Digital Legends Agency — SEO Context

Last verified: 2026-12-31 against repo `dlegends-agency/digitallegendsagency` (commit `3201153`) and live `https://digitallegendsagency.com`.

## Product & Positioning
- **Site**: https://digitallegendsagency.com (Cloudflare Pages + Cloudflare Pages Functions + Supabase)
- **What Digital Legends Agency does** (`src/content.js`, `src/App.jsx`): Custom AI-powered mobile and web app agency focused on hyper-niche markets. Starts by researching a single specialized audience, identifying market gaps, designing around those users, and integrating AI where it fits (personalization, task automation, behavior prediction).
- **Primary conversion** (`src/App.jsx` `Contact` component): Contact form submission ("Start a project" -> `#contact`, inserts into Supabase `leads` table: `name`, `email`, `message`, honeypot `website`).
- **Services offered** (`src/content.js`):
  1. Mobile App Development (end-to-end, first idea to launch)
  2. Web Application Development (scalable web products for niche audiences)
  3. AI Solutions (personalization, task automation, behavior prediction)
  4. SEO Strategy (search visibility for apps and businesses)
  5. Content Marketing (articles, in-app content, social posts)
  6. Web3 Solutions (modular products on emerging web3 technology)
- **Process** (`src/content.js` `steps`): Learn the niche -> Find the gap -> Design for them -> Add AI.
- **Principles** (`src/content.js` `principles`): Quality, Experience, Innovation, Strategy, Personalization, Scalability.
- **Pricing / SLAs**: No public pricing tiers, hourly rates, or delivery timelines are stated on the site (`supabase/blog/how-much-does-it-cost-to-build-a-mobile-app.md` explains cost drivers without fixed prices). Never invent pricing or client testimonials.
- **Social profiles** (`src/content.js` `socials`):
  - Facebook: https://www.facebook.com/digitallegendsagency/
  - LinkedIn: https://www.linkedin.com/in/team-voila-95307b379/
  - Instagram: https://www.instagram.com/dlegends.agency/
- **Open legal blockers** (`src/content.js` `legal`, `src/legal/Legal.jsx`): `entity`, `email`, `address`, and `governingLaw` are `null`, rendering `[TODO: ...]` placeholders on `/privacy-policy` and `/terms-and-conditions`.

## Technical Architecture & SEO Surface
- **Stack**: Vite 8 + React 19 SPA (`index.html`, `src/main.jsx` using `createRoot`), Tailwind CSS v4, Supabase JS client, Cloudflare Pages Functions (`functions/`).
- **Middleware & routing** (`functions/_middleware.js`, `functions/_seo.js`, `public/_routes.json`):
  - Canonical host enforced (`www.` 301s to apex; trailing slashes stripped with 301; `/?s=...` 301s to `/`).
  - Old WordPress URLs 301 (`/services`, `/about-us`, `/contact`, `/contact-us`, `/sitemap`, `/sitemap_index.xml`, `/wp-sitemap.xml`, `/seo-for-apps-how-to-rank-higher-and-get-more-downloads-in-2025`, `/ai-powered-digital-services*`) or return 410 (`/wp-*`, `/cgi-bin`, `/xmlrpc.php`, `/author`, `/category`, `/tag`, `/comments`, `*/feed`).
  - Unknown routes return HTTP 404 with `<meta name="robots" content="noindex">`.
  - `/admin` returns `<meta name="robots" content="noindex">`.
  - `functions/sitemap.xml.js`: Dynamically queries Supabase `blog_posts` and `resources` (`status=eq.published`). Live count on 2026-12-31: 19 URLs (`/`, `/blog`, 6 blog posts, `/resources`, 8 resource pages, `/privacy-policy`, `/terms-and-conditions`).
  - `functions/robots.txt.js`: `Allow: /`, `Disallow: /admin`, `Sitemap: https://digitallegendsagency.com/sitemap.xml`.
- **Server HTML gap (observed 2026-12-31)**: Before tonight's changes, every live URL served `<div id="root"></div>` with 0 body words (`server_body_words: 0`). `/blog/*` and `/resources/*` injected `<head>` meta + JSON-LD (`Article` / `SoftwareSourceCode`), while `/` had no JSON-LD and `/resources/*` omitted `og:image`.

## Competitors (checked 2026-12-31 via `search.sh` + sitemap probes)
- **InData Labs** (`https://indatalabs.com`): AI software & mobile app development agency; 99 pages (`page-sitemap.xml`) including dedicated `/services/ai-software-development`, `/services/ai-consulting`, `/services/predictive-analytics` + 522 blog posts (`post-sitemap.xml`).
- **MobiLoud** (`https://www.mobiloud.com`): Mobile app conversion/agency content targeting "best mobile app development companies" listicles (`sitemap` returned 403 to curl).
- **USM Systems** (`https://usmsystems.com`): AI mobile app development service pages.
- **Techreviewer / Amasty**: Directory/roundup competitors ranking for "niche mobile app development companies" and "top mobile app development agencies".
