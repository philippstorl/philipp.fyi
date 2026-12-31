import { test, expect } from '@playwright/test';
import { career } from '../src/data/career';
import { getCaseStudySlugs } from '../src/utils/career';

test.describe('About page', () => {
    test('shows heading, bio, and facts', async ({ page }) => {
        await page.goto('/about/');
        await expect(
            page.getByRole('heading', { level: 1, name: 'About' }),
        ).toBeVisible();
        await expect(
            page.getByRole('img', { name: /^Philipp Storl holding/ }),
        ).toBeVisible();
        await expect(page.getByText('Based').first()).toBeVisible();
        await expect(
            page.getByText('Chemnitz / Leipzig area, Germany', {
                exact: true,
            }),
        ).toBeVisible();
    });

    test('shows the career timeline with dates and case-study links', async ({
        page,
    }) => {
        await page.goto('/about/');
        const timeline = page.getByRole('region', { name: 'Experience' });
        await expect(timeline.getByRole('heading', { level: 3 })).toHaveText([
            'octonomy',
            'Staffbase',
        ]);
        await expect(timeline.getByRole('heading', { level: 4 })).toHaveText([
            'Principal Web Engineer',
            'Principal Web Developer',
            'Team Lead Web Development',
            'Lead Web Developer',
            'Senior Web Developer',
        ]);
        // The sr-only comma stands in for the aria-hidden middot (#759).
        await expect(timeline).toContainText(
            'Mar 2018 – Sep 2026, · 8 years 7 months',
        );
        await expect(timeline.locator('time').first()).toHaveAttribute(
            'datetime',
            '2026-10',
        );
        await expect(timeline).toContainText('Oct 2026 – Present');
        const caseStudyLinks = timeline.locator('a[href^="/work/"]');
        await expect(caseStudyLinks).toHaveCount(
            getCaseStudySlugs(career).length,
        );
        for (const link of await caseStudyLinks.all()) {
            await expect(link).toHaveAttribute('href', /^\/work\/[a-z-]+\/$/);
        }
    });

    test('case-study arrows wrap with the last word of their link', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 700 });
        await page.goto('/about/');
        const links = page.locator(
            'section[aria-labelledby="experience-heading"] a[href^="/work/"]',
        );
        await expect(links).toHaveCount(4);
        // At 320px every title wraps; inline-flex used to park the arrow at
        // the column edge between the lines (#759).
        const placements = await links.evaluateAll((els) =>
            els.map((a) => {
                const range = document.createRange();
                range.selectNodeContents(a.firstChild!);
                const rects = [...range.getClientRects()];
                const last = rects[rects.length - 1]!;
                const arrow = a
                    .querySelector('[aria-hidden="true"]')!
                    .getBoundingClientRect();
                return {
                    lines: new Set(rects.map((r) => Math.round(r.top))).size,
                    gap: Math.round(arrow.left - last.right),
                    sameLine: Math.abs(arrow.top - last.top) < 2,
                };
            }),
        );
        for (const placement of placements) {
            expect(placement.lines).toBeGreaterThan(1);
            expect(placement.sameLine).toBe(true);
            expect(placement.gap).toBeGreaterThanOrEqual(4);
            expect(placement.gap).toBeLessThanOrEqual(8);
        }
    });

    test('role highlights are collapsed until opened, and print expanded', async ({
        page,
    }) => {
        await page.goto('/about/');
        const role = page
            .getByRole('region', { name: 'Experience' })
            .locator('details')
            .filter({ hasText: 'Owned the web tool stack' });
        const highlight = role.getByText(
            'Owned the web tool stack, vendor contracts, and billing.',
        );
        await expect(highlight).toBeHidden();

        await role.getByText('Show 9 highlights').click();
        await expect(highlight).toBeVisible();
        await expect(role.getByText('Hide highlights')).toBeVisible();

        await page.reload();
        await page.emulateMedia({ media: 'print' });
        await expect(highlight).toBeVisible();
        await expect(role.locator('summary')).toBeHidden();
    });

    test('Back from a case study keeps opened highlights and the scroll position', async ({
        page,
    }) => {
        // Guards issue #746: the router re-parsed /about/ with every <details> closed,
        // so the scroll restored with them open landed past the role.
        type MarkedWindow = Window & {
            softNavMarker?: boolean;
            scrollAtClick?: number;
        };
        await page.goto('/about/');
        await page.evaluate(() => {
            (window as MarkedWindow).softNavMarker = true;
        });
        const timeline = page.getByRole('region', { name: 'Experience' });
        const details = timeline
            .locator('details')
            .filter({ hasText: 'Owned the web tool stack' });
        await details.getByText('Show 9 highlights').click();
        await expect(details).toHaveJSProperty('open', true);

        const link = timeline.locator('a[href="/work/storyblok-migration/"]');
        await link.scrollIntoViewIfNeeded();
        await link.evaluate((el) =>
            el.addEventListener('click', () => {
                // The offset the router saves for this entry.
                (window as MarkedWindow).scrollAtClick = window.scrollY;
            }),
        );
        await link.click();
        await expect(page).toHaveURL('/work/storyblok-migration/');

        await page.goBack();
        await expect(page).toHaveURL('/about/');
        expect(
            await page.evaluate(() => (window as MarkedWindow).softNavMarker),
        ).toBe(true);
        await expect(details).toHaveJSProperty('open', true);
        await expect(link).toBeInViewport();
        // The reveal transform may still be settling, so compare scroll offsets, not link tops.
        const [scrollAtClick, scrollAfter] = await page.evaluate(() => [
            (window as MarkedWindow).scrollAtClick ?? NaN,
            window.scrollY,
        ]);
        expect(Math.abs(scrollAfter! - scrollAtClick!)).toBeLessThanOrEqual(1);
        await expect(
            timeline.locator('details').filter({
                hasText: 'Created the web development career track',
            }),
        ).toHaveJSProperty('open', false);
    });

    test('Back keeps opened highlights after a same-page hash link pushed an entry', async ({
        page,
    }) => {
        await page.goto('/about/');
        const details = page
            .getByRole('region', { name: 'Experience' })
            .locator('details')
            .filter({ hasText: 'Owned the web tool stack' });
        await details.getByText('Show 9 highlights').click();
        await expect(details).toHaveJSProperty('open', true);
        await page.locator('#skip-link').focus();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL('/about/#main-content');
        await page.locator('main a[href="/work/storyblok-migration/"]').click();
        await expect(page).toHaveURL('/work/storyblok-migration/');
        await page.goBack();
        await expect(page).toHaveURL('/about/#main-content');
        await expect(details).toHaveJSProperty('open', true);
    });

    test('a new visit to /about/ under a reused history entry starts with highlights closed', async ({
        page,
    }) => {
        const details = page
            .getByRole('region', { name: 'Experience' })
            .locator('details')
            .filter({ hasText: 'Owned the web tool stack' });
        const caseStudyLink = page.locator(
            'main a[href="/work/storyblok-migration/"]',
        );
        await page.goto('/');
        await page.locator('#about a[href="/about/"]').click();
        await expect(page).toHaveURL('/about/');
        await details.getByText('Show 9 highlights').click();
        await caseStudyLink.click();
        await expect(page).toHaveURL('/work/storyblok-migration/');
        await page.goBack();
        await expect(details).toHaveJSProperty('open', true);
        await page.goBack();
        await expect(page).toHaveURL('/');

        // This push reuses the history index the opened /about/ had.
        await page.locator('#about a[href="/about/"]').click();
        await expect(page).toHaveURL('/about/');
        await expect(details).toHaveJSProperty('open', false);
        await caseStudyLink.click();
        await expect(page).toHaveURL('/work/storyblok-migration/');
        await page.goBack();
        await expect(page).toHaveURL('/about/');
        await expect(details).toHaveJSProperty('open', false);
    });

    test('shows the tech stack section', async ({ page }) => {
        await page.goto('/about/');
        await expect(
            page.getByRole('heading', { name: 'How this site is built' }),
        ).toBeVisible();
        await expect(page.getByText('Astro', { exact: true })).toBeVisible();
        await expect(page.getByText('Netlify', { exact: true })).toBeVisible();
    });

    test('"Read more about me" CTA on home links to /about/', async ({
        page,
    }) => {
        await page.goto('/');
        const link = page.locator('#about a[href="/about/"]');
        await expect(link).toBeVisible();
        await link.click();
        await expect(page).toHaveURL('/about/');
    });

    test('links to Work, Principles, and Recommendations', async ({ page }) => {
        await page.goto('/about/');

        const workLink = page.locator('main a[href="/work/"]');
        await expect(workLink).toBeVisible();
        await workLink.click();
        await expect(page).toHaveURL('/work/');

        await page.goto('/about/');
        const principlesLink = page.locator('main a[href="/principles/"]');
        await expect(principlesLink).toBeVisible();
        await principlesLink.click();
        await expect(page).toHaveURL('/principles/');

        await page.goto('/about/');
        const recommendationsLink = page.locator(
            'main a[href="/recommendations/"]',
        );
        await expect(recommendationsLink).toBeVisible();
        await recommendationsLink.click();
        await expect(page).toHaveURL('/recommendations/');
    });

    test('interlink card labels keep their arrow and stay inside the card', async ({
        page,
    }, testInfo) => {
        test.skip(
            testInfo.project.name !== 'chromium',
            'sets its own viewport sizes, so one project covers it',
        );
        // Guards issue #529: "Recommendations" overflowed and its arrow collapsed at 640-767px.
        // Under WCAG 1.4.12 text spacing the unbreakable word may use the padding, not leave the card.
        const textSpacing =
            '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }';
        for (const path of [
            '/about/',
            '/principles/',
            '/recommendations/',
            '/work/',
        ]) {
            await page.goto(path);
            await page.evaluate(() => document.fonts.ready);
            for (const spaced of [false, true]) {
                if (spaced) await page.addStyleTag({ content: textSpacing });
                for (const width of [640, 767, 768]) {
                    await page.setViewportSize({ width, height: 900 });
                    const cards = await page
                        .locator('main a.group.rounded-xl')
                        .evaluateAll((els) =>
                            els.map((card) => {
                                const label =
                                    card.querySelector('p:last-of-type');
                                const text = label
                                    ? [...label.childNodes].find(
                                          (node) =>
                                              node.nodeType ===
                                                  Node.TEXT_NODE &&
                                              node.textContent?.trim(),
                                      )
                                    : undefined;
                                const range = document.createRange();
                                if (text) range.selectNodeContents(text);
                                const arrow = label
                                    ?.querySelector('svg')
                                    ?.getBoundingClientRect();
                                const rect = card.getBoundingClientRect();
                                const style = getComputedStyle(card);
                                const row = card.closest('ul');
                                return {
                                    label: text?.textContent?.trim(),
                                    arrowWidth: arrow?.width,
                                    arrowRight: arrow?.right ?? Infinity,
                                    arrowBottom: arrow?.bottom ?? Infinity,
                                    textRight:
                                        range.getBoundingClientRect().right,
                                    contentRight:
                                        rect.right -
                                        parseFloat(style.paddingRight),
                                    contentBottom:
                                        rect.bottom -
                                        parseFloat(style.paddingBottom),
                                    borderRight: rect.right,
                                    rowOverflows: row
                                        ? row.scrollWidth > row.clientWidth
                                        : true,
                                };
                            }),
                        );
                    expect(cards).toHaveLength(3);
                    for (const card of cards) {
                        const where = `${path} at ${width}px${spaced ? ' with text spacing' : ''}: ${card.label}`;
                        expect(card.label, where).toBeTruthy();
                        expect(card.arrowWidth, where).toBe(16);
                        expect(card.arrowRight, where).toBeLessThanOrEqual(
                            card.contentRight + 0.5,
                        );
                        expect(card.arrowBottom, where).toBeLessThanOrEqual(
                            card.contentBottom + 0.5,
                        );
                        expect(card.textRight, where).toBeLessThanOrEqual(
                            (spaced ? card.borderRight : card.contentRight) +
                                0.5,
                        );
                        expect(card.rowOverflows, where).toBe(false);
                    }
                }
            }
        }
    });
});
