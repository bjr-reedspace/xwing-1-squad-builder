import { expect, test } from '@playwright/test';
import {
  attachErrorMonitor,
  expectVisibleImagesLoaded,
  registerAndSignInWithPasskey,
} from './helpers';

test.describe('Squad Builder core workflows & First Edition rules', () => {
  test('loads app cleanly, switches factions independently, and adds/clones/removes ships', async ({ page }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    await expect(page.getByRole('heading', { name: /X-Wing Squad Builder/i })).toBeVisible();
    await expect(page.getByText('Squadron Bay Empty')).toBeVisible();
    await expectVisibleImagesLoaded(page, 'header');

    // Add X-wing in Rebel Alliance
    await page.getByRole('button', { name: 'X-wing', exact: true }).click();
    await expect(page.getByText('Squadron Bay Empty')).not.toBeVisible();
    await expect(page.getByLabel('Pilot')).toHaveCount(1);

    // Switch to Galactic Empire — should have its own empty squad
    await page.getByRole('button', { name: 'Empire', exact: true }).click();
    await expect(page.getByText('Squadron Bay Empty')).toBeVisible();
    await page.getByRole('button', { name: 'TIE Fighter', exact: true }).click();
    await expect(page.getByLabel('Pilot')).toHaveCount(1);

    // Switch to Scum — also independent
    await page.getByRole('button', { name: 'Scum', exact: true }).click();
    await expect(page.getByText('Squadron Bay Empty')).toBeVisible();

    // Switch back to Rebels — X-wing is still there
    await page.getByRole('button', { name: 'Rebels', exact: true }).click();
    await expect(page.getByLabel('Pilot')).toHaveCount(1);

    // Clone ship -> now 2 ships
    await page.getByTitle('Clone ship').first().click();
    await expect(page.getByLabel('Pilot')).toHaveCount(2);

    // Remove one ship -> back to 1
    await page.getByTitle('Remove ship').last().click();
    await expect(page.getByLabel('Pilot')).toHaveCount(1);

    // New Squad resets bay
    await page.getByRole('button', { name: 'New Squad' }).click();
    await expect(page.getByText('Squadron Bay Empty')).toBeVisible();

    monitor.assertClean();
  });

  test('applies grants, dynamic slots, dual-card flip, negative refits, and live maneuver dial', async ({ page }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    // 1. Add A-wing -> test dynamic Elite slot from A-wing Test Pilot, dual-card flip, and Chardaan Refit (-2)
    await page.getByPlaceholder('Filter ships...').fill('A-wing');
    await page.getByRole('button', { name: 'A-wing', exact: true }).click();
    await page.getByPlaceholder('Filter ships...').fill('');

    // Select Jake Farrell (24 pts, 1 Elite + 1 Missile + Title + Mod)
    const awingPilot = page.getByLabel('Pilot').first();
    await awingPilot.selectOption({ label: 'PS 7 — • Jake Farrell (24 pts)' });
    await expect(page.getByLabel('Elite slot')).toHaveCount(1);

    // Equip A-wing Test Pilot title -> grants a 2nd Elite slot!
    await page.getByLabel('Title slot').selectOption({ label: 'A-wing Test Pilot (+0)' });
    await expect(page.getByLabel('Elite slot')).toHaveCount(2);

    // Equip Adaptability (-1) in 1st Elite slot, then flip it to Adaptability (+1)
    await page.getByLabel('Elite slot').first().selectOption({ label: 'Adaptability (-1) (+0)' });
    await page.getByTitle('Flip dual card').click();
    await expect(page.getByLabel('Elite slot').first().locator('option:checked')).toContainText(
      'Adaptability (+1)',
    );

    // Equip Chardaan Refit (-2) -> ship points drop from 24 to 22
    await page.getByLabel('Missile slot').selectOption({ label: 'Chardaan Refit (-2)' });
    await expect(page.getByRole('main').getByText('22 pts', { exact: true })).toBeVisible();

    // Remove A-wing Test Pilot -> 2nd Elite slot is pruned cleanly back to 1
    await page.getByLabel('Title slot').selectOption('');
    await expect(page.getByLabel('Elite slot')).toHaveCount(1);

    // 2. Add X-wing -> test R2 Astromech live Maneuver Dial modification
    await page.getByRole('button', { name: 'X-wing', exact: true }).click();
    await page.getByLabel('Astromech slot').selectOption({ label: 'R2 Astromech (+1)' });
    // Click X-wing card to inspect pilot + live dial
    await page.getByLabel('Ship').nth(1).locator('..').locator('..').click();
    await expect(page.getByText('Modified by upgrades')).toBeVisible();
    await expectVisibleImagesLoaded(page);

    monitor.assertClean();
  });

  test('validates points over limit, unique conflicts, and Epic mode Huge ships', async ({ page }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    // Add YT-1300 with Han Solo pilot AND Han Solo crew -> unique conflict!
    await page.getByPlaceholder('Filter ships...').fill('YT-1300');
    await page.getByRole('button', { name: 'YT-1300', exact: true }).click();
    await page.getByPlaceholder('Filter ships...').fill('');

    await page.getByLabel('Pilot').first().selectOption({ label: 'PS 9 — • Han Solo (46 pts)' });

    // Equip Veteran Instincts (+2 PS => PS 11 (9)) + Millennium Falcon (Evade action)
    await page.getByLabel('Elite slot').first().selectOption({ label: 'Veteran Instincts (+1)' });
    await expect(page.getByText(/PS 11/).first()).toBeVisible();

    // Equip Han Solo crew -> triggers cross-type unique conflict error
    await page.getByLabel('Crew slot').first().selectOption({ label: '• Han Solo (+2)' });
    await expect(page.getByText(/Unique card .*Han Solo.* appears 2 times/i)).toBeVisible();

    // Clone YT-1300 twice to exceed 100 pts -> triggers points-over-limit error
    await page.getByTitle('Clone ship').first().click();
    await page.getByTitle('Clone ship').first().click();
    await expect(page.getByText(/Squad exceeds point limit/i)).toBeVisible();

    // Switch to Epic (300) -> over-limit clears, Epic points badge appears, Huge ships unlock
    await page.getByLabel('Game Mode').selectOption('epic');
    await expect(page.getByText(/Epic 0\/5/)).toBeVisible();
    await expect(page.getByText(/Squad exceeds point limit/i)).not.toBeVisible();
    await expect(page.getByRole('button', { name: 'GR-75 Medium Transport' })).toBeVisible();

    // Add Huge ship GR-75 (epic_points = 2) -> Epic points increment to 2/5
    await page.getByRole('button', { name: 'GR-75 Medium Transport' }).click();
    await expect(page.getByText(/Epic 2\/5/)).toBeVisible();

    // Switch back to Standard -> Huge ship violation flagged
    await page.getByLabel('Game Mode').selectOption('standard');
    await expect(page.getByText(/Huge ships are not legal in Standard/i)).toBeVisible();

    monitor.assertClean();
  });

  test('selects up to 3 obstacles with all 18 obstacle images loaded', async ({ page }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    await page.getByRole('button', { name: /Obstacles \(0\/3\)/ }).click();
    await expect(page.getByRole('heading', { name: /Obstacles \(0\/3\)/ })).toBeVisible();

    // Verify all 18 obstacle PNGs render cleanly
    const obsCount = await expectVisibleImagesLoaded(page, 'main');
    expect(obsCount).toBeGreaterThanOrEqual(18);

    // Select 3 obstacles
    await page.getByRole('button', { name: /Core Asteroid 1/ }).click();
    await page.getByRole('button', { name: /TFA Asteroid 1/ }).click();
    await page.getByRole('button', { name: /Decimator Debris 1/ }).click();
    await expect(page.getByRole('heading', { name: /Obstacles \(3\/3\)/ })).toBeVisible();

    // 4th obstacle button should be disabled
    await expect(page.getByRole('button', { name: /YT-2400 Debris 1/ })).toBeDisabled();

    // Clear resets to 0/3
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Obstacles \(0\/3\)/ })).toBeVisible();

    monitor.assertClean();
  });
});
