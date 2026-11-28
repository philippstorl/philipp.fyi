import { test, expect, type Page } from '@playwright/test'

// Scroll reveal (ScrollReveal.astro, issue #724).
const PENDING = '.reveal-pending'

// Every [data-reveal] element on screen at load must stay untouched.
async function pendingInInitialViewport(page: Page) {
    return page.evaluate(() =>
        [...document.querySelectorAll('[data-reveal].reveal-pending')]
            .filter((el) => el.getBoundingClientRect().top < window.innerHeight)
            .map((el) => el.outerHTML.slice(0, 80)),
    )
}

function opacity(page: Page, selector: string) {
    return page
        .locator(selector)
        .first()
        .evaluate((el) => Number(getComputedStyle(el).opacity))
}

test.describe('Scroll reveal, prefers-reduced-motion: no-preference', () => {
    test.beforeEach(async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' })
    })

    test('hides only elements below the viewport, and reveals them on scroll', async ({
        page,
    }) => {
        await page.goto('/')
        const contact = page.locator('#contact p[data-reveal]')
        await expect(contact).toHaveClass(/reveal-pending/)
        expect(await opacity(page, '#contact p[data-reveal]')).toBe(0)
        expect(await pendingInInitialViewport(page)).toEqual([])

        await contact.scrollIntoViewIfNeeded()
        await expect(contact).not.toHaveClass(/reveal-pending/)
        await expect
            .poll(() => opacity(page, '#contact p[data-reveal]'))
            .toBe(1)
    })

    test('staggers elements that enter together', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 })
        await page.goto('/')
        const items = page.locator('#principles [data-reveal]')
        await page
            .locator('#principles')
            // Instant: html's smooth scrolling would bring them in one by one.
            .evaluate((el) =>
                el.scrollIntoView({ block: 'start', behavior: 'instant' }),
            )
        await expect(page.locator(`#principles ${PENDING}`)).toHaveCount(0)
        const delays = await items.evaluateAll((els) =>
            els.map((el) =>
                parseFloat(
                    (el as HTMLElement).style.getPropertyValue(
                        '--reveal-delay',
                    ),
                ),
            ),
        )
        // Heading first, then the first card row, each 150ms apart.
        expect(delays.slice(0, 4)).toEqual([0, 150, 300, 450])
    })

    test('reveals again after a client-side navigation', async ({ page }) => {
        await page.goto('/about/')
        await page.evaluate(() =>
            Object.assign(window, { softNavMarker: true }),
        )
        await page.locator('a[href="/principles/"]').last().click()
        await expect(page).toHaveURL('/principles/')
        expect(await page.evaluate(() => 'softNavMarker' in window)).toBe(true)

        const last = page.locator('main ol > li[data-reveal]').last()
        await expect(last).toHaveClass(/reveal-pending/)
        expect(await pendingInInitialViewport(page)).toEqual([])
        await last.scrollIntoViewIfNeeded()
        await expect(last).not.toHaveClass(/reveal-pending/)
    })

    test('never hides a fragment target', async ({ page }) => {
        await page.goto('/principles/#15-leave-it-better')
        const selector = '[id="15-leave-it-better"]'
        const target = page.locator(selector)
        await expect(target).toBeInViewport()
        await expect(target).not.toHaveClass(/reveal-pending/)
        await expect.poll(() => opacity(page, selector)).toBe(1)
    })

    test('hides nothing on screen after a client-side fragment navigation', async ({
        page,
    }) => {
        await page.goto('/')
        // Mid-list card, so cards below the target are still on screen.
        await page
            .locator('#principles a[href^="/principles/#"]')
            .nth(4)
            .evaluate((a: HTMLAnchorElement) => a.click())
        await expect(page).toHaveURL(/\/principles\/#/)
        await expect(
            page.locator('main ol > li[data-reveal]').nth(4),
        ).toBeInViewport()
        await expect
            .poll(() =>
                page.evaluate(
                    () =>
                        [
                            ...document.querySelectorAll('.reveal-pending'),
                        ].filter((el) => {
                            const box = el.getBoundingClientRect()
                            return box.top < innerHeight && box.bottom > 0
                        }).length,
                ),
            )
            .toBe(0)
    })

    test('pending elements print visible', async ({ page }) => {
        await page.goto('/')
        await expect(page.locator('#contact p[data-reveal]')).toHaveClass(
            /reveal-pending/,
        )
        await page.emulateMedia({ media: 'print' })
        const styles = await page
            .locator('#contact p[data-reveal]')
            .evaluate((el) => {
                const style = getComputedStyle(el)
                return { opacity: style.opacity, transform: style.transform }
            })
        expect(styles).toEqual({ opacity: '1', transform: 'none' })
    })
})

test.describe('Scroll reveal, prefers-reduced-motion: reduce', () => {
    test('hides nothing', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.goto('/')
        // Wait for the module script, so an absent class isn't just early.
        await page.waitForFunction(() => document.readyState === 'complete')
        await expect(page.locator(PENDING)).toHaveCount(0)
        expect(await opacity(page, '#contact p[data-reveal]')).toBe(1)
    })
})

test.describe('Scroll reveal without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('hides nothing', async ({ page }) => {
        await page.goto('/')
        await expect(page.locator(PENDING)).toHaveCount(0)
        expect(await opacity(page, '#contact p[data-reveal]')).toBe(1)
    })
})
