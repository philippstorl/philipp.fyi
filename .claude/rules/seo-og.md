---
paths:
    - "src/layouts/BaseLayout.astro"
    - "src/pages/{og,.well-known}/**"
    - "src/pages/{rss.xml,build.txt}.ts"
    - "src/data/{static-pages,site}.ts"
    - "src/utils/{og-image,schema,sitemap,url}.ts"
    - "src/components/seo/*.astro"
    - "public/**"
    - "scripts/*favicon*"
    - "scripts/check-image-metadata.mjs"
---

# Meta tags, OG images, feeds and icons

## Meta

- `STATIC_PAGES` (`src/data/static-pages.ts`) holds each static page's title and OG label. Spread `{...staticPageMeta('<key>')}` into `BaseLayout` and don't pass a separate `title`. Home is the exception: its `<title>` is the layout's fallback.
- The OG image alt is derived from the page title (#343), so a card whose headline differs from the title needs a new `ogImageAlt` prop.
- `robots="noindex"` on `BaseLayout` is the only switch for leaving the sitemap; `src/utils/sitemap.ts` reads the built HTML (#392). `/404` also passes `canonical={false}`, which drops `og:url` too.
- Case studies and posts pass `ogType="article"` and `articlePublishedTime`.
- Meta descriptions stay under 155 characters; a test checks every page.

## OG images

- Built with Satori and Sharp in `src/utils/og-image.ts`. Text no loaded font covers (arrows, emoji) prints a build warning and draws a box.
- A case study's cover panel is read from the raw frontmatter, because the optimized image may not exist yet during the build. `check:dist` fails if a card lost its panel.
- The title stays at weight 700 to match the page headings. Labels are plain text; only case studies use the category badge.
- After the first blog post is published, open its card in `dist/og/blog/`; that route has never rendered.

## Structured data and feeds

- `src/utils/schema.ts` builds the JSON-LD and `JsonLd.astro` renders it. It needs no CSP hash, because it isn't executed.
- `datePublished` uses the first year of a range, so it doesn't move as work continues. Reuse `extractSchemaYear()`.
- `/rss.xml` is empty until a post is published. Its channel link is `/blog/`.
- `security.txt` is generated per build and expires after 330 days, so something must deploy at least every 11 months (#280). Its contact matches `SECURITY.md`.

## Icons and images

- `favicon.ico` and `apple-touch-icon.png` are generated from `favicon.svg` by `npm run generate:favicons`, on macOS only (fonts). Commit its output with `scripts/favicons.sha256` and never edit the stamp (#344, #381).
- The SVG can't use web fonts, and is opaque, so it needs no dark variant.
- No tracked image may carry EXIF, XMP or IPTC data: `exiftool -all= <file>` **before the first commit**, because history keeps it (#765). That also drops the rotation flag, so check the result.
