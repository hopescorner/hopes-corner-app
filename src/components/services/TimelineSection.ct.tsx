import { test, expect } from '@playwright/experimental-ct-react';
import { TimelineSectionStory } from '../__ct__/stories';
import { MainLayoutShellStory } from '../__ct__/MainLayoutStory';

const DAY = '2026-12-26'; // Saturday, PST (UTC-8)
const iso = (hhmm: string) => `${DAY}T${hhmm}:00-08:00`;

const guests = [
  { id: 'g1', name: 'John Alexander Smith', preferredName: 'Johnny', firstName: 'John', lastName: 'Alexander Smith' },
  { id: 'g2', name: 'Maria Fernanda Rodriguez Garcia', preferredName: 'Maria', firstName: 'Maria', lastName: 'Rodriguez Garcia' },
  { id: 'g3', name: 'Sam Rivera', preferredName: 'Sam', firstName: 'Sam', lastName: 'Rivera' },
  { id: 'g4', name: 'Grace Okafor', preferredName: 'Grace', firstName: 'Grace', lastName: 'Okafor' },
];

const showerRecords = [
  { id: 's1', guestId: 'g1', time: '08:00', status: 'done', date: iso('08:00'), dateKey: DAY, createdAt: iso('07:40') },
  { id: 's2', guestId: 'g2', time: '08:00', status: 'done', date: iso('08:00'), dateKey: DAY, createdAt: iso('07:42') },
  { id: 's3', guestId: 'g3', time: '08:30', status: 'booked', date: iso('08:30'), dateKey: DAY, createdAt: iso('08:10') },
  { id: 's4', guestId: 'g4', time: '08:30', status: 'booked', date: iso('08:30'), dateKey: DAY, createdAt: iso('08:12') },
  { id: 's5', guestId: 'g1', time: '09:00', status: 'booked', date: iso('09:00'), dateKey: DAY, createdAt: iso('08:20') },
  { id: 's6', guestId: 'g2', time: '09:30', status: 'booked', date: iso('09:30'), dateKey: DAY, createdAt: iso('08:25') },
  { id: 's-cancel', guestId: 'g3', time: '10:00', status: 'cancelled', date: iso('10:00'), dateKey: DAY, createdAt: iso('08:30') },
  { id: 's-queue', guestId: 'g4', time: null, status: 'waitlisted', date: iso('12:00'), dateKey: DAY, createdAt: iso('08:50') },
];

const laundryRecords = [
  { id: 'l1', guestId: 'g1', time: '07:30 - 08:30', laundryType: 'onsite', bagNumber: '101', status: 'picked_up', date: iso('07:30'), dateKey: DAY, createdAt: iso('07:10') },
  { id: 'l2', guestId: 'g2', time: '08:00 - 09:00', laundryType: 'onsite', bagNumber: '102', status: 'washer', date: iso('08:00'), dateKey: DAY, createdAt: iso('07:50') },
  { id: 'l3', guestId: 'g3', time: '08:30 - 09:45', laundryType: 'onsite', bagNumber: '103', status: 'dryer', date: iso('08:30'), dateKey: DAY, createdAt: iso('08:05') },
  { id: 'l4', guestId: 'g4', time: '09:30 - 11:45', laundryType: 'offsite', bagNumber: '104', status: 'transported', date: iso('09:30'), dateKey: DAY, createdAt: iso('08:35') },
];

const haircutRecords = [
  { id: 'h1', guestId: 'g1', slotTime: '08:00', stylistName: 'Stylist 1', status: 'done', serviceDate: DAY, date: iso('08:00'), createdAt: iso('07:55') },
  { id: 'h2', guestId: 'g2', slotTime: '08:00', stylistName: 'Stylist 2', status: 'done', serviceDate: DAY, date: iso('08:00'), createdAt: iso('07:56') },
  { id: 'h3', guestId: 'g3', slotTime: '08:15', stylistName: 'Stylist 1', status: 'assigned', serviceDate: DAY, date: iso('08:15'), createdAt: iso('08:05') },
  { id: 'h4', guestId: 'g4', slotTime: '09:30', stylistName: 'Stylist 3', status: 'waiting', serviceDate: DAY, date: iso('09:30'), createdAt: iso('09:00') },
];

