# philipp.fyi

[![Netlify Status](https://api.netlify.com/api/v1/badges/298b597c-afe1-458b-9c18-b261be8eef05/deploy-status)](https://app.netlify.com/projects/philipp-storl/deploys)
[![CI](https://github.com/philippstorl/philipp.fyi/actions/workflows/ci.yml/badge.svg)](https://github.com/philippstorl/philipp.fyi/actions/workflows/ci.yml)

Personal portfolio site for Philipp Storl, built with Astro 7, Tailwind CSS 4 and a little React, and deployed on Netlify.

## Setup

You need **Node.js 26** (`nvm use` picks it up from `.nvmrc`). `npm install` fails on any other version, and also when a package wants to run an install script that `package.json`'s `allowScripts` doesn't list.

```bash
npm install
npx playwright install chromium   # once, for the tests
npx netlify link                  # once, to connect your Netlify site
npm run dev                       # http://localhost:8888
```

`npm run dev` runs Astro behind Netlify's local runtime, with redirects, headers and functions. It also loads the site's real environment variables from Netlify. `npm run dev:astro` starts plain Astro on `http://localhost:4321`.

## Scripts

Develop:

- `npm run dev`, `npm run dev:astro`: dev server with or without Netlify
- `npm run build`: type-check, then build to `dist/`. `build:app` skips the type-check.
- `npm run preview`: serve the build locally
- `npm run format`: format everything with Prettier
- `npm run generate:favicons`: rebuild `favicon.ico` and `apple-touch-icon.png` from `favicon.svg` (macOS only)

Test:

- `npm test`: Playwright end-to-end tests. `npm run test:ui` opens the interactive mode.
- `npm run test:functions`: unit tests for the Netlify Functions, no browser
- `npm run test:hooks`: unit tests for the Claude Code hook scripts
- `npm run test:contrast`, then `npm run check:contrast`: color-contrast report

Check the source:

- `npm run lint`, `npm run format:check`, `npm run typecheck`
- `npm run check:trailing-slashes`: internal links end in `/`
- `npm run check:color-copies`: hex copies match the color tokens in `global.css`
- `npm run check:favicons`: generated favicons are current. Includes `check:image-metadata`, which rejects EXIF, XMP and IPTC data.
- `npm run check:audit`: no high-severity advisories in any dependency
- `npm run check:learnings`: the Claude Code setup works. Includes `check:agent-docs` (size and scope of the agent docs), `check:hooks` and `test:hooks`.

Check a build (run `npm run build` first):

- `npm run check:font-preloads`: preloaded fonts match the ones the CSS uses
- `npm run check:inline-module-scripts`: no inlined module scripts
- `npm run check:page-coverage`: every page is in the test page list and the sitemap is right. Includes `check:dist`, which finds dead URLs, unknown CSS classes, em dashes and broken OG cards.
- `npm run check:csp`: nothing in the build is blocked by the Content Security Policy

## CI

`.github/workflows/ci.yml` runs on every pull request and every push to `main`. These jobs have to pass:

- `repository-hygiene`: no ignored files tracked, safe checkouts, `check:learnings`
- `lint`, `format`, `typecheck`, `audit`
- `build`: source checks, the build, then the build checks
- `test`: `npm test`, with the Playwright report uploaded as an artifact
- `functions`: `npm run test:functions`

`contrast` only reports. It comments on the pull request when it finds a violation that `contrast-allowlist.json` doesn't list.

Dependabot opens weekly pull requests for npm packages and GitHub Actions.

## Deployment

Netlify builds and deploys every push to `main`, configured in `netlify.toml`. `https://philipp.fyi/build.txt` shows what's live.

Some things exist only in the Netlify dashboard:

- Three environment variables, never committed: `SLACK_WEBHOOK_URL`, `SLACK_DEPLOY_WEBHOOK_URL` and `DEPLOY_NOTIFICATION_WEBHOOK_SECRET`
- The deploy notification webhooks (below)
- Netlify Analytics and Real User Monitoring
- The email notification for contact form messages

`/privacy/` describes the last two, so switching one off or changing it means editing that page. Real User Monitoring also has an entry in the CSP in `netlify.toml`.

### CSP reports in Slack

Browsers report CSP violations to `netlify/functions/csp-report.ts`, which stores them in Netlify Blobs and posts them to Slack. A daily function deletes reports after 30 days and posts to the same channel if that fails.

To set up Slack, create an Incoming Webhook for the channel and save its URL as `SLACK_WEBHOOK_URL` in the Netlify dashboard. Without it, reports are only stored.

```bash
npx netlify blobs:list csp-reports
npx netlify blobs:get csp-reports <key>
```

### Deploy notifications in Slack

`netlify/functions/deploy-notification.ts` turns Netlify's deploy webhook into a Slack message.

1. Create a Slack Incoming Webhook and save its URL as `SLACK_DEPLOY_WEBHOOK_URL` in the Netlify dashboard.
2. Generate a secret (`openssl rand -hex 32`) and save it as `DEPLOY_NOTIFICATION_WEBHOOK_SECRET`.
3. Under Site settings → Notifications → Deploy notifications, add an Outgoing Webhook for "Deploy succeeded" and one for "Deploy failed". Point both at `https://philipp.fyi/.netlify/functions/deploy-notification` and enter the secret from step 2 in **both** JWS secret fields.

The function answers `401` to anything not signed with that secret, including when the secret isn't configured.

## Testing

The end-to-end tests in `e2e/` start the Astro dev server themselves and run on Desktop Chrome and a Pixel 5 viewport. Stop any other server on port 4321 first, because Playwright would reuse it.

```bash
npx playwright test e2e/work.spec.ts           # one file
npx playwright test e2e/home.spec.ts --debug   # step through
```

Specs are named after the page or feature they cover. A few cover every page: `a11y` (blocking axe scan), `meta-description-length` and `robots-txt`.

## Content editing

Content lives in `src/content/`, and most edits need no code.

### Case studies: `src/content/work/`

One `.mdx` file each; the filename is the URL.

```yaml
title: "Your title"
description: "One sentence, up to 155 characters." # card, page intro and meta description
category: "Engineering" # or "Design" or "Leadership"
company: "Staffbase" # where the work happened
role: "Principal Web Developer" # your role at the time
tags: ["Tag One", "Tag Two"] # at least 1
year: "2024–2025" # or a single year, "2024"
order: 1 # lowest comes first and gets the wide card
draft: false # true hides it
coverImage: "./your-screenshot.png" # optional, shown on the card
```

Screenshots use [`<ResponsiveFigure>`](src/components/ui/ResponsiveFigure.astro) with a sizing helper from [`content-image-sizing.ts`](src/utils/content-image-sizing.ts) and open in a lightbox:

```mdx
<ResponsiveFigure
    src={img}
    alt="..."
    caption="..."
    {...fullWidthFigureSizing()}
/>
```

A new case study also has to be:

- listed under one role in [`src/data/career.ts`](src/data/career.ts), with matching company and years
- added to [`scripts/contrast-pages.mjs`](scripts/contrast-pages.mjs)

### Principles: `src/content/principles/`

`.md` files named `01-title.md`, `02-title.md` and so on. The number sets the order.

```yaml
title: "Principle title"
description: "One or two sentences shown on the home page card."
```

### Blog posts: `src/content/blog/`

Copy `_template.mdx` to `your-post-slug.mdx`. Posts stay hidden until `draft: false`.

```yaml
title: "Post title"
description: "Short description."
date: 2026-01-15
draft: false
tags: ["tag"] # at least 1
```

Images use `<ResponsiveFigure>`, not Markdown image syntax, which would ship the full-size file. A published post also goes into `scripts/contrast-pages.mjs`.

While no post is published, `/blog/` is hidden from search engines and the sitemap. The first published post changes that automatically and fills the feed at `/rss.xml`.

### Other copy

Everything else, such as the hero, bio, career timeline and recommendations, is in `src/data/`.

## Key paths

```text
src/
  assets/          Portrait
  components/      By area: home, about, work, layout, seo, ui (shared)
  content/         Case studies, principles, blog posts
  content.config.ts  Frontmatter schemas
  data/            Site copy and structured data as TypeScript
  layouts/         BaseLayout.astro, the shell of every page
  pages/           Routes, including OG images, RSS and security.txt
  styles/          global.css: Tailwind setup, design tokens, dark mode
  utils/           Shared helpers
e2e/               Playwright tests
tests/functions/   Unit tests for the Netlify Functions
netlify/functions/ CSP reports and deploy notifications
public/            Favicons and robots.txt
scripts/           The check and generate scripts, and Claude Code hooks
netlify.toml       Build, headers, CSP, redirects
```

## Working with Claude Code

- [`CLAUDE.md`](CLAUDE.md) has the rules every task needs, and `.claude/rules/` the ones for specific files, loaded only when those files are touched.
- `.claude/skills/` holds workflows such as adding content or running all checks.
- [`LEARNINGS.md`](LEARNINGS.md) logs decisions and dead ends.

## Security

Report a vulnerability through GitHub's private vulnerability reporting, not a public issue. See [SECURITY.md](SECURITY.md).

## License

All rights reserved. This is a personal portfolio, not open source; see [LICENSE](LICENSE). Third-party material such as screenshots, photos, quotations, logos and a few Lucide icons stays under its owners' terms. Lucide's license is in [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).
