import { test, expect } from '@playwright/experimental-ct-react';
import { LaundryBookingStory } from '../__ct__/stories';

const testGuest = { id: 'g1', name: 'John Smith', preferredName: 'Johnny' };

test.beforeEach(({ page }) => page.clock.setFixedTime(new Date('2026-12-21T09:00:00-08:00')));

test.describe('LaundryBookingModal', () => {
  test('renders header with guest name', async ({ mount }) => {
    const component = await mount(
      <LaundryBookingStory guest={testGuest} />
    );
    await expect(component.getByText('Laundry Booking')).toBeVisible();
    await expect(component.getByText('Johnny')).toBeVisible();
  });

  test('falls back to name when no preferredName', async ({ mount }) => {
    const component = await mount(
      <LaundryBookingStory guest={{ id: 'g2', name: 'Jane Doe' }} />
    );
    await expect(component.getByText('Jane Doe')).toBeVisible();
  });

  test('shows onsite/offsite toggle buttons', async ({ mount }) => {
    const component = await mount(
      <LaundryBookingStory guest={testGuest} role="checkin" />
    );
    await expect(component.getByText('onsite Service')).toBeVisible();
    await expect(component.getByText('offsite Service')).toBeVisible();
  });

  test('checkin role defaults to onsite with "Next On-site Slot"', async ({ mount }) => {
    const component = await mount(
      <LaundryBookingStory guest={testGuest} role="checkin" />
    );
    await expect(component.getByText('Next On-site Slot')).toBeVisible();
    await expect(component.getByRole('button', { name: 'Confirm Booking' })).toBeVisible();
  });

  test('checkin role can switch to offsite view', async ({ mount }) => {
    const component = await mount(
      <LaundryBookingStory guest={testGuest} role="checkin" />
    );
    await component.getByText('offsite Service').click();
    await expect(component.getByText('Off-site Laundry')).toBeVisible();
    await expect(component.getByRole('button', { name: 'Book Off-site' })).toBeVisible();
  });

  test('shows bag number input field', async ({ mount }) => {
    const component = await mount(
      <LaundryBookingStory guest={testGuest} role="checkin" />
    );
    await expect(component.locator('input[placeholder="Bag or Ticket Number"]')).toBeVisible();
  });

  test('staff role shows slot selection list for onsite', async ({ mount }) => {
    const component = await mount(
      <LaundryBookingStory guest={testGuest} role="staff" />
    );
    await expect(component.getByText('Select an available slot')).toBeVisible();
  });

  test('staff role offsite shows "Book Off-site Now" button', async ({ mount }) => {
    const component = await mount(
      <LaundryBookingStory guest={testGuest} role="staff" />
    );
    await component.getByText('offsite Service').click();
    await expect(component.getByRole('heading', { name: 'Off-site Laundry' })).toBeVisible();
    await expect(component.getByRole('button', { name: 'Book Off-site Now' })).toBeVisible();
  });

  test('Cancel button closes the modal', async ({ mount, page }) => {
    const component = await mount(
      <LaundryBookingStory guest={testGuest} />
    );
    await component.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('modal-closed')).toBeVisible();
  });

  test('X button closes the modal', async ({ mount, page }) => {
    const component = await mount(
      <LaundryBookingStory guest={testGuest} />
    );
    const headerCloseBtn = component.getByRole('button', { name: 'Close laundry booking' });
    await headerCloseBtn.click();
    await expect(page.getByTestId('modal-closed')).toBeVisible();
  });

  test('shows optional details section', async ({ mount }) => {
    const component = await mount(
      <LaundryBookingStory guest={testGuest} role="checkin" />
    );
    await expect(component.getByText('Optional Details')).toBeVisible();
  });

  test('Escape closes the modal', async ({ mount, page }) => {
    await mount(<LaundryBookingStory guest={testGuest} role="staff" />);
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('modal-closed')).toBeVisible();
  });

  test('groups times and fits a phone without sideways scrolling', async ({ mount, page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mount(<LaundryBookingStory guest={testGuest} role="staff" />);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('group', { name: 'Open now' }).getByRole('button').first()).toBeEnabled();
    await expect(dialog.getByRole('group', { name: 'Full or unavailable' }).getByRole('button', { name: /Passed/ }).first()).toBeDisabled();
    expect(await dialog.evaluate((el) => [...el.querySelectorAll('*'), el].every((node) => node.scrollWidth <= node.clientWidth + 1 || getComputedStyle(node).display === 'inline'))).toBe(true);
    for (const button of await dialog.getByRole('button').all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
});
