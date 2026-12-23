import { test, expect } from '@playwright/experimental-ct-react';
import { GuestCardStory, GuestCardListStory } from '../__ct__/stories';
import { expectReadableText } from '../__ct__/readableText';

const standardGuest = {
  id: 'guest-william',
  firstName: 'William',
  lastName: 'Miller',
  name: 'William Miller',
  housingStatus: 'RV or vehicle',
  location: 'Mountain View',
  gender: 'Male',
  age: 'Adult 18-59',
};

function getYesterdayPacific(): string {
  const now = new Date();
  now.setDate(now.getDate() - 1);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function getTodayPacific(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

test.describe('GuestCard Redesigned UI', () => {
  test('renders collapsed desktop card with standardized times, labels, and readable contrast', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const component = await mount(
      <GuestCardStory
        guest={standardGuest}
        recentGuestIds={['guest-william']}
        lastVisitDate={getYesterdayPacific()}
      />
    );

    await expect(component.getByRole('heading', { name: 'William Miller' })).toBeVisible();
    await expect(component.getByText('Recent meal')).toBeVisible();
    await expect(component.getByText('RV or vehicle')).toBeVisible();
    await expect(component.getByText('Mountain View')).toBeVisible();
    await expect(component.getByText('Adult 18-59')).toBeVisible();
    await expect(component.getByText('Last visit yesterday')).toBeVisible();

    await expect(component.getByRole('button', { name: 'Clear selection' })).toHaveText('Clear selection');
    await expectReadableText(component.getByRole('button', { name: 'Clear selection' }));
    await expect(component.getByRole('button', { name: 'Log 1 meal' })).toHaveText('1 Meal');
    await expect(component.getByRole('button', { name: 'Log 2 meals' })).toHaveText('2 Meals');
    await expect(component.getByRole('button', { name: /Details/i })).toHaveAttribute('aria-expanded', 'false');

    await expect(component.getByText('8:30 AM')).toHaveCount(2);
    await expect(component.getByText('08:30')).toHaveCount(0);

    await expectReadableText(component.getByRole('heading', { name: 'William Miller' }));
    await expectReadableText(component.getByText('Last visit yesterday'));
    await expectReadableText(component.getByRole('button', { name: 'Log 1 meal' }));

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
  });

  test('logs meals, shower, and laundry with unmistakable completed pills, undo, and Complete check-in', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const component = await mount(<GuestCardStory guest={standardGuest} />);

    await component.getByRole('button', { name: 'Log 2 meals' }).click();
    await expect(component.getByText('2 meals logged')).toBeVisible();
    await expect(component.getByRole('button', { name: 'Undo meal' })).toBeVisible();
    await expect(component.getByRole('button', { name: /Complete check-in/i })).toBeVisible();

    await component.getByRole('button', { name: /Shower/i }).click();
    await expect(component.getByText('Shower booked')).toBeVisible();
    await expect(component.getByRole('button', { name: 'Undo shower' })).toBeVisible();

    await component.getByRole('button', { name: /Laundry/i }).click();
    await expect(component.getByText('Laundry booked')).toBeVisible();
    await expect(component.getByRole('button', { name: 'Undo laundry' })).toBeVisible();

    await expectReadableText(component.getByText('2 meals logged'));
    await expectReadableText(component.getByRole('button', { name: /Complete check-in/i }));

    await component.getByRole('button', { name: /Complete check-in/i }).click();
    await expect(component.getByTestId('ct-cleared-search')).toHaveText('1');
  });

  test('Clear selection and Complete check-in clear the search box and return focus to search', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const component = await mount(<GuestCardStory guest={standardGuest} withSearchInput={true} />);

    const searchInput = component.getByLabel('Search guests');
    await expect(searchInput).toHaveValue('William');

    await component.getByRole('button', { name: 'Clear selection' }).click();
    await expect(searchInput).toHaveValue('');
    await expect(searchInput).toBeFocused();
    await expect(component.getByTestId('ct-cleared-search')).toHaveText('1');

    await searchInput.fill('William');
    await component.getByRole('button', { name: 'Log 1 meal' }).click();
    await component.getByRole('button', { name: /Complete check-in/i }).click();

    await expect(searchInput).toHaveValue('');
    await expect(searchInput).toBeFocused();
    await expect(component.getByTestId('ct-cleared-search')).toHaveText('2');
  });

  test('shows amber waitlist pill when shower slots are full and joins waitlist', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const component = await mount(
      <GuestCardStory guest={standardGuest} initialWaitlistOnQuickShower={true} />
    );

    const waitlistTrigger = component.getByRole('button', { name: /Shower.*Join waitlist/i });
    await expect(waitlistTrigger).toBeVisible();
    await waitlistTrigger.click();

    await expect(component.getByText('On waitlist')).toBeVisible();
    await expect(component.getByRole('button', { name: 'Undo shower' })).toBeVisible();
    await expectReadableText(component.getByText('On waitlist'));
  });

  test('distinguishes completed services from booked services', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const today = getTodayPacific();
    const component = await mount(
      <GuestCardStory
        guest={standardGuest}
        showerRecords={[{ id: 's1', guestId: 'guest-william', time: '08:30', date: `${today}T12:00:00Z`, dateKey: today, status: 'done' }]}
        laundryRecords={[{ id: 'l1', guestId: 'guest-william', time: '09:00 - 10:15', date: `${today}T12:00:00Z`, dateKey: today, status: 'done' }]}
        bicycleRecords={[{ id: 'b1', guestId: 'guest-william', date: `${today}T12:00:00Z`, dateKey: today, status: 'done' }]}
      />
    );

    const actions = component.getByRole('group', { name: 'Quick check-in actions for William Miller' });
    await expect(actions.getByText('Shower done')).toBeVisible();
    await expect(actions.getByText('Laundry done')).toBeVisible();
    await expect(component.getByText('Bicycle done')).toBeVisible();
  });

  test('expands Details to show grouped More Services, Guest Information, and accessible More popover menu', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const component = await mount(
      <GuestCardStory
        guest={standardGuest}
        warnings={[{ id: 'w1', guestId: 'guest-william', message: 'Check ID', severity: 2, active: true }]}
        reminders={[{ id: 'r1', guestId: 'guest-william', message: 'Pick up coat' }]}
      />
    );

    const detailsBtn = component.getByRole('button', { name: /Details/i });
    await detailsBtn.focus();
    await page.keyboard.press('Enter');
    await expect(detailsBtn).toHaveAttribute('aria-expanded', 'true');

    await expect(component.getByRole('heading', { name: 'More Services' })).toBeVisible();
    await expect(component.getByRole('heading', { name: 'Guest Information' })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Choose shower time' })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Laundry options' })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Bicycle' })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Haircut', exact: true })).toBeVisible();
    await expect(component.getByLabel('Haircut date')).toBeAttached();
    await expect(component.getByRole('button', { name: 'Holiday Service' })).toBeVisible();
    await expect(component.getByRole('button', { name: 'History' })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Reminders 1' })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Warnings 1' })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Link Guest' })).toBeVisible();

    const moreBtn = component.getByRole('button', { name: 'More options for William Miller' });
    await moreBtn.focus();
    await page.keyboard.press('ArrowDown');

    const editMenuItem = page.getByText('Edit Guest');
    await expect(editMenuItem).toBeVisible();
    await expect(page.getByText('Ban Guest')).toBeVisible();

    const menuBox = await editMenuItem.boundingBox();
    expect(menuBox).not.toBeNull();
    expect(menuBox!.y).toBeGreaterThan(0);

    await page.keyboard.press('Escape');
    await expect(editMenuItem).toBeHidden();
    await expect(moreBtn).toBeFocused();
  });

  test('keeps restrictions and warnings visible when collapsed and handles long names cleanly', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const component = await mount(
      <GuestCardStory
        guest={{
          ...standardGuest,
          id: 'guest-long',
          preferredName: 'Bartholomew Montgomery-Worthington III',
          firstName: 'Bartholomew',
          lastName: 'Montgomery-Worthington',
          name: 'Bartholomew Montgomery-Worthington',
          isBanned: true,
          bannedFromMeals: true,
          bannedFromShower: true,
          banReason: 'Repeated safety violations',
          bannedUntil: '2030-05-01T12:00:00Z',
        }}
        warnings={[{ id: 'w1', guestId: 'guest-long', message: 'Requires staff escort', severity: 3, active: true }]}
      />
    );

    await expect(component.getByText('BANNED', { exact: true })).toBeVisible();
    await expect(component.getByText(/Reason: Repeated safety violations/)).toBeVisible();
    await expect(component.getByTestId('warnings-panel')).toBeVisible();
    await expect(component.getByText('Requires staff escort')).toBeVisible();
    await expectReadableText(component.getByText('Requires staff escort'));
  });

  test('renders linked family section and inline Link Guest panel', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const component = await mount(
      <GuestCardStory
        guest={standardGuest}
        linkedGuests={[
          { id: 'buddy-1', firstName: 'Sam', lastName: 'Lee', preferredName: 'Sam Lee' },
          { id: 'buddy-2', firstName: 'Maya', lastName: 'Chen', preferredName: 'Maya Chen' },
        ]}
      />
    );

    await expect(component.getByRole('heading', { name: /Linked guests/i })).toBeVisible();
    await expect(component.getByText('Sam Lee, Maya Chen')).toBeVisible();
    await component.getByRole('button', { name: /Details/i }).click();
    await component.getByRole('button', { name: 'Link Guest' }).click();
    await expect(component.getByLabel('Find a guest to link')).toBeVisible();
  });

  test('renders tablet layout without overflow', async ({ mount, page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    const tabletComponent = await mount(<GuestCardStory guest={standardGuest} />);
    await expect(tabletComponent.getByRole('button', { name: 'Log 1 meal' })).toBeVisible();
    const tabletOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(tabletOverflow).toBe(false);
  });

  test('renders mobile layout with >= 44px touch targets and opens MobileServiceSheet', async ({ mount, page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const mobileComponent = await mount(<GuestCardStory guest={standardGuest} />);
    const buttons = mobileComponent.locator('button:visible');
    const count = await buttons.count();
    expect(count).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < count; i++) {
      const box = await buttons.nth(i).boundingBox();
      if (box) {
        expect(box.height, `Button ${i} height should be >= 44px`).toBeGreaterThanOrEqual(44);
      }
    }

    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(mobileOverflow).toBe(false);

    await mobileComponent.getByRole('button', { name: 'Quick add services' }).click();
    const sheetDialog = page.getByRole('dialog');
    await expect(sheetDialog).toBeVisible();
    await expect(sheetDialog.getByText('Quick Add for William Miller')).toBeVisible();
    await expect(sheetDialog.getByText('8:30 AM').first()).toBeVisible();
  });

  test('preserves shelter guest notice and existing booking controls', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const today = getTodayPacific();
    const component = await mount(
      <GuestCardStory
        guest={{ ...standardGuest, shelterGuest: true }}
        showerRecords={[{ id: 's1', guestId: 'guest-william', time: '08:30', date: `${today}T12:00:00Z`, dateKey: today, status: 'booked' }]}
      />
    );

    await expect(component.getByText('Shelter Guest', { exact: true })).toBeVisible();
    const actions = component.getByRole('group', { name: 'Quick check-in actions for William Miller' });
    await expect(actions.getByText('Shower booked')).toBeVisible();
    await expect(actions.getByText('Laundry')).toBeVisible();
    await expect(actions.getByText(/Shelter guest/)).toBeVisible();
  });

  test('maintains >= 4.5:1 contrast in dark mode for collapsed and expanded states', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const component = await mount(
      <GuestCardStory
        guest={standardGuest}
        recentGuestIds={['guest-william']}
        lastVisitDate={getYesterdayPacific()}
        warnings={[{ id: 'w1', guestId: 'guest-william', message: 'Dark mode check', severity: 2, active: true }]}
        darkMode={true}
      />
    );

    await expectReadableText(component.getByRole('heading', { name: 'William Miller' }));
    await expectReadableText(component.getByText('Last visit yesterday'));
    await expectReadableText(component.getByText('Recent meal'));
    await expectReadableText(component.getByRole('button', { name: 'Log 1 meal' }));
    await expectReadableText(component.getByText('Dark mode check'));

    await component.getByRole('button', { name: /Details/i }).click();
    await expectReadableText(component.getByRole('button', { name: 'Choose shower time' }));
    await expectReadableText(component.getByRole('button', { name: 'History' }));
    await expectReadableText(component.getByRole('button', { name: 'Link Guest' }));
  });

  test('renders a 30-card guest list cleanly without overflow', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const component = await mount(<GuestCardListStory count={30} />);
    await expect(component.getByRole('heading', { name: 'Guest0 Person0' })).toBeVisible();
    await expect(component.getByRole('heading', { name: 'Guest29 Person29' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
  });
});

test('keeps the name readable beside the completion action on a narrow phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const component = await mount(<GuestCardStory guest={standardGuest} />);
  await component.getByRole('button', { name: 'Log 1 meal' }).click();
  await expect(component.getByRole('button', { name: 'Complete check-in' })).toBeVisible();
  const heading = component.getByRole('heading', { name: 'William Miller' });
  await expect.poll(() => heading.evaluate(el => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))).toBeLessThan(2.1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
