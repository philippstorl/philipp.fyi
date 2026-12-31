---
paths:
    - "src/utils/shared-classes.ts"
    - "src/**/*.{astro,tsx,css}"
    - "src/utils/{prose,category-colors}.ts"
    - "scripts/{check-color-copies,check-dist,dist-html}.mjs"
---

# Styling

## Tailwind v4

- Only `src/` is scanned for classes (#510). A class that comes from elsewhere, such as a rehype plugin in `astro.config.mjs`, needs an `@source` line in `global.css`.
- Prose and comments in `src/` count too. Ordinary words that compile to an unused utility (`static`, `table`, `filter`) are listed in `global.css`'s `@source not inline(...)`; take a word off that list before using it as a class (#703).
- Tailwind silently drops an unknown class. `npm run check:dist` fails on any class in built HTML with no CSS rule (#577), but can't see classes that a script adds or that only appear in another state. A class used only as a script hook needs an allowlist entry in `scripts/check-dist.mjs`.
- **Never put an `--animate-*` token in `@theme`.** Tailwind generates an ungated `.animate-*` utility from it, which defeats reduced motion (#118). See motion.md.
- Custom rules that target elements which may also get utilities go in `@layer base`. Unlayered CSS beats every utility, whatever its specificity (#467).
- Prefer a named palette color (`rose-700`) or size (`size-11`) over an arbitrary value.
- Buttons get `cursor: pointer` from a global rule, so don't add `cursor-pointer`.

## Color tokens

- `--color-border` is the subtle default. `--color-border-strong` (3:1) is for interactive controls with no fill of their own: form fields, outline pill buttons (#106). Don't merge them, and don't darken `--color-border`.
- An underline that is a link's only cue uses `decoration-current`, never `decoration-border` (#496).
- `--color-accent` is a deep plum, hue 324 (#276). It's the only accent token; don't build a ramp without a real consumer.
- Hex copies of tokens (`favicon.svg`, the `theme-color` metas, `og-image.ts`'s `colors`) are checked by `npm run check:color-copies`, which prints the expected value. A new hex copy elsewhere needs a `MARKUP_COPIES` entry in that script. If `favicon.svg` changed, also run `npm run generate:favicons`.
- Category badges go through `CategoryBadge.astro` and `src/utils/category-colors.ts`. Keep `CATEGORY_HEX_COLORS` (for OG images, light only) in sync by hand. Check a new color at badge size on `bg-card`, not only on `bg-background`: warm dark hues blur together and contrast is lower there (#62).
- `InterlinkCard.astro`'s label is darker than the accent in light mode but plain accent in dark mode on purpose: darkening it there fails AA.

## Look

- Flat, border-only design: no `shadow-*`, and no `ring-*` as decoration.
- A clickable card next to static tiles needs a different resting state, not only a hover. `InterlinkCard.astro` uses an accent tint that deepens on hover.
- `font-display` headings are `font-bold`, also in prose (`PROSE_CONTENT_CLASSES`). The contact form's success message and the decorative 404 numeral are not headings and stay lighter.
- Quiet CTA and back links (`HomeSection.astro`, "All work") are `text-accent` at rest. Card titles and the logo turn accent only on hover.

## Focus and forced colors

- The global `:focus-visible` ring is a 2px accent outline. A control that suppresses it must bring its own visible indicator, and should use `outline-hidden`, not `outline-none`, which vanishes in forced colors. Don't set a `border-radius` in the global rule (#450).
- A control whose only edge is a fill or a `ring-*` needs `forced-colors:border` (#451).
- Text on a `Highlight` fill is unreadable in Chromium's forced colors, because a `Canvas` backplate sits behind it. Use a `Highlight` border for text controls; the fill is fine for icon-only ones (#744).

## Sizes

- Touch targets are 44×44px: `size-11`, `h-11 w-11`, or `min-h-11` on padded pills (#119, #497).
- Form fields stay `text-base`. Below 16px iOS zooms on focus (#151).
- Breakpoints and media queries written by hand use `rem`, not `px`, so they follow a larger browser font like Tailwind's do (#549).
- The page `<h1>`s (`PAGE_H1_CLASSES`) step down below `min-[23.4375rem]:` so "Recommendations" stays on one line at 320px (#513, #674).

## Template whitespace

- `compressHTML: true` in `astro.config.mjs` and `astroCompressHTML: "html"` in `.prettierrc.json` belong together (#297). A line break beside a tag renders as a space.
- Write `>label</ExternalLink>` with no space around the label, or a gap shows before the following punctuation.
