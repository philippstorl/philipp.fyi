---
paths:
    - ".github/**"
    - "package.json"
    - ".npmrc"
    - ".nvmrc"
    - "tsconfig.json"
    - "netlify.toml"
    - "eslint.config.mjs"
    - ".prettierrc.json"
---

# CI, dependencies and toolchain

## Node and npm

- Node 26 is set in `.nvmrc`, `netlify.toml` and `package.json`'s `engines`; change all three. CI reads `.nvmrc`. `engine-strict` makes a wrong version fail the install.
- Netlify picks the functions' runtime itself. After a Node bump, check that it matches (see `netlify/functions/CLAUDE.md`).
- `strict-allow-scripts` blocks install scripts that `allowScripts` in `package.json` doesn't list (#418), so a dependency PR that adds one fails on purpose. To decide: `npm install <pkg> --ignore-scripts`, read the script, then `npm approve-scripts --no-allow-scripts-pin <pkg>` or `npm deny-scripts <pkg>`, and rerun `npm ci`. Keep `esbuild` and `netlify-cli` approved, or npm drops their binaries.
- `.npmrc` stays committed. `.gitignore` is the one list of local-only paths, and CI fails on a tracked file it matches (#493).

## Audit

`npm run check:audit` fails on high severity, dev dependencies included (#754). Prefer a lockfile fix, then a scoped `overrides` entry. Current ones, and when to remove them:

- `@mapbox/node-pre-gyp` → `tar` 8: when `npm view @mapbox/node-pre-gyp dependencies.tar` reaches `^8`. Its install commands break on tar 8 but nothing here runs them; recheck before allowing a script that calls `node-pre-gyp`.
- `svgo` → `css-select` 7: when svgo depends on `^7`.
- `@tailwindcss/typography` → `postcss-selector-parser` 6.1: when typography stops pinning 6.0.10.
- `eslint-plugin-jsx-a11y` → this repo's ESLint: when its peer range includes `^10`. Not a security fix.

## GitHub Actions

- Pin every action to a full commit SHA with a `# vX.Y.Z` comment (#226). Resolve it with `gh api repos/<owner>/<repo>/commits/<tag>`, never by hand. Dependabot updates both.
- Every checkout sets `persist-credentials: false`, and CI counts them (#489).
- A job-level `permissions:` replaces the top-level block, so restate `contents: read` (#304).
- `main`'s ruleset requires eight checks **by job name**. Renaming a job blocks every PR until the ruleset is updated, and a new job isn't required until it's added there. `gh pr merge --admin` is only for a failure the PR can't fix.
- PR runs cancel superseded ones; `main` runs never do (#666, #766).
- Adding a step to `ci.yml` needs a token with the `workflow` scope. That's why some `check:*` scripts are chained into others.
- CodeQL runs from repo settings, not a workflow. Fix or dismiss its findings.

## Dependabot

- Bumps wait 3 days, and npm majors 10, so a compromised release can be pulled first (#667). Security updates skip that.
- TypeScript majors are ignored until `@astrojs/check` and `typescript-eslint` allow version 7 (#756).

## TypeScript, lint and format

- `tsconfig.json` has no `baseUrl` (#229), so `paths` entries start with `./`. `astro check` misses compiler-option errors, so `typecheck` also runs `tsc`.
- `noUncheckedIndexedAccess` is on. Handle the `undefined` with a guard; use `!` only where the language guarantees a value (#227).
- `.prettierrc.json`'s TOML options keep `netlify.toml` aligned. Prettier ignores an unknown option, so a plugin rename shows up only as a diff.
- After a Prettier option change, rebuild and run `check:csp`: reformatting can change an inline script's hash.
