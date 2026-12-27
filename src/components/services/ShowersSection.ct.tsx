import { test, expect } from '@playwright/experimental-ct-react';
import { ShowersSectionStory } from '../__ct__/stories';
import { expectReadableText } from '../__ct__/readableText';

const guests = [
  { id: 'g1', firstName: 'John', lastName: 'Doe', preferredName: 'Johnny', name: 'John Doe' },
  { id: 'g2', firstName: 'Jane', lastName: 'Smith', preferredName: '', name: 'Jane Smith' },
];

test.describe('ShowersSection', () => {
  test('staff can access historical backfill actions', async ({ mount }) => {
    const component = await mount(<ShowersSectionStory guests={guests} role="staff" />);
    await component.getByRole('button', { name: /Add Shower Record/ }).click();
    await expect(component.getByRole('button', { name: 'Add Done' })).toBeVisible();
  });

  test('shows Add Done action in admin backfill panel', async ({ mount }) => {
    const component = await mount(<ShowersSectionStory guests={guests} />);
    await component.getByRole('button', { name: /Add Shower Record/ }).click();
    await expect(component.getByRole('button', { name: 'Add Done' })).toBeVisible();
  });

  test('submits completed shower for selected historical date', async ({ mount }) => {
    const component = await mount(<ShowersSectionStory guests={guests} />);

    await component.getByLabel('Previous day').click();
    await expect(component.getByText('Viewing Historical Data')).toBeVisible();
    await component.getByRole('button', { name: /Add Shower Record/ }).click();

    await component.locator('select').first().selectOption('g1');
    await component.getByRole('button', { name: 'Add Done' }).click();

    const payload = component.getByTestId('last-shower-add');
    await expect(payload).toContainText('"guestId":"g1"');
    await expect(payload).toContainText('"initialStatus":"done"');
    await expect(payload).toContainText('"serviceDate":');
  });
});

test.describe('iPad showers', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

  test('Today follows the service day after midnight', async ({ mount, page }) => {
    await page.clock.install({ time: new Date('2026-11-09T23:59:45-08:00') });
    const component = await mount(<ShowersSectionStory guests={guests} showerRecords={[
      { id: 's1', guestId: 'g1', date: '2026-11-09', dateKey: '2026-11-09', status: 'booked', time: '09:00' },
      { id: 's2', guestId: 'g2', date: '2026-11-10', dateKey: '2026-11-10', status: 'booked', time: '09:30' },
    ]} />);
    await expect(component.getByText('Johnny', { exact: true })).toBeVisible();
    await expect(component.getByText('Jane Smith', { exact: true })).toHaveCount(0);
    await page.clock.fastForward(60_000);
    await expect(component.getByText('Jane Smith', { exact: true })).toBeVisible();
    await expect(component.getByText('Johnny', { exact: true })).toHaveCount(0);
    await expect(component.getByText('Viewing Historical Data')).toHaveCount(0);
  });

  test('searches by legal name and keeps appointment minutes visible', async ({ mount, page }) => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const component = await mount(<ShowersSectionStory guests={guests} showerRecords={[
      { id: 's1', guestId: 'g1', date: today, dateKey: today, status: 'booked', time: '09:30' },
      { id: 's2', guestId: 'g2', date: today, dateKey: today, status: 'booked', time: '10:00' },
    ]} />);
    await component.getByRole('searchbox').fill('John Doe');
    await expect(component.getByText('Johnny', { exact: true })).toBeVisible();
    await expect(component.getByText('Jane Smith', { exact: true })).toHaveCount(0);
    await expect(component.getByText('9:30', { exact: false })).toBeVisible();
    const done = component.getByRole('button', { name: 'Complete shower', exact: true });
    expect((await component.getByTestId('showers-toolbar').boundingBox())!.height).toBeLessThanOrEqual(250);
    const end = component.getByRole('button', { name: /^End Showers/ });
    expect((await end.boundingBox())!.y).toBeGreaterThan((await done.boundingBox())!.y);
    await expectReadableText(component.getByText('booked', { exact: true }));
    await expectReadableText(component.getByText('Unknown', { exact: true }));
    await expectReadableText(done);
    await done.hover();
    await expectReadableText(done);
    await expectReadableText(component.getByText('Johnny', { exact: true }));
    const box = await done.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await end.click();
    const confirmation = component.getByRole('dialog', { name: 'End Shower Day?' });
    await expectReadableText(confirmation.getByRole('heading'));
    await expectReadableText(confirmation.getByRole('button', { name: 'End Service Day', exact: true }));
    await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(confirmation).toHaveCount(0);
    await page.screenshot({ path: '/tmp/hopes-showers-ipad-portrait.png', fullPage: true });
  });
});

