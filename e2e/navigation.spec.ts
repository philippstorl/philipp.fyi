import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';
import { navItems } from '../src/data/navigation';
import { pages } from '../scripts/contrast-pages.mjs';
import { expectThemeColor } from './helpers/theme-color';

// Sets the browser's default font size the way a user's settings do, which
// rem-based media queries (Tailwind's breakpoints) scale with. The session
// stays attached: detaching it drops the override.
async function setDefaultFontSize(page: Page, px: number) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: px } });
}

// The backdrop's center sits under the menu once it has six links, so click
// near the viewport's bottom edge, below the menu, instead (issue #538).
async function clickBackdropBelowMenu(page: Page) {
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('no viewport size');
    await page
        .locator('#mobile-nav-backdrop')
        .click({ position: { x: 10, y: viewport.height - 10 } });
}

async function expectFragmentSettledBelowHeader(page: Page, id: string) {
    await expect(page).toHaveURL(`/recommendations/#${id}`);
    await page.waitForFunction(() =>
        document.fonts.check('italic 400 1em "Geist Variable"'),
    );

    // Wait out the smooth scroll: a mid-scroll read can pass the target.
    const targetTop = () =>
        page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);
    let settledTop = NaN;
    await expect
        .poll(async () => {
            const before = await targetTop();
            await page.waitForTimeout(300);
            settledTop = await targetTop();
            return settledTop === before;
        })
        .toBe(true);
    const scrollPadding = await page.evaluate(() =>
        parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
    );
    expect(Math.abs(settledTop - scrollPadding)).toBeLessThan(12);
}