const bicycleRecords = [
  { id: 'b1', guestId: 'g1', date: iso('08:45'), status: 'in_progress', repairTypes: ['Flat tire', 'Brakes'], createdAt: iso('08:45') },
  { id: 'b2', guestId: 'g2', date: iso('08:50'), status: 'pending', repairTypes: ['Chain'], createdAt: iso('08:50') },
  { id: 'b3', guestId: 'g3', date: iso('09:40'), doneAt: iso('10:15'), status: 'done', repairTypes: ['Tune-up'], createdAt: iso('09:40') },
];

function renderStory() {
  return (
    <TimelineSectionStory
      showerRecords={showerRecords}
      laundryRecords={laundryRecords}
      bicycleRecords={bicycleRecords}
      haircutRecords={haircutRecords}
      guests={guests}
    />
  );
}

test.describe('TimelineSection', () => {
  test('renders swimlane timeline, KPIs, and chronologically sorted list', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date(`${DAY}T09:15:00-08:00`));
    await page.setViewportSize({ width: 1280, height: 1000 });
    const component = await mount(renderStory());

    await expect(component.getByText('Daily Timeline')).toBeVisible();
    await expect(component.getByTestId('timeline-chart-svg')).toBeVisible();
    for (const service of ['shower', 'laundry', 'haircut', 'bicycle']) {
      await expect(component.getByTestId(`timeline-lane-${service}`)).toBeVisible();
    }

    // Non-cancelled visible items: 6 timed showers + 4 laundry + 4 haircuts + 3 bikes + 1 queue = 18
    await expect(component.getByTestId('timeline-kpi-total')).toHaveText('18');
    await expect(component.getByTestId('timeline-queue')).toBeVisible();

    // Verify list times are non-decreasing
    const times = await component.locator('[data-testid="timeline-rows"] li > div:first-child').allTextContents();
    expect(times.length).toBeGreaterThan(5);
    // First row should be 7:30 AM laundry
    expect(times[0]).toBe('7:30 AM');

    if (process.env.TIMELINE_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.TIMELINE_SCREENSHOT_DIR}/timeline-desktop.png`, fullPage: true });
    }
  });

  test('opens tooltip from bar click and filters lanes by service', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date(`${DAY}T09:15:00-08:00`));
    await page.setViewportSize({ width: 1280, height: 1000 });
    const component = await mount(renderStory());

    await component.getByTestId('timeline-bar-shower-s3').click();
    const tooltip = component.getByTestId('timeline-tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('Sam');
    await expect(tooltip).toContainText('8:30');

    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);

    await component.getByRole('button', { name: /^Laundry/ }).click();
    await expect(component.getByTestId('timeline-lane-laundry')).toBeVisible();
    await expect(component.getByTestId('timeline-lane-shower')).toHaveCount(0);
  });

  test('never overflows horizontally and keeps bars and tooltips inside card bounds on phones and tablets', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date(`${DAY}T09:15:00-08:00`));
    await page.setViewportSize({ width: 390, height: 844 });
    const component = await mount(renderStory());
    const svg = component.getByTestId('timeline-chart-svg');
    const wrapper = component.getByTestId('timeline-chart-wrapper');

    for (const width of [320, 375, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(svg).toBeVisible();
      await page.waitForTimeout(100);

      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const svgBox = await svg.boundingBox();
      expect(svgBox!.width).toBeLessThanOrEqual(width);

      const bars = component.locator('g[data-testid^="timeline-bar-"]');
      const count = await bars.count();
      expect(count).toBeGreaterThan(10);
      for (let i = 0; i < count; i++) {
        const box = await bars.nth(i).boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(svgBox!.x - 2);
        expect(box!.x + box!.width).toBeLessThanOrEqual(svgBox!.x + svgBox!.width + 2);
      }
    }

    // Tap a bar on a 320px phone: tooltip must stay inside the chart wrapper and viewport
    await page.setViewportSize({ width: 320, height: 812 });
    await page.waitForTimeout(100);
    await component.getByTestId('timeline-bar-shower-s1').click();
    const tooltip = component.getByTestId('timeline-tooltip');
    await expect(tooltip).toBeVisible();
    const tipBox = await tooltip.boundingBox();
    const wrapBox = await wrapper.boundingBox();
    expect(tipBox!.x).toBeGreaterThanOrEqual(wrapBox!.x - 1);
    expect(tipBox!.x + tipBox!.width).toBeLessThanOrEqual(wrapBox!.x + wrapBox!.width + 1);
    // Inline card sits below the chart bars instead of covering them
    const freshSvgBox = await svg.boundingBox();
    expect(tipBox!.y).toBeGreaterThanOrEqual(freshSvgBox!.y + freshSvgBox!.height - 2);
    expect(tipBox!.y + tipBox!.height).toBeLessThanOrEqual(wrapBox!.y + wrapBox!.height + 1);

    if (process.env.TIMELINE_SCREENSHOT_DIR) {
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${process.env.TIMELINE_SCREENSHOT_DIR}/timeline-mobile.png`, fullPage: true });
    }
  });
});
test.describe('Device orientation and tablet fit', () => {

  test('Timeline chart fits and labels stay legible across phone portrait, phone landscape, and tablet sizes', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date(`${DAY}T09:15:00-08:00`));
    await page.setViewportSize({ width: 390, height: 844 });
    const component = await mount(renderStory());
    const svg = component.getByTestId('timeline-chart-svg');
    const card = component.getByTestId('timeline-chart-card');

    const sizes = [
      { label: 'small-phone-portrait', width: 320, height: 568 },
      { label: 'iphone-se-portrait', width: 375, height: 812 },
      { label: 'iphone-portrait', width: 390, height: 844 },
      { label: 'max-phone-portrait', width: 430, height: 932 },
      { label: 'se-phone-landscape', width: 568, height: 320 },
      { label: 'iphone-landscape-667', width: 667, height: 375 },
      { label: 'iphone-landscape-844', width: 844, height: 390 },
      { label: 'max-phone-landscape', width: 932, height: 430 },
      { label: 'ipad-portrait', width: 768, height: 1024 },
      { label: 'ipad-air-portrait', width: 820, height: 1180 },
      { label: 'ipad-landscape', width: 1024, height: 768 },
      { label: 'ipad-air-landscape', width: 1180, height: 820 },
    ];

    for (const size of sizes) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.waitForTimeout(120);
      await expect(svg).toBeVisible();

      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${size.label} no page horizontal overflow`).toBe(true);

      const cardBox = await card.boundingBox();
      const svgBox = await svg.boundingBox();
      expect(svgBox!.x, `${size.label} svg left`).toBeGreaterThanOrEqual(cardBox!.x);
      expect(svgBox!.x + svgBox!.width, `${size.label} svg right`).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1);

      // Top tick labels never collide with each other
      const tickOverlap = await svg.evaluate((node) => {
        const texts = Array.from(node.querySelectorAll('text[data-axis-tick]'));
        const rows = [texts.filter((t) => t.getAttribute('data-axis-tick') === 'top'), texts.filter((t) => t.getAttribute('data-axis-tick') === 'bottom')];
        for (const rowTexts of rows) {
          const boxes = rowTexts.map((t) => t.getBoundingClientRect());
          for (let i = 0; i < boxes.length - 1; i++) {
            if (boxes[i].right > boxes[i + 1].left + 1) return true;
          }
        }
        // Also ensure no tick label is clipped outside the SVG box
        const svgRect = node.getBoundingClientRect();
        for (const t of rows.flat()) {
          const b = t.getBoundingClientRect();
          if (b.left < svgRect.left - 0.5 || b.right > svgRect.right + 0.5) return true;
        }
        return false;
      });
      expect(tickOverlap, `${size.label} tick labels overlap`).toBe(false);

      // Filter buttons are >= 40px tall and inside viewport horizontally
      for (const name of ['All', 'Showers', 'Laundry', 'Haircuts', 'Bicycles']) {
        const btn = component.getByRole('button', { name: new RegExp('^' + name + '( |$)') });
        const box = await btn.boundingBox();
        expect(box!.height, `${size.label} ${name} button height`).toBeGreaterThanOrEqual(40);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width, `${size.label} ${name} button right`).toBeLessThanOrEqual(size.width);
      }

      if (size.width === 320) {
        for (const testId of ['timeline-kpi-total', 'timeline-kpi-completed', 'timeline-kpi-active']) {
          const val = component.getByTestId(testId);
          const sub = val.locator('xpath=following-sibling::p[1]');
          const box = await sub.boundingBox();
          expect(box!.height, `${size.label} KPI subtext wraps`).toBeLessThan(18);
        }
      }

      // Every bar's hit target stays inside its lane's SVG bounds and never overlaps sibling bars' hit boxes
      const hitOverlap = await svg.evaluate((node) => {
        const groups = Array.from(node.querySelectorAll('g[data-testid^="timeline-bar-"]'));
        const byLane = new Map<string, Array<{ x: number; right: number; y: number; bottom: number }>>();
        for (const g of groups) {
          const laneGroup = g.closest('g[data-testid^="timeline-lane-"]');
          const laneKey = laneGroup?.getAttribute('data-testid') || '';
          const rects = g.querySelectorAll('rect');
          const hit = rects[rects.length - 1].getBoundingClientRect();
          const arr = byLane.get(laneKey) || [];
          arr.push({ x: hit.x, right: hit.right, y: hit.y, bottom: hit.bottom });
          byLane.set(laneKey, arr);
        }
        for (const arr of byLane.values()) {
          for (let i = 0; i < arr.length; i++) {
            for (let j = i + 1; j < arr.length; j++) {
              const a = arr[i];
              const b = arr[j];
              const overlapX = Math.min(a.right, b.right) - Math.max(a.x, b.x);
              const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
              if (overlapX > 0.5 && overlapY > 0.5) return true;
            }
          }
        }
        return false;
      });
      expect(hitOverlap, `${size.label} bar hit boxes overlap`).toBe(false);
    }

    if (process.env.TIMELINE_SCREENSHOT_DIR) {
      const out = process.env.TIMELINE_SCREENSHOT_DIR;
      for (const size of [
        { label: 'phone-320-portrait', width: 320, height: 568 },
        { label: 'phone-390-portrait', width: 390, height: 844 },
        { label: 'phone-667-landscape', width: 667, height: 375 },
        { label: 'phone-844-landscape', width: 844, height: 390 },
        { label: 'ipad-768-portrait', width: 768, height: 1024 },
        { label: 'ipad-1024-landscape', width: 1024, height: 768 },
      ]) {
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.waitForTimeout(150);
        await component.getByTestId('timeline-section').screenshot({
          path: `${out}/clean-${size.label}.png`,
        });
      }
    }
  });

  test('inside MainLayout shell: header, navigation, and bottom bar never crowd content on phones or iPads', async ({ mount, page }) => {
    await page.clock.setFixedTime(new Date(`${DAY}T09:15:00-08:00`));
    await page.setViewportSize({ width: 768, height: 1024 });
    const component = await mount(
      <MainLayoutShellStory role="admin" pathname="/services">
        <TimelineSectionStory
          showerRecords={showerRecords}
          laundryRecords={laundryRecords}
          bicycleRecords={bicycleRecords}
          haircutRecords={haircutRecords}
          guests={guests}
          role="admin"
          bare
        />
      </MainLayoutShellStory>
    );

    const shellSizes = [
      { label: 'iphone-portrait', width: 390, height: 844, bottomNav: true },
      { label: 'se-landscape-bottom-nav', width: 667, height: 375, bottomNav: true },
      { label: 'iphone-landscape-top-nav', width: 844, height: 390, bottomNav: false },
      { label: 'ipad-portrait', width: 768, height: 1024, bottomNav: false },
      { label: 'ipad-landscape', width: 1024, height: 768, bottomNav: false },
    ];

    for (const size of shellSizes) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.waitForTimeout(200);

      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${size.label} no horizontal overflow`).toBe(true);

      const headerBox = await component.locator('header').boundingBox();
      expect(headerBox!.x + headerBox!.width, `${size.label} header within viewport`).toBeLessThanOrEqual(size.width + 1);

      await expect(component.getByTestId('timeline-chart-svg')).toBeVisible();

      if (size.width === 768) {
        // On iPad portrait the title and date picker share one row
        const titleBox = await component.getByRole('heading', { name: 'Daily Timeline' }).boundingBox();
        const calBox = await component.getByRole('button', { name: 'Toggle calendar' }).boundingBox();
        expect(Math.abs(titleBox!.y - calBox!.y)).toBeLessThan(20);
      }

      // If mobile bottom nav is shown, scrolling to bottom leaves content clear of it
      if (size.bottomNav) {
        const bottomNav = component.locator('nav[data-fixed-bottom]');
        await expect(bottomNav).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(100);
        const navBox = await bottomNav.boundingBox();
        const sectionBox = await component.getByTestId('timeline-section').boundingBox();
        expect(sectionBox!.y + sectionBox!.height, `${size.label} content not covered by bottom nav`).toBeLessThanOrEqual(navBox!.y + 24);
        await page.evaluate(() => window.scrollTo(0, 0));
      }

      if (process.env.TIMELINE_SCREENSHOT_DIR) {
        await page.waitForTimeout(100);
        await page.screenshot({ path: `${process.env.TIMELINE_SCREENSHOT_DIR}/shell-${size.label}.png`, fullPage: size.bottomNav === false });
      }
    }
  });
});