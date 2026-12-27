import type { Page } from '@playwright/test';
import jsQR from 'jsqr';
import { test, expect } from '@playwright/experimental-ct-react';
import { HolidayProgramSectionStory } from '../__ct__/stories';
import type { HolidayRegistration } from '@/types/holiday';

const sampleRegistrations: HolidayRegistration[] = [
  {
    id: 'reg-139',
    ticketNumber: 139,
    eventYear: 2026,
    parentName: 'Sample Parent-Example',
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
    parentName: 'Sample Guardian',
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
      { id: 'c5', name: 'Teen Sample', age: 15, birthdate: '2011-03-15', ageGroup: 'teen_15', school: 'Fremont High' },
      { id: 'c6', name: 'Child Sample', age: 8, birthdate: '2017-12-19', ageGroup: 'child', school: 'Vargas Elementary' },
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
      await expect(component.locator('[data-testid^="mobile-reg-card-"]')).toHaveCount(0);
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
    const component = await mount(
      <HolidayProgramSectionStory registrations={sampleRegistrations} initialStatusFilter="all" />
    );

    const card139 = component.getByTestId('mobile-reg-card-139');
    const card140 = component.getByTestId('mobile-reg-card-140');
    await expect(component.locator('table')).toHaveCount(0);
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

    const mobileCardsBox = await card140.getByRole('button', { name: /Edit cards or notes/i }).boundingBox();
    const mobileUndoBox = await card140.getByRole('button', { name: /Undo check-in/i }).boundingBox();
    expect(mobileCardsBox!.height).toBeGreaterThanOrEqual(44);
    expect(mobileUndoBox!.height).toBeGreaterThanOrEqual(44);
    expect(mobileUndoBox!.y).toBeGreaterThanOrEqual(mobileCardsBox!.y + mobileCardsBox!.height + 12);

    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(mobileOverflow).toBe(false);
  });

  test('hands off a readable shopper QR after check-in on a small phone', async ({ mount, page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const registration = {
      ...sampleRegistrations[0],
      shopperToken: 'HCS2.' + 'qr-fixture-1234567890abcdef'.repeat(14) + '.signature',
    };
    await page.route('**/api/holiday/staff/check-in', async (route) => {
      expect(route.request().postDataJSON().id).toBe(registration.id);
      await route.fulfill({ json: { success: true, registration: {
        checked_in_at: '2026-12-20T17:15:00Z', checked_in_by: 'Staff', updated_at: '2026-12-20T17:15:00Z',
        grocery_cards: 1, teen_cards: 1, notes: registration.notes,
      } } });
    });
    const component = await mount(<HolidayProgramSectionStory registrations={[registration]} />);
    await component.getByRole('button', { name: 'Check In' }).click();
    await expect(component.getByLabel('Show Shopper QR after check-in')).toBeChecked();
    await component.getByLabel('Grocery card 1', { exact: true }).fill('CT-GROCERY-1');
    await component.getByLabel('Teen card 1', { exact: true }).fill('CT-TEEN-1');
    await component.getByRole('button', { name: 'Complete Check-In' }).click();
    const image = component.getByAltText('Shopper QR Code for Ticket #139');
    await expect(image).toBeVisible();
    const { pixels, size } = await image.evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      const canvas = document.createElement('canvas');
      const size = img.clientWidth;
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, size, size);
      return { pixels: Array.from(ctx.getImageData(0, 0, size, size).data), size };
    });
    expect(size).toBeGreaterThan(250);
    const decoded = jsQR(new Uint8ClampedArray(pixels), size, size);
    expect(decoded?.data).toBe(new URL('/holiday/shopper?token=' + registration.shopperToken, page.url()).href);
    await component.getByLabel('Close shopper QR').click();
    await expect(component.getByLabel('Edit cards or notes for Ticket #139')).toHaveCount(0);
    await component.getByRole('button', { name: 'Checked In', exact: true }).click();
    await expect(component.getByLabel('Edit cards or notes for Ticket #139')).toHaveCount(0);
    const completed = component.getByRole('button', { name: 'Completed', exact: true });
    await expect(completed).toBeInViewport({ ratio: 1 });
    await completed.click();
    await expect(component.getByLabel('Edit cards or notes for Ticket #139')).toBeVisible();
  });

  test('renders and filters a full 240-family (~720 children) roster smoothly with single-breakpoint pagination', async ({
    mount,
    page,
  }) => {
    await page.clock.setFixedTime(new Date('2026-11-28T10:00:00-08:00'));
    await page.setViewportSize({ width: 1280, height: 800 });

    const slots = [
      '09:00 AM - 09:20 AM',
      '09:20 AM - 09:40 AM',
      '09:40 AM - 10:00 AM',
      '10:00 AM - 10:20 AM',
      '10:20 AM - 10:40 AM',
      '10:40 AM - 11:00 AM',
      '11:00 AM - 11:20 AM',
      '11:20 AM - 11:40 AM',
      '11:40 AM - 12:00 PM',
      '12:00 PM - 12:20 PM',
      '12:20 PM - 12:40 PM',
      '12:40 PM - 01:00 PM',
      '01:00 PM - 01:20 PM',
      '01:20 PM - 01:40 PM',
      '01:40 PM - 02:00 PM',
    ];

    const fullCapacityRegs: HolidayRegistration[] = slots.flatMap((slot, sIdx) =>
      Array.from({ length: 16 }, (_, idx) => {
        const ticketNumber = sIdx * 16 + idx + 1;
        return {
          id: `full-reg-${ticketNumber}`,
          ticketNumber,
          eventYear: 2026,
          parentName: `Parent Family ${ticketNumber}`,
          phone: `(650) 555-01${String(ticketNumber % 100).padStart(2, '0')}`,
          city: ticketNumber % 2 === 0 ? 'Mountain View' : 'Sunnyvale',
          housingStatus: 'house_apartment' as const,
          incomeRange: '0_40k' as const,
          timeSlot: slot,
          language: 'es' as const,
          status: ticketNumber % 4 === 0 ? ('checked_in' as const) : ('registered' as const),
          groceryCards: 1,
          teenCards: 1,
          createdAt: '2026-11-01T10:00:00Z',
          updatedAt: '2026-11-01T10:00:00Z',
          children: [
            { id: `c-${ticketNumber}-1`, name: `Child A ${ticketNumber}`, age: 3, birthdate: '2023-04-10', ageGroup: 'toddler' as const, school: 'not_in_school' },
            { id: `c-${ticketNumber}-2`, name: `Child B ${ticketNumber}`, age: 9, birthdate: '2017-05-12', ageGroup: 'child' as const, school: 'Castro Elementary' },
            { id: `c-${ticketNumber}-3`, name: `Teen C ${ticketNumber}`, age: 15, birthdate: '2011-06-15', ageGroup: 'teen_15' as const, school: 'Mountain View High' },
          ],
        };
      })
    );

    const mountStart = Date.now();
    const component = await mount(
      <HolidayProgramSectionStory registrations={fullCapacityRegs} initialStatusFilter="all" />
    );
    await expect(component.locator('tbody tr')).toHaveCount(50);
    const mountMs = Date.now() - mountStart;

    await expect(component.locator('[data-testid^="mobile-reg-card-"]')).toHaveCount(0);
    await expect(component.getByTestId('holiday-roster-pagination')).toContainText(
      'Showing 1–50 of 240 families'
    );

    const filterStart = Date.now();
    await component.getByPlaceholder(/Search by ticket #/i).fill('Parent Family 237');
    await expect(component.locator('tbody tr')).toHaveCount(1);
    const filterMs = Date.now() - filterStart;

    const clearStart = Date.now();
    await component.getByPlaceholder(/Search by ticket #/i).fill('');
    await expect(component.locator('tbody tr')).toHaveCount(50);
    const clearMs = Date.now() - clearStart;

    // Time the real click through the DOM update, excluding Playwright's
    // scrolling, actionability checks and assertion polling on the CI runner.
    const sortButton = component.getByTestId('holiday-ticket-sort-toggle');
    const roster = component.locator('tbody');
    const firstTicket = roster.locator('tr td span').first();
    await expect(firstTicket).toHaveText('#240');
    const timing = await sortButton.evaluateHandle(button => {
      const result = { duration: Number.NaN };
      button.addEventListener('click', () => {
        const start = performance.now();
        const body = document.querySelector('tbody')!;
        const observer = new MutationObserver(() => {
          if (body.querySelector('tr td span')?.textContent !== '#1') return;
          result.duration = performance.now() - start;
          observer.disconnect();
        });
        observer.observe(body, { childList: true, subtree: true });
      }, { capture: true, once: true });
      return result;
    });
    await sortButton.click();
    await expect(firstTicket).toHaveText('#1');
    const sortMs = await timing.evaluate(result => result.duration);
    await timing.dispose();

    console.log(
      `[240-family CT profile] mount=${mountMs}ms filter=${filterMs}ms clear=${clearMs}ms sort=${sortMs}ms`
    );

    expect(mountMs).toBeLessThan(3000);
    expect(filterMs).toBeLessThan(1000);
    expect(sortMs).toBeLessThan(1000);
  });
});

