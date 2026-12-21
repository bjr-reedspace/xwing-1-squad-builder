import { expect, test } from '@playwright/test';
import {
  attachErrorMonitor,
  expectVisibleImagesLoaded,
  registerAndSignInWithPasskey,
} from './helpers';

test.describe('Card Browser across all 7 asset categories', () => {
  test('browses, searches, filters, and inspects images in every category', async ({ page }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    await page.getByRole('button', { name: 'Card Browser' }).click();

    // 1. Pilots
    await expect(page.getByRole('button', { name: 'Pilots (297)' })).toBeVisible();
    await page.getByPlaceholder(/Search name, ship, or ability text/).fill('Wedge Antilles');
    const wedgeCard = page.getByRole('button', { name: /Wedge Antilles/ }).first();
    await expect(wedgeCard).toBeVisible();
    await expectVisibleImagesLoaded(page, 'main');
    await wedgeCard.click();
    await expect(page.getByRole('heading', { name: /Wedge Antilles/ })).toBeVisible();
    await expect(page.getByText(/X-wing Expansion Pack/)).toBeVisible();
    await page.locator('.fixed button').click();

    // 2. Upgrades
    await page.getByRole('button', { name: 'Upgrades (367)' }).click();
    await page.getByPlaceholder(/Search name, ship, or ability text/).fill('Push the Limit');
    const ptlCard = page.getByRole('button', { name: /Push the Limit/ }).first();
    await expect(ptlCard).toBeVisible();
    await expectVisibleImagesLoaded(page, 'main');
    await ptlCard.click();
    await expect(page.getByRole('heading', { name: /Push the Limit/ })).toBeVisible();
    await page.locator('.fixed button').click();

    // 3. Ships (with Maneuver Dials)
    await page.getByRole('button', { name: 'Ships (56)' }).click();
    await page.getByPlaceholder(/Search name, ship, or ability text/).fill('TIE Defender');
    await expect(page.getByRole('heading', { name: 'TIE Defender' })).toBeVisible();
    await page.getByPlaceholder(/Search name, ship, or ability text/).fill('');

    // 4. Conditions (10 cards)
    await page.getByRole('button', { name: 'Conditions (10)' }).click();
    await expect(page.getByRole('heading', { name: "I'll Show You the Dark Side" })).toBeVisible();
    const condImgs = await expectVisibleImagesLoaded(page, 'main');
    expect(condImgs).toBe(10);

    // 5. Damage Decks (Core, TFA Core, Rebel Transport)
    await page.getByRole('button', { name: 'Damage Decks' }).click();
    await expect(page.getByRole('heading', { name: 'Direct Hit!' })).toBeVisible();
    await expectVisibleImagesLoaded(page, 'main');

    const deckSelect = page.locator('main select').last();
    await deckSelect.selectOption('core-tfa');
    await expect(page.getByRole('heading', { name: 'Shaken Pilot' })).toBeVisible();
    await expectVisibleImagesLoaded(page, 'main');

    await deckSelect.selectOption('rebel-transport');
    await expect(page.getByRole('heading', { name: 'Reactor Cowl Rupture' })).toBeVisible();
    await expectVisibleImagesLoaded(page, 'main');

    // 6. Reference Cards (33 cards)
    await page.getByRole('button', { name: 'Reference (33)' }).click();
    await expect(page.getByText('Ion Token')).toBeVisible();
    const refImgs = await expectVisibleImagesLoaded(page, 'main');
    expect(refImgs).toBe(33);

    // 7. Expansions (63 sources)
    await page.getByRole('button', { name: 'Expansions (63)' }).click();
    await page.getByPlaceholder(/Search name, ship, or ability text/).fill('SWX74');
    await expect(page.getByText("Saw's Renegades Expansion Pack")).toBeVisible();
    await expectVisibleImagesLoaded(page, 'main');

    monitor.assertClean();
  });
});
