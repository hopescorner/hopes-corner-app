import { test, expect } from '@playwright/experimental-ct-react';
import { HolidayProgramSectionStory } from '../__ct__/stories';
import type { HolidayRegistration } from '@/types/holiday';

const sampleRegistrations: HolidayRegistration[] = [
  {
    id: 'reg-139',
    ticketNumber: 139,
    eventYear: 2026,
    parentName: 'Elena Morales-Rivera',
    phone: '(650) 555-0139',
    city: 'Mountain View',
    housingStatus: 'house_apartment',
    incomeRange: '0_40k',
    timeSlot: '11:40 AM - 12:00 PM',
    language: 'es',
    status: 'registered',
    groceryCards: 1,
    teenCards: 1,
    notes: 'Proxy pickup authorized with photo ID verified at front desk (#0001 / #0002)',
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
    children: [
      { id: 'c1', name: 'Nora Example', age: 0, birthdate: '2026-10-16', ageGroup: 'infant', school: 'not_in_school' },
      { id: 'c2', name: 'Clara Example', age: 12, birthdate: '2014-03-26', ageGroup: 'child', school: 'Graham Middle' },
      { id: 'c3', name: 'Diego Example', age: 14, birthdate: '2012-04-10', ageGroup: 'teen_14', school: 'Mountain View High' },
      { id: 'c4', name: 'Leo Example', age: 0, birthdate: '2026-08-16', ageGroup: 'infant', school: 'not_in_school' },
    ],
  },
  {
    id: 'reg-140',
    ticketNumber: 140,
    eventYear: 2026,
    parentName: 'Rosa Delgado',
    phone: '(650) 555-0140',
    city: 'Sunnyvale',
    housingStatus: 'vehicle_rv_camper',
    incomeRange: '41_65k',
    timeSlot: '12:00 PM - 12:20 PM',
    language: 'es',
    status: 'checked_in',
    groceryCards: 1,
    teenCards: 1,
    checkedInAt: '2026-12-20T17:15:00Z',
    checkedInBy: 'Staff Member',
    createdAt: '2026-11-01T10:05:00Z',
    updatedAt: '2026-11-01T10:05:00Z',
    children: [
      { id: 'c5', name: 'Maya Delgado', age: 15, birthdate: '2011-03-15', ageGroup: 'teen_15', school: 'Fremont High' },
      { id: 'c6', name: 'Lucas Delgado', age: 8, birthdate: '2017-12-19', ageGroup: 'child', school: 'Vargas Elementary' },
    ],
  },
];

test.describe('HolidayProgramSection responsive layout & touch UX', () => {
  test('fits desktop & iPad landscape without horizontal scrolling and shows inline details', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date('2026-11-28T10:00:00-08:00'));

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 1080, height: 810 },
    ]) {
      await page.setViewportSize(viewport);
      const component = await mount(<HolidayProgramSectionStory registrations={sampleRegistrations} />);

      const table = component.locator('table');
      await expect(table).toBeVisible();
      await expect(table.getByText('Graham Middle')).toBeVisible();
      await expect(table.getByText(/likely current-year typo/i)).toBeVisible();
      await expect(table.getByText(/Proxy pickup authorized/i)).toBeVisible();

      const hasOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > window.innerWidth;
      });
      expect(hasOverflow).toBe(false);
      await component.unmount();
    }
  });

  test('renders a 2-column touch card grid on iPad portrait and 1-column cards on mobile with >=44px targets', async ({
    mount,
    page,
  }) => {
    await page.clock.setFixedTime(new Date('2026-11-28T10:00:00-08:00'));

    // iPad Portrait (810x1080)
    await page.setViewportSize({ width: 810, height: 1080 });
    const component = await mount(<HolidayProgramSectionStory registrations={sampleRegistrations} />);

    const card139 = component.getByTestId('mobile-reg-card-139');
    const card140 = component.getByTestId('mobile-reg-card-140');
    await expect(card139).toBeVisible();
    await expect(card140).toBeVisible();

    const box139 = await card139.boundingBox();
    const box140 = await card140.boundingBox();
    expect(box139).not.toBeNull();
    expect(box140).not.toBeNull();
    // Side-by-side 2-column grid on iPad portrait (descending default puts #140 on the left)
    expect(Math.abs(box139!.y - box140!.y)).toBeLessThan(12);
    expect(box139!.x).toBeGreaterThan(box140!.x);

    // Toggling sort to ascending swaps #139 to the left column
    await component.getByTestId('holiday-ticket-sort-toggle').click();
    const ascBox139 = await card139.boundingBox();
    const ascBox140 = await card140.boundingBox();
    expect(ascBox140!.x).toBeGreaterThan(ascBox139!.x);

    const ipadOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(ipadOverflow).toBe(false);

    // Mobile (375x812)
    await page.setViewportSize({ width: 375, height: 812 });
    const mobileCheckInBox = await card139.getByRole('button', { name: /^Check In$/i }).boundingBox();
    const mobileEditBox = await card139.getByRole('button', { name: /Edit registration/i }).boundingBox();
    const mobileShopperBox = await card139.getByRole('button', { name: /Shopper QR/i }).boundingBox();

    expect(mobileCheckInBox!.height).toBeGreaterThanOrEqual(44);
    expect(mobileEditBox!.height).toBeGreaterThanOrEqual(44);
    expect(mobileEditBox!.width).toBeGreaterThanOrEqual(44);
    expect(mobileShopperBox!.height).toBeGreaterThanOrEqual(44);

    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(mobileOverflow).toBe(false);
  });
});