async function showCardToCamera(page: Page, widths: string, redArtwork = false) {
  await page.evaluate(({ widths, redArtwork }) => {
    const canvas = document.createElement('canvas');
    canvas.width = (widths.split('').reduce((sum, n) => sum + Number(n), 0) + 32) * 3;
    canvas.height = Math.max(240, Math.ceil(canvas.width * 9 / 16));
    // WebKit only advances captureStream frames reliably for a rendered canvas.
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none';
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(0, (canvas.height - 240) / 2);
    if (redArtwork) {
      // Dark red looks almost black in grayscale, obscuring some of the gaps.
      ctx.fillStyle = '#700000';
      ctx.fillRect(120, 45, 90, 150);
      ctx.fillRect(330, 45, 120, 150);
    }
    ctx.fillStyle = 'black';
    let x = 48;
    for (let i = 0; i < widths.length; i++) {
      const width = Number(widths[i]) * 3;
      if (i % 2 === 0) ctx.fillRect(x, 45, width, 150);
      x += width;
    }
    // Keep the stub on a stable object across the lazy decoder import in WebKit.
    const devices = navigator.mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', { value: devices, configurable: true });
    devices.getUserMedia = async () => {
      const stream = canvas.captureStream(10);
      const timer = setInterval(() => {
        if (!stream.active) clearInterval(timer);
        else ctx.fillRect(48, 45, 3, 150);
      }, 80);
      return stream;
    };
  }, { widths, redArtwork });
}

