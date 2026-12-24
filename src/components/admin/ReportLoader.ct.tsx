import { test, expect } from '@playwright/experimental-ct-react';
import { ReportLoader } from './ReportLoader';

test('keeps the report status readable on phones and respects reduced motion', async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const loader = await mount(
        <ReportLoader title="Preparing 2026 Report Data" detail="Gathering records and building your summaries." />
    );
    await expect(page.getByRole('status')).toContainText('Preparing 2026 Report Data');
    const scene = loader.locator('svg');
    await expect(scene).toHaveAttribute('aria-hidden', 'true');
    await expect.poll(() => scene.evaluate(svg => svg.getAnimations({ subtree: true }).length)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => scene.evaluate(svg => svg.getAnimations({ subtree: true }).length)).toBe(0);
    await expect(scene).toBeVisible();
    await expect(loader.getByRole('heading')).toBeVisible();
});
