import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Locator, type Page } from '@playwright/test';

// Single source of truth for the gallery size, so a future screenshot
// added/removed from the case study only needs updating here.
const TOTAL_IMAGES = 16;
const counterText = (index: number) => `${index} / ${TOTAL_IMAGES}`;

async function openLightboxOn(page: Page, locator: Locator) {
    await locator.click();
    await expect(page.locator('#lightbox')).toBeVisible();
}

test.describe('Image lightbox', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/work/voices-conference-website/');
    });

    test('opens an image full-size on click, with caption and counter', async ({
        page,
    }) => {
        await openLightboxOn(page, page.locator('.prose figure img').first());

        await expect(page.locator('#lightbox-caption')).toHaveText(
            'Before - April 2020, plain HTML, agency-maintained',
        );
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(1),
        );
    });

    test('only the current slide is exposed to the accessibility tree', async ({
        page,
    }) => {
        // Regression: every slide used to stay in the a11y tree at once.
        await openLightboxOn(page, page.locator('.prose figure img').first());

        const slides = page.locator('.lightbox-slide');
        await expect(slides.nth(0)).not.toHaveAttribute('aria-hidden');
        await expect(slides.nth(1)).toHaveAttribute('aria-hidden', 'true');

        await page.locator('#lightbox-next').click();
        await expect(slides.nth(0)).toHaveAttribute('aria-hidden', 'true');
        await expect(slides.nth(1)).not.toHaveAttribute('aria-hidden');
    });

    test('a slide change announces the new image, not just its caption (issue #670)', async ({
        page,
    }) => {
        await openLightboxOn(page, page.locator('.prose figure img').first());

        const announcement = page.locator('#lightbox-announcement');
        await expect(announcement).toHaveAttribute('aria-live', 'polite');
        // No alt on open: the trigger's name just said it.
        await expect(announcement).toHaveText(
            `Before - April 2020, plain HTML, agency-maintained. Image 1 of ${TOTAL_IMAGES}.`,
        );

        await page.locator('#lightbox-next').click();
        await expect(announcement).toHaveText(
            'VOICES website homepage in August 2020: a blue particle-tunnel hero announcing the 1 October event, with a countdown below.' +
                ' After - August 2020, the first Eleventy build, ahead of the October event.' +
                ` Image 2 of ${TOTAL_IMAGES}.`,
        );
        // The visible caption and counter aren't read a second time.
        const dialogSnapshot = await page.locator('#lightbox').ariaSnapshot();
        expect(dialogSnapshot).not.toContain(counterText(2));
        expect(dialogSnapshot.match(/the first Eleventy build/g)).toHaveLength(
            1,
        );
    });

    test('every slide sets scroll-snap-stop: always (issue #505)', async ({
        page,
    }) => {
        // Checks the style only; without it a quick flick skips screenshots.
        await openLightboxOn(page, page.locator('.prose figure img').first());

        const stops = await page
            .locator('.lightbox-slide')
            .evaluateAll((slides) =>
                slides.map((slide) => getComputedStyle(slide).scrollSnapStop),
            );
        expect(stops).toEqual(Array(TOTAL_IMAGES).fill('always'));
    });

    test('the enlarged image is a full-resolution source, not the downscaled inline one', async ({
        page,
    }) => {
        // Regression: must use full-res data-lightbox-src, not the downscaled inline src.
        const inlineImage = page.locator('.prose figure img').first();
        const [inlineSrc, lightboxSrc] = await Promise.all([
            inlineImage.getAttribute('src'),
            inlineImage.getAttribute('data-lightbox-src'),
        ]);
        expect(lightboxSrc).toBeTruthy();
        expect(lightboxSrc).not.toBe(inlineSrc);

        await openLightboxOn(page, inlineImage);
        await expect(
            page.locator('#lightbox-track img').first(),
        ).toHaveAttribute('src', lightboxSrc!);
    });

    test('opens directly on the clicked image, not an earlier one', async ({
        page,
    }) => {
        // Regression: used to flash slide 0 first. Anchored to a named
        // image, not position, so future images don't break this.
        const year2025 = page
            .locator('.prose')
            .getByAltText('VOICES website homepage in 2025');
        await openLightboxOn(page, year2025);

        await expect(page.locator('#lightbox-caption')).toHaveText(
            '2025 - second rebrand',
        );
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(7),
        );
    });

    test('the gallery spans the whole case study, not just one section', async ({
        page,
    }) => {
        // The EMEA regional screenshot and the region-picker overview live in
        // different sections of the article; next should still flow between them.
        const emea = page
            .locator('.prose')
            .getByAltText('VOICES London (EMEA) homepage, 2026');
        await openLightboxOn(page, emea);
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(13),
        );

        await page.locator('#lightbox-next').click();
        await expect(page.locator('#lightbox-caption')).toHaveText(
            'The hub page that routes to each regional edition',
        );
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(14),
        );
    });

    test('navigates through the gallery with the next button and arrow keys', async ({
        page,
    }) => {
        // Anchored to a named image rather than .first() so this keeps
        // testing prev/next sync, not the article's current opening image.
        const year2022 = page
            .locator('.prose')
            .getByAltText('VOICES website homepage in 2022');
        await openLightboxOn(page, year2022);

        await page.locator('#lightbox-next').click();
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(5),
        );
        await expect(page.locator('#lightbox-caption')).toHaveText('2023');

        await page.keyboard.press('ArrowRight');
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(6),
        );
        await expect(page.locator('#lightbox-caption')).toHaveText('2024');

        await page.keyboard.press('ArrowLeft');
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(5),
        );
        await expect(page.locator('#lightbox-caption')).toHaveText('2023');
    });

    test('a quick next right after opening never jumps back a slide', async ({
        page,
    }) => {
        // Regression (#397): a scroll-sync reading queued by the opening
        // scroll reset the index goTo() had just set.
        const runs = await page
            .locator('.prose')
            .getByAltText('VOICES website homepage in 2022')
            .evaluate(async (img: HTMLElement) => {
                const dialog = document.getElementById(
                    'lightbox',
                ) as HTMLDialogElement;
                const track = document.getElementById('lightbox-track')!;
                const next = document.getElementById('lightbox-next')!;
                const counter = document.getElementById('lightbox-counter')!;
                const wait = (ms: number) =>
                    new Promise((resolve) => setTimeout(resolve, ms));
                const results: { seen: string[]; slide: number }[] = [];
                // 0ms hits a pending scrollend, ~76ms the debounce timer.
                for (const delay of [0, 40, 76]) {
                    const seen: string[] = [];
                    const observer = new MutationObserver(() =>
                        seen.push(counter.textContent ?? ''),
                    );
                    observer.observe(counter, { childList: true });
                    img.click();
                    await wait(delay);
                    next.click();
                    await wait(150);
                    next.click();
                    await wait(900);
                    observer.disconnect();
                    results.push({
                        seen,
                        slide:
                            Math.round(track.scrollLeft / track.clientWidth) +
                            1,
                    });
                    dialog.close();
                    // Let the close event's focus restore run before reopening.
                    await wait(50);
                }
                return results;
            });
        for (const { seen, slide } of runs) {
            expect(seen).toEqual([
                counterText(4),
                counterText(5),
                counterText(6),
            ]);
            expect(slide).toBe(6);
        }
    });

    test('the open lightbox has no axe violations', async ({ page }) => {
        // Regression (#299): the scroll track failed scrollable-region-focusable.
        await openLightboxOn(page, page.locator('.prose figure img').first());

        const results = await new AxeBuilder({ page })
            .include('#lightbox')
            .analyze();
        expect(results.violations).toEqual([]);
    });

    test('the dialog uses a dark color-scheme in the light theme too (issue #530)', async ({
        page,
    }) => {
        // It's black in both themes, so its track scrollbar must be dark.
        await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
        await openLightboxOn(page, page.locator('.prose figure img').first());
        await expect(page.locator('#lightbox')).toHaveCSS(
            'color-scheme',
            'dark',
        );
        await expect(page.locator('#lightbox-track')).toHaveCSS(
            'color-scheme',
            'dark',
        );
    });

    test('controls keep a visible edge in forced-colors mode (issue #451)', async ({
        page,
    }) => {
        await page.emulateMedia({ forcedColors: 'active' });
        await openLightboxOn(page, page.locator('.prose figure img').nth(1));

        // Forced colors drops the ring (a box-shadow) and repaints the fill,
        // so only a border in a non-Canvas system color keeps an edge.
        const canvas = await page.evaluate(() => {
            const probe = document.createElement('div');
            probe.style.backgroundColor = 'Canvas';
            document.body.append(probe);
            const color = getComputedStyle(probe).backgroundColor;
            probe.remove();
            return color;
        });
        for (const name of ['Close', 'Previous image', 'Next image']) {
            const button = page.getByRole('button', { name });
            await expect(button).toHaveCSS('border-top-width', '1px');
            await expect(button).not.toHaveCSS('border-top-color', canvas);
        }
    });

    test('a focused control keeps its round shape and white inset ring (issues #389, #450)', async ({
        page,
    }) => {
        // The accent ring outside the button fails 3:1 against the backdrop (#389).
        // Second slide, so Previous is enabled too.
        await openLightboxOn(page, page.locator('.prose figure img').nth(1));
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(2),
        );
        await page.keyboard.press('Shift');
        for (const name of ['Close', 'Previous image', 'Next image']) {
            const control = page.getByRole('button', { name });
            const radius = () =>
                control.evaluate((el) => getComputedStyle(el).borderRadius);
            const resting = await radius();
            await control.focus();
            expect(
                await control.evaluate((el) => el.matches(':focus-visible')),
            ).toBe(true);
            expect(await radius()).toBe(resting);
            expect(parseFloat(resting)).toBeGreaterThan(20);
            await expect(control).toHaveCSS(
                'outline-color',
                'rgb(255, 255, 255)',
            );
            await expect(control).toHaveCSS('outline-offset', '-5px');
        }
    });

    test('the focused track keeps its white inset outline (issue #467)', async ({
        page,
    }) => {
        // The accent ring fails 3:1 against the backdrop (#299).
        await openLightboxOn(page, page.locator('.prose figure img').first());
        const track = page.locator('#lightbox-track');
        await page.keyboard.press('Shift');
        await track.focus();
        await expect(track).toHaveCSS('outline-color', 'rgb(255, 255, 255)');
        await expect(track).toHaveCSS('outline-offset', '-2px');
    });

    test('arrow keys move exactly one slide when the track itself has focus', async ({
        page,
    }) => {
        // preventDefault must stop native track scroll from racing goTo().
        await openLightboxOn(page, page.locator('.prose figure img').first());
        const track = page.locator('#lightbox-track');
        await track.focus();
        await expect(track).toBeFocused();

        // Scroll-snap masks the race visually, so assert the native scroll was cancelled.
        await page.evaluate(() => {
            document.addEventListener(
                'keydown',
                (event) => {
                    document.body.dataset.arrowPrevented = String(
                        event.defaultPrevented,
                    );
                },
                { once: true },
            );
        });
        await page.keyboard.press('ArrowRight');
        await expect(page.locator('body')).toHaveAttribute(
            'data-arrow-prevented',
            'true',
        );
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(2),
        );
        await expect(page.locator('#lightbox-caption')).toHaveText(
            'After - August 2020, the first Eleventy build, ahead of the October event',
        );
    });

    test('keeps focus in the dialog when Next disables itself on the last slide', async ({
        page,
    }) => {
        // Regression (#332): a focused button that got disabled dropped focus
        // to <body>, outside the dialog, so arrow keys stopped navigating.
        await openLightboxOn(
            page,
            page.locator('.prose figure img').nth(TOTAL_IMAGES - 2),
        );
        const next = page.locator('#lightbox-next');
        await next.focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(TOTAL_IMAGES),
        );
        await expect(next).toBeDisabled();
        await expect(page.locator('#lightbox-track')).toBeFocused();

        // A repeated Enter must not start navigating back the other way.
        await page.keyboard.press('Enter');
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(TOTAL_IMAGES),
        );

        await page.keyboard.press('ArrowLeft');
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(TOTAL_IMAGES - 1),
        );
    });

    test('keeps focus in the dialog when a clicked Previous disables itself on the first slide', async ({
        page,
    }) => {
        // Chromium focuses a clicked button, so the pointer path hits this too.
        await openLightboxOn(page, page.locator('.prose figure img').nth(1));
        const prev = page.locator('#lightbox-prev');
        await prev.click();
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(1),
        );
        await expect(prev).toBeDisabled();
        await expect(page.locator('#lightbox-track')).toBeFocused();

        await page.keyboard.press('ArrowRight');
        await expect(page.locator('#lightbox-counter')).toHaveText(
            counterText(2),
        );
    });

    test('closes on Escape and returns focus to the trigger image', async ({
        page,
    }) => {
        const firstImage = page.locator('.prose figure img').first();
        await openLightboxOn(page, firstImage);

        await page.keyboard.press('Escape');
        await expect(page.locator('#lightbox')).toBeHidden();
        await expect(firstImage).toBeFocused();
    });

    test('closes when tapping the dimmed area around the image', async ({
        page,
    }) => {
        await openLightboxOn(page, page.locator('.prose figure img').first());

        // Top-left corner is outside the image, buttons, and caption.
        await page.locator('#lightbox').click({ position: { x: 5, y: 5 } });
        await expect(page.locator('#lightbox')).toBeHidden();
    });

    test('is keyboard-accessible via Enter on a focused image', async ({
        page,
    }) => {
        const firstImage = page.locator('.prose figure img').first();
        await firstImage.focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#lightbox')).toBeVisible();
    });

    test('stays clickable after navigating away and back via client-side routing', async ({
        page,
    }) => {
        // Regression: soft nav via view transitions left images without click handlers.
        await page
            .locator('#main-content')
            .getByRole('link', { name: 'All work', exact: true })
            .click();
        await page.waitForURL('**/work/');

        await page
            .locator('a[href="/work/voices-conference-website/"]')
            .first()
            .click();
        await page.waitForURL('**/work/voices-conference-website/');

        await openLightboxOn(page, page.locator('.prose figure img').first());
        await expect(page.locator('#lightbox-caption')).toHaveText(
            'Before - April 2020, plain HTML, agency-maintained',
        );
    });
});