// Code 128-C with a synthetic serial and checksum, alternating bar/space widths.
const code128 = '211232 212222 112232 131123 331121 241112 214121 112232 131123 331121 241112 214121 112232 131123 331121 241112 121421 2331112'.replaceAll(' ', '');

// Plain barcodes generated with bwip-js, including leading zeros and letters.
for (const [format, serial, widths] of [
  ['Code 128', '001234567890123456789012345678', code128],
  ['Code 93', 'ABC001234', '1111412111132112122113111311121311121112131113121114111211131311121212211111411'],
  ['ITF', '12345678', '111121121111222121121112211222111112111122212111'],
  ['Codabar', 'A123456B', '1133131111113311111311313311111111311311311113111311113113131131'],
  ['EAN-13', '4006381333931', '11132111123111414113121122211111141114111411311214112221111'],
  ['UPC-A', '036000291452', '11132111411111432113211321111111212231122221113212312122111'],
]) {
  test(`reads a plain ${format} gift card`, async ({ mount, page }) => {
    await page.evaluate(() => Reflect.deleteProperty(window, 'BarcodeDetector'));
    await showCardToCamera(page, widths);
    const component = await mount(<HolidayProgramSectionStory registrations={[sampleRegistrations[0]]} />);
    await component.getByRole('button', { name: 'Check In' }).click();
    await component.getByRole('button', { name: 'Scan Grocery card 1' }).click();
    await expect(component.getByLabel('Grocery card 1', { exact: true })).toHaveValue(serial, { timeout: 15000 });
  });
}

