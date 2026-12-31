import { expect, test, type Page } from '@playwright/test';

// The hamburger only exists below md, so on desktop there's nothing to open.
export async function openMobileNavIfPresent(page: Page) {
    const toggle = page.locator('#nav-toggle');
    if (await toggle.isVisible()) await toggle.click();
}

export async function clickNavLink(page: Page, href: string) {
    await openMobileNavIfPresent(page);
    await page.locator(`nav a[href="${href}"]:visible`).click();
    await expect(page).toHaveURL(href);
}

export async function skipUnlessMobileNav(page: Page) {
    test.skip(
        !(await page.locator('#nav-toggle').isVisible()),
        'mobile-only nav toggle not visible on this viewport',
    );
}
