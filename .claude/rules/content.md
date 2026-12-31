---
paths:
    - "src/content/**"
    - "src/content.config.ts"
    - "src/data/{about,career,employer,hero,site}.ts"
    - "src/utils/{career,experience,collections,blog-posts,date}.ts"
    - "src/pages/{blog,work}/*"
    - "src/components/about/*.astro"
---

# Content and career data

To add an entry, use the `add-content` skill, which lists the tests to update.

## Collections

- **`work/`**: ordered by the `order` field; the filename is the slug. The lowest `order` gets the wide card, and duplicates throw.
    - `year` is `YYYY` or an en-dash range (`2018–2026`).
    - `company` and `role` are required. Each published entry must be linked from exactly one role in `src/data/career.ts`, with matching company and years, or the build throws (#760).
    - `description` feeds the card, the page intro and every meta description. Keep it under about 155 characters.
- **`principles/`**: ordered by filename prefix. The texts name no employer or tenure. Mark a foreign-language passage with raw `<span lang="de">`; `_…_` can't carry it (#286).
- **`blog/`**: drafts by default. `tags` has no zod `.default([])`, because that would bypass `.min(1)`.
- Import `z` from `astro/zod` (#416). Check real content before tightening a schema.
- `formatBlogDate()` formats in UTC; local time shows the previous day west of Greenwich (#348).

## Blog launch

`/blog/` is hidden while every post is a draft: `noindex`, out of the sitemap, no feed autodiscovery. Publishing the first post flips all of it (#392) and makes the empty-state tests fail on purpose. Linking it from the nav is a separate decision.

## Career and employer

- `src/data/career.ts` mirrors Philipp's LinkedIn descriptions. LinkedIn is the master copy.
- A job change touches `src/data/employer.ts` (name, URL, title), `career.ts` (close the old role, add the new one), the employer clause in `about.ts`, and the titles in `e2e/home.spec.ts` and `e2e/about.spec.ts`.
- Name the current employer only through `CURRENT_EMPLOYER` and the title through `JOB_TITLE`. Name Staffbase only where the copy is about that work (#717).
- `getYearsOfExperience()` counts to the build date. `getStaffbaseTenureYears()` is fixed at 8; don't round it up. Case-study frontmatter can't run code, so its `8` is typed: after a date change, search `src/content/` and `e2e/` for `8 years` and `eight years`.
- Staffbase employment ended in 2026-09 (`career.ts`), while `brand-evolution.mdx` describes the handover in June 2026. Both are right; don't align them.
- `getDefaultDescription()` (`src/data/site.ts`) is the shared description for the homepage, `/about/`, the feed and the fallback.

## MDX pitfalls

- **MDX bodies aren't type-checked**, and a wrong prop can ship silently. Define constants in a `.ts` file and import them. A component meant for MDX should throw on a missing required prop, as `ResponsiveFigure.astro` does (#540).
- Text on its own line inside a raw element gets wrapped in a `<p>`. Pass it as a string expression: `<p class="…">{'text'}</p>` (#506).
- Keep `{/* */}` comments on one line. Prettier breaks multi-line ones.
- No Markdown images; use `<ResponsiveFigure>` (images.md).
- The first published code fence fails `check:csp`; see csp-headers.md.

## Sources

Case studies with archived screenshots have a `<slug>.sources.txt` that records each source URL and capture date. Check it before trusting or changing a caption date, and add one for new archived material.
