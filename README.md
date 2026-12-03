# Daniel Craig — Official Website

An editorial, motion-led flagship site for Daniel Craig. The layout and interaction model follow
artemiilebedev.com (big display type, ghost "back writing", lowercase `→` arrow links, the
`Title | Role | Year` work table with hover previews, the footer `PRESS ESC FOR EFFECTS` toggle), styled
as a 007 Savile Row / MI6 dossier.

**Stack:** static HTML/CSS/ES modules with **GSAP + ScrollTrigger** and **Lenis**, all hosted locally
(no CDN at runtime), self-hosted fonts, a zero-dependency Node dev server and a Vercel function for the
Fan Club. No build step needed to run it.

```
.
├── index.html                 # /          — clean landing page (hero, desk, selected work, section gateways)
├── 007.html                   # /007       — 007 Dossier (5 Bond films, mission cards, Royal Navy & CMG honours)
├── movies.html                # /movies    — Top 5 marquee + complete searchable/filterable filmography + spotlight
├── about.html                 # /about     — 4-chapter biography, stats, quick facts, awards & FAQ
├── archive.html               # /archive   — 250-photo vault (10 environment filters + lightbox) & 50-video vault
├── fan-club.html              # /fan-club  — live MI6 digital membership card generator + signup form
├── 404.html                   # /404       — shared chrome 404 page
├── src/
│   ├── layout.html            # shared HTML template (top bar, menu drawer, footer, modals, MI6 effects layer)
│   ├── pages/                 # per-route page content sources
│   └── partials/              # extracted section partials
├── assets/
│   ├── css/main.css           # design system (tokens, layout, motion, curtain transition, gateways, responsive)
│   ├── js/
│   │   ├── main.js            # Lenis, GSAP choreography, curtain page transitions, nav, drawer, clock, ESC handling
│   │   ├── films.js           # selected-work hover previews, Top-5 marquee, catalog, trailer modal
│   │   ├── archive.js         # photo vault (filters, lazy masonry, lightbox) + video vault
│   │   ├── fanclub.js         # live membership card, PNG export, validated signup
│   │   ├── effects.js         # MI6 effects mode (vignette, grain, crosshair, ripples, SVG distortion)
│   │   └── core.js            # modal manager, focus trap, helpers
│   ├── vendor/                # gsap, ScrollTrigger, lenis (pinned versions)
│   ├── fonts/                 # Inter Tight, Instrument Serif, JetBrains Mono (woff2)
│   ├── media/                 # posters/, bio/, vault/, portrait.jpg, reel.mp4 (generated)
│   └── img/                   # og.jpg, favicons
├── data/
│   ├── films.src.json         # hand-written filmography (what you edit)
│   ├── films.json             # generated: films.src + posters + verified trailer ids
│   ├── photos.json            # generated: deduplicated, classified photo vault
│   └── videos.json            # generated: verified, embeddable YouTube videos
├── scripts/
│   ├── build.mjs              # renders all 6 multi-page routes + 404 + JSON-LD + sitemap.xml + robots.txt + llms.txt
│   ├── fetch-media.mjs        # ingestion + verification (Commons, Wikipedia, TMDB, YouTube)
│   ├── fetch-bio.mjs          # biography place photos + portrait picks
│   ├── localize-photos.mjs    # downloads & self-hosts Commons vault thumbnails in assets/media/vault/
│   ├── build-assets.py        # portrait crops, ffmpeg poster reel, OG image, favicons
│   ├── qa.mjs                 # static multi-page QA audit (add --remote to check every remote URL)
│   └── browser-qa.mjs         # headless Chrome QA across all 6 routes on desktop, iPad and mobile
├── lib/join-handler.mjs       # Fan Club delivery: local | resend | formspree | webhook | smtp
├── api/join.js                # Vercel serverless function → lib/join-handler.mjs
└── server.mjs                 # local preview server (clean URLs + static files + /api/join)
```

## Run locally

```bash
cp .env.example .env      # JOIN_PROVIDER=local writes signups to .data/submissions.ndjson
npm run dev               # http://localhost:5173
```

## Refresh media

```bash
npm run media             # posters + 50 videos + photo vault (needs network)
python3 scripts/build-assets.py   # portraits, reel.mp4, OG image, icons
npm run seo               # regenerate JSON-LD / sitemap / robots / llms.txt
npm run qa -- --remote    # verify every asset and embed
```

- **Photos** are crawled from Wikimedia Commons (`Category:Daniel Craig` recursively, plus a full-text
  search of the File namespace and capped Craig-era context categories such as Skyfall/No Time to Die
  locations, the Aston Martin DB5 and the Omega Seamaster). Every file is deduplicated by URL and SHA-1,
  must be at least 500 px, and is capped at 6 images per event so backdrops don't repeat. Files that
  show a different person with the same name (for example a busker called Daniel Craig) are filtered
  out. Posters and verified YouTube stills fill `Film Stills & Posters`. Add `TMDB_API_KEY` to bring in
  TMDB backdrops and profile images.
- **Videos:** every ID is checked against YouTube oEmbed, which confirms the video exists and allows
  embedding. Add `YOUTUBE_API_KEY` to search through the Data API rather than the public results page.

## Fan Club delivery

Pick a provider with `JOIN_PROVIDER` in `.env` (or in Vercel env vars):

| Provider | Variables |
|---|---|
| `resend` | `RESEND_API_KEY`, `FANCLUB_NOTIFY_TO`, `FANCLUB_FROM`, optional `SEND_MEMBER_CONFIRMATION=true` |
| `formspree` | `FORMSPREE_ENDPOINT` |
| `webhook` | `WEBHOOK_URL`, optional `WEBHOOK_SECRET` (works with Zapier, Make, n8n, Apps Script) |
| `smtp` (Hostinger Email) | `SMTP_HOST=smtp.hostinger.com`, `SMTP_PORT=465`, `SMTP_USER`, `SMTP_PASS`, `FANCLUB_NOTIFY_TO` |

Every submission sends: full name, email, **phone**, country, favourite film, agent ID, join date, card
theme and the optional profile photo (attached for Resend and SMTP). The server checks every field
again and rejects bots with a honeypot field and per-IP rate limiting.

## Deploy (when ready)

Import the repo into Vercel. No framework or build command is needed. Set the env vars, then
update `SITE_URL` and run `npm run seo` so the canonical URL, OG tags and sitemap use your domain.
Set the official fan Instagram handle in the footer (`data-social="instagram-fan"`).