for (const nativeMiss of [false, true]) {
  test(`reads Code 128 through red artwork ${nativeMiss ? 'after an empty native scan' : 'without native support'}`, async ({ mount, page }) => {
    await page.evaluate(miss => {
      Reflect.deleteProperty(window, 'BarcodeDetector');
      if (miss) {
        Object.defineProperty(window, 'BarcodeDetector', { configurable: true, value: class {
          static async getSupportedFormats() { return ['code_128']; }
          async detect() { return []; }
        } });
      }
    }, nativeMiss);
    await showCardToCamera(page, code128, true);
    const component = await mount(<HolidayProgramSectionStory registrations={[sampleRegistrations[0]]} />);
    await component.getByRole('button', { name: 'Check In' }).click();
    await component.getByRole('button', { name: 'Scan Teen card 1' }).click();
    await expect(component.getByLabel('Teen card 1', { exact: true })).toHaveValue('001234567890123456789012345678', { timeout: 15000 });
  });
}

test('reads a Code 39 card from video, reopens the saved list and prints only the card report', async ({ mount, page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  // *001234* in Code 39.
  await showCardToCamera(page, '13113131111113313111111331311131131111311133111131313311111111133111311311313111');
  const reg = sampleRegistrations[0];
  const saved = '2026-12-20T17:00:00Z';
  await page.route('**/api/holiday/staff/check-in', async route => {
    expect(route.request().postDataJSON().cardNumbers).toEqual({ grocery: ['001234'], teen: [] });
    await route.fulfill({ json: { registration: {
      checked_in_at: saved, updated_at: saved, grocery_cards: 1, teen_cards: 0,
    } } });
  });
  await page.route('**/api/holiday/staff/gift-cards*', async route => {
    await route.fulfill({ json: { records: [{
      id: reg.id, ticketNumber: 139, parentName: reg.parentName, groceryCards: 1, teenCards: 0,
      updatedAt: saved, cardNumbers: { grocery: ['001234'], teen: [] },
    }] } });
  });
  const component = await mount(<HolidayProgramSectionStory registrations={[reg]} />);
  await component.getByRole('button', { name: 'Check In' }).click();
  await expect(component.getByLabel('Teen 13+ Cards')).toHaveValue('1');
  await component.getByRole('button', { name: 'Remove one Teen 13+ Card' }).click();
  await component.getByRole('button', { name: 'Scan Grocery card 1' }).click();
  await expect(component.getByText(/Hold card 6–8 in away/i)).toBeVisible();
  await expect(component.getByLabel('Grocery card 1', { exact: true })).toHaveValue('001234');
  await component.getByText('Complete Check-In').click();
  await expect(component.getByLabel('Edit cards or notes for Ticket #139')).toHaveCount(0);
  await component.getByRole('button', { name: 'Checked In', exact: true }).click();
  await expect(component.getByText('1/2 numbers recorded')).toBeVisible();
  await component.getByLabel('Edit cards or notes for Ticket #139').click();
  await expect(component.getByLabel('Grocery card 1', { exact: true })).toHaveValue('001234');
  await component.getByLabel('Close check-in').click();
  await component.getByText('Print Card Report').click();
  const report = page.getByRole('dialog', { name: 'Gift card report' });
  await expect(report.getByText('001234')).toBeVisible();
  await expect(report.getByText('1 family · 1 gift card recorded · $50 total')).toBeVisible();
  await expect(report.getByTestId('card-report-summary')).toContainText('Store not specified');
  await expect(report.getByTestId('card-report-summary')).toContainText('Grand Total');
  await expect(report.getByTestId('card-report-group').first()).toContainText('Group Subtotal');
  await expect(report.getByText(/missing/i)).toHaveCount(0);
  await expect(report.getByText(/#139 · Sample Parent-Example/)).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(component).toBeHidden();
  await expect(report.getByText('001234')).toBeVisible();
});

test('moves a family only after saving the last card and returns it when a card is removed', async ({ mount, page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const reg = { ...sampleRegistrations[1], groceryCards: 0, teenCards: 0, recordedCardCount: 0 };
  const saved = '2026-12-20T17:20:00Z';
  const numbers = { grocery: ['GC-1001'], teen: ['GC-1002', 'GC-1003'] };
  let releaseSave!: () => void;
  const saving = new Promise<void>(resolve => { releaseSave = resolve; });
  await page.route('**/api/holiday/staff/check-in', async route => {
    const body = route.request().postDataJSON();
    expect(route.request().method()).toBe('PATCH');
    await saving;
    await route.fulfill({ json: { registration: {
      checked_in_at: reg.checkedInAt, updated_at: saved, grocery_cards: body.groceryCards, teen_cards: body.teenCards,
    } } });
  });
  await page.route('**/api/holiday/staff/gift-cards*', route => route.fulfill({ json: { records: [{
    id: reg.id, updatedAt: saved, cardNumbers: numbers,
  }] } }));
  const component = await mount(<HolidayProgramSectionStory registrations={[reg]} initialStatusFilter="checked_in" />);
  const family = component.getByTestId('mobile-reg-card-140');
  const edit = family.getByLabel('Edit cards or notes for Ticket #140');
  const save = component.getByRole('button', { name: 'Save Changes' });
  await edit.click();
  await component.getByLabel('Grocery card 1', { exact: true }).fill(numbers.grocery[0]);
  await component.getByLabel('Teen card 1', { exact: true }).fill(numbers.teen[0]);
  await component.getByLabel('Teen card 2', { exact: true }).fill(numbers.teen[1]);
  await save.click();
  await expect(family).toBeAttached();
  releaseSave();
  await expect(family).toHaveCount(0);
  await component.getByRole('button', { name: 'Completed', exact: true }).click();
  await expect(family.getByText('3/3 numbers recorded')).toBeVisible();
  await edit.click();
  const teen = component.getByLabel('Teen card 2', { exact: true });
  await expect(teen).toHaveValue(numbers.teen[1]);
  await teen.clear();
  await component.getByRole('button', { name: 'Remove one Teen 13+ Card' }).click();
  await save.click();
  await expect(family).toHaveCount(0);
  await component.getByRole('button', { name: 'Checked In', exact: true }).click();
  await expect(family.getByText('2/3 numbers recorded')).toBeVisible();
});

test('allows manual serial entry after camera permission is denied', async ({ mount, page }) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
      getUserMedia: async () => { throw new DOMException('Camera blocked', 'NotAllowedError'); },
    } });
  });
  const component = await mount(<HolidayProgramSectionStory registrations={[sampleRegistrations[0]]} />);
  await component.getByRole('button', { name: 'Check In' }).click();
  await component.getByRole('button', { name: 'Scan Grocery card 1' }).click();
  await expect(component.getByText(/Camera unavailable/)).toBeVisible();
  await component.getByLabel('Grocery card 1', { exact: true }).fill('000123');
  await expect(component.getByRole('button', { name: 'Complete Check-In' })).toBeEnabled();
});

