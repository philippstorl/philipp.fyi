# Netlify Functions

Loads when you work under `netlify/functions/`. Repo-wide rules are in the root [CLAUDE.md](../../CLAUDE.md). The long version, with measurements and rejected alternatives, is `git show 7352c33c:netlify/functions/CLAUDE.md`.

## All functions

- `_shared/` holds helpers; Netlify doesn't deploy a folder starting with `_`.
- Every HTTP function wraps its default export in `withHsts()` (#399). `netlify.toml`'s headers don't reach function responses, and Netlify's default would drop `includeSubDomains`. The value is a copy of `netlify.toml`'s, and a test compares them.
- Post to Slack only through `postToSlack()`. It logs failures and never throws, so a Slack outage doesn't change the response.
- **Pass every interpolated value through `truncateForSlack()`**, which also sanitizes it. Unescaped text can inject mentions, spoofed links or a broken code block (#222).
- Don't import transitive dependencies such as `jsonwebtoken` or `@netlify/functions`. They come from `netlify-cli` and can disappear.
- `SLACK_WEBHOOK_URL`, `SLACK_DEPLOY_WEBHOOK_URL` and `DEPLOY_NOTIFICATION_WEBHOOK_SECRET` exist only in the Netlify dashboard. Never commit them.
- A change to what is stored or sent, or for how long, needs a matching edit in `/privacy/`.

## `csp-report.ts`

- Browsers post here directly, so **it's unauthenticated by design and every field is attacker-controlled**. Don't add a signature check; there's no secret to check against.
- It stores each report in the `csp-reports` Blobs store and posts the full record to Slack on purpose (#402). The Blobs link is included only if the write succeeded.
- **Work must be bounded by our caps, not by what the input implies** (#331): 50 KB per request, 25 reports, 500 characters per summary field, 3,500 for the JSON block. Keep the `typeof` check in `asString()`; an object with a huge `length` once allocated 1.4 GB. Truncate before sanitizing. Deeply nested records fall back to compact JSON.
- Summary fields also lose line breaks and format characters, or a report could forge extra lines (#488).
- Each report's write and Slack post have their own try/catch, so one bad report doesn't fail its batch.

## `csp-report-cleanup.ts`

- Runs daily and deletes entries older than 30 days, which `/privacy/` promises. The schedule is the `config` export; a test pins it, because a wrong key just stops the job silently.
- It reads the age from the first 24 characters of the key, so don't change `csp-report.ts`'s key format. Deletes run in batches of 25.
- A failed delete or listing alerts Slack (#509). **Known gap:** a run cut off by Netlify's 30-second limit alerts nobody, and retried 5xx errors can cause exactly that. The fix would be deleting page by page under a deadline.

## `deploy-notification.ts`

- Turns Netlify's deploy webhook into a Slack message, in a separate channel from CSP reports (#156).
- It verifies the `X-Webhook-Signature` JWS against the raw body and **fails closed with 401**, also when the secret isn't configured (#157). Read `req.text()` before parsing, and compare with `timingSafeEqual`.
- The signature has no freshness check, so a captured request can be replayed. That's fine for a relay; fix it before reusing the verifier for anything with side effects.
- Coerce payload fields with `String()`, since the payload is only cast, not validated.

## Testing

- `npm run test:functions` calls each handler with a real `Request` and a stubbed `fetch`, so nothing reaches Slack or Blobs. Set env vars through `setEnv()`. Simulate a failed Blobs write with a 4xx, because 5xx and 429 are retried with real delays.
- **`netlify dev` and `serve` pull the dashboard's real Slack webhooks.** `csp-report.ts` skips Slack when `NETLIFY_LOCAL` is set (#796), but the other two functions don't. Export `SLACK_WEBHOOK_URL=""` and `SLACK_DEPLOY_WEBHOOK_URL=""` before any local run, or their posts reach the real channels. Set `ASTRO_DEV_BACKGROUND=1` too.
- In a git worktree, `netlify dev` bundles the main checkout's functions, not yours. Bundle the file with `esbuild` (`--bundle --platform=node --format=esm --external:@netlify/blobs`, output inside the worktree) and call the handler from a script. `getStore()` needs a fake base64 `NETLIFY_BLOBS_CONTEXT`.
- For memory use, measure with `/usr/bin/time -l`; a JS timer misses synchronous peaks.

## Runtime

Functions run on `nodejs26.x`, which Netlify picks and can change without a repo change (#755). After a Node bump or a Netlify build change, check `published_deploy.available_functions[].r` in `netlify api getSite --data '{"site_id":"<id>"}'`. If it differs from `.nvmrc`, add a second `setup-node` and `npm run test:functions` to the same CI job. A matrix would rename the required check.
