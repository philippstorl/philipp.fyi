---
paths:
    - "e2e/**"
    - "tests/**"
    - "playwright*.config.ts"
    - "contrast-allowlist.json"
    - "scripts/{contrast-pages,check-contrast,check-page-coverage}.mjs"
---

# Testing

- `npm test` runs Playwright against `astro dev` on port 4321, on Desktop Chrome and Pixel 5. Function tests are separate; see `netlify/functions/CLAUDE.md`.
- Update the matching spec when you change a route, copy or structure it asserts.

## Pages under test

`scripts/contrast-pages.mjs` is the page list for the axe, contrast, meta-description and skip-link tests and the warmup. Add every new page. `npm run check:page-coverage` compares it with `dist/` (#379).

## Dev-server traps

- **Playwright reuses whatever listens on 4321.** A leftover server whose Vite cache a later build overwrote fails unrelated tests, typically with hydration timeouts. Find it with `lsof -ti:4321` and stop that PID if it's yours. `pkill -f "astro dev"` can miss it, and clearing `node_modules/.vite` doesn't help.
- Keep `ASTRO_DEV_BACKGROUND: '1'` in `playwright.config.ts`. Without it, Astro detects an agent and runs the server detached. Set it for a manual `netlify dev` too.
- `e2e/global-setup.ts` visits every page first, because Vite reloads open pages when it discovers dependencies.

## Writing tests

- Repeated steps live in `e2e/helpers/`: opening the mobile nav, clicking a nav link, waiting for the contact form to hydrate.
- Test client-side navigation by clicking. `page.goto()` hides `transition:persist` and one-time-script bugs.
- For links near the bottom of the page, assert `href` instead of clicking. Astro's dev toolbar covers them on mobile.
- CSP, headers and the sitemap don't exist in dev. The `check:*` scripts cover them on a build.
- Text is wider on CI's Linux than on macOS, so give width checks a margin. Avoid pixel-exact geometry.
- `/contact/` has two forms; see contact-form.md.

## Accessibility scans

- `e2e/a11y.spec.ts` is blocking: no violations, no allowlist (#519). Keep the `best-practice` tag, which catches a page without `<Main>`. It sees pages as first loaded, so an overlay needs its own scan. It also misses a broken `<label htmlFor>` on the contact form, because axe accepts the `placeholder` as a label.
- The contrast scan only reports, for text contrast in both themes. axe has no rule for borders and icons (WCAG 1.4.11), so check those by hand.
- An allowlist entry matches axe's exact selector. Give the element an `id` first, so the selector stays stable.
- axe's `incomplete` results count as findings (#340). Keep `normalizeNoneColorChannels()`: axe can't parse the `none` channel in Tailwind's neutral colors. Call `AxeBuilder.options()` before `withRules()`.
