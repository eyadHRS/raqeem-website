# raqeem-website

Static Arabic website for رقيم | Raqeem.

**Official primary domain:** `https://raqeem-website.pages.dev`

All canonical URLs, Open Graph metadata, structured data, `sitemap.xml`, and `robots.txt` use this origin. Do not change the primary domain without an explicit migration plan.

## Production architecture

- **Hosting:** Cloudflare Pages (Git integration).
- **Production trigger:** `git add .` → `git commit` → `git push` to the Pages-connected branch (`main`). Cloudflare Pages automatically builds and deploys from GitHub.
- **Build command:** `node tools/build.mjs`
- **Build output directory:** `dist`
- **Root directory:** repository root (blank/default)
- **Node version:** 20+ recommended.

> **Important:** The Cloudflare Dashboard output directory must be set to `dist` before the next production push. This repository does not modify dashboard settings.

### Prohibited deployment methods

- **Do NOT run `wrangler deploy`.**
- **Do NOT migrate this site to Cloudflare Workers.**
- **Do NOT create a new Cloudflare project or change the production domain.**
- There is no Wrangler/Workers configuration in this repository; deployment is handled exclusively by Cloudflare Pages Git integration.

## Source vs production output

Source files live at the repository root:

- `index.html`, `privacy/index.html`
- `_headers`, `_redirects`
- `assets/` (CSS, JS, fonts, images, optimized variants, OG images, fallback artwork)

Running `node tools/build.mjs` creates a clean, self-contained production site in `dist/`:

```text
dist/
├── index.html
├── privacy/index.html
├── work/<category>/index.html
├── services/<slug>/index.html
├── 404.html
├── sitemap.xml
├── robots.txt
├── site.webmanifest
├── _headers
├── _redirects
└── assets/   (all production CSS, JS, fonts, images, OG images and original artwork fallbacks)
```

- The build **never modifies or deletes source files** at the repository root.
- `dist/` is generated and ignored by Git (`.gitignore`).
- Development-only files (`tools/`, `tests/`, `README.md`, `package.json`, `package-lock.json`, Git metadata, configuration files) are never copied into `dist/`.
- Build output is deterministic; repeated builds produce identical output.
- `assets/js/analytics-config.js` is generated into `dist/assets/js/analytics-config.js` from the `GA_MEASUREMENT_ID` environment variable.

## Local development and checks

```bash
npm install
npm run build
npm test
```

`npm test` runs the build first, then static HTTP response checks against the actual `dist/` output (metadata, Open Graph images, structured data, sitemap, robots, internal links, 404, security headers, path-specific cache headers, redirects, analytics modes, CSP compatibility, development-file exclusion, build determinism) and headless-browser checks (layout overflow on mobile/desktop, home overlay, menu, legacy hash routes, hashchange navigation, lazy below-fold initialization).

To run the production smoke test against a deployed or preview origin:

```bash
npm run smoke -- https://raqeem-website.pages.dev
```

`tools/smoke.mjs` checks raw metadata, canonical host consistency, sitemap/robots, security/cache headers, redirects, 404 status, and Open Graph image availability. It does not deploy anything.

To regenerate social preview images, optimized logos and app icons (after changing brand artwork):

```bash
npm run generate:assets
```

Fonts are subsetted to the Arabic/Latin characters used by the site (pixel-identical rendering, smaller WOFF2 files). After adding new copy with new characters, refresh them from the original font files or re-run:

```bash
npm run generate:fonts
```

## Required Cloudflare Dashboard configuration

These settings are **manual dashboard settings** and are not changed by repository files:

1. Workers & Pages → select the existing `raqeem-website` **Pages** project.
2. **Production branch:** `main`
3. **Framework preset:** None
4. **Build command:** `node tools/build.mjs`
5. **Build output directory:** `dist`
6. **Root directory:** leave blank/default (repository root)
7. **Environment variables (optional):**
   - `SITE_URL` — leave unset or set to `https://raqeem-website.pages.dev`
   - `GA_MEASUREMENT_ID` — Google Analytics 4 measurement ID (`G-...`); unset disables analytics
   - `GOOGLE_SITE_VERIFICATION` — Google Search Console HTML meta-tag token
8. Save settings before the next `git push`.

Preview deployments from branches will use the same build command/output directory and run `tools/smoke.mjs`-compatible checks against the preview origin.

## Google Search Console (manual steps)

1. Deploy the site through Cloudflare Pages Git integration first.
2. Verify ownership using either:
   - HTML meta tag: set `GOOGLE_SITE_VERIFICATION` in Cloudflare Pages environment variables and redeploy; or
   - HTML file: add the verification file (`google<token>.html`) to this repository root; the build copies it into `dist/`.
3. Submit `https://raqeem-website.pages.dev/sitemap.xml` in Search Console.
4. Use URL Inspection → Request Indexing. Indexing is not guaranteed or instant.

## Analytics

`assets/js/analytics.js` loads GA4 only when `GA_MEASUREMENT_ID` is configured at build time. It tracks one event per meaningful click: `whatsapp_click`, `email_click`, `work_open`, `work_project_open`, `work_category_view`, `service_view`, `cta_click`. No measurement ID is committed. The privacy policy describes conditional Analytics use; confirm whether a cookie/consent banner is required for your jurisdiction before enabling it. `analytics-config.js` is served with `must-revalidate` caching.

## Security and caching notes

- `_headers` adds CSP, HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy and path-specific caching.
- HTML, CSS, JS and `analytics-config.js` revalidate (`max-age=0, must-revalidate`).
- Hashed `/assets/opt/<hash>/` images are immutable for one year; non-fingerprinted logos/hero variants, fonts, icons, images and OG images use 1-day caching.
- `_redirects` serves 301s for legacy `/index.html`, `/privacy`, `/work` and `/services` paths.
- There are no contact forms on the site (contact is via WhatsApp/email), so form validation/Turnstile are not currently applicable.

## GitHub Pages cleanup

The obsolete GitHub Pages workflow and `CNAME` file have been removed from this repository. If GitHub Pages is still enabled in GitHub repository settings or `raqeem.work.gd` still has DNS records, disable GitHub Pages and remove/redirect the custom domain outside this repository.