test('empty states and disabled end-day controls stay readable', async ({ mount, page }) => {
  const component = await mount(<ShowersSectionStory guests={guests} showerRecords={[]} />);
  await expectReadableText(component.getByText('No showers in this list'));
  const end = component.getByRole('button', { name: 'End Showers', exact: true });
  await expect(end).toBeDisabled();
  await expectReadableText(end);
  await component.getByRole('button', { name: 'Toggle calendar' }).click();
  await expectReadableText(component.getByText('Su', { exact: true }));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('status badges remain readable in every shower filter', async ({ mount }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const component = await mount(<ShowersSectionStory guests={guests} showerRecords={
    ['booked', 'done', 'waitlisted', 'cancelled', 'no_show'].map((status, index) => ({ id: `s${index}`, guestId: 'g1', date: today, dateKey: today, time: '09:30', status }))
  } />);
  for (const [filter, statuses] of [
    ['active', ['booked']], ['completed', ['done']], ['waitlist', ['waitlisted']], ['cancelled', ['cancelled', 'no_show']],
  ] as const) {
    await component.getByRole('button', { name: new RegExp(`^${filter}`, 'i') }).click();
    for (const status of statuses) await expectReadableText(component.getByText(status, { exact: true }));
  }
});

test('phone shower report loads only on demand below the daily controls', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let requests = 0;
  await page.route('**/api/showers/top-guests', route => {
    requests++;
    return route.fulfill({ json: {
      start: '2026-09-25', end: '2026-12-23',
      guests: [
        { name: 'Jamie Rivera', count: 27 },
        { name: 'Alexandra Montgomery-Johnson', count: 24 },
        { name: 'Sam Chen', count: 21 },
      ],
    } });
  });
  const component = await mount(<div className="px-8"><ShowersSectionStory guests={guests} role="staff" /></div>);
  const toggle = component.getByRole('button', { name: /Top 30 shower guests/ });
  const end = component.getByRole('button', { name: /^End Showers/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect((await toggle.boundingBox())!.y).toBeGreaterThan((await end.boundingBox())!.y);
  expect(requests).toBe(0);
  await toggle.click();
  const table = component.getByRole('table', { name: /Completed showers/ });
  await expect(table.getByRole('row').nth(1)).toContainText('Jamie Rivera');
  await expect(table.getByRole('row').nth(1)).toContainText('27');
  await expect(table.getByText('Alexandra Montgomery-Johnson')).toBeVisible();
  expect((await table.boundingBox())!.width).toBeLessThanOrEqual(326);
  await component.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(table).toBeVisible();
  expect(requests).toBe(2);
  await toggle.click();
  await expect(table).toHaveCount(0);
});

test('a failed shower report can be retried without interrupting bookings', async ({ mount, page }) => {
  await page.route('**/api/showers/top-guests', route => route.fulfill({
    json: { start: '2026-09-25', end: '2026-12-23', guests: [] },
  }));
  await page.route('**/api/showers/top-guests', route => route.fulfill({ status: 500 }), { times: 1 });
  const component = await mount(<ShowersSectionStory guests={guests} />);
  await component.getByRole('button', { name: /Top 30 shower guests/ }).click();
  await expect(component.getByRole('alert')).toContainText('Couldn’t load shower totals');
  await expect(component.getByRole('searchbox')).toBeEnabled();
  await component.getByRole('button', { name: 'Try again' }).click();
  await expect(component.getByText('No completed showers in the last 90 days.')).toBeVisible();
});

test('phone search finds waitlisted guests across tabs and keeps the original queue position', async ({ page, mount }) => {
  const date = '2026-12-23';
  await page.clock.setFixedTime(new Date(date + 'T08:00:00-08:00'));
  await page.setViewportSize({ width: 320, height: 640 });
  const component = await mount(<div className="px-8"><ShowersSectionStory guests={guests} showerRecords={[
    { id: 'one', guestId: 'g1', date, status: 'waitlisted', createdAt: date + 'T15:00:00Z' },
    { id: 'two', guestId: 'g2', date, status: 'waitlisted', createdAt: date + 'T15:10:00Z' },
  ]} /></div>);
  const search = component.getByRole('searchbox');
  await search.fill('Smith');
  await expect(component.getByText('Jane Smith', { exact: true })).toBeVisible();
  await expect(component.getByText('Queue #2')).toBeVisible();
  await expect(component.getByRole('button', { name: 'Assign slot' })).toBeVisible();
  await component.getByRole('button', { name: 'Clear shower search' }).click();
  await expect(search).toHaveValue('');
  await expect(component.getByText('Jane Smith', { exact: true })).toHaveCount(0);
  const cancelled = component.getByRole('button', { name: /cancelled/i }).first();
  await expect(cancelled).toBeInViewport({ ratio: 1 });
});

test.describe('Mobile showers toolbar layout', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('date picker arrows and Back to Today wrap inside the card without bleeding out', async ({ mount, page }) => {
    const component = await mount(<ShowersSectionStory />);
    const toolbar = component.getByTestId('showers-toolbar');

    // Navigate to yesterday so Yesterday label and Back to Today button appear
    await toolbar.getByRole('button', { name: 'Previous day', exact: true }).first().click();
    await expect(component.getByText('Back to Today')).toBeVisible();

    const cardBox = await toolbar.boundingBox();
    const buttons = toolbar.locator('button:visible');
    const count = await buttons.count();
    for (let i = 0; i < count; i++) {
      const box = await buttons.nth(i).boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(cardBox!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await toolbar.getByRole('button', { name: 'Toggle calendar' }).click();
    await expect(component.getByTestId('service-date-picker-dropdown')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
