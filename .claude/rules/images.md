---
paths:
    - "src/utils/{content-image-sizing,work-grid}.ts"
    - "src/components/ui/{ResponsiveImage,ResponsiveFigure}.astro"
    - "src/components/work/*.astro"
    - "src/content/{work,blog}/*.mdx"
    - "e2e/{lightbox,work}.spec.ts"
---

# Images

The measurements and rejected designs behind this file are in `git show 7352c33c:.claude/skills/add-content/SKILL.md`.

## Figures in case studies and posts

- Every content image is a `<ResponsiveFigure>` with `src`, `alt`, `caption` and one sizing spread from `src/utils/content-image-sizing.ts`. A missing caption or spread fails the build (#540). Case studies get the lightbox automatically; blog posts don't mount it.
- Pick the spread by layout:
    - Full column: `{...fullWidthFigureSizing()}`
    - Grid: `{...responsiveGridFigureSizing(TWO_COLUMN_RESPONSIVE_TIERS)}`, or `THREE_COLUMN_RESPONSIVE_TIERS`, or `REGIONAL_RESPONSIVE_TIERS`
    - Narrower than the column: `{...fixedWidthFigureSizing(430)}`
- Don't add a `width` prop; the spread sets it.
- Grids start at `grid-cols-1` and add columns at breakpoints (`sm:grid-cols-2`). **The Tailwind classes and the tier constant must describe the same grid.** Nothing checks this, so change them together (#274).
- Give a tall phone screenshot its own narrow figure, not a grid column beside a wide one (#516).
- `ResponsiveImage.astro` is the image without figure or caption. It takes the same sizing spread and fails the build without one. For a truly fixed pixel size, use Astro's `<Image>` with `densities`, like the portrait in `about.astro`.

## `content-image-sizing.ts`

- Its constants mirror `CaseStudyLayout.astro`'s `max-w-3xl px-6` container, the grids' `gap-4` and Tailwind's breakpoints. The 768px cap is border-box, so padding isn't added on top.
- `sizes` strings are in `em` through `toEm()`, so they scale with the browser font (#550). Only `fixedWidthFigureSizing` uses `px`; `buildSizesAttr()` throws on a mix.
- `layout: 'full-width'` fills the container at every breakpoint; `constrained` never grows past `width`. Grids and full-width figures need the first, fixed-width ones the second.
- All grid figures share one candidate list, so a screenshot reused in two grids downloads once (#345). Add a new tier constant to `SHARED_GRID_CANDIDATES`.
- Don't clamp `widths` to the source; Astro does. `mergeCloseWidths` keeps the larger of a close pair, because Chrome picks the next size up.
- Extra rungs exist for real phones: 1080w for full-width figures (#396), 646w between grid tiers (#225).
- Keep `image.responsiveStyles` off. Its CSS layer outranks Tailwind utilities; the one rule needed is in `global.css`.
- Declined, don't re-raise without new evidence: a wrapper component for grid plus sizing, pixel-exact geometry tests, and encoding the lightbox image in parallel.

## Work-card covers

- `WorkCard.astro` crops covers to 16:10 on the server. Use `<Image>`'s `position="top"`; CSS `object-position` has nothing left to crop.
- Its `sizes` come from `workCardCoverSizing()`, which models the `max-w-6xl` grid (#259).
- The first card hides its cover from `md` up (`showCover`), but the `<img>` is still in the DOM, so test visibility rather than count.
- `/work/` eager-loads the first two covers, because the LCP image differs by viewport (`eagerLoadFirst`). Loading more was measured and made phones slower (#346). The homepage loads all of them lazily.
- `getWorkCardsPerRow()` keeps every row full for three or more entries (#760).

## Lightbox

- `ResponsiveFigure.astro` passes a larger image (up to 2560px) as `data-lightbox-src`. Its `fit`/`position` repeat Astro's defaults so identical files are shared (#704).
- Only the current slide and its neighbors get a `src` (#511), and only the current one is exposed to screen readers (#190).
- Screen readers hear `#lightbox-announcement`. The visible caption and counter are `aria-hidden` so they aren't read twice (#670).
- A programmatic scroll must set `scrollTarget`, or a stale scroll event moves the counter back (#397).
- Its focus outlines are utilities, not a scoped `<style>`, which would break client-side navigation under the CSP. The slides are built by script, so a scoped style wouldn't match them either.
