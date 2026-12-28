import { test, expect } from '@playwright/experimental-ct-react';
import { MainLayoutStory } from '../__ct__/MainLayoutStory';

const DEVICES = [
    ['iPad Pro 13 landscape', 1366, 1024],
    ['iPad Pro 13 portrait', 1024, 1366],
    ['iPad Air landscape', 1180, 820],
    ['iPad Air portrait', 820, 1180],
    ['iPad portrait', 768, 1024],
    ['iPad mini portrait', 744, 1133],
    ['phone portrait', 390, 844],
    ['phone landscape', 844, 390],
    ['small phone portrait', 320, 568],
    ['small phone landscape', 667, 375],
] as const;

// The regular logo is wider than the Christmas one, so check both.
for (const [season, date] of [['regular', '2026-09-01T19:00:00Z'], ['Christmas', '2026-12-21T20:00:00Z']] as const) {
    for (const [device, width, height] of DEVICES) {
        test(`navigation fits on ${device} (${season} logo)`, async ({ mount, page }, testInfo) => {
            await page.clock.setFixedTime(new Date(date));
            await page.route('**/hope-corner-*', (route) =>
                route.fulfill({ path: `public${new URL(route.request().url()).pathname}` }));
            await page.setViewportSize({ width, height });
            await mount(<MainLayoutStory />);

            const tabs = page.getByRole('navigation', { name: 'Primary' }).getByRole('link');
            await expect(tabs).toHaveCount(3);
            const controls = [
                page.getByRole('link', { name: "Hope's Corner logo" }),
                ...(await tabs.all()),
                page.getByRole('banner').getByRole('button', { name: 'Help' }),
                page.getByRole('banner').getByRole('button', { name: 'Logout' }),
            ];
            const boxes = [];
            for (const control of controls) {
                await expect(control).toBeVisible();
                const box = (await control.boundingBox())!;
                expect(box.x).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width).toBeLessThanOrEqual(width);
                expect(box.height).toBeGreaterThanOrEqual(40);
                boxes.push(box);
            }
            for (const [i, a] of boxes.entries()) {
                for (const b of boxes.slice(i + 1)) {
                    const apart = a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5
                        || a.y + a.height <= b.y || b.y + b.height <= a.y;
                    expect(apart).toBe(true);
                }
            }
            for (const label of await tabs.locator('span').all()) {
                expect((await label.boundingBox())!.height).toBeLessThan(30); // one line
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

            await testInfo.attach(device, { body: await page.screenshot(), contentType: 'image/png' });

            // Scrolled to the end, nothing hides behind the phone tab bar.
            await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
            const footer = (await page.getByRole('contentinfo').boundingBox())!;
            const tabBar = await page.locator('[data-fixed-bottom]').boundingBox();
            expect(footer.y + footer.height).toBeLessThanOrEqual((tabBar?.y ?? height) + 1);
        });
    }
}

test('the New Year surprise stays inside the staff logo and leaves navigation usable', async ({ mount, page }) => {
    await page.clock.install({ time: new Date('2027-01-02T17:00:00Z') });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.route('**/hope-corner-logo-v2.svg', route => route.fulfill({ path: 'public/hope-corner-logo-v2.svg' }));
    await page.setViewportSize({ width: 375, height: 812 });
    await mount(<MainLayoutStory />);

    const logo = page.getByRole('link', { name: "Hope's Corner logo" });
    const scene = logo.locator('svg');
    const before = await logo.boundingBox();
    await expect(scene).toHaveCount(0);
    await page.clock.fastForward(15_000);
    await expect(scene).toBeVisible();
    await expect(scene).toHaveAttribute('aria-hidden', 'true');
    await expect(scene).toHaveCSS('pointer-events', 'none');
    expect(await logo.boundingBox()).toEqual(before);
    expect(await scene.boundingBox()).toEqual(before);
    await logo.click({ trial: true });

    await page.clock.fastForward(5_000);
    await expect(scene).toHaveCount(0);
    await page.clock.fastForward(295_000);
    await expect(scene).toBeVisible();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(scene).toBeHidden();
    await page.clock.fastForward(300_000);
    await expect(scene).toHaveCount(0);
});

test('year in review sits beside the role pill and keeps animating after clicks on shared devices', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date('2026-12-28T18:00:00Z'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.route('**/hope-corner-*', (route) =>
        route.fulfill({ path: `public${new URL(route.request().url()).pathname}` }));
    await page.setViewportSize({ width: 1366, height: 1024 });

    await page.addInitScript(() => localStorage.setItem('hopes-corner:year-in-review-clicked:2026', 'clicked'));
    await mount(<MainLayoutStory />);

    const banner = page.getByRole('banner');
    const button = banner.getByRole('button', { name: 'Year in Review' });
    await expect(button).toBeVisible();
    await expect(button).toHaveText('');
    const burst = button.locator('svg g g').first();
    await expect(burst).toHaveCSS('animation-name', /yir-burst/);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(burst).toHaveCSS('animation-name', 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    const rolePill = banner.getByText('Staff', { exact: true });
    await expect(rolePill).toBeVisible();
    const buttonBox = (await button.boundingBox())!;
    const pillBox = (await rolePill.boundingBox())!;
    // Immediately left of the role pill, on the same header row.
    expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(pillBox.x + 24);
    expect(Math.abs(buttonBox.y - pillBox.y)).toBeLessThan(44);

    await button.click();
    await expect(burst).toHaveCSS('animation-name', /yir-burst/);
    await expect(burst).toHaveCSS('animation-iteration-count', 'infinite');
});
for (const [device, width, height] of [
    ['phone portrait', 390, 844],
    ['small phone portrait', 320, 568],
] as const) {
    test(`year in review header button is visible and fits on ${device}`, async ({ mount, page }) => {
        await page.clock.setFixedTime(new Date('2026-12-28T18:00:00Z'));
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.route('**/hope-corner-*', (route) =>
            route.fulfill({ path: `public${new URL(route.request().url()).pathname}` }));
        await page.setViewportSize({ width, height });

        await mount(<MainLayoutStory />);

        const banner = page.getByRole('banner');
        const button = banner.getByRole('button', { name: 'Year in Review' });
        await expect(button).toBeVisible();
        const box = (await button.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.height).toBeGreaterThanOrEqual(40);

        for (const control of [
            banner.getByRole('button', { name: 'Help' }),
            banner.getByRole('button', { name: 'Logout' }),
        ]) {
            const other = (await control.boundingBox())!;
            const apart = box.x + box.width <= other.x + 0.5 || other.x + other.width <= box.x + 0.5
                || box.y + box.height <= other.y || other.y + other.height <= box.y;
            expect(apart).toBe(true);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
}
