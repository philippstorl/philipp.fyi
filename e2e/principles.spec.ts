import { test, expect } from '@playwright/test';

test.describe('Principles page', () => {
    test('shows all principles', async ({ page }) => {
        await page.goto('/principles/');
        const items = page.locator('ol[role="list"] > li');
        await expect(items).toHaveCount(15);
    });

    test('meta description count matches the number of principles', async ({
        page,
    }) => {
        await page.goto('/principles/');
        const count = await page.locator('ol[role="list"] > li').count();
        await expect(page.locator('meta[name="description"]')).toHaveAttribute(
            'content',
            new RegExp(`^${count} things I hold close`),
        );
    });

    test('German quotes in principle 13 are marked lang="de"', async ({
        page,
    }) => {
        await page.goto('/principles/');
        const germanQuotes = page.locator(
            '[id="13-for-conflicts-get-on-a-call"] [lang="de"]',
        );
        await expect(germanQuotes).toHaveCount(2);
        await expect(germanQuotes.first()).toContainText('Können wir');
        await expect(germanQuotes.last()).toContainText('Hättest du');
    });

    test('first principle is numbered 01', async ({ page }) => {
        await page.goto('/principles/');
        const firstNumber = page
            .locator('ol li')
            .first()
            .locator('.font-mono')
            .first();
        await expect(firstNumber).toContainText('01');
    });

    test('last principle is numbered 15', async ({ page }) => {
        await page.goto('/principles/');
        const lastNumber = page
            .locator('ol li')
            .last()
            .locator('.font-mono')
            .first();
        await expect(lastNumber).toContainText('15');
    });

    test('"Principles I actually use" section CTA on home links to /principles/', async ({
        page,
    }) => {
        await page.goto('/');
        const link = page.locator('#principles a[href="/principles/"]');
        await expect(link).toBeVisible();
        await link.click();
        await expect(page).toHaveURL('/principles/');
    });

    test('links to About, Work, and Recommendations', async ({ page }) => {
        await page.goto('/principles/');

        const aboutLink = page.locator('main a[href="/about/"]');
        await expect(aboutLink).toBeVisible();
        await aboutLink.click();
        await expect(page).toHaveURL('/about/');

        await page.goto('/principles/');
        const workLink = page.locator('main a[href="/work/"]');
        await expect(workLink).toBeVisible();
        await workLink.click();
        await expect(page).toHaveURL('/work/');

        await page.goto('/principles/');
        const recommendationsLink = page.locator(
            'main a[href="/recommendations/"]',
        );
        await expect(recommendationsLink).toBeVisible();
        await recommendationsLink.click();
        await expect(page).toHaveURL('/recommendations/');
    });
});
