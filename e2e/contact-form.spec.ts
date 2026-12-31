import { test, expect, type Page, type Request } from '@playwright/test';
import {
    CONTACT_FORM_SELECTOR,
    CONTACT_SUBMIT_SELECTOR,
    gotoAndWaitForContactFormHydration,
    waitForContactFormHydration,
} from './helpers/contact-form';

test.describe('Contact form', () => {
    test('submitting with empty fields shows inline errors and focuses the first invalid field', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);

        await page.locator(CONTACT_SUBMIT_SELECTOR).click();

        await expect(page.locator('#contact-name-error')).toHaveText(
            'Name is required.',
        );
        await expect(page.locator('#contact-email-error')).toHaveText(
            'Email is required.',
        );
        await expect(page.locator('#contact-message-error')).toHaveText(
            'Message is required.',
        );
        await expect(page.locator('#contact-name')).toBeFocused();
    });

    test('the error-focused field is scrolled clear of the sticky header (issue #333)', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 393, height: 700 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await gotoAndWaitForContactFormHydration(page);

        // Name input partly visible but under the header. Plain focus() only
        // fails here in Firefox/WebKit, which CI's Chromium projects don't run.
        await page.evaluate(() => {
            const input = document.getElementById('contact-name');
            if (input)
                window.scrollBy(0, input.getBoundingClientRect().top + 14);
        });
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.locator('#contact-name')).toBeFocused();

        const headerBottom = await page
            .locator('#site-header')
            .evaluate((el) => el.getBoundingClientRect().bottom);
        await expect
            .poll(() =>
                page
                    .locator('#contact-name')
                    .evaluate((el) => el.getBoundingClientRect().top),
            )
            .toBeGreaterThanOrEqual(headerBottom);
        const errorBottom = await page
            .locator('#contact-name-error')
            .evaluate((el) => el.getBoundingClientRect().bottom);
        expect(errorBottom).toBeLessThanOrEqual(700);
    });

    test('multi-field validation failure fires one summary alert, not three', async ({
        page,
    }) => {
        // Regression: 3 competing role="alert" regions used to fire at once.
        await gotoAndWaitForContactFormHydration(page);

        await page.locator(CONTACT_SUBMIT_SELECTOR).click();

        await expect(page.getByRole('alert')).toHaveText(
            '3 fields need attention.',
        );
        await expect(page.locator('#contact-name-error')).not.toHaveAttribute(
            'role',
            'alert',
        );
        await expect(page.locator('#contact-email-error')).not.toHaveAttribute(
            'role',
            'alert',
        );
        await expect(
            page.locator('#contact-message-error'),
        ).not.toHaveAttribute('role', 'alert');
    });

    test('re-announces the summary alert when a second failed attempt has the same error count', async ({
        page,
    }) => {
        // Regression: same-count retry didn't remount role="alert" (no DOM
        // change to reconcile) -- marker below proves a remount now happens.
        await gotoAndWaitForContactFormHydration(page);

        await page.locator('#contact-name').fill('Test User');
        await page.locator('#contact-message').fill('Hello there');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.getByRole('alert')).toHaveText(
            '1 field needs attention.',
        );

        await page.evaluate(() => {
            document
                .querySelector('[role="alert"]')
                ?.setAttribute('data-marker', 'first-attempt');
        });

        // Still invalid, so the alert stays mounted until the key remounts it.
        await page.locator('#contact-email').fill('not-an-email');
        await expect(page.locator('[data-marker="first-attempt"]')).toHaveCount(
            1,
        );
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.locator('#contact-email-error')).toHaveText(
            'Please enter a valid email address.',
        );

        await expect(page.getByRole('alert')).toHaveText(
            '1 field needs attention.',
        );
        const marker = await page.evaluate(() =>
            document
                .querySelector('[role="alert"]')
                ?.getAttribute('data-marker'),
        );
        expect(marker).toBeNull();
    });

    test('correcting a field removes the summary alert instead of rewriting its count (issue #499)', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);

        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.getByRole('alert')).toHaveText(
            '3 fields need attention.',
        );

        // A text change in a live alert is announced; a removal isn't.
        await page.locator('#contact-name').pressSequentially('T');
        await expect(page.locator('#contact-name-error')).toHaveCount(0);
        await expect(page.locator('[role="alert"]')).toHaveCount(0);
        await expect(page.locator('#contact-email-error')).toBeVisible();

        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.getByRole('alert')).toHaveText(
            '2 fields need attention.',
        );
    });

    test('an invalid email shows a validation error instead of "required"', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);

        await page.locator('#contact-name').fill('Test User');
        await page.locator('#contact-email').fill('not-an-email');
        await page.locator('#contact-message').fill('Hello there');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();

        await expect(page.locator('#contact-email-error')).toHaveText(
            'Please enter a valid email address.',
        );
        await expect(page.locator('#contact-email')).toBeFocused();
    });

    test('a field error clears as soon as the user corrects it', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);

        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.locator('#contact-name-error')).toHaveText(
            'Name is required.',
        );
        await expect(page.locator('#contact-email-error')).toHaveText(
            'Email is required.',
        );

        await page.locator('#contact-name').fill('Test User');
        await expect(page.locator('#contact-name-error')).toBeHidden();
        // Correcting one field doesn't touch the others' still-stale errors.
        await expect(page.locator('#contact-email-error')).toHaveText(
            'Email is required.',
        );
    });

    test('correcting one field does not steal focus to another still-erroring field', async ({
        page,
    }) => {
        // Regression: clearing one error re-ran the submit-focus effect,
        // yanking focus to the next erroring field mid-correction.
        await gotoAndWaitForContactFormHydration(page);

        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.locator('#contact-name')).toBeFocused();

        await page.locator('#contact-name').fill('Test User');
        await expect(page.locator('#contact-name')).toBeFocused();
    });

    test('an email error only clears once the email is actually valid, not just non-empty', async ({
        page,
    }) => {
        // Regression: error used to clear on any non-empty value, not a valid one.
        await gotoAndWaitForContactFormHydration(page);

        await page.locator('#contact-name').fill('Test User');
        await page.locator('#contact-email').fill('not-an-email');
        await page.locator('#contact-message').fill('Hello there');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.locator('#contact-email-error')).toHaveText(
            'Please enter a valid email address.',
        );

        await page.locator('#contact-email').fill('still-not-an-email');
        await expect(page.locator('#contact-email-error')).toHaveText(
            'Please enter a valid email address.',
        );

        // The JS regex, not type="email", is what rejects a dotless domain.
        await page.locator('#contact-email').fill('test@example');
        await expect(page.locator('#contact-email-error')).toHaveText(
            'Please enter a valid email address.',
        );

        await page.locator('#contact-email').fill('test@example.com');
        await expect(page.locator('#contact-email-error')).toBeHidden();
    });

    test('a failed submission shows the error banner', async ({ page }) => {
        await gotoAndWaitForContactFormHydration(page);
        await page.route('/', (route) =>
            route.request().method() === 'POST'
                ? route.fulfill({ status: 500, body: 'error' })
                : route.continue(),
        );

        await page.locator('#contact-name').fill('Test User');
        await page.locator('#contact-email').fill('test@example.com');
        await page.locator('#contact-message').fill('Hello there');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();

        await expect(
            page.getByRole('alert').filter({ hasText: 'Something went wrong' }),
        ).toBeVisible();
    });

    test('a new invalid submit clears a stale send-error banner', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);
        await page.route('/', (route) =>
            route.request().method() === 'POST'
                ? route.fulfill({ status: 500, body: 'error' })
                : route.continue(),
        );

        await page.locator('#contact-name').fill('Test User');
        await page.locator('#contact-email').fill('test@example.com');
        await page.locator('#contact-message').fill('Hello there');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        const sendError = page
            .getByRole('alert')
            .filter({ hasText: 'Something went wrong' });
        await expect(sendError).toBeVisible();

        await page.locator('#contact-email').fill('not-an-email');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();

        await expect(page.locator('#contact-email-error')).toHaveText(
            'Please enter a valid email address.',
        );
        await expect(sendError).toBeHidden();
        await expect(page.getByRole('alert')).toHaveText(
            '1 field needs attention.',
        );
    });

    test('a failed send keeps keyboard focus on the submit button', async ({
        page,
    }) => {
        // Regression: native `disabled` on the focused button dropped focus
        // to <body>, and the error path never moved it back.
        await gotoAndWaitForContactFormHydration(page);
        let postCount = 0;
        let releaseResponse = () => {};
        const responseReleased = new Promise<void>((resolve) => {
            releaseResponse = resolve;
        });
        await page.route('/', async (route) => {
            if (route.request().method() !== 'POST') return route.continue();
            postCount++;
            await responseReleased;
            await route.fulfill({ status: 500, body: 'error' });
        });

        await page.locator('#contact-name').fill('Test User');
        await page.locator('#contact-email').fill('test@example.com');
        await page.locator('#contact-message').fill('Hello there');
        const submit = page.locator(CONTACT_SUBMIT_SELECTOR);
        await submit.focus();
        await page.keyboard.press('Enter');

        await expect(submit).toHaveText('Sending…');
        await expect(submit).toBeFocused();
        await expect(submit).toHaveAttribute('aria-disabled', 'true');

        // No native `disabled` to block a resubmit anymore: neither the button
        // nor implicit submission from a text field may send a second POST.
        await page.keyboard.press('Enter');
        await page.locator('#contact-name').press('Enter');
        await submit.focus();
        releaseResponse();

        await expect(
            page.getByRole('alert').filter({ hasText: 'Something went wrong' }),
        ).toBeVisible();
        await expect(submit).toHaveText('Send message');
        await expect(submit).toHaveAttribute('aria-disabled', 'false');
        await expect(submit).toBeFocused();
        expect(postCount).toBe(1);
    });

    test('a successful submission shows the success confirmation and moves focus to it', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);
        let postRequest: Request | undefined;
        await page.route('/', (route) => {
            if (route.request().method() !== 'POST') return route.continue();
            postRequest = route.request();
            return route.fulfill({ status: 200, body: 'ok' });
        });

        await page.locator('#contact-name').fill('Test User');
        await page.locator('#contact-email').fill('test@example.com');
        await page.locator('#contact-message').fill('Hello there');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();

        const confirmation = page.getByRole('status').filter({
            hasText: 'Message sent.',
        });
        await expect(confirmation).toBeVisible();
        await expect(confirmation).toBeFocused();

        // Netlify matches an AJAX submission to its form only via `form-name`,
        // and only keeps fields the hidden static form registered at deploy.
        expect(postRequest?.headers()['content-type']).toBe(
            'application/x-www-form-urlencoded',
        );
        const body = new URLSearchParams(postRequest?.postData() ?? '');
        expect(body.get('form-name')).toBe('contact');
        expect(body.get('bot-field')).toBe('');
        expect(body.get('name')).toBe('Test User');
        expect(body.get('email')).toBe('test@example.com');
        expect(body.get('message')).toBe('Hello there');
        const registeredFields = await page
            .locator('form[name="contact"][hidden] [name]')
            .evaluateAll((els) => els.map((el) => el.getAttribute('name')));
        expect(
            [...body.keys()].filter(
                (key) => key !== 'form-name' && key !== 'bot-field',
            ),
        ).toEqual(registeredFields);
    });

    test('a draft survives leaving /contact/ and coming back with Back (issue #545)', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);
        await page.locator('#contact-name').fill('Recruiter Jane');
        await page.locator('#contact-email').fill('jane@example.com');
        await page.locator('#contact-message').fill('Draft about Storyblok');

        await leaveViaWorkNavAndGoBack(page);

        await expectContactFieldValues(page, {
            name: 'Recruiter Jane',
            email: 'jane@example.com',
            message: 'Draft about Storyblok',
        });
    });

    test('a successful send clears the draft, so Back shows an empty form (issue #545)', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);
        await page.route('/', (route) =>
            route.request().method() === 'POST'
                ? route.fulfill({ status: 200, body: 'ok' })
                : route.continue(),
        );
        await page.locator('#contact-name').fill('Test User');
        await page.locator('#contact-email').fill('test@example.com');
        await page.locator('#contact-message').fill('Hello there');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(
            page.getByRole('status').filter({ hasText: 'Message sent.' }),
        ).toBeVisible();

        await leaveViaWorkNavAndGoBack(page);

        await expectContactFieldValues(page, EMPTY_FIELDS);
    });

    test('text typed before hydration also survives Back (issue #545)', async ({
        page,
    }) => {
        const rendererPath = await contactFormRendererPath(page);
        let releaseRenderer = () => {};
        const rendererHeld = new Promise<void>((resolve) => {
            releaseRenderer = resolve;
        });
        let rendererRequested = false;
        await page.route(
            (url) => url.pathname === rendererPath,
            async (route) => {
                rendererRequested = true;
                await rendererHeld;
                await route.continue();
            },
        );
        await page.goto('/contact/');
        await expect.poll(() => rendererRequested).toBe(true);
        await page.locator('#contact-name').fill('Early Jane');
        await page.locator('#contact-email').fill('early@example.com');
        await page.locator('#contact-message').fill('Typed before React');
        releaseRenderer();
        await waitForContactFormHydration(page);

        await leaveViaWorkNavAndGoBack(page);

        await expectContactFieldValues(page, {
            name: 'Early Jane',
            email: 'early@example.com',
            message: 'Typed before React',
        });
    });

    test('a failed send keeps the draft for Back (issue #545)', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);
        await page.route('/', (route) =>
            route.request().method() === 'POST'
                ? route.fulfill({ status: 500, body: 'error' })
                : route.continue(),
        );
        await page.locator('#contact-name').fill('Test User');
        await page.locator('#contact-email').fill('test@example.com');
        await page.locator('#contact-message').fill('Hello there');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(
            page.getByRole('alert').filter({ hasText: 'Something went wrong' }),
        ).toBeVisible();

        await leaveViaWorkNavAndGoBack(page);

        await expectContactFieldValues(page, {
            name: 'Test User',
            email: 'test@example.com',
            message: 'Hello there',
        });
    });

    test('a send still in flight is not restored as a draft, so Back cannot resend it (issue #545)', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);
        let releasePost = () => {};
        const postHeld = new Promise<void>((resolve) => {
            releasePost = resolve;
        });
        await page.route('/', async (route) => {
            if (route.request().method() !== 'POST') return route.continue();
            await postHeld;
            return route.fulfill({ status: 200, body: 'ok' });
        });
        await page.locator('#contact-name').fill('Test User');
        await page.locator('#contact-email').fill('test@example.com');
        await page.locator('#contact-message').fill('Hello there');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.locator(CONTACT_SUBMIT_SELECTOR)).toHaveText(
            'Sending…',
        );

        await leaveViaWorkNavAndGoBack(page);

        await expectContactFieldValues(page, EMPTY_FIELDS);
        releasePost();
    });

    test('text fields stay at 16px so iOS Safari does not zoom on focus (issue #151)', async ({
        page,
    }) => {
        await gotoAndWaitForContactFormHydration(page);
        const fields = await page
            .locator(
                `${CONTACT_FORM_SELECTOR} :is(input:not([type="hidden"]):not([tabindex="-1"]), textarea)`,
            )
            .evaluateAll((els) =>
                els.map((el) => ({
                    field: el.id,
                    fontSize: parseFloat(getComputedStyle(el).fontSize),
                })),
            );
        expect(fields).toHaveLength(3);
        expect(fields.filter(({ fontSize }) => fontSize < 16)).toEqual([]);
    });

    test('every form control keeps a visible edge in forced-colors mode (issue #451)', async ({
        page,
    }) => {
        await page.emulateMedia({ forcedColors: 'active' });
        await gotoAndWaitForContactFormHydration(page);

        // Forced colors repaints fills to Canvas, so a control only keeps
        // its edge through a border in a non-Canvas system color.
        const edges = await page
            .locator(
                `${CONTACT_FORM_SELECTOR} :is(input:not([type="hidden"]):not([tabindex="-1"]), textarea, button)`,
            )
            .evaluateAll((controls) => {
                const probe = document.createElement('div');
                probe.style.backgroundColor = 'Canvas';
                document.body.append(probe);
                const canvas = getComputedStyle(probe).backgroundColor;
                probe.remove();
                return controls.map((control) => {
                    const style = getComputedStyle(control);
                    return {
                        control:
                            control.id || control.textContent?.trim() || '',
                        visibleEdge:
                            style.borderTopStyle !== 'none' &&
                            parseFloat(style.borderTopWidth) >= 1 &&
                            style.borderTopColor !== canvas,
                    };
                });
            });
        expect(edges.map((e) => e.control)).toEqual([
            'contact-name',
            'contact-email',
            'contact-message',
            'Send message',
        ]);
        expect(edges.filter((e) => !e.visibleEdge)).toEqual([]);
    });
});

