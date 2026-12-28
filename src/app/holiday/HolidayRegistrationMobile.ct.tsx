import { test, expect } from '@playwright/experimental-ct-react';
import HolidayRegistrationClient from './HolidayRegistrationClient';

test.describe('Holiday public registration mobile fit', () => {
  for (const width of [320, 390]) {
    test('logo, language buttons, and inputs are sized for phones at ' + width + 'px', async ({ mount, page }) => {
      await page.setViewportSize({ width, height: 844 });
      const component = await mount(<HolidayRegistrationClient />);

      // Logo must not stretch full width when rendered inside a vertical flex column
      // Measure the visible frame (the overflow-hidden sprite clip window, or the img itself)
      const logoFrameSize = await component.locator('img').first().evaluate((img) => {
        const parent = img.parentElement;
        const target = parent && getComputedStyle(parent).overflow === 'hidden' ? parent : img;
        const r = target.getBoundingClientRect();
        return { width: r.width, height: r.height };
      });
      expect(logoFrameSize.width).toBeLessThan(160);
      expect(logoFrameSize.height).toBeGreaterThanOrEqual(40);

      // Language buttons and ticket lookup are easy to tap (>= 40px tall) and on-screen
      for (const name of ['English', 'Español']) {
        const btn = component.getByRole('button', { name, exact: true });
        const box = await btn.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(40);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      }

      const start = component.getByRole('button', { name: 'Empezar registro' });
      await expect(start).toBeInViewport({ ratio: 1 });
      await start.click();
      await expect(component.locator('input[autocomplete="name"]')).toBeFocused();

      // Form inputs on the first step use >= 16px font to prevent iOS focus zoom
      const smallFonts = await page.evaluate(() => {
        const small: string[] = [];
        for (const el of Array.from(document.querySelectorAll('input, select, textarea'))) {
          const input = el as HTMLInputElement;
          const type = (input.type || '').toLowerCase();
          if (['hidden', 'checkbox', 'radio', 'range', 'color'].includes(type)) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const fs = parseFloat(getComputedStyle(el).fontSize);
          if (fs < 16) small.push(fs + 'px');
        }
        return small;
      });
      expect(smallFonts).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
});
