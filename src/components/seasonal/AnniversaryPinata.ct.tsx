import { test, expect } from '@playwright/experimental-ct-react';
import { AnniversaryPinata } from './AnniversaryPinata';

test('piñata shows custom stick cursor, tracks pointer, and breaks into candies and confetti', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date('2027-01-21T18:00:00Z'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.route('**/anniversary-pinata.webp', (route) =>
        route.fulfill({ path: 'public/anniversary-pinata.webp', contentType: 'image/webp' }),
    );
    await page.setViewportSize({ width: 1280, height: 800 });

    await mount(<AnniversaryPinata />);

    await expect(page.getByRole('heading', { name: 'We are celebrating turning one!' })).toBeVisible();
    const target = page.getByTestId('pinata-target');
    await expect(target).toBeVisible();

    const cursor = await target.evaluate((el) => getComputedStyle(el).cursor);
    expect(cursor).toContain('data:image/svg+xml');

    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.45);
    const stick = page.getByTestId('pinata-stick');
    await expect(stick).toHaveAttribute('data-visible', 'true');
    const transform = await stick.evaluate((el) => getComputedStyle(el).transform);
    expect(transform).not.toBe('none');

    await target.click({ force: true });
    await expect(page.getByTestId('pinata-hit-meter')).toHaveAttribute('aria-label', '1 of 3 hits landed');
    await target.click({ force: true });
    await expect(page.getByTestId('pinata-hit-meter')).toHaveAttribute('aria-label', '2 of 3 hits landed');
    await target.click({ force: true });

    await expect(page.getByTestId('pinata-broken')).toBeVisible();
    await expect(page.getByTestId('pinata-candy-burst')).toBeVisible();
    await expect(page.getByRole('button', { name: /Toss More Candies/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Celebrate!' })).toHaveCount(0);

    const closeButton = page.getByRole('button', { name: 'Close anniversary celebration' });
    await expect(closeButton).toBeVisible();
    await closeButton.click();
    await expect(page.getByTestId('pinata-broken')).toHaveCount(0);
});

test('celebrates later anniversaries with dynamic year text (2nd anniversary in 2028)', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date('2028-01-21T18:00:00Z'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.route('**/anniversary-pinata.webp', (route) =>
        route.fulfill({ path: 'public/anniversary-pinata.webp', contentType: 'image/webp' }),
    );

    await mount(<AnniversaryPinata />);

    await expect(page.getByText('Jan 21 • 2nd Anniversary')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'We are celebrating turning 2!' })).toBeVisible();

    const target = page.getByTestId('pinata-target');
    await target.click({ force: true });
    await target.click({ force: true });
    await target.click({ force: true });

    await expect(page.getByTestId('pinata-broken')).toBeVisible();
    await expect(page.getByText('2 Years!')).toBeVisible();
    await expect(
        page.getByText("Happy 2nd Anniversary, Hope's Corner App! 2 years of meals, showers, laundry, bikes, and community."),
    ).toBeVisible();
});

for (const [label, width, height] of [
    ['phone portrait', 390, 844],
    ['phone landscape', 844, 390],
] as const) {
    test(`keeps anniversary action buttons visible on ${label}`, async ({ mount, page }) => {
        await page.clock.setFixedTime(new Date('2027-01-21T18:00:00Z'));
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.route('**/anniversary-pinata.webp', (route) =>
            route.fulfill({ path: 'public/anniversary-pinata.webp', contentType: 'image/webp' }),
        );
        await page.setViewportSize({ width, height });

        await mount(<AnniversaryPinata />);

        const skip = page.getByRole('button', { name: 'Skip' });
        await expect(skip).toBeVisible();
        const skipBox = (await skip.boundingBox())!;
        expect(skipBox.y).toBeGreaterThanOrEqual(0);
        expect(skipBox.y + skipBox.height).toBeLessThanOrEqual(height);

        const target = page.getByTestId('pinata-target');
        await target.click({ force: true });
        await target.click({ force: true });
        await target.click({ force: true });

        await expect(page.getByRole('button', { name: /Toss More Candies/i })).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Celebrate!' })).toHaveCount(0);

        const closeButton = page.getByRole('button', { name: 'Close anniversary celebration' });
        await expect(closeButton).toBeVisible();
        const box = (await closeButton.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
    });
}
