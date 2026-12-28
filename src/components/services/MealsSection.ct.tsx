import { test, expect } from '@playwright/experimental-ct-react';
import { MealsSectionStory } from '../__ct__/stories';

// Compute today's date in Pacific time (matches component's todayPacificDateString())
const pacificToday = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

// Create an ISO timestamp that falls within today in Pacific time
const todayDate = `${pacificToday}T12:00:00.000Z`;

// RV Meals is intentionally hidden from the quick add panel on Wednesdays
// (see MEAL_CATEGORIES filter in MealsSection.tsx), so tests must not assume
// it's always visible.
const isTodayWednesday = new Date(`${pacificToday}T12:00:00.000Z`).getUTCDay() === 3;

const sampleGuests = [
  { id: 'g1', firstName: 'John', lastName: 'Smith', preferredName: 'Johnny', name: 'John Smith' },
  { id: 'g2', firstName: 'Jane', lastName: 'Doe', preferredName: '', name: 'Jane Doe' },
];

test.describe('MealsSection', () => {
  test('renders header and title', async ({ mount }) => {
    const component = await mount(<MealsSectionStory />);
    await expect(component.getByRole('heading', { name: 'Meals', exact: true })).toBeVisible();
    await expect(component.getByText('Service Distribution Tracker')).toHaveCount(0);
  });

  test('shows Today label for today', async ({ mount }) => {
    const component = await mount(<MealsSectionStory />);
    await expect(component.getByTestId('meals-date-nav').getByText('Today', { exact: true })).toBeVisible();
  });

  test('shows paused meal automation state from settings', async ({ mount }) => {
    const component = await mount(<MealsSectionStory autoMealAdditionsEnabled={false} />);

    await expect(component.getByText('Meal Automation')).toBeVisible();
    await component.getByText('Meal Automation').click();
    await expect(component.getByRole('switch', { name: 'Automatic RV, lunch bag, and day worker additions' })).toHaveAttribute('aria-checked', 'false');
    await expect(component.getByText('Paused')).toBeVisible();
  });

  test('displays zero stats when no records', async ({ mount }) => {
    const component = await mount(<MealsSectionStory />);
    // All stat cards should show 0
    const statCards = component.locator('text="0"');
    await expect(statCards.first()).toBeVisible();
  });

  test('shows "No meals logged" empty state when no records', async ({ mount }) => {
    const component = await mount(<MealsSectionStory />);
    await expect(component.getByText('No meals logged for this date')).toBeVisible();
  });

  test('displays stat card labels', async ({ mount }) => {
    const component = await mount(<MealsSectionStory />);
    // Primary stat cards
    await expect(component.getByText('Total Meals')).toBeVisible();
    await expect(component.getByRole('term').filter({ hasText: /^Guest Meals$/ })).toBeVisible();
    await expect(component.getByText('Proxy Pickups', { exact: true })).toBeVisible();
    await expect(component.getByRole('term').filter({ hasText: /^Lunch Bags$/ })).toBeVisible();
    // Distribution details (compact stats) — scope to stats section to avoid filter dropdown collisions
    const distributionSection = component.getByRole('group', { name: 'Service mix' });
    await expect(component.getByText('Extra', { exact: true })).toBeVisible();
    await expect(component.getByText('RV', { exact: true })).toBeVisible();
    await expect(distributionSection.getByText('Day Worker', { exact: true })).toBeVisible();
    await expect(distributionSection.getByText('Shelter', { exact: true })).toBeVisible();
    await expect(distributionSection.getByText('United Effort', { exact: true })).toBeVisible();
  });

  test('highlights proxy pickups with handshake badge and picked-up-by text', async ({ mount }) => {
    const component = await mount(
      <MealsSectionStory
        mealRecords={[
          { id: 'm1', guestId: 'g1', pickedUpByGuestId: 'g2', count: 1, date: todayDate, createdAt: todayDate },
        ]}
        guests={sampleGuests}
      />
    );

    await expect(component.getByText('Proxy Pickup', { exact: true })).toBeVisible();
    await expect(component.getByText('\u{1F91D} Proxy Pickup', { exact: true })).not.toBeVisible();
    await expect(component.getByText('Picked up by Jane', { exact: false })).toBeVisible();
  });

  test('computes stats from seeded meal records', async ({ mount }) => {
    const component = await mount(
      <MealsSectionStory
        mealRecords={[
          { id: 'm1', guestId: 'g1', count: 3, date: todayDate, createdAt: todayDate },
          { id: 'm2', guestId: 'g2', count: 2, date: todayDate, createdAt: todayDate },
        ]}
        rvMealRecords={[
          { id: 'rv1', guestId: 'bulk', count: 10, date: todayDate, createdAt: todayDate },
        ]}
        guests={sampleGuests}
      />
    );
    // Total should be 3 + 2 + 10 = 15
    await expect(component.getByText('15', { exact: true })).toBeVisible();
    // Guest count should be 5
    await expect(component.getByRole('definition').filter({ hasText: /^5$/ })).toBeVisible();
    // RV count should be 10
    await expect(component.getByText('10', { exact: true })).toBeVisible();
  });

  test('shows activity log with meal records', async ({ mount }) => {
    const component = await mount(
      <MealsSectionStory
        mealRecords={[
          { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
        ]}
        guests={sampleGuests}
      />
    );
    // Activity log header should show count
    await expect(component.getByText('Activity Log (1)')).toBeVisible();
    // Guest name should be displayed (preferredName = Johnny)
    await expect(component.getByText('Johnny')).toBeVisible();
  });

  test('displays guest name for meal records using firstName/lastName fallback', async ({ mount }) => {
    const component = await mount(
      <MealsSectionStory
        mealRecords={[
          { id: 'm1', guestId: 'g2', count: 1, date: todayDate, createdAt: todayDate },
        ]}
        guests={sampleGuests}
      />
    );
    // g2 has no preferredName, should show "Jane Doe"
    await expect(component.getByText('Jane Doe')).toBeVisible();
  });

  test('shows RV Meal Distribution label for RV records', async ({ mount }) => {
    const component = await mount(
      <MealsSectionStory
        rvMealRecords={[
          { id: 'rv1', guestId: 'bulk', count: 15, date: todayDate, createdAt: todayDate },
        ]}
      />
    );
    await expect(component.getByText('RV Meal Distribution')).toBeVisible();
  });

  test('shows Day Worker Center label for day worker records', async ({ mount }) => {
    const component = await mount(
      <MealsSectionStory
        dayWorkerMealRecords={[
          { id: 'dw1', guestId: 'bulk', count: 8, date: todayDate, createdAt: todayDate },
        ]}
      />
    );
    await expect(component.getByText('Day Worker Center')).toBeVisible();
  });

  test('Add Bulk Meals button toggles the quick add panel', async ({ mount }) => {
    const component = await mount(<MealsSectionStory />);
    // Panel should not be visible initially
    await expect(component.getByText('Quick Add Bulk Meals')).not.toBeVisible();
    // Click Add Bulk Meals button
    await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
    // Panel should now be visible with all categories
    await expect(component.getByText('Quick Add Bulk Meals')).toBeVisible();
    if (!isTodayWednesday) {
      await expect(component.getByText('RV deliveries')).toBeVisible();
    }
    await expect(component.getByText('Shelter meals')).toBeVisible();
    await expect(component.getByText('Partner organization')).toBeVisible();
  });

  test('bulk add panel shows all category cards', async ({ mount }) => {
    const component = await mount(<MealsSectionStory />);
    await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
    // RV Meals is hidden on Wednesdays by design
    if (isTodayWednesday) {
      await expect(component.getByText('RV deliveries')).not.toBeVisible();
    } else {
      await expect(component.getByText('RV deliveries')).toBeVisible();
    }
    await expect(component.getByText('Day worker center')).toBeVisible();
    await expect(component.getByText('Shelter meals')).toBeVisible();
    await expect(component.getByText('To-go lunch bags')).toBeVisible();
    await expect(component.getByText('Partner organization')).toBeVisible();
  });

  test('Close button hides the bulk add panel', async ({ mount }) => {
    const component = await mount(<MealsSectionStory />);
    await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
    await expect(component.getByText('Quick Add Bulk Meals')).toBeVisible();
    await component.getByRole('button', { name: 'Close' }).click();
    // Panel should be hidden after animation
    await expect(component.getByText('Quick Add Bulk Meals')).not.toBeVisible();
  });

  test('date navigation shifts to previous day', async ({ mount }) => {
    const component = await mount(<MealsSectionStory />);
    // Verify we start on today
    await expect(component.getByTestId('meals-date-nav').getByText('Today', { exact: true })).toBeVisible();
    // Click left arrow to go to previous day
    const prevButton = component.locator('button').first();
    await prevButton.click();
    // Should now show "Archived Records" since it's not today
    await expect(component.getByText('Archived Records')).toBeVisible();
  });

  test('shows type badge for different record types', async ({ mount }) => {
    const component = await mount(
      <MealsSectionStory
        shelterMealRecords={[
          { id: 's1', guestId: 'bulk', count: 5, date: todayDate, createdAt: todayDate },
        ]}
        lunchBagRecords={[
          { id: 'lb1', guestId: 'bulk', count: 3, date: todayDate, createdAt: todayDate },
        ]}
      />
    );
    // Activity log should show type badges (note: badges use CSS uppercase, DOM text is lowercase for shelter)
    await expect(component.locator(':text-is("shelter")').first()).toBeVisible();
    await expect(component.getByText('Lunch Bag', { exact: true })).toBeVisible();
  });

  test.describe('Multi-Guest Meal Entry', () => {
    test('shows multi-guest section heading after opening add panel', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      await expect(component.getByText('Multi-Guest Meal Entry')).toBeVisible();
    });

    test('lists only guests with a meal record on the selected date', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            // g1 has a meal today; g2 does not
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      // Scope to the multi-guest guest list to avoid matching dropdown options / activity log
      const guestList = component.getByTestId('multi-guest-list');
      // Only Johnny (g1) should appear; Jane Doe (g2) has no meal today
      await expect(guestList.getByText('Johnny')).toBeVisible();
      await expect(guestList.getByText('Jane Doe')).not.toBeVisible();
    });

    test('shows "No guests served on this date" when no meal records exist', async ({ mount }) => {
      const component = await mount(<MealsSectionStory guests={sampleGuests} />);
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      await expect(component.getByText('No guests served on this date')).toBeVisible();
    });

    test('shows "0 guests shown" count when no meal records exist', async ({ mount }) => {
      const component = await mount(<MealsSectionStory guests={[]} />);
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      const bulkSection = component.getByTestId('multi-guest-list').locator('xpath=ancestor::section[1]');
      await expect(bulkSection.getByText('0 guests shown')).toBeVisible();
    });

    test('filters visible date-scoped guests by name search', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
            { id: 'm2', guestId: 'g2', count: 1, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      const bulkSection = component.getByTestId('multi-guest-list').locator('xpath=ancestor::section[1]');
      const searchInput = component.getByLabel('Search guests for bulk meal add');
      await searchInput.fill('jane');
      await expect(bulkSection.getByText('1 guest shown')).toBeVisible();
      // Scope to the multi-guest guest list to avoid matching dropdown options / activity log
      const guestList = component.getByTestId('multi-guest-list');
      await expect(guestList.getByText('Jane Doe')).toBeVisible();
    });

    test('Select All selects all visible guests', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
            { id: 'm2', guestId: 'g2', count: 1, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      const bulkSection = component.getByTestId('multi-guest-list').locator('xpath=ancestor::section[1]');
      await bulkSection.getByRole('button', { name: 'Select all visible guests' }).click();
      await expect(bulkSection.getByText('2 guests shown · 2 selected')).toBeVisible();
    });

    test('Clear deselects all selected guests', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
            { id: 'm2', guestId: 'g2', count: 1, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      const bulkSection = component.getByTestId('multi-guest-list').locator('xpath=ancestor::section[1]');
      await bulkSection.getByRole('button', { name: 'Select all visible guests' }).click();
      await bulkSection.getByRole('button', { name: 'Deselect all guests' }).click();
      // No "selected" suffix
      await expect(bulkSection.getByText('2 guests shown')).toBeVisible();
    });

    test('submit button is disabled when no guests selected', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      const bulkSection = component.getByTestId('multi-guest-list').locator('xpath=ancestor::section[1]');
      const submitBtn = bulkSection.getByText('Select Guests Above');
      await expect(submitBtn).toBeVisible();
    });

    test('submit button shows selected count when guests are selected', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
            { id: 'm2', guestId: 'g2', count: 1, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      const bulkSection = component.getByTestId('multi-guest-list').locator('xpath=ancestor::section[1]');
      await bulkSection.getByRole('button', { name: 'Select all visible guests' }).click();
      await expect(bulkSection.getByText('Add 1 to 2 Guests')).toBeVisible();
    });

    test('shows meal count badge for guests with existing meals', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      // Scope to the multi-guest guest list to avoid matching the filter dropdown option
      const guestList = component.getByTestId('multi-guest-list');
      await expect(guestList.getByText('1 meal')).toBeVisible();
    });

    test('shows "(limit)" badge for guests at the max base meals', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 2, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      const guestList = component.getByTestId('multi-guest-list');
      await expect(guestList.getByText('2 meals (limit)')).toBeVisible();
    });

    test('"Can Add More" filter hides guests at the limit', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
            { id: 'm2', guestId: 'g2', count: 2, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      const bulkSection = component.getByTestId('multi-guest-list').locator('xpath=ancestor::section[1]');
      // All from This Date shows both guests
      await expect(bulkSection.getByText('2 guests shown')).toBeVisible();
      // Switch to "Can Add More"
      await component.getByLabel('Filter by meal status').selectOption('can_add_more');
      await expect(bulkSection.getByText('1 guest shown')).toBeVisible();
      const guestList = component.getByTestId('multi-guest-list');
      await expect(guestList.getByText('Johnny')).toBeVisible();
      // Jane (at 2 meals/limit) should not be visible
      await expect(guestList.getByText('Jane Doe')).not.toBeVisible();
    });

    test('"Has Meal" filter shows only guests who have a meal on this date', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
            { id: 'm2', guestId: 'g2', count: 1, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      const bulkSection = component.getByTestId('multi-guest-list').locator('xpath=ancestor::section[1]');
      await component.getByLabel('Filter by meal status').selectOption('has_meal');
      await expect(bulkSection.getByText('2 guests shown')).toBeVisible();
    });

    test('selections persist when changing the filter', async ({ mount }) => {
      const component = await mount(
        <MealsSectionStory
          guests={sampleGuests}
          mealRecords={[
            { id: 'm1', guestId: 'g1', count: 1, date: todayDate, createdAt: todayDate },
            { id: 'm2', guestId: 'g2', count: 2, date: todayDate, createdAt: todayDate },
          ]}
        />
      );
      await component.getByRole('button', { name: 'Add Bulk Meals' }).click();
      const bulkSection = component.getByTestId('multi-guest-list').locator('xpath=ancestor::section[1]');
      // Start with "All from This Date" filter, select Johnny (g1)
      await expect(bulkSection.getByText('2 guests shown')).toBeVisible();
      const guestList = component.getByTestId('multi-guest-list');
      const johnnyButton = guestList.getByRole('button', { name: /Johnny/ });
      await johnnyButton.click();
      // Verify Johnny is selected
      await expect(bulkSection.getByText('2 guests shown · 1 selected')).toBeVisible();
      // Change to "Can Add More" filter
      await component.getByLabel('Filter by meal status').selectOption('can_add_more');
      // Selection should persist - only Johnny (g1) should still be visible since g2 is at the limit
      await expect(bulkSection.getByText('1 guest shown · 1 selected')).toBeVisible();
      // Change back to "All from This Date"
      await component.getByLabel('Filter by meal status').selectOption('all');
      // Both guests should be visible again, and selection should still be there
      await expect(bulkSection.getByText('2 guests shown · 1 selected')).toBeVisible();
    });
  });
});

