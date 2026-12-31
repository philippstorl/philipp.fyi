---
paths:
    - "src/pages/**/*.astro"
    - "src/components/{home,about,ui,work}/*.astro"
    - "src/components/layout/{Footer,Main}.astro"
    - "src/data/{about,hero,stack,recommendations,social}.ts"
    - "src/utils/{a11y,prose,shared-classes,work-grid,url,slug}.ts"
---

# Pages and shared components

## Reuse these

- `HomeSection.astro`: the shell of a homepage section, with heading, CTA link and content (slot). It derives the heading's id from `id`.
- `PageHeader.astro`: eyebrow, `<h1>` and intro (slot) of a dedicated page.
- `InterlinkRow.astro`: the three cards linking About, Work, Principles and Recommendations to each other. A fifth page means a new entry on all four, and a wider grid. `/contact/` and `/privacy/` are left out on purpose.
- `WorkGrid.astro`: the case-study grid, on the homepage and `/work/`.
- `InitialsAvatar.astro`: the no-photo avatar. `CategoryBadge.astro`: the category pill.
- `TagList.astro`: tag pills in two sizes. `BackLink.astro`: the `←` link at the top and bottom of an article. `PAGE_H1_CLASSES` and `OUTLINE_BUTTON_CLASSES` (`src/utils/shared-classes.ts`): the page `<h1>` and the outline pill button.
- `ExternalLink.astro`: every text link that opens a new tab. It sets `target` and `rel` and adds the "(opens in a new tab)" text. Icon-only links append `NEW_TAB_SUFFIX` to their `aria-label`.
- `PROSE_CONTENT_CLASSES` (`src/utils/prose.ts`): long-form article wrapper. `/recommendations/` uses only `PROSE_BLOCKQUOTE_CLASSES` on purpose. Its hover underline must stay `prose-a:hover:`; reversed, hovering the article strips every underline (#339).
- `toAbsoluteUrl()`, `stripContentExtension()` and `getPublishedEntries()`: absolute URLs, entry slugs, and published entries. Don't inline them.
- `LINKEDIN_URL` and `GITHUB_URL` (`src/data/social.ts`) are the only copies of the profile URLs.

## Structure

- `BaseLayout.astro` renders `Header` and `Footer`. A page only adds `<Main>` and its content.
- Card collections are real lists: `<ol>`/`<ul>` with `role="list"`, because Safari drops the semantics of unstyled lists (#281). Each `<li>` is `grid grid-cols-1`, or long text widens the page.
- Headings don't skip levels. `WorkCard.astro` takes `headingLevel` (`h2` on `/work/`, `h3` on the homepage). Don't add an invisible heading to satisfy a checker (#176).
- Decorative icons get `aria-hidden="true" focusable="false"` when the name comes from elsewhere (#177). Text glyphs such as `←` go in an `aria-hidden` span (#500).
- `InterlinkCard.astro` sets `aria-label` to `eyebrow: label`; update it if the card's text structure changes (#301).
- Hand-copied icons (theme toggle, menu) are Lucide's. List a new one in `LICENSE` and `THIRD_PARTY_NOTICES` (#487).
- `.astro` files can't export values, only types. Shared constants go in a `.ts` module.

## Homepage and pages

- Homepage order: Work, About, Principles, Recommendations, Contact. `navigation.ts` follows it.
- About and Work show everything on the homepage. Principles and Recommendations show six; recommendations pick `featured: true`.
- Adding a recommendation means updating the count in `e2e/recommendations.spec.ts`. Entries stay in a typed data file; a collection is for content with a Markdown body.
- `stack.ts` is this site's own stack, names only (#178). `about.ts` facts are about Philipp.
- The portrait is third-party, listed in `LICENSE`, and must be pre-cropped with no metadata (#757).
- `/work/`'s meta description and its intro are two different sentences on purpose (#256).
- The hero fades in from `opacity: 0`, which delays the measured LCP. That's by design; don't eager-load homepage covers for it (#395).