// The draft only lives as long as the document, so both legs must be
// ClientRouter soft navigations; the marker fails the test on a full load.
type MarkedWindow = Window & { softNavMarker?: boolean };

async function leaveViaWorkNavAndGoBack(page: Page) {
    await page.evaluate(() => {
        (window as MarkedWindow).softNavMarker = true;
    });
    const mobileToggle = page.locator('#nav-toggle');
    if (await mobileToggle.isVisible()) await mobileToggle.click();
    await page.locator('nav a[href="/work/"]:visible').click();
    await expect(page).toHaveURL('/work/');
    await page.goBack();
    await expect(page).toHaveURL('/contact/');
    await waitForContactFormHydration(page);
    expect(
        await page.evaluate(() => (window as MarkedWindow).softNavMarker),
    ).toBe(true);
}

async function expectContactFieldValues(
    page: Page,
    values: { name: string; email: string; message: string },
) {
    await expect(page.locator('#contact-name')).toHaveValue(values.name);
    await expect(page.locator('#contact-email')).toHaveValue(values.email);
    await expect(page.locator('#contact-message')).toHaveValue(values.message);
}

const EMPTY_FIELDS = { name: '', email: '', message: '' };

async function contactFormRendererPath(page: Page) {
    const html = await (await page.request.get('/contact/')).text();
    const rendererUrl = /<astro-island[^>]*\brenderer-url="([^"]+)"/.exec(
        html,
    )?.[1];
    if (!rendererUrl) throw new Error('No ContactForm island renderer-url');
    return new URL(rendererUrl, 'http://localhost').pathname;
}

