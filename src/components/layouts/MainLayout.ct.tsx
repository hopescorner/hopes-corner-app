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
