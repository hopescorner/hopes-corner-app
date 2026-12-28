import { Toaster } from 'react-hot-toast';
import { test, expect } from '@playwright/experimental-ct-react';
import { LaundrySectionStory } from '../__ct__/stories';
import { expectReadableText } from '../__ct__/readableText';

const guests = [
  { id: 'g1', firstName: 'John', lastName: 'Doe', preferredName: 'Johnny', name: 'John Doe' },
  { id: 'g2', firstName: 'Jane', lastName: 'Smith', preferredName: '', name: 'Jane Smith' },
];

test.describe('LaundrySection', () => {
  test('staff can access historical backfill actions', async ({ mount }) => {
    const component = await mount(<LaundrySectionStory guests={guests} role="staff" />);
    await component.getByRole('button', { name: /Add Laundry Record/ }).click();
    await expect(component.getByRole('button', { name: 'Add Completed' })).toBeVisible();
  });

  test('shows Add Completed action in admin backfill panel', async ({ mount }) => {
    const component = await mount(<LaundrySectionStory guests={guests} />);
    await component.getByRole('button', { name: /Add Laundry Record/ }).click();
    await expect(component.getByRole('button', { name: 'Add Completed' })).toBeVisible();
  });

  test('submits completed offsite laundry for selected historical date', async ({ mount }) => {
    const component = await mount(<LaundrySectionStory guests={guests} />);

    await component.getByLabel('Previous day').click();
    await expect(component.getByText('Viewing Historical Data')).toBeVisible();
    await component.getByRole('button', { name: /Add Laundry Record/ }).click();

    await component.locator('select').first().selectOption('g1');
    await component.locator('select').nth(1).selectOption('offsite');
    await component.getByRole('button', { name: 'Add Completed' }).click();

    const payload = component.getByTestId('last-laundry-add');
    await expect(payload).toContainText('"guestId":"g1"');
    await expect(payload).toContainText('"washType":"offsite"');
    await expect(payload).toContainText('"initialStatus":"returned"');
    await expect(payload).toContainText('"serviceDate":');
  });
});