test.describe('Navigation', () => {
    test('header is sticky and shows name mark', async ({ page }) => {
        await page.goto('/');
        const header = page.locator('#site-header');
        await expect(header).toBeVisible();
        await expect(header.getByText('Philipp Storl')).toBeVisible();
    });

    test('floating header bar stays readable, opaque on request and click-through in its gutter (issue #765)', async ({
        page,
    }, testInfo) => {
        test.skip(testInfo.project.name !== 'chromium', 'desktop gutter');
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/about/');
        // Computed color-mix() serializes as oklab()/color()/rgba(), alpha last.
        const barAlpha = () =>
            page.locator('#site-header > div').evaluate((el) => {
                const color = getComputedStyle(el).backgroundColor;
                const alpha =
                    color.match(/\/\s*([\d.]+)\)$/) ??
                    color.match(/^rgba\(.*,\s*([\d.]+)\)$/);
                return alpha?.[1] === undefined ? 1 : parseFloat(alpha[1]);
            });

        // Below /90 the muted nav links drop under 4.5:1 over dark content.
        expect(await barAlpha()).toBeGreaterThanOrEqual(0.9);

        // pointer-events-none on #site-header lets gutter clicks reach the page.
        await page.evaluate(() =>
            window.scrollTo({ top: 600, behavior: 'instant' }),
        );
        const gutterHit = await page.evaluate(() => {
            const el = document.elementFromPoint(5, 5);
            return {
                tag: el?.tagName ?? null,
                inHeader: !!el?.closest('#site-header'),
            };
        });
        expect(gutterHit.tag).not.toBeNull();
        expect(
            gutterHit.inHeader,
            `gutter click lands on <${gutterHit.tag}> in #site-header`,
        ).toBe(false);

        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setEmulatedMedia', {
            features: [
                { name: 'prefers-reduced-transparency', value: 'reduce' },
            ],
        });
        expect(
            await page.evaluate(
                () =>
                    matchMedia('(prefers-reduced-transparency: reduce)')
                        .matches,
            ),
        ).toBe(true);
        expect(await barAlpha()).toBe(1);
    });

    test('Work nav link leads to /work/', async ({ page }) => {
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/work/"]:visible').click();
        await expect(page).toHaveURL('/work/');
    });

    test('Principles nav link leads to /principles/', async ({ page }) => {
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/principles/"]:visible').click();
        await expect(page).toHaveURL('/principles/');
    });

    test('About nav link leads to /about/', async ({ page }) => {
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/about/"]:visible').click();
        await expect(page).toHaveURL('/about/');
    });

    test('Contact nav link leads to /contact/', async ({ page }) => {
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/contact/"]:visible').click();
        await expect(page).toHaveURL('/contact/');
    });

    test('active nav link updates after client-side navigation', async ({
        page,
    }) => {
        // Header is transition:persist'ed -- active state must be recomputed on navigate.
        await page.goto('/recommendations/');
        const desktopNav = page.locator('nav[aria-label="Main navigation"]');
        const mobileNav = page.locator('#mobile-nav');
        await expect(
            desktopNav.locator('a[href="/recommendations/"]'),
        ).toHaveAttribute('aria-current', 'page');
        await expect(
            mobileNav.locator('a[href="/recommendations/"]'),
        ).toHaveAttribute('aria-current', 'page');

        const mobileToggle = page.locator('#nav-toggle');
        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/about/"]:visible').click();
        await expect(page).toHaveURL('/about/');

        await expect(desktopNav.locator('a[href="/about/"]')).toHaveAttribute(
            'aria-current',
            'page',
        );
        await expect(
            desktopNav.locator('a[href="/recommendations/"]'),
        ).not.toHaveAttribute('aria-current');
        await expect(mobileNav.locator('a[href="/about/"]')).toHaveAttribute(
            'aria-current',
            'page',
        );
        await expect(
            mobileNav.locator('a[href="/recommendations/"]'),
        ).not.toHaveAttribute('aria-current');
    });

    test('homepage card link lands its fragment below the header despite the late italic font (issue #546)', async ({
        page,
    }, testInfo) => {
        test.skip(
            testInfo.project.name !== 'mobile',
            'reflow is largest on phones',
        );
        await page.goto('/');
        await page.locator('a[href="/recommendations/#janet-levrel"]').click();
        await expectFragmentSettledBelowHeader(page, 'janet-levrel');
    });

    test('homepage card link still lands below the header when the italic font outlasts the wait (issue #676)', async ({
        page,
    }) => {
        // Past the 1s cap, but still arriving during the smooth scroll.
        await page.route('**/geist-latin-wght-italic*.woff2', async (route) => {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            await route.continue();
        });
        await page.goto('/');
        await page.locator('a[href="/recommendations/#janet-levrel"]').click();
        await expectFragmentSettledBelowHeader(page, 'janet-levrel');
    });

    test('the late-font re-scroll leaves a visitor who scrolled during the wait where they are (issue #676)', async ({
        page,
    }) => {
        // Held until Home's own scroll has finished: a face arriving mid-scroll
        // makes scroll anchoring shift where that scroll ends.
        let releaseFont!: () => void;
        const fontReleased = new Promise<void>((resolve) => {
            releaseFont = resolve;
        });
        await page.route('**/geist-latin-wght-italic*.woff2', async (route) => {
            await fontReleased;
            await route.continue();
        });
        await page.goto('/');
        await page.locator('a[href="/recommendations/#janet-levrel"]').click();
        await expect(page).toHaveURL('/recommendations/#janet-levrel');
        await page.keyboard.press('Home');
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
        releaseFont();
        await page.waitForFunction(() =>
            document.fonts.check('italic 400 1em "Geist Variable"'),
        );
        await page.waitForTimeout(1500);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });

    test('Work nav link is aria-current="true" inside the section, "page" on /work/ (issue #341)', async ({
        page,
    }) => {
        const desktopWork = page.locator(
            'nav[aria-label="Main navigation"] a[href="/work/"]',
        );
        const mobileWork = page.locator('#mobile-nav a[href="/work/"]');

        // Raw HTML, since updateActiveNav() rewrites the attribute on load.
        const html = await (
            await page.request.get('/work/brand-evolution/')
        ).text();
        const serverWorkLinks =
            html.match(/<a href="\/work\/"[^>]*data-nav-link[^>]*>/g) ?? [];
        expect(serverWorkLinks).toHaveLength(2);
        for (const tag of serverWorkLinks) {
            expect(tag).toContain('aria-current="true"');
        }

        await page.goto('/work/brand-evolution/');
        await expect(desktopWork).toHaveAttribute('aria-current', 'true');
        await expect(mobileWork).toHaveAttribute('aria-current', 'true');

        // Client-side updates across soft navigations (header is persisted).
        const mobileToggle = page.locator('#nav-toggle');
        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/work/"]:visible').click();
        await expect(page).toHaveURL('/work/');
        await expect(desktopWork).toHaveAttribute('aria-current', 'page');
        await expect(mobileWork).toHaveAttribute('aria-current', 'page');

        await page.locator('a[href="/work/storyblok-migration/"]').click();
        await expect(page).toHaveURL('/work/storyblok-migration/');
        await expect(desktopWork).toHaveAttribute('aria-current', 'true');
        await expect(mobileWork).toHaveAttribute('aria-current', 'true');

        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/about/"]:visible').click();
        await expect(page).toHaveURL('/about/');
        await expect(desktopWork).not.toHaveAttribute('aria-current');
        await expect(mobileWork).not.toHaveAttribute('aria-current');
    });

    test('logo/name mark navigates home', async ({ page }) => {
        await page.goto('/principles/');
        await page.click('#site-header a[href="/"]');
        await expect(page).toHaveURL('/');
    });

    test('theme toggle is visible', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('group')).toBeVisible();
    });

    test('theme toggle works without loading React (issue #187)', async ({
        page,
    }) => {
        // Regression check: ThemeToggle used to be a client:load React
        // island; only /contact/'s ContactForm should load JS.
        const jsRequests: string[] = [];
        page.on('request', (req) => {
            if (req.url().endsWith('.js')) jsRequests.push(req.url());
        });

        await page.goto('/');
        await page.getByRole('button', { name: 'Light mode' }).click();
        await expect(page.locator('html')).not.toHaveClass(/dark/);
        await expect(
            page.getByRole('button', { name: 'Light mode' }),
        ).toHaveAttribute('aria-pressed', 'true');

        expect(jsRequests.some((url) => /\/client\./.test(url))).toBe(false);
    });

    test('theme toggle buttons do not repeat their name as a description (issue #336)', async ({
        page,
        browserName,
    }) => {
        test.skip(browserName !== 'chromium', 'Reads the AX tree over CDP');
        // Reads Chromium's real AX tree: Playwright's own
        // toHaveAccessibleDescription always reports `title`, even when it
        // already supplied the name.
        await page.goto('/');
        const names = ['Light mode', 'System preference', 'Dark mode'];
        const cdp = await page.context().newCDPSession(page);
        const { nodes } = await cdp.send('Accessibility.getFullAXTree');
        await cdp.detach();
        const buttons = nodes.filter(
            (node) =>
                node.role?.value === 'button' &&
                names.includes(String(node.name?.value)),
        );
        expect(buttons.map((node) => node.name?.value).sort()).toEqual(
            [...names].sort(),
        );
        for (const node of buttons) {
            expect(node.description?.value ?? '').toBe('');
        }
        for (const name of names) {
            await expect(
                page.getByRole('button', { name, exact: true }),
            ).toHaveAttribute('title', name);
        }
    });

    test('system preference selection tracks a live OS theme change', async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme: 'light' });
        await page.goto('/');
        await page.getByRole('button', { name: 'System preference' }).click();
        await expect(page.locator('html')).not.toHaveClass(/dark/);

        await page.emulateMedia({ colorScheme: 'dark' });
        await expect(page.locator('html')).toHaveClass(/dark/);

        // Live OS tracking stops once an explicit theme is picked.
        await page.getByRole('button', { name: 'Light mode' }).click();
        await page.emulateMedia({ colorScheme: 'light' });
        await expect(page.locator('html')).not.toHaveClass(/dark/);
        await page.emulateMedia({ colorScheme: 'dark' });
        await expect(page.locator('html')).not.toHaveClass(/dark/);
    });

    test('color-scheme follows the theme toggle, not the OS, so scrollbars match (issue #530)', async ({
        page,
    }) => {
        const html = page.locator('html');
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.goto('/');
        await page.getByRole('button', { name: 'Light mode' }).click();
        await expect(html).toHaveCSS('color-scheme', 'light');

        await page.emulateMedia({ colorScheme: 'light' });
        await page.getByRole('button', { name: 'Dark mode' }).click();
        await expect(html).toHaveCSS('color-scheme', 'dark');
    });

    test('theme-color follows the theme toggle, not just the OS (issue #507)', async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme: 'light' });
        await page.goto('/');
        await expectThemeColor(page, 'light');

        await page.getByRole('button', { name: 'Dark mode' }).click();
        await expectThemeColor(page, 'dark');

        const mobileToggle = page.locator('#nav-toggle');
        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/principles/"]:visible').click();
        await expect(page).toHaveURL('/principles/');
        await expectThemeColor(page, 'dark');

        await page.reload();
        await expectThemeColor(page, 'dark');

        await page.getByRole('button', { name: 'System preference' }).click();
        await expectThemeColor(page, 'light');
        await page.emulateMedia({ colorScheme: 'dark' });
        await expectThemeColor(page, 'dark');

        await page.getByRole('button', { name: 'Light mode' }).click();
        await expectThemeColor(page, 'light');
    });

    test('an unknown stored theme value follows the OS like System and gets cleared (issue #448)', async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.addInitScript(() => {
            localStorage.setItem('theme', 'system');
        });
        await page.goto('/');

        await expect(page.locator('html')).toHaveClass(/dark/);
        await expect(
            page.getByRole('button', { name: 'System preference' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            await page.evaluate(() => localStorage.getItem('theme')),
        ).toBeNull();
    });

    test('pressed theme button styling follows aria-pressed alone (issue #449)', async ({
        page,
    }) => {
        await page.goto('/');
        const readStyles = () =>
            page.evaluate(() => {
                const resolve = (value: string) => {
                    const probe = document.createElement('div');
                    probe.style.color = value;
                    document.body.append(probe);
                    const color = getComputedStyle(probe).color;
                    probe.remove();
                    return color;
                };
                const accent = resolve('var(--color-accent)');
                const muted = resolve('var(--color-muted)');
                return [...document.querySelectorAll('[data-theme-value]')].map(
                    (btn) => {
                        const style = getComputedStyle(btn);
                        const pressed =
                            btn.getAttribute('aria-pressed') === 'true';
                        return pressed
                            ? style.color === accent &&
                                  style.backgroundColor !== 'rgba(0, 0, 0, 0)'
                            : style.color === muted &&
                                  style.backgroundColor === 'rgba(0, 0, 0, 0)';
                    },
                );
            });

        // Covers both the pre-paint script's and the click handler's state.
        await expect.poll(readStyles).toEqual([true, true, true]);
        await page.getByRole('button', { name: 'Dark mode' }).click();
        await page.mouse.move(0, 0);
        await expect.poll(readStyles).toEqual([true, true, true]);
    });

    test('the pre-paint theme button flip has no transition, later clicks do (issue #672)', async ({
        page,
    }) => {
        // Chromium never fades the flip either way, so this checks the
        // condition Firefox fades on: a transition already set at flip time.
        await page.addInitScript(() => {
            const w = window as Window & { __flipDurations?: string[] };
            w.__flipDurations = [];
            new MutationObserver((records) => {
                for (const { target } of records) {
                    if (
                        target instanceof Element &&
                        target.getAttribute('aria-pressed') === 'true'
                    ) {
                        w.__flipDurations?.push(
                            getComputedStyle(target).transitionDuration,
                        );
                    }
                }
            }).observe(document, {
                subtree: true,
                attributeFilter: ['aria-pressed'],
            });
        });
        await page.goto('/');

        const group = page.getByRole('group', { name: 'Color theme' });
        await expect(group).toHaveAttribute('data-theme-ready', '');
        expect(
            await page.evaluate(
                () =>
                    (window as Window & { __flipDurations?: string[] })
                        .__flipDurations,
            ),
        ).toEqual(['0s']);
        // getAnimations() restyles first, so this sees the fade the click starts.
        const clickTransitions = await page.evaluate(() => {
            const btn = document.querySelector<HTMLElement>(
                '[data-theme-value="dark"]',
            );
            btn?.click();
            return (
                btn
                    ?.getAnimations()
                    .filter((a) => a instanceof CSSTransition)
                    .map((a) => (a as CSSTransition).transitionProperty) ?? []
            );
        });
        expect(clickTransitions).toContain('background-color');
    });

    test('pressed theme button has an accent border, not just a hue change (issue #495)', async ({
        page,
    }) => {
        await page.goto('/');
        const readButtons = () =>
            page.evaluate(() => {
                const probe = document.createElement('div');
                probe.style.color = 'var(--color-accent)';
                document.body.append(probe);
                const accent = getComputedStyle(probe).color;
                probe.remove();
                return [...document.querySelectorAll('[data-theme-value]')].map(
                    (btn) => {
                        const style = getComputedStyle(btn);
                        const box = btn.getBoundingClientRect();
                        const iconBox = btn
                            .querySelector('svg')
                            ?.getBoundingClientRect();
                        if (!iconBox) return null;
                        return {
                            pressed:
                                btn.getAttribute('aria-pressed') === 'true',
                            border: parseFloat(style.borderTopWidth) > 0,
                            accentBorder: style.borderTopColor === accent,
                            size: [box.width, box.height],
                            // The border mustn't push the icon off center.
                            iconCentered:
                                Math.abs(
                                    iconBox.x +
                                        iconBox.width / 2 -
                                        (box.x + box.width / 2),
                                ) < 0.5 &&
                                Math.abs(
                                    iconBox.y +
                                        iconBox.height / 2 -
                                        (box.y + box.height / 2),
                                ) < 0.5,
                        };
                    },
                );
            });
        const expected = (pressedIndex: number) =>
            [0, 1, 2].map((i) => ({
                pressed: i === pressedIndex,
                border: i === pressedIndex,
                accentBorder: i === pressedIndex,
                size: [44, 44],
                iconCentered: true,
            }));

        await expect.poll(readButtons).toEqual(expected(1));
        await page.getByRole('button', { name: 'Dark mode' }).click();
        await page.mouse.move(0, 0);
        await expect.poll(readButtons).toEqual(expected(2));
        await page.getByRole('button', { name: 'Light mode' }).click();
        await page.mouse.move(0, 0);
        await expect.poll(readButtons).toEqual(expected(0));
    });

    for (const colorScheme of ['light', 'dark'] as const) {
        test(`active nav link and pressed theme button keep a visible cue in forced-colors mode, ${colorScheme} scheme (issues #420, #744)`, async ({
            page,
        }) => {
            // Reduced motion stops the mobile menu's entrance animation, which
            // would otherwise move and fade the label mid-screenshot.
            await page.emulateMedia({
                forcedColors: 'active',
                colorScheme,
                reducedMotion: 'reduce',
            });
            // No click: the pre-paint script already presses "System
            // preference", and a click would leave the pointer hovering the
            // button under test. A dark scheme adds `.dark` through it.
            await page.goto('/work/');
            if (colorScheme === 'dark') {
                await expect(page.locator('html')).toHaveClass(/dark/);
            }

            // Forced colors repaints non-system colors, so the cues only
            // survive if they resolve to the system colors themselves.
            await expect
                .poll(() =>
                    page.evaluate(() => {
                        const resolve = (systemColor: string) => {
                            const probe = document.createElement('div');
                            probe.style.backgroundColor = systemColor;
                            document.body.append(probe);
                            const value =
                                getComputedStyle(probe).backgroundColor;
                            probe.remove();
                            return value;
                        };
                        const highlight = resolve('Highlight');
                        const highlightText = resolve('HighlightText');
                        const links = [
                            ...document.querySelectorAll('a[data-nav-link]'),
                        ];
                        const pressed = document.querySelector(
                            '[data-theme-value][aria-pressed="true"]',
                        );
                        if (!pressed) return null;
                        const pressedStyle = getComputedStyle(pressed);
                        return {
                            // A Highlight border on the current link only,
                            // not a fill + text pair: Chromium paints a Canvas
                            // backplate behind text, which hid the label on a
                            // Highlight fill (issue #744).
                            currentLink:
                                links.some((a) =>
                                    a.hasAttribute('aria-current'),
                                ) &&
                                links.every((a) => {
                                    const style = getComputedStyle(a);
                                    const bordered =
                                        parseFloat(style.borderTopWidth) > 0 &&
                                        style.borderTopColor === highlight;
                                    return (
                                        bordered ===
                                        a.hasAttribute('aria-current')
                                    );
                                }),
                            pressedBackground:
                                pressedStyle.backgroundColor === highlight,
                            pressedText: pressedStyle.color === highlightText,
                            // Only the pressed segment gets a border, so
                            // forced colors doesn't outline all three (issue
                            // #495).
                            bordered: [
                                ...document.querySelectorAll(
                                    '[data-theme-value]',
                                ),
                            ].map(
                                (btn) =>
                                    parseFloat(
                                        getComputedStyle(btn).borderTopWidth,
                                    ) > 0,
                            ),
                        };
                    }),
                )
                .toEqual({
                    currentLink: true,
                    pressedBackground: true,
                    pressedText: true,
                    bordered: [false, true, false],
                });

            const toggle = page.locator('#nav-toggle');
            if (await toggle.isVisible()) {
                await toggle.click();
                await page.mouse.move(0, 0);
            }
            const link = page
                .locator('a[data-nav-link][aria-current]')
                .filter({ visible: true });
            await expect(link).toHaveCount(1);
            await expect(link).toHaveText('Work');
            // Computed styles can't show the backplate, so read the label's
            // rendered pixels: the glyph color must show up in its text box
            // and differ clearly from the box's dominant (backplate) color.
            const { textBox, glyph } = await link.evaluate((a) => {
                const range = document.createRange();
                range.selectNodeContents(a);
                const r = range.getBoundingClientRect();
                const probe = document.createElement('canvas').getContext('2d');
                if (!probe) throw new Error('no 2d context');
                probe.fillStyle = getComputedStyle(a).color;
                probe.fillRect(0, 0, 1, 1);
                return {
                    textBox: {
                        x: r.x,
                        y: r.y,
                        width: r.width,
                        height: r.height,
                    },
                    glyph: [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)],
                };
            });
            const png = await page.screenshot({ clip: textBox });
            const { data, info } = await sharp(png)
                .removeAlpha()
                .raw()
                .toBuffer({ resolveWithObject: true });
            const pixels: number[][] = [];
            const counts = new Map<string, number>();
            for (let i = 0; i < data.length; i += info.channels) {
                const pixel = [data[i]!, data[i + 1]!, data[i + 2]!];
                pixels.push(pixel);
                const key = pixel.join();
                counts.set(key, (counts.get(key) ?? 0) + 1);
            }
            const distance = (a: number[], b: number[]) =>
                a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0);
            const [dominant] = [...counts.entries()].sort(
                (a, b) => b[1] - a[1],
            )[0]!;
            const backplate = dominant.split(',').map(Number);
            expect(distance(glyph, backplate)).toBeGreaterThan(200);
            expect(pixels.some((p) => distance(p, glyph) < 30)).toBe(true);
        });
    }

    test('dark mode persists across client-side navigation', async ({
        page,
    }) => {
        await page.goto('/');

        await page.getByRole('button', { name: 'Dark mode' }).click();
        await expect(page.locator('html')).toHaveClass(/dark/);

        const mobileToggle = page.locator('#nav-toggle');
        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/principles/"]:visible').click();
        await expect(page).toHaveURL('/principles/');
        await expect(page.locator('html')).toHaveClass(/dark/);
        await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
    });

    test('theme still applies and toggles when localStorage is blocked (issue #398)', async ({
        page,
    }) => {
        // Mimics a "block all site data" browser setting.
        await page.addInitScript(() => {
            Object.defineProperty(window, 'localStorage', {
                configurable: true,
                get() {
                    throw new DOMException('Storage blocked', 'SecurityError');
                },
            });
        });

        await page.emulateMedia({ colorScheme: 'dark' });
        await page.goto('/');
        const html = page.locator('html');
        await expect(html).toHaveClass(/dark/);
        await expect(
            page.getByRole('button', { name: 'System preference' }),
        ).toHaveAttribute('aria-pressed', 'true');

        await page.getByRole('button', { name: 'Light mode' }).click();
        await expect(html).not.toHaveClass(/dark/);
        await expect(
            page.getByRole('button', { name: 'Light mode' }),
        ).toHaveAttribute('aria-pressed', 'true');

        // The unsaved choice must survive a client-side navigation too.
        const mobileToggle = page.locator('#nav-toggle');
        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/principles/"]:visible').click();
        await expect(page).toHaveURL('/principles/');
        await expect(html).not.toHaveClass(/dark/);
        await expectThemeColor(page, 'light');
    });

    test('an unsaved theme choice outlives a stale stored one when only writes fail (issue #398)', async ({
        page,
    }) => {
        // Reads still work, so BaseLayout's after-swap reapplies the stale 'dark'.
        await page.addInitScript(() => {
            localStorage.setItem('theme', 'dark');
            const fail = () => {
                throw new DOMException('Quota exceeded', 'QuotaExceededError');
            };
            Storage.prototype.setItem = fail;
            Storage.prototype.removeItem = fail;
        });

        await page.emulateMedia({ colorScheme: 'light' });
        await page.goto('/');
        const html = page.locator('html');
        await expect(html).toHaveClass(/dark/);

        await page.getByRole('button', { name: 'Light mode' }).click();
        await expect(html).not.toHaveClass(/dark/);

        const mobileToggle = page.locator('#nav-toggle');
        if (await mobileToggle.isVisible()) {
            await mobileToggle.click();
        }
        await page.locator('nav a[href="/principles/"]:visible').click();
        await expect(page).toHaveURL('/principles/');
        await expect(html).not.toHaveClass(/dark/);
        await expectThemeColor(page, 'light');
    });

    test('mobile nav closes on Escape and returns focus to the toggle', async ({
        page,
    }) => {
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        test.skip(
            !(await mobileToggle.isVisible()),
            'mobile-only nav toggle not visible on this viewport',
        );

        await mobileToggle.click();
        await expect(page.locator('#mobile-nav')).toBeVisible();

        await page.keyboard.press('Escape');
        await expect(page.locator('#mobile-nav')).toBeHidden();
        await expect(mobileToggle).toHaveAttribute('aria-expanded', 'false');
        await expect(mobileToggle).toBeFocused();
    });

    test('opening and closing the mobile nav leaves a scrolled page where it was (issue #453)', async ({
        page,
    }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto('/about/');
        const mobileToggle = page.locator('#nav-toggle');
        test.skip(
            !(await mobileToggle.isVisible()),
            'mobile-only nav toggle not visible on this viewport',
        );
        const scrollY = () => page.evaluate(() => window.scrollY);
        await page.evaluate(() => window.scrollTo(0, 500));
        expect(await scrollY()).toBe(500);

        // locator.click() scrolls the toggle into view before clicking.
        await mobileToggle.click();
        await expect(page.locator('#mobile-nav')).toBeVisible();
        expect(await scrollY()).toBe(500);

        await page.keyboard.press('Tab');
        await expect(page.locator('#mobile-nav a').first()).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(mobileToggle).toBeFocused();
        expect(await scrollY()).toBe(500);
    });

    test('tabbing into the sticky header leaves a scrolled page where it was (issue #453)', async ({
        page,
    }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto('/about/');
        await page.evaluate(() => window.scrollTo(0, 500));
        await page
            .locator('#site-header a')
            .first()
            .evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));

        await page.keyboard.press('Tab');
        expect(
            await page.evaluate(() =>
                document
                    .getElementById('site-header')
                    ?.contains(document.activeElement),
            ),
        ).toBe(true);
        expect(await page.evaluate(() => window.scrollY)).toBe(500);
    });

    test('mobile nav closes when clicking outside it', async ({ page }) => {
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        test.skip(
            !(await mobileToggle.isVisible()),
            'mobile-only nav toggle not visible on this viewport',
        );

        await mobileToggle.click();
        await expect(page.locator('#mobile-nav')).toBeVisible();

        // The backdrop, not page content, receives the "outside" click now.
        await clickBackdropBelowMenu(page);
        await expect(page.locator('#mobile-nav')).toBeHidden();
        await expect(mobileToggle).toHaveAttribute('aria-expanded', 'false');
    });

    test('a close request (Android Back) closes the mobile nav (issue #547)', async ({
        page,
    }) => {
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        test.skip(
            !(await mobileToggle.isVisible()),
            'mobile-only nav toggle not visible on this viewport',
        );
        test.skip(
            !(await page.evaluate(() => 'CloseWatcher' in window)),
            'needs CloseWatcher',
        );

        await mobileToggle.click();
        await expect(page.locator('#mobile-nav')).toBeVisible();

        // Chromium's desktop close request is Escape; hiding its keydown
        // from the page leaves only the close-request path to close the menu.
        await page.evaluate(() =>
            window.addEventListener(
                'keydown',
                (event) => {
                    if (event.key === 'Escape')
                        event.stopImmediatePropagation();
                },
                { capture: true },
            ),
        );
        await page.keyboard.press('Escape');
        await expect(page.locator('#mobile-nav')).toBeHidden();
        await expect(mobileToggle).toHaveAttribute('aria-expanded', 'false');
        await expect(mobileToggle).toBeFocused();
        await expect(page.locator('#main-content')).not.toHaveAttribute(
            'inert',
        );

        // Closed by another path, the menu must not leave a watcher behind
        // to swallow the next Back.
        await mobileToggle.click();
        await clickBackdropBelowMenu(page);
        await expect(page.locator('#mobile-nav')).toBeHidden();
        const logo = page.locator('#site-header a[href="/"]').first();
        await logo.focus();
        await page.keyboard.press('Escape');
        await expect(logo).toBeFocused();
    });

    test('mobile nav backdrop appears while the menu is open and disappears once it closes', async ({
        page,
    }) => {
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        test.skip(
            !(await mobileToggle.isVisible()),
            'mobile-only nav toggle not visible on this viewport',
        );

        const backdrop = page.locator('#mobile-nav-backdrop');
        await expect(backdrop).toBeHidden();

        await mobileToggle.click();
        await expect(backdrop).toBeVisible();

        await mobileToggle.click();
        await expect(backdrop).toBeHidden();
    });

    test('mobile nav scrolls its last link into view on a short viewport while the page stays locked (issue #388)', async ({
        page,
    }) => {
        // 400% zoom of 1280×1024.
        await page.setViewportSize({ width: 320, height: 256 });
        await page.goto('/about/');
        await page.locator('#nav-toggle').focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#mobile-nav')).toBeVisible();

        const contact = page.locator('#mobile-nav a[href="/contact/"]');
        for (let i = 0; i < 10; i++) {
            if (await contact.evaluate((el) => el === document.activeElement))
                break;
            await page.keyboard.press('Tab');
        }
        await expect(contact).toBeFocused();

        const header = await page.locator('#site-header').boundingBox();
        const link = await contact.boundingBox();
        expect(header).not.toBeNull();
        expect(link).not.toBeNull();
        if (!header || !link) return;
        expect(link.y).toBeGreaterThanOrEqual(header.y + header.height);
        expect(link.y + link.height).toBeLessThanOrEqual(256);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);

        await page.keyboard.press('Enter');
        await expect(page).toHaveURL('/contact/');
    });

    test('header logo and its focus ring stay clear of the theme toggle at 320px (issue #390)', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto('/');
        // Fallback-font metrics would wrap the logo regardless of the layout.
        await page.evaluate(() => document.fonts.ready);
        const logo = page.getByRole('link', { name: 'Philipp Storl, home' });
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await expect(logo).toBeFocused();

        const toggle = await page
            .getByRole('group', { name: 'Color theme' })
            .boundingBox();
        expect(toggle).not.toBeNull();
        if (!toggle) return;

        const layout = await logo.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return {
                logoRight: rect.right,
                logoWidth: rect.width,
                logoHeight: rect.height,
                lineHeight: parseFloat(style.lineHeight),
                ringRight:
                    rect.right +
                    parseFloat(style.outlineOffset) +
                    parseFloat(style.outlineWidth),
                scrollWidth: document.documentElement.scrollWidth,
            };
        });
        expect(toggle.x - layout.logoRight).toBeGreaterThanOrEqual(8);
        expect(layout.ringRight).toBeLessThan(toggle.x);
        expect(
            layout.logoHeight,
            `logo wrapped (width ${layout.logoWidth}px, toggle at ${toggle.x}px)`,
        ).toBeLessThanOrEqual(layout.lineHeight);
        expect(layout.scrollWidth).toBeLessThanOrEqual(320);
    });

    for (const [width, fontSize] of [
        [320, 20],
        [320, 24],
        [360, 20],
        [390, 24],
    ] as const) {
        test(`menu button stays on screen at ${width}px with a ${fontSize}px default font (issue #748)`, async ({
            page,
        }) => {
            await setDefaultFontSize(page, fontSize);
            await page.setViewportSize({ width, height: 640 });
            await page.goto('/');
            await page.evaluate(() => document.fonts.ready);

            const toggle = page.locator('#nav-toggle');
            const box = await toggle.boundingBox();
            expect(box).not.toBeNull();
            if (!box) return;
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(width);
            expect(
                await page.evaluate(
                    () =>
                        document.documentElement.scrollWidth -
                        document.documentElement.clientWidth,
                ),
            ).toBe(0);

            // The theme toggle moved into the menu rather than off the row.
            const theme = page.getByRole('group', { name: 'Color theme' });
            await expect(theme).toBeHidden();
            await toggle.click();
            await expect(page.locator('#mobile-nav')).toContainText('Contact');
            await expect(
                page.locator('#mobile-nav').locator(theme),
            ).toBeVisible();
            await page.getByRole('button', { name: 'Dark mode' }).click();
            await expect(page.locator('html')).toHaveClass(/\bdark\b/);

            // And back into the header once the row has room again.
            await page.setViewportSize({ width: 700, height: 640 });
            await expect(
                page.locator('#site-header > div').locator(theme),
            ).toBeVisible();
        });
    }

    test('a focused theme button hands focus to the menu button when it moves into the menu (issue #748)', async ({
        page,
    }) => {
        await setDefaultFontSize(page, 24);
        await page.setViewportSize({ width: 700, height: 640 });
        await page.goto('/');
        const dark = page.getByRole('button', { name: 'Dark mode' });
        await dark.focus();
        await page.setViewportSize({ width: 390, height: 640 });
        await expect(page.locator('#nav-toggle')).toBeFocused();

        // With the menu open the button stays visible, so it keeps focus.
        await page.locator('#nav-toggle').click();
        await dark.focus();
        await page.setViewportSize({ width: 700, height: 640 });
        await expect(dark).toBeFocused();
    });

    test('no page crosses the viewport edge at 320px with a 24px default font (issue #748)', async ({
        page,
    }) => {
        test.slow();
        await setDefaultFontSize(page, 24);
        await page.setViewportSize({ width: 320, height: 640 });
        for (const { reportedPath, gotoPath } of pages) {
            await page.goto(gotoPath);
            await page.evaluate(() => document.fonts.ready);
            const result = await page.evaluate(() => {
                document.querySelectorAll('details').forEach((d) => {
                    d.open = true;
                });
                const vw = document.documentElement.clientWidth;
                const offenders: string[] = [];
                const describe = (el: Element) =>
                    `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} "${(el.textContent ?? '').trim().slice(0, 30)}"`;
                const skip = (el: Element) =>
                    el.closest('.sr-only, astro-dev-toolbar') !== null;
                for (const el of document.querySelectorAll('body *')) {
                    if (skip(el)) continue;
                    const rect = el.getBoundingClientRect();
                    if (rect.width === 0) continue;
                    if (rect.left < -0.5 || rect.right > vw + 0.5) {
                        offenders.push(`box ${describe(el)}`);
                    }
                    // Words clipped inside an overflow-hidden card count too;
                    // truncate's ellipsis is deliberate.
                    const style = getComputedStyle(el);
                    if (
                        style.overflowX !== 'visible' &&
                        style.textOverflow !== 'ellipsis' &&
                        !el.matches('img, picture, [class*="aspect-"]') &&
                        el.scrollWidth > el.clientWidth + 1
                    ) {
                        offenders.push(`clipped ${describe(el)}`);
                    }
                }
                const walker = document.createTreeWalker(
                    document.body,
                    NodeFilter.SHOW_TEXT,
                );
                for (
                    let node = walker.nextNode();
                    node;
                    node = walker.nextNode()
                ) {
                    const parent = node.parentElement;
                    // Truncate's clipped text runs past its ellipsis by design.
                    if (!parent || skip(parent) || parent.closest('.truncate'))
                        continue;
                    const range = document.createRange();
                    range.selectNodeContents(node);
                    for (const rect of range.getClientRects()) {
                        if (rect.width > 0 && rect.right > vw + 0.5) {
                            offenders.push(`text ${describe(parent)}`);
                        }
                    }
                }
                return {
                    overflow: document.documentElement.scrollWidth - vw,
                    offenders: [...new Set(offenders)],
                };
            });
            expect(result.offenders, reportedPath).toEqual([]);
            expect(result.overflow, reportedPath).toBe(0);
        }
    });

    test('header fits a sixth nav link at 768px with the logo on one line (issue #538)', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 768, height: 1024 });
        await page.goto('/');
        await page.evaluate(() => document.fonts.ready);
        const logo = page.getByRole('link', { name: 'Philipp Storl, home' });
        const nav = page.getByRole('navigation', { name: 'Main navigation' });
        await expect(nav).toBeVisible();

        // Five links fit at any gap; a sixth (e.g. Blog) is what wrapped the logo.
        if (navItems.length < 6) {
            await nav
                .locator('li')
                .last()
                .evaluate((li) => {
                    const extra = li.cloneNode(true) as HTMLElement;
                    const link = extra.querySelector('a');
                    if (link) link.textContent = 'Blog';
                    li.before(extra);
                });
        }
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await expect(logo).toBeFocused();

        const layout = await logo.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            const links = [
                ...document.querySelectorAll(
                    'nav[aria-label="Main navigation"] a',
                ),
            ].map((a) => a.getBoundingClientRect());
            const firstLink = links[0];
            const ringExtent =
                parseFloat(style.outlineOffset) +
                parseFloat(style.outlineWidth);
            return {
                // Smallest gap between one link's focus ring and the next
                // link's box, which a current or hovered fill paints (#726).
                linkRingClearance: Math.min(
                    ...links
                        .slice(1)
                        .map(
                            (rect, i) =>
                                rect.left - (links[i]?.right ?? 0) - ringExtent,
                        ),
                ),
                logoRight: rect.right,
                logoWidth: rect.width,
                logoHeight: rect.height,
                lineHeight: parseFloat(style.lineHeight),
                ringExtent,
                firstLinkLeft: firstLink?.left ?? 0,
                scrollWidth: document.documentElement.scrollWidth,
            };
        });
        const navBox = await nav.boundingBox();
        const toggle = await page
            .getByRole('group', { name: 'Color theme' })
            .boundingBox();
        expect(navBox).not.toBeNull();
        expect(toggle).not.toBeNull();
        if (!navBox || !toggle) return;
        expect(
            layout.logoHeight,
            `logo wrapped (width ${layout.logoWidth}px, first link at ${layout.firstLinkLeft}px)`,
        ).toBeLessThanOrEqual(layout.lineHeight);
        // Each focus ring (shared global rule) clears its neighbor's box.
        expect(layout.logoRight + layout.ringExtent).toBeLessThan(
            layout.firstLinkLeft,
        );
        expect(navBox.x + navBox.width).toBeLessThan(toggle.x);
        expect(layout.linkRingClearance).toBeGreaterThanOrEqual(0);
        expect(layout.scrollWidth).toBeLessThanOrEqual(768);
    });

    test('mobile nav keeps keyboard focus out of background content while open (issue #231)', async ({
        page,
    }) => {
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        test.skip(
            !(await mobileToggle.isVisible()),
            'mobile-only nav toggle not visible on this viewport',
        );

        await mobileToggle.click();
        await expect(page.locator('#mobile-nav')).toBeVisible();
        await expect(page.locator('#main-content')).toHaveAttribute(
            'inert',
            '',
        );
        await expect(page.locator('#site-footer')).toHaveAttribute('inert', '');

        for (let i = 0; i < 8; i++) {
            await page.keyboard.press('Tab');
            const escapedToBackground = await page.evaluate(() => {
                const el = document.activeElement;
                if (!el) return false;
                return (
                    !!el.closest('#skip-link') ||
                    !!el.closest('#main-content') ||
                    !!el.closest('#site-footer')
                );
            });
            expect(escapedToBackground).toBe(false);
        }

        await page.keyboard.press('Escape');
        await expect(page.locator('#main-content')).not.toHaveAttribute(
            'inert',
        );
        await expect(page.locator('#site-footer')).not.toHaveAttribute('inert');
    });

    test('mobile nav inert scoping still targets the live main/footer after a client-side navigation (issue #231)', async ({
        page,
    }) => {
        // Not transition:persist'ed -- a soft nav swaps in fresh nodes;
        // caching the originals would toggle inert on stale ones.
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        test.skip(
            !(await mobileToggle.isVisible()),
            'mobile-only nav toggle not visible on this viewport',
        );

        await mobileToggle.click();
        await page.locator('nav a[href="/about/"]:visible').click();
        await expect(page).toHaveURL('/about/');

        await mobileToggle.click();
        await expect(page.locator('#mobile-nav')).toBeVisible();
        await expect(page.locator('#main-content')).toHaveAttribute(
            'inert',
            '',
        );
        await expect(page.locator('#site-footer')).toHaveAttribute('inert', '');

        await page.keyboard.press('Escape');
        await expect(page.locator('#main-content')).not.toHaveAttribute(
            'inert',
        );
        await expect(page.locator('#site-footer')).not.toHaveAttribute('inert');
    });

    test('resizing past md with the mobile nav open releases the inert background (issue #231)', async ({
        page,
    }) => {
        // inert has no media-query fallback, so only the min-width listener undoes it.
        await page.setViewportSize({ width: 393, height: 800 });
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        await mobileToggle.click();
        await expect(page.locator('#main-content')).toHaveAttribute(
            'inert',
            '',
        );

        await page.setViewportSize({ width: 1024, height: 800 });
        await expect(mobileToggle).toHaveAttribute('aria-expanded', 'false');
        for (const id of ['skip-link', 'main-content', 'site-footer']) {
            await expect(page.locator(`#${id}`)).not.toHaveAttribute('inert');
        }
    });

    test('a larger browser font size moves every md check with the breakpoint (issue #549)', async ({
        page,
    }) => {
        // md is 48rem, so at a 20px default font the hamburger layout runs to 960px.
        await setDefaultFontSize(page, 20);
        await page.setViewportSize({ width: 900, height: 800 });
        await page.goto('/about/');
        const mobileToggle = page.locator('#nav-toggle');
        await mobileToggle.click();
        await expect(page.locator('#main-content')).toHaveAttribute(
            'inert',
            '',
        );
        await expect(page.locator('html')).toHaveCSS('overflow', 'hidden');

        await page.setViewportSize({ width: 1000, height: 800 });
        await expect(mobileToggle).toHaveAttribute('aria-expanded', 'false');
        for (const id of ['skip-link', 'main-content', 'site-footer']) {
            await expect(page.locator(`#${id}`)).not.toHaveAttribute('inert');
        }
    });

    test('mobile nav closes when a client-side navigation swaps the page underneath it', async ({
        page,
    }) => {
        await page.goto('/');
        const mobileToggle = page.locator('#nav-toggle');
        test.skip(
            !(await mobileToggle.isVisible()),
            'mobile-only nav toggle not visible on this viewport',
        );

        await mobileToggle.click();
        await page.locator('nav a[href="/about/"]:visible').click();
        await expect(page).toHaveURL('/about/');

        await mobileToggle.click();
        await expect(page.locator('#mobile-nav')).toBeVisible();
        await page.goBack();
        await expect(page).toHaveURL('/');

        await expect(page.locator('#mobile-nav')).toBeHidden();
        await expect(page.locator('#main-content')).not.toHaveAttribute(
            'inert',
        );
        await expect(page.locator('#skip-link')).not.toHaveAttribute('inert');
    });

    test('reverse-tabbing never leaves the focused element hidden under the sticky header (issue #333)', async ({
        page,
    }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto('/');
        await page.locator('#site-footer a').last().focus();

        const obscured: string[] = [];
        let reachedHeader = false;
        for (let i = 0; i < 200 && !reachedHeader; i++) {
            await page.keyboard.press('Shift+Tab');
            const result = await page.evaluate(() => {
                const el = document.activeElement;
                const header = document.getElementById('site-header');
                if (!el || !header || el === document.body) return 'done';
                if (header.contains(el)) return 'done';
                const { bottom } = el.getBoundingClientRect();
                if (bottom > header.getBoundingClientRect().bottom) return null;
                return (
                    el.textContent?.trim().slice(0, 40) ||
                    el.getAttribute('aria-label') ||
                    el.tagName
                );
            });
            if (result === 'done') reachedHeader = true;
            else if (result !== null) obscured.push(result);
        }
        // Fails loudly if the walk never got back to the top of the page.
        expect(reachedHeader).toBe(true);
        expect(obscured).toEqual([]);
    });

    for (const { reportedPath, gotoPath } of pages) {
        test(`skip link moves keyboard focus to main content on ${reportedPath}`, async ({
            page,
        }) => {
            await page.goto(gotoPath);
            await page.keyboard.press('Tab');
            const skip = page.getByText('Skip to main content');
            await expect(skip).toBeFocused();
            // Focused but painted under the sticky header would be invisible (issue #656).
            await expect
                .poll(() =>
                    skip.evaluate((el) => {
                        const b = el.getBoundingClientRect();
                        return el.contains(
                            document.elementFromPoint(
                                b.x + b.width / 2,
                                b.y + b.height / 2,
                            ),
                        );
                    }),
                )
                .toBe(true);
            await page.keyboard.press('Enter');
            await expect(page.locator('#main-content')).toBeFocused();
        });
    }

    test('skip link is unreachable while the mobile nav is open and works again once closed (issue #337)', async ({
        page,
    }) => {
        await page.goto('/about/');
        const mobileToggle = page.locator('#nav-toggle');
        test.skip(
            !(await mobileToggle.isVisible()),
            'mobile-only nav toggle not visible on this viewport',
        );
        const skipLink = page.locator('#skip-link');
        const logo = page.getByRole('link', { name: 'Philipp Storl, home' });

        await mobileToggle.click();
        await expect(skipLink).toHaveAttribute('inert', '');

        // Its target is inert while open, so activating it would strand focus on <body>.
        await logo.focus();
        await page.keyboard.press('Shift+Tab');
        const escapedToBackground = await page.evaluate(
            () =>
                !!document.activeElement?.closest(
                    '#skip-link, #main-content, #site-footer',
                ),
        );
        expect(escapedToBackground).toBe(false);

        await page.keyboard.press('Escape');
        await expect(skipLink).not.toHaveAttribute('inert');
        await logo.focus();
        await page.keyboard.press('Shift+Tab');
        await expect(skipLink).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('#main-content')).toBeFocused();
    });
});

