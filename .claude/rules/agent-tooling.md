---
paths:
    - ".claude/**"
    - "**/CLAUDE.md"
    - "LEARNINGS.md"
    - "scripts/{check-learnings,check-hooks,check-agent-docs}.mjs"
    - "scripts/{load-learnings,check-doc-sync,check-pr-body}.js"
---

# Agent docs, hooks and skills

## Where knowledge goes

- **`CLAUDE.md`**: only what every task needs. It loads in every session and subagent.
- **`.claude/rules/<topic>.md`**: what matters when touching certain files, listed in `paths`. Without `paths` a rule loads every session.
- **Skills**: procedures. **`LEARNINGS.md`**: decisions, dead ends and open questions, dated.
- **Commit messages and issues**: history, measurements, who found it.

An entry is the rule, a short reason and the issue number, usually one to three sentences. Rewrite an existing entry rather than appending to it, and delete one that no longer applies. If a script already enforces something, name the script instead of describing its logic.

`npm run check:agent-docs` (part of `check:learnings`) caps the size of `CLAUDE.md` and each rule, and fails on a rule without `paths` or with a glob that matches no tracked file, since it would never load (#794). If a file hits its cap, condense or split it; don't raise the cap.

## LEARNINGS.md

- A SessionStart hook injects a digest: open questions, then the newest entries, up to 9,000 characters. Over 10,000, Claude Code only shows a preview (#405).
- Keep the `## Open questions` and `## Log` headings, `## Log` last, and only `### YYYY-MM-DD` headings below it. `check:learnings` fails otherwise.
- Start a follow-up entry with "Follow-up" or "Same session", so the digest keeps it with the entry above.

## Hooks

- Hook commands start from `"$CLAUDE_PROJECT_DIR"`, because the working directory follows Claude's `cd` (#476).
- The Stop hook (`check-doc-sync.js`) nudges once when source changed without a doc change, committed or not (#662).
- The PreToolUse hook (`check-pr-body.js`) blocks a PR body that lacks the required structure. It can't see stdin or variables, so prefer `--body-file`.
- Stop and SessionStart hide their failures with `|| true`, so `check:learnings` runs every hook command without it.
- A `context: fork` skill whose result the caller needs keeps `background: false` (#475).