// Issue #532: until React handles the submit, the browser's own constraint
// validation must stop empty or malformed messages from being posted.
async function recordContactPosts(page: Page) {
    const posts: Request[] = [];
    await page.route('**/contact/', (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        posts.push(route.request());
        return route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: '<!doctype html><title>Sent</title><p>Thank you</p>',
        });
    });
    return posts;
}

async function fillContactForm(page: Page, email = 'jane@example.com') {
    await page.locator('#contact-name').fill('Jane');
    await page.locator('#contact-email').fill(email);
    await page.locator('#contact-message').fill('Hello');
}

// A valid send afterwards proves the interception works, and a blocked click
// that had posted anyway would have been recorded before it.
async function expectOnlyTheValidSendPosted(page: Page, posts: Request[]) {
    await fillContactForm(page);
    await page.locator(CONTACT_SUBMIT_SELECTOR).click();
    await expect.poll(() => posts.length).toBe(1);
    const [post] = posts;
    expect(post?.isNavigationRequest()).toBe(true);
    expect(
        Object.fromEntries(new URLSearchParams(post?.postData() ?? '')),
    ).toEqual({
        'form-name': 'contact',
        'bot-field': '',
        name: 'Jane',
        email: 'jane@example.com',
        message: 'Hello',
    });
}

