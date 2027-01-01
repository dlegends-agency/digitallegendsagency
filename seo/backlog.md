# Digital Legends Agency — SEO Backlog

Ordered by expected qualified project inquiries (`#contact` leads) per hour of engineering/content work.

1. **[SHIPPED 2026-12-31] Add server-rendered semantic HTML into `#root` on core, blog, and resource routes**
   - Query: all site queries + AI answer visibility
   - Pages: `/`, `/blog`, `/resources`, `/blog/*`, `/resources/*`, `/privacy-policy`, `/terms-and-conditions`
   - Change: Populate `#root` in `functions/_seo.js` / `functions/_middleware.js` / `functions/blog/[slug].js` / `functions/resources/[slug].js` so non-JS crawlers and AI engines receive full headings, body copy, and internal links while React `createRoot` mounts seamlessly.

2. **[SHIPPED 2026-12-31] Homepage & index BTB meta copy + `Organization`/`WebSite` JSON-LD + `/resources/*` `og:image` fallback**
   - Query: `custom AI mobile app development agency`
   - Pages: `index.html`, `functions/_seo.js`, `functions/_middleware.js`, `functions/resources/[slug].js`, `src/blog/BlogIndex.jsx`, `src/blog/ResourceIndex.jsx`
   - Change: Rewrite homepage/index titles and descriptions in Better Than Benson voice, add `ProfessionalService` + `WebSite` JSON-LD on `/`, clear homepage JSON-LD on subpages, and restore default `og:image` (`team.jpg`) on `/resources/*`.

3. **Build dedicated service landing pages (instead of redirecting `/services` to `/#services`)**
   - Query: `niche mobile app development company`, `AI app development services`
   - Pages: `/services/mobile-app-development`, `/services/ai-solutions`, `/services/seo-strategy` (and update `MOVED` in `functions/_middleware.js` + `sitemap.xml.js`)
   - Change: Create dedicated service pages with BTB copy, process breakdown, and project CTA.

4. **Fix thin & non-English Supabase metadata on `/resources/*` and over-long `<title>` tags on `/blog/*`**
   - Query: `open source manychat alternative`, `open source semrush ahrefs alternative`, `open jarvis personal ai agent`
   - Pages: Supabase `resources` rows (`open-reply`, `openjarvis`, `open-seo`, `mirofish` Chinese text in summary, thin 60-89 word bodies) and `functions/blog/[slug].js` (24-char ` | Digital Legends Agency` suffix makes all 6 blog titles 77-86 chars).
   - Change: Shorten blog `<title>` suffix or titles to <=60 chars; expand resource `summary` (120-155 chars English) and `body` (>300 words with setup/use-case details) in Supabase/admin.

5. **Fill legal `[TODO]` placeholders on `/privacy-policy` and `/terms-and-conditions`**
   - Query: `digital legends agency privacy policy` (trust & legal launch gate)
   - Pages: `src/content.js` (`legal.entity`, `legal.email`, `legal.address`, `legal.governingLaw`)
   - Owner: Vincent (confirm values) -> Cy/code update.

6. **Add descriptive `alt` text on the 6 service card images in `src/App.jsx`**
   - Query: image search & WCAG polish
   - Page: `src/App.jsx` (`serviceImgs` currently render `alt=""`).

7. **Build a free interactive App MVP Cost & Scope Estimator tool**
   - Query: `app MVP cost estimator tool`, `how much does it cost to build a mobile app`
   - Page: `/tools/app-cost-estimator` (linking cleanly from `/blog/how-much-does-it-cost-to-build-a-mobile-app` and `#contact`).

8. **Write bottom-of-funnel comparison / niche vertical pages + directory/outreach drafts**
   - Query: `custom app agency vs no-code`, `build niche mobile app vs web app`
   - Files: `seo/directories.md`, `seo/outreach/`, new articles in `supabase/blog/`.