const BRAND_EVOLUTION_TOTAL_IMAGES = 25;
const brandEvolutionCounterText = (index: number) =>
    `${index} / ${BRAND_EVOLUTION_TOTAL_IMAGES}`;

test.describe('Image lightbox — brand-evolution', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/work/brand-evolution/');
    });

    test('renders the caption for the first image, located by position', async ({
        page,
    }) => {
        await openLightboxOn(page, page.locator('.prose figure img').first());
        await expect(page.locator('#lightbox-caption')).toHaveText(
            'March 2018',
        );
        await expect(page.locator('#lightbox-counter')).toHaveText(
            brandEvolutionCounterText(1),
        );
    });

    test('a date caption the alt already contains is announced once (issue #670)', async ({
        page,
    }) => {
        await openLightboxOn(page, page.locator('.prose figure img').first());
        await page.locator('#lightbox-next').click();
        await expect(page.locator('#lightbox-announcement')).toHaveText(
            `staffbase.com homepage in July 2018 with a new people-led hero. Image 2 of ${BRAND_EVOLUTION_TOTAL_IMAGES}.`,
        );
    });

    test('renders the caption for an image located by alt text', async ({
        page,
    }) => {
        const bananatag = page
            .locator('.prose')
            .getByAltText(
                'staffbase.com homepage in March 2021 announcing the Bananatag merger',
            );
        await openLightboxOn(page, bananatag);
        await expect(page.locator('#lightbox-caption')).toHaveText(
            'March 2021 - Bananatag merger announcement',
        );
    });

    test('opening a slide loads only it and its immediate neighbors (issue #511)', async ({
        page,
    }) => {
        // Phones' lazy-load margin used to fetch up to four full-res slides each side.
        const images = page.locator('.prose figure img');
        const lightboxSrcs = await images.evaluateAll((imgs) =>
            imgs.map(
                (img) =>
                    new URL(
                        (img as HTMLImageElement).dataset.lightboxSrc!,
                        location.href,
                    ).href,
            ),
        );
        const requested = new Set<number>();
        page.on('request', (request) => {
            const index = lightboxSrcs.indexOf(request.url());
            if (index >= 0) requested.add(index);
        });
        const requestedSlides = () => [...requested].sort((a, b) => a - b);
        const slidesWithSrc = () =>
            page
                .locator('#lightbox-track img')
                .evaluateAll((imgs) =>
                    imgs.flatMap((img, index) =>
                        img.hasAttribute('src') ? [index] : [],
                    ),
                );

        await openLightboxOn(page, images.nth(12));
        await expect(page.locator('#lightbox-counter')).toHaveText(
            brandEvolutionCounterText(13),
        );
        await expect.poll(requestedSlides).toEqual([11, 12, 13]);
        expect(await slidesWithSrc()).toEqual([11, 12, 13]);

        await page.locator('#lightbox-next').click();
        await expect(page.locator('#lightbox-counter')).toHaveText(
            brandEvolutionCounterText(14),
        );
        await expect.poll(requestedSlides).toEqual([11, 12, 13, 14]);
        expect(await slidesWithSrc()).toEqual([11, 12, 13, 14]);
    });

    test('the gallery covers every image in the article', async ({ page }) => {
        const lastImage = page
            .locator('.prose')
            .getByAltText('staffbase.com homepage on mobile in May 2026');
        await openLightboxOn(page, lastImage);
        await expect(page.locator('#lightbox-counter')).toHaveText(
            brandEvolutionCounterText(BRAND_EVOLUTION_TOTAL_IMAGES),
        );
    });
});

test.describe('Image lightbox — leadership-operating-model', () => {
    test('the dialog and its track have content-neutral names (issue #501)', async ({
        page,
    }) => {
        // This case study's slides are photos, not screenshots.
        await page.goto('/work/leadership-operating-model/');
        await openLightboxOn(page, page.locator('.prose figure img').first());

        const dialog = page.getByRole('dialog', { name: 'Enlarged image' });
        await expect(dialog).toBeVisible();
        await expect(
            dialog.getByRole('region', { name: 'Image gallery' }),
        ).toBeVisible();
    });
});
