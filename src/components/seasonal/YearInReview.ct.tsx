import { test, expect } from '@playwright/experimental-ct-react';
import { YearInReview } from './YearInReview';

const mockStats = {
    year: 2026,
    startDate: '2026-01-01',
    endDate: '2026-12-28',
    mealsServed: 45210,
    showersGiven: 8910,
    laundryLoads: 5432,
    bikesRepaired: 678,
    holidayToys: 2340,
    holidayFamilies: 512,
    holidayGiftCards: 890,
};

test('shows 2026 year-in-review totals from the API and closes via the close button', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date('2026-12-28T18:00:00Z'));
    await page.route('**/api/year-in-review', (route) => route.fulfill({ json: mockStats }));

    await mount(<YearInReview />);

    await expect(page.getByText('2026 Year in Review')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'A year of showing up, together' })).toBeVisible();
    await expect(page.getByTestId('yir-value-mealsServed')).toHaveText('45,210');
    await expect(page.getByTestId('yir-value-showersGiven')).toHaveText('8,910');
    await expect(page.getByTestId('yir-value-laundryLoads')).toHaveText('5,432');
    await expect(page.getByTestId('yir-value-bikesRepaired')).toHaveText('678');
    await expect(page.getByTestId('yir-value-holidayToys')).toHaveText('2,340');
    await expect(page.getByTestId('yir-value-holidayFamilies')).toHaveText('512');
    await expect(page.getByText('Plus 890 holiday gift cards handed out')).toBeVisible();

    await page.getByRole('button', { name: 'Close year in review' }).click();
    await expect(page.getByTestId('yir-value-mealsServed')).toHaveCount(0);
});

for (const [label, width, height] of [
    ['phone portrait', 390, 844],
    ['phone landscape', 844, 390],
] as const) {
    test(`keeps year-in-review close button reachable on ${label}`, async ({ mount, page }) => {
        await page.clock.setFixedTime(new Date('2026-12-31T18:00:00Z'));
        await page.route('**/api/year-in-review', (route) => route.fulfill({ json: mockStats }));
        await page.setViewportSize({ width, height });

        await mount(<YearInReview />);

        await expect(page.getByTestId('yir-value-mealsServed')).toHaveText('45,210');
        const closeButton = page.getByRole('button', { name: 'Close year in review' });
        await expect(closeButton).toBeVisible();
        const box = (await closeButton.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
    });
}