test('records cards immediately after auto check-in when the scan is newer than the roster', async ({ mount, page }) => {
  const reg = { ...sampleRegistrations[0], updatedAt: '2026-12-20T17:01:00Z' };
  const saved = '2026-12-20T17:02:00Z';
  const requests: Array<{ expectedUpdatedAt: string; groceryCards?: number; teenCards?: number; cardNumbers?: unknown }> = [];
  await page.route('**/api/holiday/staff/scan-ticket', route =>
    route.fulfill({ json: { success: true, registration: reg } }));
  await page.route('**/api/holiday/staff/check-in', async route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    await route.fulfill({ json: { success: true, registration: {
      checked_in_at: saved, updated_at: saved, grocery_cards: body.groceryCards, teen_cards: body.teenCards, notes: reg.notes,
    } } });
  });
  const component = await mount(<HolidayProgramSectionStory registrations={[sampleRegistrations[0]]} />);
  await component.getByText('Scan Ticket QR', { exact: true }).click();
  await component.getByLabel('Auto Check-In').check();
  await component.getByPlaceholder(/Scan with USB reader/).fill('HCT1.example.signature');
  await component.getByRole('button', { name: 'Verify' }).click();
  await component.getByRole('button', { name: 'Record cards' }).click({ timeout: 4000 });
  await expect(component.getByLabel('Grocery Cards')).toHaveValue('1');
  await expect(component.getByLabel('Teen 13+ Cards')).toHaveValue('1');
  await component.getByRole('button', { name: 'Remove one Teen 13+ Card' }).click();
  await component.getByLabel('Grocery card 1', { exact: true }).fill('000123');
  await component.getByRole('button', { name: 'Save Changes' }).click();
  await expect(component.getByText('Edit Cards and Notes')).toBeHidden();
  expect(requests.map(r => r.expectedUpdatedAt)).toEqual([reg.updatedAt, saved]);
  expect(requests[0]).toMatchObject({ groceryCards: 0, teenCards: 0, cardNumbers: { grocery: [], teen: [] } });
  expect(requests[1]).toMatchObject({ groceryCards: 1, teenCards: 0, cardNumbers: { grocery: ['000123'], teen: [] } });
});

