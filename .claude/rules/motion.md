---
paths:
    - "src/styles/global.css"
    - "src/layouts/BaseLayout.astro"
    - "src/components/layout/{ScrollReveal,Header}.astro"
    - "src/components/work/{ImageLightbox,WorkCard,WorkGrid}.astro"
    - "src/components/home/*.astro"
    - "src/components/about/*.astro"
    - "src/components/ui/{ContactForm.tsx,ResponsiveFigure.astro}"
    - "e2e/{reduced-motion,reveal}.spec.ts"
---

# Motion, scrolling and view transitions

## Reduced motion

- Define an animation as `@keyframes` plus a `.animate-foo` class with a literal duration, both inside `global.css`'s `@media (prefers-reduced-motion: no-preference)` block and `@layer base`. Never as an `@theme` token (#118).
- CSS can't gate a JS scroll. Every `scrollTo`/`scrollIntoView` checks `matchMedia('(prefers-reduced-motion: reduce)')` when it runs and passes `behavior: 'instant'` (#115). Today's call sites: `ImageLightbox.astro`'s `goTo()`, `ContactForm.tsx`'s `focusIntoView()`, and `Header.astro`'s late-italic re-scroll.
- Hover movement uses `motion-safe:`. Color fades aren't gated.
- `e2e/reduced-motion.spec.ts` covers the homepage and those call sites. A new scroll, hover transform or animated page needs its own case.

## Scroll reveal (`data-reveal`, #724)

- Mark a block below the fold with `data-reveal`. The hero, page headers, header, footer, prose and contact form stay static on purpose.
- `ScrollReveal.astro` only hides blocks that start below the viewport, and hides nothing without JS, under reduced motion or for text-fragment links (#767). Focus and reaching the page bottom reveal what's left. Keep it that way: nothing on screen may wait for the script.
- Don't put `data-reveal` on an element with its own `transition-*` class or with `fixed` descendants. `check:dist` fails on both.
- The CSS transition is on `[data-reveal]:not(.reveal-pending)` and in `@media screen`. Dropping either plays a fade-out or prints half-faded blocks.

## Scroll padding

- `scroll-padding-top` on `html` (`--header-scroll-padding`, 6rem) clears the sticky header (#333). It adds to `scroll-margin`, so don't use `scroll-mt-*` on anchor targets. Recheck it if the header grows.
- Firefox and WebKit don't scroll a partly visible element on `focus()`. Use `focus({ preventScroll: true })` followed by `scrollIntoView()`.

## View transitions (`<ClientRouter />`)

- A module script runs once per session. A component that isn't `transition:persist`ed must set itself up in `document.addEventListener('astro:page-load', setup)`, or it dies on the second soft navigation. A hard reload or `page.goto()` never shows this bug; test it by clicking through.
- A persisted element (`#site-header`, `#mobile-nav-backdrop`) keeps its old server-rendered state. Update that state on `astro:page-load`.
- Look up elements outside the persisted header fresh each time, because a swap replaces them.
- `CareerTimeline.astro` keeps opened `<details>` per history entry, so Back restores both them and the scroll position (#746).
- Client-side navigation keeps the first page's CSP; see csp-headers.md.