test.describe('Mobile toolbar layout', () => {
  for (const width of [375, 320]) {
    test.describe(`at ${width}px`, () => {
      test.use({ viewport: { width, height: 812 } });

      test('arrows and date controls stay inside the card for admins', async ({ mount, page }) => {
        const component = await mount(<MealsSectionStory />);
        const toolbar = component.getByTestId('meals-toolbar');

        // Single set of day arrows even when calendar popup is enabled
        await expect(toolbar.getByRole('button', { name: 'Previous day', exact: true })).toHaveCount(1);
        await expect(toolbar.getByRole('button', { name: 'Next day', exact: true })).toHaveCount(1);
        await expect(component.getByTestId('meals-date-nav').getByText('Today', { exact: true })).toBeVisible();

        const expectButtonsInsideToolbar = async () => {
          const cardBox = await toolbar.boundingBox();
          expect(cardBox).not.toBeNull();
          const buttons = toolbar.locator('button:visible');
          const count = await buttons.count();
          for (let i = 0; i < count; i++) {
            const box = await buttons.nth(i).boundingBox();
            expect(box).not.toBeNull();
            expect(box!.x).toBeGreaterThanOrEqual(cardBox!.x);
            expect(box!.x + box!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1);
          }
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
          expect(overflow).toBe(false);
        };

        await expectButtonsInsideToolbar();

        // Past date adds the extra "Today" button — still must fit
        await toolbar.getByRole('button', { name: 'Previous day', exact: true }).click();
        await expect(component.getByText('Archived Records')).toBeVisible();
        await expectButtonsInsideToolbar();

        // Calendar dropdown and its day cells must stay inside the viewport
        await toolbar.getByRole('button', { name: 'Toggle calendar' }).click();
        const dropdown = component.getByTestId('service-date-picker-dropdown');
        await expect(dropdown).toBeVisible();
        const ddBox = await dropdown.boundingBox();
        expect(ddBox!.x).toBeGreaterThanOrEqual(0);
        expect(ddBox!.x + ddBox!.width).toBeLessThanOrEqual(width);

        const dayButtons = dropdown.locator('.grid-cols-7.gap-1 button');
        const dayCount = await dayButtons.count();
        expect(dayCount).toBe(42);
        for (let i = 0; i < dayCount; i++) {
          const box = await dayButtons.nth(i).boundingBox();
          expect(box!.x).toBeGreaterThanOrEqual(ddBox!.x);
          expect(box!.x + box!.width).toBeLessThanOrEqual(ddBox!.x + ddBox!.width + 1);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      });
    });
  }
});
