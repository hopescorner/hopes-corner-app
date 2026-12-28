import { test, expect } from '@playwright/experimental-ct-react';
import { KeyboardShortcutsBar } from './KeyboardShortcutsBar';

test.describe('KeyboardShortcutsBar', () => {
  test('keeps the help button visible and hints collapsed', async ({ mount }) => {
    const component = await mount(<KeyboardShortcutsBar />);
    // Scoped to the desktop bar (mobile row removed — no physical keyboard).
    const desktopBar = component.locator('#all-keyboard-shortcuts');

    await expect(desktopBar).not.toContainText('Ctrl+K');
    await expect(desktopBar).toContainText('All shortcuts');
    // Secondary hints stay hidden until expanded
    await expect(desktopBar).not.toContainText('Shower');
    await expect(desktopBar).not.toContainText('Laundry');
    await expect(desktopBar).not.toContainText('Navigate');
  });

  test('reveals all shortcuts when the "?" toggle is clicked', async ({ mount }) => {
    const component = await mount(<KeyboardShortcutsBar />);

    await component.getByRole('button', { name: /All shortcuts/ }).click();

    await expect(component).toContainText('Ctrl+K');
    await expect(component).toContainText('Navigate');
    await expect(component).toContainText('Expand');
    await expect(component).toContainText('Log meals');
    await expect(component).toContainText('Shower');
    await expect(component).toContainText('Laundry');
    await expect(component).toContainText('Bike');
    await expect(component).toContainText('History');
    await expect(component).toContainText('Undo');
    await expect(component).toContainText('Clear');
    await expect(component).toContainText('Fewer shortcuts');
  });

  test('collapses all shortcut hints', async ({ mount }) => {
    const component = await mount(<KeyboardShortcutsBar />);
    const desktopBar = component.locator('#all-keyboard-shortcuts');

    await component.getByRole('button', { name: /All shortcuts/ }).click();
    await expect(desktopBar).toContainText('Shower');

    await component.getByRole('button', { name: /Fewer shortcuts/ }).click();
    await expect(desktopBar).not.toContainText('Shower');
    await expect(desktopBar).toContainText('All shortcuts');
  });

  test('renders kbd elements for all shortcuts when expanded', async ({ mount }) => {
    const component = await mount(<KeyboardShortcutsBar />);

    const collapsedKbds = await component.locator('kbd').count();
    expect(collapsedKbds).toBe(1);

    await component.getByRole('button', { name: /All shortcuts/ }).click();

    // Expanded: 12 shortcut kbds + "?" = 13
    const expandedKbds = await component.locator('kbd').count();
    expect(expandedKbds).toBe(13);
  });

  test('accepts custom className', async ({ mount }) => {
    const component = await mount(<KeyboardShortcutsBar className="my-custom" />);
    await expect(component).toHaveClass(/my-custom/);
  });
});
