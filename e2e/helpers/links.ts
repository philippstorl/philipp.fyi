import { expect, type Page } from '@playwright/test';

export async function expectMainLinkOpens(
    page: Page,
    from: string,
    href: string,
) {
    await page.goto(from);
    const link = page.locator(`main a[href="${href}"]`);
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(href);
}