test('phone laundry keeps guest details above the controls and leaves room to edit bags', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-23T09:00:00-08:00'));
  const date = '2026-12-23';
  const phoneGuests = [
    { id: 'g1', name: 'Alexandra Montgomery-Johnson', housingStatus: 'RV or vehicle' },
    { id: 'g2', name: 'Jamie Patel', housingStatus: 'Temp. shelter' },
    { id: 'g3', name: 'Sam Rivera', housingStatus: 'Unhoused' },
  ];
  // Account for the layout and Services page gutters.
  const component = await mount(<div className="px-8"><LaundrySectionStory guests={phoneGuests} laundryRecords={[
    { id: 'l1', guestId: 'g1', date, status: 'washer', laundryType: 'onsite', time: '07:30', bagNumber: '52' },
    { id: 'l2', guestId: 'g2', date, status: 'waiting', laundryType: 'onsite', time: '08:00' },
    { id: 'l3', guestId: 'g3', date, status: 'pending', laundryType: 'offsite', bagNumber: '99' },
  ]} /></div>);

  const name = component.getByText(phoneGuests[0].name, { exact: true });
  const advance = component.getByRole('button', { name: 'Advance to Dryer' });
  await expect(advance).toBeVisible();
  for (const width of [454, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(component.getByTestId('laundry-toolbar')).not.toHaveCSS('position', 'sticky');
    expect(await name.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const edit = (await component.getByRole('button', { name: /Edit bag number for Alexandra/ }).boundingBox())!;
    expect((await advance.boundingBox())!.y).toBeGreaterThanOrEqual(edit.y + edit.height);
    for (const control of [advance, component.getByRole('button', { name: 'Advance to Transported' }), component.getByLabel('Change laundry status').first()]) {
      const box = (await control.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(width - 32);
    }
  }
  await component.getByRole('button', { name: 'Add bag number for Jamie Patel' }).click();
  await component.getByRole('textbox', { name: 'Bag number for Jamie Patel' }).fill('B12');
  await component.getByRole('button', { name: 'Save bag number for Jamie Patel' }).click();
  await expect(component.getByText('Bag #B12')).toBeVisible();
  await advance.click();
  const status = component.getByLabel('Change laundry status').first();
  await expect(status).toHaveValue('dryer');
  await status.selectOption('done');
  await expect(component.getByRole('button', { name: 'Advance to Picked Up' })).toBeVisible();
});

test.describe('iPad laundry workflows', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

  test('Today advances overnight while an explicitly chosen historical date stays selected', async ({ mount, page }) => {
    await page.clock.install({ time: new Date('2026-11-09T23:59:45-08:00') });
    const component = await mount(<LaundrySectionStory guests={guests} laundryRecords={[
      { id: 'l1', guestId: 'g1', date: '2026-11-09', status: 'waiting', laundryType: 'onsite', time: '07:30 - 08:30', bagNumber: 'OLD-DAY' },
      { id: 'l2', guestId: 'g2', date: '2026-11-10', status: 'waiting', laundryType: 'onsite', time: '08:00 - 09:00', bagNumber: 'NEW-DAY' },
    ]} />);
    await expect(component.getByText('Jane Smith', { exact: true })).toHaveCount(0);
    await page.clock.fastForward(60_000);
    await expect(component.getByText('Jane Smith', { exact: true })).toBeVisible();
    await expect(component.getByText('Viewing Historical Data')).toHaveCount(0);

    await component.getByLabel('Previous day').click();
    await expect(component.getByText('Viewing Historical Data')).toBeVisible();
    await page.clock.fastForward(86_400_000);
    await expect(component.getByText('Johnny', { exact: true })).toBeVisible();
    await expect(component.getByText('Jane Smith', { exact: true })).toHaveCount(0);
    await expect(component.getByText('Viewing Historical Data')).toBeVisible();
  });

  test('blocked laundry keeps its booking visible and usable in both layouts', async ({ mount, page }) => {
    const saturday = '2026-11-28';
    const slot = '08:30 - 10:00';
    await page.clock.setFixedTime(new Date(`${saturday}T08:00:00-08:00`));
    const component = await mount(<LaundrySectionStory guests={guests}
      blockedSlots={[{ id: 'block1', serviceType: 'laundry', slotTime: slot, date: saturday, blockedCount: 1 }]}
      laundryRecords={[{ id: 'l1', guestId: 'g1', date: saturday, status: 'waiting', laundryType: 'onsite', time: slot, bagNumber: 'B12' }]} />);
    await expect(component.getByText('Johnny', { exact: true })).toBeVisible();
    await component.getByRole('button', { name: 'Manage Slots' }).click();
    await expect(component.getByText('1 booked', { exact: true })).toBeVisible();
    await expect(component.getByTitle('Existing bookings are kept; new bookings are blocked')).toBeVisible();
    await component.getByRole('button', { name: 'Close', exact: true }).click();
    await component.getByRole('button', { name: 'Advance to Washer' }).click();
    await expect(component.getByRole('button', { name: 'Advance to Dryer' })).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(component.getByText('Johnny', { exact: true })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Move to dryer' })).toBeVisible();
    await page.screenshot({ path: '/tmp/hopes-blocked-laundry-ipad.png', fullPage: true });
  });

  test('saved pickup and search filters can be cleared to recover waiting bookings', async ({ mount, page }) => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    await page.evaluate(() => {
      sessionStorage.setItem('service-view:laundry-ready', 'true');
      sessionStorage.setItem('service-view:laundry-search', JSON.stringify('missing guest'));
    });
    const component = await mount(<LaundrySectionStory guests={guests} laundryRecords={[
      { id: 'l1', guestId: 'g1', date: today, status: 'waiting', laundryType: 'onsite', time: '07:30 - 08:30', bagNumber: 'B12' },
    ]} />);
    await expect(component.getByText('Johnny', { exact: true })).toHaveCount(0);
    await component.getByRole('button', { name: 'Clear filters' }).click();
    await expect(component.getByText('Johnny', { exact: true })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Advance to Washer' })).toBeVisible();
  });

  test('portrait uses a list and landscape offers a board with large touch actions', async ({ mount, page }) => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const component = await mount(<LaundrySectionStory guests={guests} laundryRecords={[
      { id: 'l1', guestId: 'g1', date: today, status: 'waiting', laundryType: 'onsite', time: '09:00', bagNumber: 'B12' },
    ]} />);
    await expect(component.getByRole('heading', { name: 'Laundry', exact: true })).toBeVisible();
    expect((await component.getByTestId('laundry-toolbar').boundingBox())!.height).toBeLessThanOrEqual(250);
    await expect(component.getByRole('button', { name: 'Advance to Washer' })).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 768 });
    const start = component.getByRole('button', { name: 'Start washer' });
    await expect(start).toBeVisible();
    await expect.poll(async () => (await start.boundingBox())?.height || 0).toBeGreaterThanOrEqual(44);
    await start.click();
    await expect(component.getByRole('button', { name: 'Move to dryer' })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Mark picked up', exact: true })).toHaveCount(0);
    await expectReadableText(component.getByText('Johnny', { exact: true }).first());
    await expectReadableText(component.getByText('John Doe • 09:00', { exact: true }).first());
    await expectReadableText(component.getByText('Bag #B12', { exact: true }).first());
    await expectReadableText(component.getByRole('button', { name: 'Move to dryer' }));
    await page.screenshot({ path: '/tmp/hopes-laundry-ipad-landscape.png', fullPage: true });
  });

  test('long guest names stay on one line so cards line up in list and board layouts', async ({ mount, page }) => {
    const longGuests = [
      { id: 'g1', firstName: 'Alexander', lastName: 'Montgomery-Johnson', name: 'Alexander Montgomery-Johnson', preferredName: '' },
      { id: 'g2', firstName: 'Christopher', lastName: 'Bartholomew-Fitzgerald', name: 'Christopher Bartholomew-Fitzgerald', preferredName: '' },
      { id: 'g3', firstName: 'Al', lastName: 'Jo', name: 'Al Jo', preferredName: '' },
    ];
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const component = await mount(<LaundrySectionStory guests={longGuests} laundryRecords={[
      { id: 'l1', guestId: 'g1', date: today, status: 'waiting', laundryType: 'onsite', time: '07:30 - 08:30', bagNumber: 'B1' },
      { id: 'l2', guestId: 'g2', date: today, status: 'waiting', laundryType: 'onsite', time: '08:00 - 09:00', bagNumber: 'B2' },
      { id: 'l3', guestId: 'g3', date: today, status: 'waiting', laundryType: 'onsite', time: '08:30 - 09:45', bagNumber: 'B3' },
    ]} />);

    // Portrait list view: a long name is a single line and the full name is on hover.
    const listName = component.getByText('Alexander Montgomery-Johnson', { exact: true }).first();
    await expect(listName).toBeVisible();
    await expect(listName).toHaveAttribute('title', 'Alexander Montgomery-Johnson');
    const listBox = (await listName.boundingBox())!;
    expect(listBox.height).toBeLessThanOrEqual(28);

    // Landscape board view: the same name is still one line, and short names match its height.
    await page.setViewportSize({ width: 1024, height: 768 });
    const boardName = component.getByText('Alexander Montgomery-Johnson', { exact: true }).first();
    await expect(boardName).toBeVisible();
    await expect(boardName).toHaveAttribute('title', 'Alexander Montgomery-Johnson');
    await expect.poll(async () => (await boardName.boundingBox())?.height ?? 0).toBeGreaterThan(0);
    const boardBox = (await boardName.boundingBox())!;
    expect(boardBox.height).toBeLessThanOrEqual(28);

    const shortName = component.getByText('Al Jo', { exact: true }).first();
    await expect(shortName).toBeVisible();
    await expect.poll(async () => (await shortName.boundingBox())?.height ?? 0).toBeGreaterThan(0);
    const shortBox = (await shortName.boundingBox())!;
    expect(Math.abs(shortBox.height - boardBox.height)).toBeLessThanOrEqual(1);
  });

  test('bag dialog retains guest context and supports touch cancellation and save', async ({ mount, page }) => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const component = await mount(<LaundrySectionStory guests={guests} laundryRecords={[
      { id: 'l1', guestId: 'g1', date: today, status: 'waiting', laundryType: 'onsite', time: '09:00' },
    ]} />);
    await component.getByRole('button', { name: 'Advance to Washer' }).click();
    const dialog = page.getByRole('dialog', { name: 'Bag number required' });
    await expect(dialog.getByText('Johnny')).toBeVisible();
    await expect(dialog.getByLabel('Bag number')).toBeFocused();
    await expectReadableText(dialog.getByRole('heading'));
    await expectReadableText(dialog.getByRole('button', { name: 'Save and continue' }));
    await expectReadableText(dialog.getByRole('button', { name: 'Cancel', exact: true }));
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await component.getByRole('button', { name: 'Advance to Washer' }).click();
    await dialog.getByLabel('Bag number').fill('B99');
    await page.screenshot({ path: '/tmp/hopes-laundry-ipad-bag-dialog.png', fullPage: true });
    await dialog.getByRole('button', { name: 'Save and continue' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(component.getByText('Bag #B99')).toBeVisible();
    await expect(component.getByRole('button', { name: 'Advance to Dryer' })).toBeVisible();
  });
});

test('ready pickup filter includes carryover and Undo restores a picked-up load', async ({ mount, page }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const component = await mount(<><Toaster /><LaundrySectionStory guests={guests} laundryRecords={[
    { id: 'l1', guestId: 'g1', date: today, status: 'done', laundryType: 'onsite', time: '09:00', bagNumber: 'B12' },
    { id: 'l2', guestId: 'g2', date: '2026-01-01', status: 'returned', laundryType: 'offsite', bagNumber: 'B42' },
  ]} /></>);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const ready = component.getByRole('button', { name: 'Ready for pickup (2)' });
  await ready.click();
  await expectReadableText(ready);
  await expect(component.getByText('Jane Smith', { exact: true })).toBeVisible();
  const pickup = component.getByRole('button', { name: /^(Advance to Picked Up|Mark picked up)$/ }).last();
  const end = component.getByRole('button', { name: /^End Laundry/ });
  expect((await end.boundingBox())!.y).toBeGreaterThan((await pickup.boundingBox())!.y);
  await pickup.click();
  const saved = page.getByRole('status').filter({ hasText: '· Picked up' });
  await expect(saved).toBeVisible();
  await expect(page.getByTestId('laundry-saved').locator('path')).toHaveCSS('animation-name', 'none');
  await expect(component.getByRole('button', { name: 'Ready for pickup (1)' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(component.getByRole('button', { name: 'Ready for pickup (2)' })).toBeVisible();
  await expect(component.getByText('Bag #B12')).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`bag search reveals picked-up loads and restores the original view at ${width}px`, async ({ page, mount }) => {
    const date = '2026-12-23';
    await page.clock.setFixedTime(new Date(date + 'T08:00:00-08:00'));
    await page.setViewportSize({ width, height: 844 });
    const component = await mount(<LaundrySectionStory guests={guests} laundryRecords={[
      { id: 'one', guestId: 'g1', date, status: 'picked_up', laundryType: 'onsite', bagNumber: '52' },
      { id: 'two', guestId: 'g2', date, status: 'offsite_picked_up', laundryType: 'offsite', bagNumber: '98' },
    ]} />);
    const input = component.getByRole('searchbox');
    await expect(component.getByText('Johnny', { exact: true })).toHaveCount(0);
    await input.fill('52');
    await expect(component.getByText('Johnny', { exact: true })).toBeVisible();
    await input.fill('98');
    await expect(component.getByText('Jane Smith', { exact: true })).toBeVisible();
    await input.fill('missing');
    await expect(component.getByText('No matching laundry bookings')).toBeVisible();
    await component.getByRole('button', { name: 'Clear filters' }).click();
    await expect(component.getByText('Johnny', { exact: true })).toHaveCount(0);
  });
}

test('swimlane icons animate on card moves', async ({ page, mount }) => {
  const date = '2026-12-24';
  await page.clock.setFixedTime(new Date(date + 'T09:00:00-08:00'));
  await page.setViewportSize({ width: 1024, height: 768 });
  const component = await mount(<LaundrySectionStory guests={guests} laundryRecords={[
    { id: 'l1', guestId: 'g1', date, status: 'waiting', laundryType: 'onsite', time: '09:00', bagNumber: 'B12' },
    { id: 'l2', guestId: 'g2', date, status: 'pending', laundryType: 'offsite', bagNumber: 'O07' },
  ]} />);

  const washerIcon = component.getByTestId('laundry-swimlane-icon-onsite:washer');
  const dryerIcon = component.getByTestId('laundry-swimlane-icon-onsite:dryer');
  const doneIcon = component.getByTestId('laundry-swimlane-icon-onsite:done');
  const transportedIcon = component.getByTestId('laundry-swimlane-icon-offsite:transported');
  const returnedIcon = component.getByTestId('laundry-swimlane-icon-offsite:returned');
  await expect(washerIcon).not.toHaveClass(/tab-icon-active/);
  await expect(transportedIcon).toHaveAttribute('data-tab-icon', 'truck');
  await expect(transportedIcon).not.toHaveClass(/tab-icon-active/);
  await expect(returnedIcon).toHaveAttribute('data-tab-icon', 'package-check');
  await expect(returnedIcon).not.toHaveClass(/tab-icon-active/);

  await component.getByRole('button', { name: 'Start washer' }).click();
  await expect(washerIcon).toHaveClass(/tab-icon-active/);
  await expect(washerIcon.locator('.ti-drum')).toHaveCSS('animation-name', 'ti-unwind');

  await component.getByRole('button', { name: 'Move to dryer' }).click();
  await expect(dryerIcon).toHaveClass(/tab-icon-active/);
  await expect(dryerIcon.locator('.ti-gust').first()).toHaveCSS('animation-name', 'ti-gust');

  await component.getByRole('button', { name: 'Ready for pickup', exact: true }).click();
  await expect(doneIcon).toHaveClass(/tab-icon-active/);
  await expect(doneIcon.locator('.ti-box-pop')).toHaveCSS('animation-name', 'ti-box-pop');

  await component.getByRole('button', { name: 'Mark transported' }).click();
  await expect(transportedIcon).toHaveClass(/tab-icon-active/);
  await expect(transportedIcon.locator('.ti-truck-drive')).toHaveCSS('animation-name', 'ti-ride');

  await component.getByRole('button', { name: 'Mark returned' }).click();
  await expect(returnedIcon).toHaveClass(/tab-icon-active/);
  await expect(returnedIcon.locator('.ti-package-check')).toHaveCSS('animation-name', 'ti-draw');
});

test('swimlane icons respect prefers-reduced-motion: reduce', async ({ page, mount }) => {
  const date = '2026-12-24';
  await page.clock.setFixedTime(new Date(date + 'T09:00:00-08:00'));
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const component = await mount(<LaundrySectionStory guests={guests} laundryRecords={[
    { id: 'l1', guestId: 'g1', date, status: 'waiting', laundryType: 'onsite', time: '09:00', bagNumber: 'B12' },
    { id: 'l2', guestId: 'g2', date, status: 'pending', laundryType: 'offsite', bagNumber: 'O07' },
  ]} />);

  const washerIcon = component.getByTestId('laundry-swimlane-icon-onsite:washer');
  const transportedIcon = component.getByTestId('laundry-swimlane-icon-offsite:transported');
  const returnedIcon = component.getByTestId('laundry-swimlane-icon-offsite:returned');
  await component.getByRole('button', { name: 'Start washer' }).click();
  await expect(washerIcon).toHaveClass(/tab-icon-active/);
  await expect(washerIcon.locator('.ti-drum')).toHaveCSS('animation-name', 'none');

  await component.getByRole('button', { name: 'Mark transported' }).click();
  await expect(transportedIcon).toHaveClass(/tab-icon-active/);
  await expect(transportedIcon.locator('.ti-truck-drive')).toHaveCSS('animation-name', 'none');

  await component.getByRole('button', { name: 'Mark returned' }).click();
  await expect(returnedIcon).toHaveClass(/tab-icon-active/);
  await expect(returnedIcon.locator('.ti-package-check')).toHaveCSS('animation-name', 'none');
});
