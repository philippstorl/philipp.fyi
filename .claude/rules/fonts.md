---
paths:
    - "src/styles/global.css"
    - "src/layouts/BaseLayout.astro"
    - "src/components/layout/Header.astro"
    - "src/utils/og-image.ts"
    - "scripts/check-font-preloads.mjs"
---

# Fonts

- `global.css` imports four files: Geist normal and italic (variable), JetBrains Mono 400 and 600. Italic is a separate import (`wght-italic.css`); without it the browser fakes the slant. Mono 600 is only for inline code in prose.
- **Geist normal is preloaded on every page.** JetBrains Mono only where a page passes `preloadMonoFont`, which it should do only if mono text is above the fold (#287).
- Import a preload URL with Vite's `?url` from the `-latin-` subset, so it matches the hashed `@font-face` URL. `npm run check:font-preloads` fails on a mismatch, a missing `crossorigin`, an italic or non-Latin preload, or a page without the Geist one.
- **Italic is never preloaded.** Instead, `Header.astro` waits up to 1s for it on a navigation to a URL with a hash, starts loading it on `pointerdown`/`focusin`, and scrolls to the fragment again if it arrives later (#546, #676). Otherwise reflowing blockquotes leave the target up to 360px off.
- OG images use the non-variable `@fontsource/geist`, because Satori can't read WOFF2. Don't consolidate the two packages. `latin-ext` is registered as its own family, since Satori keeps one font per name and weight (#534).
