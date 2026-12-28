import { test, expect } from '@playwright/experimental-ct-react';
import { YearInReview } from './YearInReview';

const mockStats = {
    year: 2026,
    startDate: '2026-01-01',
    endDate: '2026-12-28',
    mealsServed: 45210,
    familyMeals: 1234,
    familyHouseholds: 58,
    showersGiven: 8910,
    laundryLoads: 5432,
    bikesRepaired: 678,
    haircutsGiven: 315,
    holidayToys: 2340,
    holidayFamilies: 512,
    holidayGiftCards: 890,
};

test('stays closed until the header open event, then shows totals with animated tab icons', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date('2026-12-28T18:00:00Z'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.route('**/api/year-in-review', (route) => route.fulfill({ json: mockStats }));

    await mount(<YearInReview />);

    await expect(page.getByTestId('yir-value-mealsServed')).toHaveCount(0);

    await page.evaluate(() => {
        window.dispatchEvent(new Event('hopes-corner:open-year-in-review'));
    });

    await expect(page.getByText('2026 Year in Review')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'A year of showing up, together' })).toBeVisible();
    await expect(page.getByTestId('yir-value-mealsServed')).toHaveText('45,210');
    await expect(page.getByTestId('yir-value-showersGiven')).toHaveText('8,910');
    await expect(page.getByTestId('yir-value-laundryLoads')).toHaveText('5,432');
    await expect(page.getByTestId('yir-value-bikesRepaired')).toHaveText('678');
    await expect(page.getByTestId('yir-value-holidayToys')).toHaveText('2,340');
    await expect(page.getByTestId('yir-value-holidayFamilies')).toHaveText('512');
    await expect(page.getByTestId('yir-value-holidayGiftCards')).toHaveText('890');

    // Same one-shot scenes as the active Services tab icons.
    const animatedParts: Array<[string, string, string]> = [
        ['yir-icon-mealsServed', '.ti-fork', 'ti-clink'],
        ['yir-icon-showersGiven', '.ti-drop', 'ti-drop'],
        ['yir-icon-laundryLoads', '.ti-drum', 'ti-unwind'],
        ['yir-icon-haircutsGiven', '.ti-blade-a', 'ti-snip'],
        ['yir-icon-bikesRepaired', '.ti-ride', 'ti-ride'],
        ['yir-icon-holidayToys', '.ti-lid', 'ti-lid'],
        ['yir-icon-holidayFamilies', '.ti-nod', 'ti-hop'],
    ];
    for (const [testId, partSelector, animationName] of animatedParts) {
        const icon = page.getByTestId(testId);
        await expect(icon).toHaveClass(/tab-icon-active/);
        await expect(icon.locator(partSelector).first()).toHaveCSS('animation-name', animationName);
    }

    await page.getByRole('button', { name: 'Close year in review' }).click();
    await expect(page.getByTestId('yir-value-mealsServed')).toHaveCount(0);
});

for (const [label, width, height] of [
    ['small phone', 320, 568],
    ['phone portrait', 390, 844],
    ['phone landscape', 844, 390],
] as const) {
    test(`keeps year-in-review close button reachable on ${label}`, async ({ mount, page }) => {
        await page.clock.setFixedTime(new Date('2026-12-31T18:00:00Z'));
        await page.route('**/api/year-in-review', (route) => route.fulfill({ json: mockStats }));
        await page.setViewportSize({ width, height });

        await mount(<YearInReview autoOpen />);

        await expect(page.getByTestId('yir-value-mealsServed')).toHaveText('45,210');
        await expect(page.getByTestId('yir-value-familyMeals')).toHaveText('1,234');
        await expect(page.getByTestId('yir-value-familyHouseholds')).toHaveText('58');
        await page.getByTestId('yir-value-holidayGiftCards').scrollIntoViewIfNeeded();
        const dialog = page.getByRole('dialog');
        expect(await dialog.evaluate(el => Array.from(el.querySelectorAll('dl')).every(list =>
            list.scrollWidth <= list.clientWidth && list.getBoundingClientRect().right <= el.getBoundingClientRect().right
        ))).toBe(true);
        const closeButton = page.getByRole('button', { name: 'Close year in review' });
        await expect(closeButton).toBeVisible();
        const box = (await closeButton.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(height);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
    });
}