test('saves the tapped store or a custom store and amount with each card, shows it on reopen and in the report, and stores the sort choice on the device', async ({ mount, page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const reg = sampleRegistrations[0];
  const saved = '2026-12-20T17:00:00Z';
  const cardNumbers = {
    grocery: ['000123'], teen: ['000456'], brands: { grocery: ['safeway'], teen: ['custom'] },
    custom: { grocery: [null], teen: [{ name: 'Old Navy', amount: 20 }] },
  };
  const requests: Array<{ cardNumbers?: unknown }> = [];
  await page.route('**/api/holiday/staff/check-in', async route => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ json: { registration: {
      checked_in_at: saved, updated_at: saved, grocery_cards: 1, teen_cards: 1,
    } } });
  });
  await page.route('**/api/holiday/staff/gift-cards*', route => route.fulfill({ json: { records: [{
    id: reg.id, ticketNumber: 139, parentName: reg.parentName, groceryCards: 1, teenCards: 1,
    updatedAt: saved, cardNumbers,
  }] } }));
  const component = await mount(<HolidayProgramSectionStory registrations={[reg]} />);
  await component.getByTestId('holiday-ticket-sort-toggle').click();
  await component.getByRole('button', { name: 'Check In' }).click();

  const groceryStore = component.getByRole('group', { name: 'Grocery card 1 store ($50)' });
  const teenStore = component.getByRole('group', { name: 'Teen card 1 store ($25)' });
  await expect(groceryStore.getByRole('button')).toHaveText(['Walmart', 'Target', 'Safeway', 'Other']);
  await expect(teenStore.getByRole('button')).toHaveText(['Target', 'Walmart', 'Other']);
  const safeway = groceryStore.getByRole('button', { name: 'Safeway' });
  expect((await safeway.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(safeway.locator('svg')).toHaveAttribute('viewBox', '305 -5.6 84 84');
  const otherImg = groceryStore.getByRole('button', { name: 'Other' }).locator('img');
  await expect(otherImg).toHaveAttribute('src', '/holiday-card-custom.webp');
  expect(await otherImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  await safeway.click();
  await expect(component.getByLabel('Teen card 1 amount in dollars')).toHaveCount(0);
  await teenStore.getByRole('button', { name: 'Other' }).click();
  await component.getByLabel('Teen card 1 store name').fill('Old Navy');
  await component.getByLabel('Teen card 1 amount in dollars').fill('20');
  await component.getByLabel('Grocery card 1', { exact: true }).fill('000123');
  await component.getByLabel('Teen card 1', { exact: true }).fill('000456');
  if (process.env.HOLIDAY_CARD_SHOT) await page.screenshot({ path: process.env.HOLIDAY_CARD_SHOT, fullPage: true });
  await component.getByText('Complete Check-In').click();
  await expect(component.getByLabel('Edit cards or notes for Ticket #139')).toHaveCount(0);
  await component.getByRole('button', { name: 'Checked In', exact: true }).click();
  await expect(component.getByLabel('Edit cards or notes for Ticket #139')).toHaveCount(0);
  await component.getByRole('button', { name: 'Completed', exact: true }).click();
  await expect(component.getByText('2/2 numbers recorded')).toBeVisible();
  expect(requests[0].cardNumbers).toEqual(cardNumbers);

  await component.getByLabel('Edit cards or notes for Ticket #139').click();
  await expect(groceryStore.getByRole('button', { name: 'Safeway' })).toHaveAttribute('aria-pressed', 'true');
  await expect(teenStore.getByRole('button', { name: 'Other' })).toHaveAttribute('aria-pressed', 'true');
  await expect(component.getByLabel('Teen card 1 store name')).toHaveValue('Old Navy');
  await expect(component.getByLabel('Teen card 1 amount in dollars')).toHaveValue('20');
  await component.getByLabel('Close check-in').click();
  await component.getByText('Print Card Report').click();
  const report = page.getByRole('dialog', { name: 'Gift card report' });
  await expect(report.getByText('1 family · 2 gift cards recorded · $70 total')).toBeVisible();
  await expect(report.getByText('Safeway · $50')).toBeVisible();
  await expect(report.getByText('Old Navy · $20')).toBeVisible();
  await expect(report.getByText('000123')).toBeVisible();
  await expect(report.getByText('000456')).toBeVisible();
  await expect(report.getByTestId('card-report-summary')).toContainText('$70');

  expect(await page.evaluate(() => window.localStorage.getItem('hopes-corner:holiday-ticket-sort'))).toBe('ascending');
});

test('defaults a waitlisted family to 0 cards at check-in and allows adding a card later', async ({ mount, page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const reg: HolidayRegistration = {
    ...sampleRegistrations[0],
    id: 'waitlist-ct-1',
    ticketNumber: 241,
    timeSlot: 'Waitlist',
    status: 'waitlisted',
    groceryCards: 0,
    teenCards: 0,
  };
  const saved = '2026-12-20T17:10:00Z';
  const requests: Array<{ groceryCards?: number; teenCards?: number; cardNumbers?: unknown }> = [];
  await page.route('**/api/holiday/staff/check-in', async route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    await route.fulfill({ json: { registration: {
      checked_in_at: saved, updated_at: saved, grocery_cards: body.groceryCards, teen_cards: body.teenCards,
    } } });
  });
  const component = await mount(<HolidayProgramSectionStory registrations={[reg]} />);
  await component.getByRole('button', { name: /^Waitlist$/i }).click();
  await expect(component.getByText('No GC guaranteed')).toBeVisible();
  await component.getByRole('button', { name: 'Check In' }).click();
  await expect(component.getByLabel('Grocery Cards')).toHaveValue('0');
  await expect(component.getByLabel('Teen 13+ Cards')).toHaveValue('0');
  await component.getByRole('button', { name: 'Complete Check-In' }).click();
  expect(requests[0]).toMatchObject({ groceryCards: 0, teenCards: 0, cardNumbers: { grocery: [], teen: [] } });
  await component.getByRole('button', { name: /^Registrations$/i }).click();
  await component.getByRole('button', { name: 'Checked In', exact: true }).click();
  await expect(component.getByText('No GC', { exact: true })).toBeVisible();
});

test('shows compact header, search, and first family card above the fold on vertical mobile with collapsible stats', async ({ mount, page }) => {
  await page.clock.setFixedTime(new Date('2026-11-28T10:00:00-08:00'));
  await page.setViewportSize({ width: 375, height: 812 });
  const component = await mount(<HolidayProgramSectionStory registrations={sampleRegistrations} />);

  const search = component.getByPlaceholder(/Search by ticket #/i);
  const firstCard = component.getByTestId('mobile-reg-card-139');
  const toggle = component.getByTestId('mobile-stats-toggle');
  await expect(search).toBeVisible();
  await expect(firstCard).toBeVisible();
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(component.getByTestId('holiday-grocery-cards-card')).toBeHidden();

  const searchBox = await search.boundingBox();
  const cardBox = await firstCard.boundingBox();
  expect(searchBox!.y).toBeLessThan(260);
  expect(cardBox!.y).toBeLessThan(420);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(component.getByTestId('holiday-grocery-cards-card')).toBeVisible();

  const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(hasOverflow).toBe(false);
});

test('defaults to Registered / Waiting, hides checked-in families, and remembers the chosen tab on this device', async ({ mount, page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const component = await mount(<HolidayProgramSectionStory registrations={sampleRegistrations} />);
  await expect(component.getByRole('button', { name: 'Registered / Waiting', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(component.getByTestId('mobile-reg-card-139')).toBeVisible();
  await expect(component.getByTestId('mobile-reg-card-140')).toHaveCount(0);

  await component.getByRole('button', { name: 'Checked In', exact: true }).click();
  await expect(component.getByRole('button', { name: 'Checked In', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(component.getByTestId('mobile-reg-card-140')).toBeVisible();
  await expect(component.getByTestId('mobile-reg-card-139')).toHaveCount(0);
  expect(await page.evaluate(() => window.localStorage.getItem('hopes-corner:holiday-status-filter'))).toBe('checked_in');
  await component.unmount();

  const remounted = await mount(<HolidayProgramSectionStory registrations={sampleRegistrations} />);
  await expect(remounted.getByRole('button', { name: 'Checked In', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(remounted.getByTestId('mobile-reg-card-140')).toBeVisible();
  await expect(remounted.getByTestId('mobile-reg-card-139')).toHaveCount(0);
});

test.describe('HolidayProgramSection mobile actions', () => {
  test('card action buttons stay inside the card and page never scrolls sideways on phones', async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 812 });
    const component = await mount(<HolidayProgramSectionStory registrations={sampleRegistrations} />);
    const card = component.locator('[data-testid^="mobile-reg-card-"]').first();
    await expect(card).toBeVisible();

    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 812 });
      const cardBox = await card.boundingBox();
      const buttons = card.locator('button:visible');
      const n = await buttons.count();
      for (let i = 0; i < n; i++) {
        const box = await buttons.nth(i).boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(cardBox!.x);
        expect(box!.x + box!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1);
      }

      const scanBtn = await component.getByRole('button', { name: 'Scan Ticket QR', exact: true }).boundingBox();
      expect(scanBtn!.x).toBeGreaterThanOrEqual(0);
      expect(scanBtn!.x + scanBtn!.width).toBeLessThanOrEqual(width);

      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
});
