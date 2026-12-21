import { expect, test } from '@playwright/test';
import {
  attachErrorMonitor,
  expectVisibleImagesLoaded,
  registerAndSignInWithPasskey,
} from './helpers';

test.describe('Collection tracker & live Squad Builder ownership validation', () => {
  test('tracks owned expansions across reload and flags unowned cards in Squad Builder', async ({ page }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    await page.getByRole('button', { name: 'Collection' }).click();
    await expect(page.getByRole('heading', { name: /Your Expansion Collection/i })).toBeVisible();

    // Filter to Core Set (SWX01) and add 1 copy
    await page.getByPlaceholder(/Filter by expansion name/).fill('SWX01');
    await expectVisibleImagesLoaded(page, 'main');
    await page.getByLabel('Add Core Set').click();

    // Core Set has 3 ships (1 X-wing + 2 TIE Fighters)
    await expect(page.getByText('Owned Packs').locator('..')).toContainText('1');
    await expect(page.getByText('Ship Models').locator('..')).toContainText('3');

    // Reload and verify localStorage persistence
    await page.reload();
    await page.getByRole('button', { name: 'Collection' }).click();
    await expect(page.getByText('Owned Packs').locator('..')).toContainText('1');

    // Go to Squad Builder and add Wedge Antilles (from X-wing Expansion Pack, NOT Core Set!)
    await page.getByRole('button', { name: 'Rebels', exact: true }).click();
    await page.getByRole('button', { name: 'X-wing', exact: true }).click();
    await page.getByLabel('Pilot').first().selectOption({ label: 'PS 9 — • Wedge Antilles (29 pts)' });

    // Collection warning should appear for Wedge Antilles
    await expect(page.getByText(/Collection: need 1× Wedge Antilles \(own 0\)/)).toBeVisible();

    // Add X-wing Expansion Pack to Collection -> warning disappears!
    await page.getByRole('button', { name: 'Collection' }).click();
    await page.getByPlaceholder(/Filter by expansion name/).fill('X-wing Expansion Pack');
    await page.getByLabel('Add X-wing Expansion Pack').click();

    await page.getByRole('button', { name: 'Rebels', exact: true }).click();
    await expect(page.getByText(/Collection: need 1× Wedge Antilles/)).not.toBeVisible();

    // Clear Collection removes all owned packs
    await page.getByRole('button', { name: 'Collection' }).click();
    await page.getByRole('button', { name: 'Clear Collection' }).click();
    await expect(page.getByText('Owned Packs').locator('..')).toContainText('0');

    monitor.assertClean();
  });
});
