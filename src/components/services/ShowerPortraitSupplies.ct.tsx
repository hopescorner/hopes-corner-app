import { test, expect } from '@playwright/experimental-ct-react';
import { ShowersSectionStory } from '../__ct__/stories';
import { expectReadableText } from '../__ct__/readableText';

const longNameGuest = [
  { id: 'g1', firstName: 'Alexander', lastName: 'Montgomery-Johnson', preferredName: 'Alex Montgomery-Johnson', name: 'Alexander Montgomery-Johnson' },
];

const shortNameGuest = [
  { id: 'g1', firstName: 'Al', lastName: 'Jo', preferredName: 'Al Jo', name: 'Al Jo' },
];

const supplyLabels: Record<string, string> = {
  jacket: 'Jacket',
  sleeping_bag: 'Sleeping Bag',
  tent: 'Tent',
};

const allSupplyKeys = ['tshirt', 'jacket', 'tent', 'sleeping_bag', 'backpack', 'flipflops', 'sweatpants'];

function fiveDaysAgoISO() {
  return new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
}

function todayKey() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

async function mountWithBlockedSupplies(mount: any, guests: any) {
  const today = todayKey();
  const distributedAt = fiveDaysAgoISO();
  return mount(<ShowersSectionStory
    guests={guests}
    showerRecords={[
      { id: 's1', guestId: 'g1', date: today, dateKey: today, status: 'booked', time: '09:30' },
    ]}
    distributedItems={[
      { id: 'i1', guestId: 'g1', itemKey: 'jacket', distributedAt },
      { id: 'i2', guestId: 'g1', itemKey: 'sleeping_bag', distributedAt },
      { id: 'i3', guestId: 'g1', itemKey: 'tent', distributedAt },
    ]}
  />);
}

async function expectLoadedImage(locator: any) {
  await expect(locator).toBeVisible();
  await expect
    .poll(async () => locator.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
    .toBe(true);
}

async function expectBadgesOnOwnLineBelowName(component: any, page: any, guestName: string) {
  const badge = component.getByTestId('ineligible-supply-jacket');
  await expect(badge).toBeVisible();
  const badgeBox = await badge.boundingBox();
  const nameBox = await component.getByText(guestName, { exact: true }).boundingBox();
  expect(badgeBox).not.toBeNull();
  expect(nameBox).not.toBeNull();
  expect(badgeBox!.y).toBeGreaterThanOrEqual(nameBox!.y + nameBox!.height - 1);
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  for (const key of ['jacket', 'sleeping_bag', 'tent']) {
    const other = component.getByTestId(`ineligible-supply-${key}`);
    await expect(other).toBeVisible();
    await expect(other).toContainText(supplyLabels[key]);
    await expectLoadedImage(other.locator('img'));
    await expectReadableText(other.getByText(supplyLabels[key], { exact: true }));
    const otherBox = await other.boundingBox();
    expect(otherBox!.x).toBeGreaterThanOrEqual(0);
    expect(otherBox!.x + otherBox!.width).toBeLessThanOrEqual(viewport!.width + 1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

async function mountCrowdedRow(mount: any) {
  const today = todayKey();
  const distributedAt = fiveDaysAgoISO();
  return mount(<ShowersSectionStory
    guests={longNameGuest}
    showerRecords={[
      { id: 's1', guestId: 'g1', date: today, dateKey: today, status: 'booked', time: '09:30' },
    ]}
    distributedItems={[
      { id: 'i1', guestId: 'g1', itemKey: 'jacket', distributedAt },
      { id: 'i2', guestId: 'g1', itemKey: 'sleeping_bag', distributedAt },
      { id: 'i3', guestId: 'g1', itemKey: 'tent', distributedAt },
    ]}
    reminders={[
      { id: 'rem1', guestId: 'g1', message: 'Allergic to scented soap', appliesTo: ['shower'] },
    ]}
    waiverNeededGuestIds={['g1']}
  />);
}

async function openModalAndVerifySupplies(component: any, page: any, expectedCols: number) {
  await component.getByText('Alex Montgomery-Johnson', { exact: true }).click();
  await expect(component.getByText('Amenities & Supplies')).toBeVisible();

  for (const key of allSupplyKeys) {
    await expectLoadedImage(component.getByTestId(`supply-image-${key}`));
  }

  const cooldownPill = component.getByText(/\d+d left/).first();
  await expect(cooldownPill).toBeVisible();
  await expect.poll(async () => cooldownPill.evaluate((element: Element) => {
    let opacity = 1;
    for (let node: Element | null = element; node; node = node.parentElement) {
      opacity *= Number(getComputedStyle(node).opacity);
    }
    return opacity;
  })).toBe(1);
  await expectReadableText(cooldownPill);

  const gridCols = await component.getByTestId('supply-image-tshirt').evaluate((img: HTMLImageElement) => {
    const grid = img.closest('div.grid');
    if (!grid) return 0;
    return getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
  });
  expect(gridCols).toBe(expectedCols);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

test.describe('showers portrait supply badges', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('unavailable supply badges get their own line on phone portrait', async ({ mount, page }) => {
    const component = await mountWithBlockedSupplies(mount, longNameGuest);
    await expectBadgesOnOwnLineBelowName(component, page, 'Alex Montgomery-Johnson');
  });

  test('badges get their own line even for short names on phone portrait', async ({ mount, page }) => {
    const component = await mountWithBlockedSupplies(mount, shortNameGuest);
    await expectBadgesOnOwnLineBelowName(component, page, 'Al Jo');
  });

  test('crowded rows keep supply badges on screen without sideways scrolling', async ({ mount, page }) => {
    const component = await mountCrowdedRow(mount);
    await expectBadgesOnOwnLineBelowName(component, page, 'Alex Montgomery-Johnson');
  });

  test('detail modal uses a 2-column grid with loaded illustrations on phone portrait', async ({ mount, page }) => {
    const component = await mountWithBlockedSupplies(mount, longNameGuest);
    await openModalAndVerifySupplies(component, page, 2);
  });
});

test.describe('showers narrow 320px phone supply badges', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test('crowded rows do not overflow horizontally at 320px width', async ({ mount, page }) => {
    const component = await mountCrowdedRow(mount);
    await expectBadgesOnOwnLineBelowName(component, page, 'Alex Montgomery-Johnson');
  });
});

test.describe('showers ipad portrait supply badges', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

  test('unavailable supply badges stay on screen in ipad portrait', async ({ mount, page }) => {
    const component = await mountWithBlockedSupplies(mount, longNameGuest);
    const badge = component.getByTestId('ineligible-supply-jacket');
    await expect(badge).toBeVisible();
    await expect(badge).toContainText('Jacket');
    await expectLoadedImage(badge.locator('img'));
    const badgeBox = await badge.boundingBox();
    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    expect(badgeBox!.x).toBeGreaterThanOrEqual(0);
    expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(viewport!.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
});

test.describe('showers desktop supply modal', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('detail modal uses a 3-column grid with loaded illustrations on desktop', async ({ mount, page }) => {
    const component = await mountWithBlockedSupplies(mount, longNameGuest);
    await openModalAndVerifySupplies(component, page, 3);
  });
});
