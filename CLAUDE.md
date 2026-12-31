# CLAUDE.md

Astro 7 portfolio site, statically built, deployed on Netlify. Setup, scripts and content editing are in [README.md](README.md). This file holds what every task needs. Topic rules live in [.claude/rules/](.claude/rules/) and load by themselves when you read or edit a matching file.

Numbers like #410 are GitHub issues or PRs with the full reasoning (`gh issue view 410`). The long version of these rules, with measurements and rejected alternatives, is `git show 7352c33c:CLAUDE.md`. Read it before undoing a rule that looks arbitrary.

## Topic rules

A shell edit (`sed -i`) or a search doesn't trigger loading, so open the file yourself when planning work in its area.

- [styling.md](.claude/rules/styling.md): Tailwind v4, color tokens, focus, forced colors, touch targets
- [motion.md](.claude/rules/motion.md): reduced motion, scroll reveal, view transitions, scroll padding
- [fonts.md](.claude/rules/fonts.md): Geist and JetBrains Mono, preloads, italic loading
- [header-nav.md](.claude/rules/header-nav.md): floating header, active link, mobile nav
- [theme.md](.claude/rules/theme.md): dark mode, theme toggle, print
- [pages.md](.claude/rules/pages.md): shared page components, homepage teasers, headings, lists, links
- [contact-form.md](.claude/rules/contact-form.md): hydration, validation, drafts, Netlify Forms
- [content.md](.claude/rules/content.md): collections, career data, MDX pitfalls, blog launch switch
- [images.md](.claude/rules/images.md): responsive sizing, work-card covers, lightbox
- [seo-og.md](.claude/rules/seo-og.md): meta tags, OG images, JSON-LD, RSS, sitemap, favicons
- [csp-headers.md](.claude/rules/csp-headers.md): both CSPs, inline code, `netlify.toml` headers
- [privacy.md](.claude/rules/privacy.md): what `/privacy/` must disclose
- [testing.md](.claude/rules/testing.md): Playwright, axe, contrast scan, dev-server traps
- [ci-deps.md](.claude/rules/ci-deps.md): Node, npm policy, audit overrides, GitHub Actions, TypeScript config
- [agent-tooling.md](.claude/rules/agent-tooling.md): hooks, LEARNINGS.md, these docs
- [netlify/functions/CLAUDE.md](netlify/functions/CLAUDE.md): CSP reports, deploy notifications

## Rules for every change

- **Astro first.** `ContactForm.tsx` is the only React island. Use `.astro` unless there's real interactivity that needs React.
- **Tailwind is CSS-first**: tokens live in `src/styles/global.css`. No `tailwind.config.js`.
- **Every internal link ends in `/`** (`href`, `page.goto()`, `toHaveURL()`), except `/404` and `/500`, which Astro always builds flat.
- **No inline `style` or `on*` attributes, and no `<!-- -->` comments in `.astro` templates.** Lint fails on them. Use a Tailwind arbitrary value, an Astro `<script>`, and `{/* */}`.
- **Every page uses `<Main>`**, not a bare `<main>`, so the skip link and nav state work.
- **Animations need a `prefers-reduced-motion` gate**, including JS scrolls.
- **Colors are tuned for WCAG contrast.** Check ratios before changing a token.
- **A new script, embed, processor or analytics provider** needs `netlify.toml`'s CSP, `astro.config.mjs`'s CSP and `/privacy/` updated in the same change. Don't loosen the CSP or a security header without being asked.
- **Never set a blog post to `draft: false`** unless asked to publish it.
- **Comments explain a non-obvious why**, in a line or two. History belongs in the commit message.
- **Extract a shared component or helper at the fourth identical copy**, or earlier when the set of copies is closed or the duplicated string is large.
- Path alias: `@/*` is `src/*`.
- Don't edit `dist/`, `.astro/` or `.netlify/`.

## Writing

- American English everywhere, including quotes from other people. `/recommendations/` says so in its intro.
- No em dashes (U+2014) in site copy; reword with a comma, colon or period. Exceptions: verbatim quotes in `recommendations.ts`, and a `<p>— Name</p>` attribution after a blockquote. Label pairs use a plain hyphen (`2018 - The blank page`). Code comments and test titles are exempt.
- Visible copy uses the curly apostrophe `’`. Markdown bodies get it automatically; frontmatter, MDX attributes, `.astro` text, `src/data/` and `ContactForm.tsx` need it typed. Leave `alt` and `aria-label` as they are.
- Years of experience and tenure come from `src/utils/experience.ts`, never a typed number (details in content.md).
- Prettier: single quotes, except double in CSS, Markdown, MDX, TOML and YAML. Semicolons on.

## Checks

Run after any non-trivial change, in this order. The `preflight` skill has the details for each step.

```bash
npm run format:check             # `npm run format` fixes
npm run lint
npm run typecheck
npm run check:trailing-slashes   # routes, links or tests changed
npm run check:favicons           # public/ or any image changed
npm run check:color-copies       # color tokens or a hex copy changed
npm run check:learnings          # LEARNINGS.md, CLAUDE.md, .claude/ or a hook script changed
npm run check:audit              # package.json or package-lock.json changed
npm run build
npm run check:font-preloads      # this and the next three read dist/, after every build
npm run check:inline-module-scripts
npm run check:page-coverage      # also runs check:dist
npm run check:csp
npm test                         # unless only docs, functions or CI YAML changed
npm run test:functions           # functions, tests/functions/, netlify.toml or scripts/netlify-headers.mjs changed
```

These match CI's blocking jobs. The `contrast` job only reports: run `npm run test:contrast && npm run check:contrast` after touching markup or color tokens.

Before `npm test`, make sure `lsof -ti:4321` prints nothing. A leftover dev server gets reused and fails unrelated tests.

## Finishing a change

1. For a non-trivial feature, fix or refactor, run the `self-review` skill. Its review can still write through Bash, and once reverted uncommitted work (#657), so snapshot first: note `git rev-parse HEAD` and `git status --porcelain`, and run `git stash create`, which prints a commit SHA (nothing on a clean tree; use `HEAD`). Afterwards HEAD and status must match and `git diff <sha>` must be empty. If not, restore with `git checkout <sha> -- <path>`.
2. Fix high-confidence bugs it finds and rerun the checks they affect. Report debatable findings instead of applying them.
3. Run the `doc-sync` skill. Record decisions and dead ends that a diff won't show with `log-learning`.

## Git

- Conventional Commits, `type(scope): description`, for commits and PR titles alike. The `conventional-commits` skill covers scope, issue links and the PR body, which a hook checks.
- Dependabot owns npm and GitHub Actions bumps. Don't bump by hand what it would cover.
- `main` only takes PRs. Netlify deploys each merge right away, without waiting for CI on `main` (#666).
