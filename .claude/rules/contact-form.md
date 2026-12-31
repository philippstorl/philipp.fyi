---
paths:
    - "src/components/ui/ContactForm.tsx"
    - "src/pages/contact.astro"
    - "e2e/contact-form.spec.ts"
    - "e2e/helpers/contact-form.ts"
---

# Contact form

- It hydrates with `client:load` on `/contact/`. The homepage only has a teaser (#148).
- **It must also work before or without React** (#532). Fields carry real `required` and `type="email"`, `noValidate` is set only after mount, and `data-astro-reload` stops the router from intercepting a native submit. `/privacy/` relies on all three fields being required.
- `contact.astro` also renders a hidden form with the same name, for Netlify's form detection. Keep it, and target the visible one in tests with `CONTACT_FORM_SELECTOR`.
- A field's error clears once it's corrected and only comes back on the next submit (#186). Only a submit moves focus to the first error, through `focusOnNextErrorRef`.
- One `sr-only` alert announces the error count; per-field errors aren't alerts (#191). It's keyed on `submitAttempt` so a repeat is announced again, and unmounts on the first correction so it doesn't interrupt typing (#499).
- The submit button uses `aria-disabled`, not `disabled`, which would drop focus (#334). `submittingRef` blocks double submits.
- An unsent draft lives in a module variable, so it survives client-side navigation but not a reload (#545). Don't use browser storage: `/privacy/` promises a single stored preference. The draft clears when a send starts and returns if it fails.
- Tests that submit with JS first call `gotoAndWaitForContactFormHydration(page)`, or `waitForContactFormHydration(page)` after a client-side navigation.
- `react-hooks` lint is limited to `rules-of-hooks` and `exhaustive-deps`. The plugin's recommended config is a much stricter set (#111).