// Issue #421: without JS the hamburger can't open, so a noscript: fallback
// shows #mobile-nav in flow below md.
test.describe('Navigation without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    for (const width of [320, 393]) {
        for (const path of [
            '/contact/',
            '/privacy/',
            '/this-page-does-not-exist/',
        ]) {
            test(`${path} shows every section link at ${width}px`, async ({
                page,
            }, testInfo) => {
                test.skip(testInfo.project.name !== 'mobile', 'phone widths');
                await page.setViewportSize({ width, height: 800 });
                await page.goto(path);

                await expect(page.locator('#nav-toggle')).toBeHidden();
                await expect(
                    page.getByRole('group', { name: 'Color theme' }),
                ).toBeHidden();
                // The scroll lock and backdrop key off classes only JS removes.
                await expect(page.locator('#mobile-nav-backdrop')).toBeHidden();
                // A sticky (or fixed) header would pin the open nav over most of the viewport.
                await expect(page.locator('#site-header')).toHaveCSS(
                    'position',
                    'relative',
                );
                const root = await page.locator('html').evaluate((html) => ({
                    overflow: getComputedStyle(html).overflow,
                    scrollPaddingTop: getComputedStyle(html).scrollPaddingTop,
                    fits: html.scrollWidth <= html.clientWidth,
                }));
                expect(root.overflow).not.toBe('hidden');
                // The header isn't sticky here, so anchors shouldn't stop short of it.
                expect(root.scrollPaddingTop).toBe('0px');
                expect(root.fits).toBe(true);
                // Nor should the header's negative scroll-margin from #453 apply.
                await expect(
                    page.getByRole('link', { name: 'Philipp Storl, home' }),
                ).toHaveCSS('scroll-margin-top', '0px');

                const nav = page.locator('#mobile-nav');
                for (const { href } of navItems) {
                    const link = nav.locator(`a[href="${href}"]`);
                    await expect(link).toBeVisible();
                    await link.click({ trial: true });
                }
                await nav.locator('a[href="/work/"]').click();
                await expect(page).toHaveURL('/work/');
            });
        }
    }

    test('a larger browser font size keeps the no-JS scroll padding at 0 below md (issue #549)', async ({
        page,
    }) => {
        await setDefaultFontSize(page, 20);
        await page.setViewportSize({ width: 900, height: 800 });
        await page.goto('/contact/');
        await expect(page.locator('#site-header')).toHaveCSS(
            'position',
            'relative',
        );
        await expect(page.locator('html')).toHaveCSS(
            'scroll-padding-top',
            '0px',
        );
    });

    test('desktop keeps its inline nav and hides the inert theme toggle', async ({
        page,
    }, testInfo) => {
        test.skip(testInfo.project.name !== 'chromium', 'desktop width');
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/contact/');
        await expect(page.locator('#mobile-nav')).toBeHidden();
        await expect(
            page.getByRole('navigation', { name: 'Main navigation' }),
        ).toBeVisible();
        await expect(
            page.getByRole('group', { name: 'Color theme' }),
        ).toBeHidden();
    });
});
