import { test, expect, type Page } from '@playwright/test';

// Scroll reveal (ScrollReveal.astro, issue #724).
const PENDING = '.reveal-pending';

// Every [data-reveal] element on screen at load must stay untouched.
async function pendingInInitialViewport(page: Page) {
    return page.evaluate(() =>
        [...document.querySelectorAll('[data-reveal].reveal-pending')]
            .filter((el) => el.getBoundingClientRect().top < window.innerHeight)
            .map((el) => el.outerHTML.slice(0, 80)),
    );
}

function pendingOnScreen(page: Page) {
    return page.evaluate(
        () =>
            [...document.querySelectorAll('.reveal-pending')].filter((el) => {
                const box = el.getBoundingClientRect();
                return box.top < window.innerHeight && box.bottom > 0;
            }).length,
    );
}

// ScrollReveal's astro:page-load setup has run `count` times in this window.
// The init script's listener registers first, so it defers past setup.
function countPageLoads(page: Page) {
    return page.addInitScript(() => {
        document.addEventListener('astro:page-load', () =>
            setTimeout(() => {
                const w = window as unknown as { revealSetups?: number };
                w.revealSetups = (w.revealSetups ?? 0) + 1;
            }),
        );
    });
}

function waitForSetups(page: Page, count: number) {
    return page.waitForFunction(
        (n) =>
            ((window as unknown as { revealSetups?: number }).revealSetups ??
                0) >= n,
        count,
    );
}

function opacity(page: Page, selector: string) {
    return page
        .locator(selector)
        .first()
        .evaluate((el) => Number(getComputedStyle(el).opacity));
}

