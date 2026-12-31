---
paths:
    - "src/components/ui/ThemeToggle.astro"
    - "src/layouts/BaseLayout.astro"
    - "src/styles/global.css"
    - "e2e/{theme-sync,print,dark-mode-no-js}.spec.ts"
---

# Dark mode and print

## Theme

- Dark mode is a `.dark` class on `<html>`, set before first paint by an inline script in `BaseLayout.astro`. No theming library.
- Write dark rules through the `dark:` variant (`@variant dark` in CSS), never a bare `.dark` selector. The variant also covers no-JS visitors with a dark OS (#531) and keeps print light (#528).
- `color-scheme` is set in CSS, with no meta tag, so scrollbars follow the toggle. The lightbox dialog is black in both themes and keeps `scheme-dark`.
- Only `light` and `dark` are stored in `localStorage`. Anything else, or nothing, means System (#448). Every access is in a try/catch, because blocked storage throws (#398).

## `ThemeToggle.astro`

- It has two scripts that can't share code. The `is:inline` one sets `aria-pressed` before paint and needs its hash in `astro.config.mjs`; `npm run check:csp` prints the expected hash when it's stale. A Prettier change can alter its bytes too. The module one handles clicks, OS changes and other tabs (#503).
- Pressed styling is static `aria-pressed:` classes, so the scripts only set the attribute. Keep the accent border on the pressed segment only (#495).
- `data-theme-ready` enables the color fade after setup. The script reads each button's computed `background-color` first, and that read is needed: Firefox fades on load without it (#672).
- The accessible name comes from `title` alone. Adding `aria-label` makes screen readers say it twice (#336).
- The `theme-color` metas follow the toggle through their `media` attribute (#507). That logic exists in both `BaseLayout.astro` and `ThemeToggle.astro`; change both.

## Print

- Print always uses the light theme. Links with an `http` href print their URL through `::after`, so an external link can't use `after:*` utilities.
- Hide a screen-only control with `print:hidden` in its markup. A `display: none` in the `@layer base` print block loses to its utilities.
- The header is static in print (#745), headings don't end a page, figures don't split (#533), and closed `<details>` print open.
