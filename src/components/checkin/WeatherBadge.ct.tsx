import { expect, test } from '@playwright/experimental-ct-react';
import { WeatherBadge } from './WeatherBadge';

test('the snowman respects motion preferences without changing the weather reading', async ({ mount, page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const badge = await mount(
        <WeatherBadge initialWeather={{ location: 'Mountain View, CA', temperatureF: 41, weatherCode: 0 }} />
    );
    const snowman = badge.getByTestId('shivering-snowman');
    const upperBody = snowman.locator('g');
    await expect(upperBody).toHaveCSS('animation-name', 'snowman-shiver');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(upperBody).toHaveCSS('animation-name', 'none');
    await expect(snowman).toBeVisible();
    await expect(badge.getByText('41°F')).toBeVisible();
    await expect(badge.getByText('Clear')).toBeVisible();
});
