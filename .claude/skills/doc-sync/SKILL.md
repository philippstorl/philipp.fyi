---
name: doc-sync
description: Check whether README.md, CLAUDE.md or a .claude/rules/ file needs updating after a code change — new npm scripts, CI jobs, schema fields, routes or components, a non-obvious gotcha discovered while implementing, or a correction the user gives you about this repo's conventions. Use after implementing any feature, config change or non-trivial refactor in philipp.fyi, before considering the change done, and right when the user corrects something repo-specific. CI only checks the docs' size and structure, not whether they're still true.
---

# Doc sync

## Procedure

1. Get the diff: `git diff` for the working tree, or `git diff <merge-base>...HEAD` on a branch.
2. Search the docs for what changed (`git grep -n <name> -- '*.md' ':!LEARNINGS.md'`, which skips the copies in `.claude/worktrees/`) and fix or delete what's no longer true.
3. Check the diff against this list and make the edits.
4. Run `npm run check:agent-docs`.
5. If nothing needs updating, say so and why.

## Where things go

README:

- npm script added, removed or renamed: Scripts. CI job changed: CI.
- Frontmatter field changed: Content editing (and `.claude/rules/content.md`).
- Setup step or environment variable: Setup or Deployment.
- New top-level folder or one with a new purpose: Key paths. Single files aren't listed.

Agent docs:

- A constraint or "don't do X" for certain files: the matching `.claude/rules/<topic>.md`. Check that its `paths` cover the file.
- The same for a Netlify Function: `netlify/functions/CLAUDE.md`.
- A step in a workflow: the skill for it.
- Something every task needs: `CLAUDE.md`. This is rare.
- New script, embed, processor or analytics provider: `netlify.toml`'s CSP, `astro.config.mjs` and `/privacy/`, plus `.claude/rules/privacy.md`.
- A repo-specific correction from the user: the matching file above, in the same turn. Delete any local memory it replaces.
- A decision, dead end or open question the diff doesn't show: `log-learning`.

## How to write an entry

These files grew to 243 KB once because every change appended its story (#794).

- State the rule, a short reason and the issue number, in one to three sentences.
- Leave out who found it, what was tried first and how it was measured. That goes in the commit message or issue.
- Rewrite the existing entry instead of adding a second one.
- If a script or test enforces it, name that instead of describing how it works.
- Skip what the code already shows.
