---
paths:
    - "src/pages/privacy.astro"
    - "netlify/functions/*.ts"
    - "src/components/ui/ContactForm.tsx"
    - "src/data/recommendations.ts"
    - "e2e/privacy.spec.ts"
---

# Privacy page

`/privacy/` is a GDPR notice, so it has to match what the site really does. **A new processor, script, data field or recipient is disclosed in the same change.** It's linked only from the footer, `noindex`, and keeps its canonical URL.

What it discloses, and where that comes from:

- **Contact form**: Netlify Forms, its automatic metadata (IP, user agent, referrer) and Akismet spam check (#404). Legal basis is Art. 6(1)(f), or 6(1)(b) for work inquiries, not consent (#403).
- **Form notification email** to a Google-hosted mailbox (#669). It's set only in Netlify's dashboard. Never write the address anywhere.
- **Hosting logs** and **Netlify Analytics**, which is server-side. The dashboard shows 7 days on the Personal plan (#578).
- **Netlify RUM**: one record per page view, including the IP address, with a § 25(2) TDDDG statement (#401). Also 7 days. A plan change means updating both retention entries.
- **CSP reports**: stored 30 days, and the full record, user agent included, goes to Slack (#402).
- **Quoted recommendation authors**: the Art. 14 notice (#758). It lists the copied fields, so a new rendered field on `Recommendation` must be added. GitHub is a recipient because the repo is public.
- **Browser storage**: exactly one stored preference, the theme.

Things that aren't automated:

- The owner deletes Slack alerts and notification emails by hand, as the page promises.
- Akismet-flagged messages send no notification, so a privacy request can sit in the Spam list. The owner checks it occasionally; don't write down a fixed schedule.
- No Impressum, by the owner's decision (#61).
