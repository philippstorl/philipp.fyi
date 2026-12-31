---
name: add-content
description: Add a new case study, principle, or blog post to philipp.fyi's content collections (src/content/work, src/content/principles, src/content/blog). Covers the exact frontmatter schema for each collection and — the part that's easy to get wrong — exactly which e2e test assertions in e2e/*.spec.ts need to change for each kind of addition, and which don't. Use whenever the user asks to add, create, or write a new case study, work entry, portfolio piece, principle, or blog post.
---

# Adding content

This site has three content collections, each with different ordering rules and different coupling to the e2e tests. The schema itself is defined in `src/content.config.ts` — read it if anything below seems out of date. The risk with this task isn't writing the content, it's forgetting one of the files that has to change alongside it.

## Case study (`src/content/work/`)

1. Create `src/content/work/<slug>.mdx` — the filename **is** the URL slug (`/work/<slug>/`), so pick it deliberately; it can't be changed later without breaking links.
2. Frontmatter:
    - `title`, `description` — `description` is the card teaser, the page intro and every meta description in one. Keep it at or under ~155 characters.
    - `year` — a 4-digit year (`"2024"`) or an en-dash year range for multi-year work (`"2022–2024"`, using an actual en dash `–`, not a hyphen `-`) — validated by a zod regex, anything else fails the build.
    - `tags: [...]` — at least one tag; an empty array fails the build.
    - `category` — must be exactly `"Engineering"`, `"Leadership"`, or `"Design"` (zod enum, anything else fails the build).
    - `company` and `role` — required. `company` is where the work happened, `role` Philipp's title(s) at the time ("Senior Web Developer to Principal Web Developer" for a range). Tests take the company from `career.ts`.
    - `order` — one higher than the current maximum. The lowest gets the wide card; duplicates throw. The grid needs no edit for a new entry.
    - `draft` — defaults to `false`.
    - `coverImage` — optional, e.g. `"./screenshot.png"`. Only set it if you actually have a screenshot in the same folder; it's the teaser shown on the homepage work card. Omitting it is fine — the card falls back to a text-only layout.
    - Link the slug from exactly one role in `src/data/career.ts` (`caseStudies`), under the entry with the same `company` and with `year` inside its span, or the build fails.
3. Body: read [`.claude/rules/images.md`](../../rules/images.md) first. Screenshots go through `<ResponsiveFigure>` with `src`, `alt`, `caption` and one sizing spread, such as `{...fullWidthFigureSizing()}`, or `{...responsiveGridFigureSizing(TWO_COLUMN_RESPONSIVE_TIERS)}` inside `grid-cols-1 sm:grid-cols-2`. Don't add a `width`. The lightbox comes automatically. Screenshots from archived sources get a `<slug>.sources.txt`.
4. Update tests — the homepage and `/work/` both render **every** work entry (no preview slice), so the case-study count is hardcoded in several e2e assertions. Start from `grep -nE 'all [0-9]+ (work cards|case studies)|toHaveCount\([0-9]+\)|H2' e2e/home.spec.ts e2e/work.spec.ts` and find each assertion below by its test title (line numbers drift whenever a test is added above them). The grep also matches unrelated counts (the 6-card principles/recommendations teasers, the mono-font preload's 1/0, the interlink's 1; leave those alone), and it misses a `toHaveCount(` call Prettier wraps across lines, so skim both files too. Then:
    - `e2e/work.spec.ts` — add `{ slug, title, year, role }` to the `caseStudies` array so the new page gets its own render assertion (`company` is added from `career.ts`, so link the slug there first or the spec throws on load).
    - Bump every current-total count to the new total. As of this writing (4 case studies) those are, in `e2e/home.spec.ts`, `shows all 4 work cards` (title and `toHaveCount`) and `card grids are exposed as ordered lists` (`#work ol > li > article`), and in `e2e/work.spec.ts`, `shows heading and all 4 case studies` (title and `toHaveCount`) and `case study cards and interlinks are exposed as lists` (`main ol > li > article`).
    - `e2e/work.spec.ts`'s `has no skipped heading levels between the h1 and the card titles` expects one `'H2'` per case study after the `'H1'` (`['H1', 'H2', 'H2', 'H2', 'H2']`); add one.
    - The cover-image counts in `e2e/work.spec.ts`'s `homepage work card covers stay lazy, unlike /work/` (homepage) and `eagerly loads the featured and first non-featured cover images, lazily loads the rest` (`/work/`) count only cards with a `coverImage`, so bump them only if the new entry has one. The `/work/` test also asserts `loading`/`fetchpriority` per cover `nth()` index. `WorkGrid.astro` makes the covers of the first two _cards_ eager (`i < 2` by card position, not cover position), so recheck every index if the new entry sorts into the first two cards, especially one without a cover, which shifts later covers into lower indexes; otherwise add a lazy assertion for the new index.
    - A new entry with a lower `order` than `storyblok-migration` (`order: 1`) also changes which card is first: `e2e/work.spec.ts`'s `work cards link to correct case study URLs` and `lowest-order case study gets the full-row card on desktop` both hardcode `/work/storyblok-migration/`.
    - `scripts/contrast-pages.mjs` — add `{ reportedPath: '/work/<slug>/', gotoPath: '/work/<slug>/' }` to its `pages` array. That one list drives both `e2e/meta-description-length.spec.ts` (meta description length) and the contrast scan (`e2e/contrast.spec.ts`), so a single entry covers both. `npm run check:page-coverage` (run after a build, and in CI's `build` job) fails if you forget it.

## Principle (`src/content/principles/`)

1. Create `src/content/principles/NN-slug.md` — list existing files, take the highest two-digit prefix, increment it, zero-pad. Order comes **only** from this filename prefix; there is no `order` field in the schema. Renaming the file later reorders it.
2. Frontmatter: just `title` and `description`.
3. Update tests:
    - `e2e/principles.spec.ts` — bump the `toHaveCount(N)` assertion in `shows all principles`, and the literal number string in `last principle is numbered N`.
    - `e2e/home.spec.ts`'s `shows N principle cards` test does **NOT** need to change. `PrinciplesSection.astro` always shows exactly the first 6 principles sorted by filename (`.slice(0, 6)`), regardless of how many exist in total — only the `/principles/` page shows the full list. The homepage count only shifts if you insert a new principle with a prefix _lower_ than 06, which displaces one of the current top 6 (rare — new principles are normally appended at the end).

## Blog post (`src/content/blog/`)

1. Copy `src/content/blog/_template.mdx` to `src/content/blog/<slug>.mdx` and fill it in — it already has the right frontmatter shape, the image imports, a commented-out `<ResponsiveFigure>` example and a reminder note at the bottom. The underscore doesn't hide the template: the `glob()` loader still loads it as an entry, and only its `draft: true` keeps it off the site, so leave that as is.
2. Frontmatter: `title`, `description`, `date`, `tags: [...]` — at least one tag required, there's no default so it can't be omitted. `draft` defaults to `true` in the schema.
3. Images go through `<ResponsiveFigure>` with `{...fullWidthFigureSizing()}`, never Markdown image syntax, which ships the full-size file to every device (#535). Keep the post `.mdx`, since `.md` can't import components. Images are local files next to the post; the CSP blocks external ones.
4. **Never set `draft: false` on your own initiative.** Leave new posts as drafts unless the user asks you to publish this one.
5. A draft needs no test changes. To publish a post:
    - Add `{ reportedPath: '/blog/<slug>/', gotoPath: '/blog/<slug>/' }` to `scripts/contrast-pages.mjs`.
    - Delete the template's example code fence, or fix highlighting first: `.claude/rules/csp-headers.md`, "Code fences".
6. The **first** published post also needs:
    - `e2e/blog.spec.ts`: replace the empty-state test with one for the post list, invert the three hidden-state tests (noindex, autodiscovery, sitemap), and cover the post page. They fail on purpose.
    - A long-word `<h1>` test for the post page at 320 and 360px, like the one in `e2e/work.spec.ts` (#674).
    - A look at its OG image in `dist/og/blog/` and its JSON-LD in `dist/blog/<slug>/index.html`. Neither has rendered before.
    - A question to the user: link `/blog/` from the nav or footer? A sixth nav link only just fits at 768px, and `e2e/navigation.spec.ts` checks it. If a label longer than "Blog" fails, suggest the footer.

## After any of the above

Run `npm run check:trailing-slashes` if you added or touched any internal link, then the usual format/lint/typecheck/build/test pass (see the `preflight` skill, or CLAUDE.md's "Checks" section) before considering the change done.