test.describe('Contact form without JavaScript (issue #532)', () => {
    test.use({ javaScriptEnabled: false });

    test('server-renders native constraints', async ({ page }) => {
        await page.goto('/contact/');
        const form = page.locator(CONTACT_FORM_SELECTOR);
        await expect(form).not.toHaveAttribute('novalidate');
        for (const id of ['contact-name', 'contact-email', 'contact-message']) {
            await expect(form.locator(`#${id}`)).toHaveAttribute('required');
        }
    });

    test('an empty submit is blocked natively and posts nothing', async ({
        page,
    }) => {
        const posts = await recordContactPosts(page);
        await page.goto('/contact/');

        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.locator('#contact-name')).toBeFocused();
        expect(posts).toHaveLength(0);

        await expectOnlyTheValidSendPosted(page, posts);
    });

    test('a malformed email is blocked natively and posts nothing', async ({
        page,
    }) => {
        const posts = await recordContactPosts(page);
        await page.goto('/contact/');

        await fillContactForm(page, 'not-an-email');
        await page.locator(CONTACT_SUBMIT_SELECTOR).click();
        await expect(page.locator('#contact-email')).toBeFocused();
        expect(posts).toHaveLength(0);

        await expectOnlyTheValidSendPosted(page, posts);
    });
});

test('with JavaScript but React blocked, a submit is native, not a ClientRouter fetch (issue #532)', async ({
    page,
}) => {
    const rendererPath = await contactFormRendererPath(page);
    let rendererBlocked = false;
    await page.route(
        (url) => url.pathname === rendererPath,
        (route) => {
            rendererBlocked = true;
            return route.abort();
        },
    );
    const posts = await recordContactPosts(page);
    await page.goto('/contact/');

    // Proves the island really can't hydrate, not just that it hasn't yet.
    await expect.poll(() => rendererBlocked).toBe(true);
    await expect(page.locator(CONTACT_FORM_SELECTOR)).not.toHaveAttribute(
        'novalidate',
    );
    await page.locator(CONTACT_SUBMIT_SELECTOR).click();
    await expect(page.locator('#contact-name')).toBeFocused();
    expect(posts).toHaveLength(0);

    await expectOnlyTheValidSendPosted(page, posts);
});
