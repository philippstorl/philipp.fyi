---
paths:
    - "src/components/layout/{Header,NavLink,Main}.astro"
    - "src/utils/nav-active.ts"
    - "src/data/navigation.ts"
    - "src/styles/global.css"
    - "e2e/{navigation,404}.spec.ts"
---

# Header and navigation

## Floating bar (#726)

- `#site-header` is `sticky` with no background; its inner row is the frosted bar, `bg-background/90`. Keep `/90`: at `/80` the muted links fall below AA over dark content. It's opaque without `backdrop-filter` and under reduced transparency. The contrast scan can't measure this, so recheck by hand after a token change.
- The header is `pointer-events-none` and the bar and `#mobile-nav` are `pointer-events-auto`, so clicks in the gutter reach the page.
- The row is tight at 320px (logo) and 768px (nav). Linux renders text wider than macOS, so leave some slack. `e2e/navigation.spec.ts` checks both, including a sixth nav link; run it after growing any header control.
- Neighboring nav links need at least 5px between them, or the next link's fill covers the focus ring.
- With a large browser font on a phone, the theme toggle moves into the mobile nav (#748). Keep the CSS classes and the script's `matchMedia` string in sync. It's moved, not duplicated, because scripts and tests select `[data-theme-value]` globally.

## Active link

- `src/utils/nav-active.ts` is the only place that decides it, for both the server render and `Header.astro`'s `updateActiveNav()`. It returns `aria-current="page"` for an exact match and `"true"` inside a section (#341). Styling hangs on `aria-current`, so there are no class lists to sync.
- The header persists across soft navigations, so `updateActiveNav()` reruns on `astro:page-load`. It reads `data-nav-pathname` from `<Main>`, not the URL, because the 404 page keeps the requested URL (#548). Special cases go in `getNavPathname()`.
- To test the server render, read the raw HTML with `page.request.get()`; after `page.goto()` the script has already corrected it.
- `NavLink.astro` renders both variants. Keep the current-page fill on mobile too: a text color change alone was too subtle.

## Mobile nav

- It's a disclosure. Escape, a click outside, a link click, Android's Back (`CloseWatcher`, #547), a page swap and widening past `md` all go through `closeMenu()`. Escape and Back return focus to the toggle; a click outside doesn't.
- `isMenuOpen()` checks computed `display`, because `md:hidden` can hide an open menu.
- While open, `#main-content`, `#site-footer` and `#skip-link` are `inert` (#231, #337). They're replaced on each swap, so look them up inside `openMenu()`/`closeMenu()`. Keep those ids.
- `#mobile-nav` overlays the page and scrolls itself. `#mobile-nav-backdrop` is a sibling of the header, not a child, or it would dim the header too.
- The scroll lock in `global.css` is limited to below `md`, or resizing with the menu open would lock the page for good.
- The header's controls carry a negative `scroll-margin-top`, so focusing them doesn't scroll the page (#453).
- Without JavaScript, `noscript:` classes show the nav in flow and hide the toggles below `md` (#421). `noscript:` outranks `print:`, hence the extra `noscript:print:hidden`.

## Skip link

`BaseLayout.astro` renders it first in `<body>`, and `<Main>` is its target (`id="main-content"`, `tabindex="-1"`). It needs `z-[60]` to sit above the header.
