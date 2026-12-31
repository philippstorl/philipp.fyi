---
name: preflight
description: Run philipp.fyi's pre-commit/pre-PR verification sequence (format, lint, typecheck, trailing-slashes, favicons, color copies, agent docs, build, dist checks, test, function tests, audit) in the right order, applying the conditional logic for which steps actually apply to what changed. Use before committing, before opening a PR, or whenever asked to verify, check, or make sure the repo is clean after a change.
---

# Preflight check

The steps match CI's blocking jobs, so a local pass should mean a CI pass. Get the changed files first (`git status`, or `git diff --name-only <merge-base>` on a branch). When unsure whether a step applies, run it.

## Always

1. `npm run format:check` (`npm run format` fixes)
2. `npm run lint`
3. `npm run typecheck`

Fix failures before the slower steps.

## If it applies

4. `npm run check:trailing-slashes`: any `.astro`, `.ts`, `.tsx` or `.js` file, Markdown under `src/`, or `astro.config.mjs` changed.
5. `npm run check:favicons`: anything in `public/`, `scripts/favicons.sha256` or any image changed. It also rejects image metadata; strip it with `exiftool -all=`. For a favicon mismatch, run `npm run generate:favicons` (macOS only) and commit the output.
6. `npm run check:color-copies`: `global.css`, `og-image.ts`, `favicon.svg`, `BaseLayout.astro` or the script itself changed.
7. `npm run check:learnings`: `LEARNINGS.md`, a `CLAUDE.md`, anything in `.claude/`, or a hook or check script for them changed. It includes `check:agent-docs`, `check:hooks` and `test:hooks`. Also run it after deleting or renaming files, since a rule's `paths` may point at them.
8. `npm run check:audit`: `package.json` or `package-lock.json` changed. Bare `npm audit` also fails on moderate advisories.
9. `npm run build`: anything but a typo in existing prose or docs outside `src/`.
10. After every build, since these read `dist/`: `npm run check:font-preloads`, `npm run check:inline-module-scripts`, `npm run check:page-coverage` (also runs `check:dist`) and `npm run check:csp`.
11. `npm test`: anything under `src/`, `e2e/` or `public/`, `scripts/contrast-pages.mjs`, `astro.config.mjs`, `tsconfig.json`, `playwright.config.ts` or the package files changed. First check that `lsof -ti:4321` prints nothing, and don't run a build at the same time.
12. `npm run test:contrast && npm run check:contrast`: markup, color tokens, `e2e/contrast*` or `scripts/contrast-pages.mjs` changed. It only reports, and `npm test` doesn't include it. It uses port 4321 too, so run it after `npm test`.
13. `npm run test:functions`: `netlify/functions/`, `tests/functions/`, `playwright.functions.config.ts`, `netlify.toml` or `scripts/netlify-headers.mjs` changed.

## Report

End with a short pass/fail line per step, naming skipped ones. Fix root causes; don't bypass a check.