test.describe('Scroll reveal, prefers-reduced-motion: no-preference', () => {
    test.beforeEach(async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await countPageLoads(page);
    });

    test('hides only elements below the viewport, and reveals them on scroll', async ({
        page,
    }) => {
        await page.goto('/');
        const contact = page.locator('#contact p[data-reveal]');
        await expect(contact).toHaveClass(/reveal-pending/);
        expect(await opacity(page, '#contact p[data-reveal]')).toBe(0);
        expect(await pendingInInitialViewport(page)).toEqual([]);

        await contact.scrollIntoViewIfNeeded();
        await expect(contact).not.toHaveClass(/reveal-pending/);
        await expect
            .poll(() => opacity(page, '#contact p[data-reveal]'))
            .toBe(1);
    });

    test('staggers elements that enter together', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/');
        const items = page.locator('#principles [data-reveal]');
        await page
            .locator('#principles')
            // Instant: html's smooth scrolling would bring them in one by one.
            .evaluate((el) =>
                el.scrollIntoView({ block: 'start', behavior: 'instant' }),
            );
        await expect(page.locator(`#principles ${PENDING}`)).toHaveCount(0);
        const delays = await items.evaluateAll((els) =>
            els.map((el) =>
                parseFloat(
                    (el as HTMLElement).style.getPropertyValue(
                        '--reveal-delay',
                    ),
                ),
            ),
        );
        // Heading first, then the first card row, each 150ms apart.
        expect(delays.slice(0, 4)).toEqual([0, 150, 300, 450]);
    });

    test('a timeline company heading reveals together with its date line and rule', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/about/');
        const heading = page.getByRole('heading', {
            level: 3,
            name: 'Staffbase',
        });
        const block = heading.locator('xpath=..');
        await expect(block).toHaveAttribute('data-reveal', '');
        await expect(block).toHaveClass(/reveal-pending/);
        await expect(block.locator('p')).toContainText('Mar 2018');
        // The rule sits on each role, so it isn't drawn before them (#759).
        const roles = block.locator('xpath=..').locator('ol > li[data-reveal]');
        await expect(roles.first()).toHaveClass(/reveal-pending/);
        expect(
            await roles.evaluateAll((els) =>
                els.every(
                    (el) =>
                        getComputedStyle(el).borderLeftWidth === '1px' &&
                        getComputedStyle(el.parentElement!).borderLeftWidth ===
                            '0px',
                ),
            ),
        ).toBe(true);
    });

    test('reveals again after a client-side navigation', async ({ page }) => {
        await page.goto('/about/');
        await page.evaluate(() =>
            Object.assign(window, { softNavMarker: true }),
        );
        await page.locator('a[href="/principles/"]').last().click();
        await expect(page).toHaveURL('/principles/');
        expect(await page.evaluate(() => 'softNavMarker' in window)).toBe(true);

        const last = page.locator('main ol > li[data-reveal]').last();
        await expect(last).toHaveClass(/reveal-pending/);
        expect(await pendingInInitialViewport(page)).toEqual([]);
        await last.scrollIntoViewIfNeeded();
        await expect(last).not.toHaveClass(/reveal-pending/);
    });

    test('never hides a fragment target', async ({ page }) => {
        await page.goto('/principles/#15-leave-it-better');
        const selector = '[id="15-leave-it-better"]';
        const target = page.locator(selector);
        await expect(target).toBeInViewport();
        await expect(target).not.toHaveClass(/reveal-pending/);
        await expect.poll(() => opacity(page, selector)).toBe(1);
    });

    test('hides nothing on screen after a client-side fragment navigation', async ({
        page,
    }) => {
        await page.goto('/');
        // Mid-list card, so cards below the target are still on screen.
        await page
            .locator('#principles a[href^="/principles/#"]')
            .nth(4)
            .evaluate((a: HTMLAnchorElement) => a.click());
        await expect(page).toHaveURL(/\/principles\/#/);
        await waitForSetups(page, 2);
        await expect(
            page.locator('main ol > li[data-reveal]').nth(4),
        ).toBeInViewport();
        await expect.poll(() => pendingOnScreen(page)).toBe(0);
    });

    test('hides nothing on screen after a hard load with a text fragment', async ({
        page,
    }) => {
        // Chrome strips the directive from location.hash (issue #767).
        await page.setViewportSize({ width: 1280, height: 900 });
        // Marks every block that was ever hidden, since its fade-in can
        // finish before the scroll settles.
        await page.addInitScript(() => {
            new MutationObserver((records) => {
                for (const { target } of records)
                    if (
                        target instanceof HTMLElement &&
                        target.classList.contains('reveal-pending')
                    )
                        target.dataset.wasPending = '';
            }).observe(document, {
                subtree: true,
                attributeFilter: ['class'],
            });
        });
        await page.goto('/');
        // The match sits in a closed timeline <details>, which Chrome opens.
        // Chromium ignores text directives without a user gesture, so click a
        // link; data-astro-reload makes it a hard load, as from a search result.
        await page.evaluate(() => {
            const a = document.createElement('a');
            a.href =
                '/about/#:~:text=Sustained%20a%20Vancouver%2Dbased%20direct%20report';
            a.setAttribute('data-astro-reload', '');
            a.id = 'text-fragment-link';
            a.textContent = 'Text fragment';
            document.body.prepend(a);
        });
        await page.locator('#text-fragment-link').click();
        await expect(page).toHaveURL('/about/');
        await waitForSetups(page, 1);
        // Wait for Chrome's scroll to the match to settle.
        let last = -1;
        await expect
            .poll(async () => {
                const y = await page.evaluate(() => window.scrollY);
                const settled = y > 0 && y === last;
                last = y;
                return settled;
            })
            .toBe(true);
        const onScreen = await page.evaluate(() =>
            [...document.querySelectorAll('[data-reveal]')]
                .filter((el) => {
                    const box = el.getBoundingClientRect();
                    return box.top < window.innerHeight && box.bottom > 0;
                })
                .map((el) => ({
                    opacity: Number(getComputedStyle(el).opacity),
                    wasPending: el.hasAttribute('data-was-pending'),
                })),
        );
        expect(onScreen.length).toBeGreaterThan(0);
        expect(onScreen).toEqual(
            onScreen.map(() => ({ opacity: 1, wasPending: false })),
        );
    });

    test('reveals a pending block as soon as focus moves into it', async ({
        page,
    }) => {
        await page.goto('/');
        const header = page.locator('#contact [data-reveal]').first();
        await expect(header).toHaveClass(/reveal-pending/);
        // No scroll, as when focus lands a block just short of the 85% line.
        await header
            .locator('a')
            .evaluate((a: HTMLElement) => a.focus({ preventScroll: true }));
        await expect(header).not.toHaveClass(/reveal-pending/);
    });

    test('hides nothing on screen after Back to a fragment URL', async ({
        page,
    }) => {
        await page.goto('/');
        await page
            .locator('#principles a[href^="/principles/#"]')
            .nth(4)
            .evaluate((a: HTMLAnchorElement) => a.click());
        await expect(page).toHaveURL(/\/principles\/#/);
        // Scroll past the target, leave, and come back to the saved position.
        await page.evaluate(() =>
            window.scrollTo({
                top: document.documentElement.scrollHeight,
                behavior: 'instant',
            }),
        );
        await page.locator('a[href="/about/"]').last().click();
        await expect(page).toHaveURL('/about/');
        await page.goBack();
        await expect(page).toHaveURL(/\/principles\/#/);
        await waitForSetups(page, 4);
        // Blocks above the restored position would never be revealed.
        await expect.poll(() => pendingInInitialViewport(page)).toEqual([]);
    });

    test('hides nothing on screen after reloading a fragment URL', async ({
        page,
    }) => {
        await page.goto('/principles/#05-enable-people');
        await page.evaluate(() =>
            window.scrollTo({
                top: document.documentElement.scrollHeight,
                behavior: 'instant',
            }),
        );
        await page.reload();
        await waitForSetups(page, 1);
        await expect.poll(() => pendingInInitialViewport(page)).toEqual([]);
    });

    test('reveals the last blocks at the bottom of a very tall viewport', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1280, height: 2200 });
        await page.goto('/');
        const contact = page.locator('#contact p[data-reveal]');
        await expect(contact).toHaveClass(/reveal-pending/);
        await page.mouse.wheel(0, 100000);
        await expect(contact).not.toHaveClass(/reveal-pending/);
    });

    for (const path of ['/', '/about/']) {
        test(`reveals everything when the viewport grows past ${path}'s height`, async ({
            page,
        }) => {
            // No scroll event fires once the page stops scrolling (issue #747).
            await page.setViewportSize({ width: 1280, height: 700 });
            await page.goto(path);
            await waitForSetups(page, 1);
            await expect(page.locator(PENDING).first()).toBeAttached();
            const height = await page.evaluate(
                () => document.documentElement.scrollHeight,
            );
            await page.setViewportSize({ width: 1280, height: height + 50 });
            await expect(page.locator(PENDING)).toHaveCount(0);
        });
    }

    test('pending elements print visible', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator('#contact p[data-reveal]')).toHaveClass(
            /reveal-pending/,
        );
        await page.emulateMedia({ media: 'print' });
        const styles = await page
            .locator('#contact p[data-reveal]')
            .evaluate((el) => {
                const style = getComputedStyle(el);
                return { opacity: style.opacity, transform: style.transform };
            });
        expect(styles).toEqual({ opacity: '1', transform: 'none' });
    });
});

test.describe('Scroll reveal, prefers-reduced-motion: reduce', () => {
    test('hides nothing', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto('/');
        // Wait for the module script, so an absent class isn't just early.
        await page.waitForFunction(() => document.readyState === 'complete');
        await expect(page.locator(PENDING)).toHaveCount(0);
        expect(await opacity(page, '#contact p[data-reveal]')).toBe(1);
    });
});

test.describe('Scroll reveal without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('hides nothing', async ({ page }) => {
        await page.goto('/');
        await expect(page.locator(PENDING)).toHaveCount(0);
        expect(await opacity(page, '#contact p[data-reveal]')).toBe(1);
    });
});
