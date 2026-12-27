import { test, expect } from '@playwright/experimental-ct-react';
import { WarningManagementModal } from './WarningManagementModal';

test.describe('WarningManagementModal mobile fit', () => {
  test('severity controls and Add button stay inside the warning card on phones', async ({ mount, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const component = await mount(
      <WarningManagementModal guest={{ id: 'g1', name: 'John Doe', preferredName: 'Johnny' }} onClose={() => {}} />
    );

    await component.getByPlaceholder('Describe the warning...').fill('Reminder to check in with staff');
    const addBtn = component.getByRole('button', { name: 'Add', exact: true });
    await expect(addBtn).toBeEnabled();

    await page.setViewportSize({ width: 320, height: 568 });
    for (const w of [390, 320]) {
      await page.setViewportSize({ width: w, height: 844 });
      const box = await addBtn.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(w);

      const closeBtn = component.getByRole('button', { name: 'Close warnings' });
      const closeBox = await closeBtn.boundingBox();
      expect(closeBox!.x + closeBox!.width).toBeLessThanOrEqual(w);
      expect(closeBox!.width).toBeGreaterThanOrEqual(40);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
});
