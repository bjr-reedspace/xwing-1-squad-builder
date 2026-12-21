import { expect, test } from '@playwright/test';
import {
  attachErrorMonitor,
  expectVisibleImagesLoaded,
  registerAndSignInWithPasskey,
} from './helpers';

test.describe('Persistence, Share URL, XWS Import/Export, QR, and Print', () => {
  test('saves squad to account API, reloads page, restores it, and deletes it', async ({ page }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    await page.getByLabel('Squadron Name').fill('Rogue Flight Alpha');
    await page.getByRole('button', { name: 'X-wing', exact: true }).click();
    await page.getByLabel('Elite slot').selectOption({ label: 'Push the Limit (+3)' });
    await page.getByPlaceholder(/Deployment formation/).fill('Flank left with Wedge');

    await page.getByRole('button', { name: 'Save Squad' }).click();
    await expect(page.getByRole('button', { name: 'Saved!' })).toBeVisible();

    // Reload browser completely
    await page.reload();
    await expect(page.getByText('Squadron Bay Empty')).toBeVisible();

    // Open Saved drawer and load saved squad
    await page.getByRole('button', { name: /Saved \(1\)/ }).click();
    await page.getByRole('button', { name: /Rogue Flight Alpha/ }).click();

    await expect(page.getByLabel('Squadron Name')).toHaveValue('Rogue Flight Alpha');
    await expect(page.getByLabel('Pilot')).toHaveCount(1);
    await expect(page.getByPlaceholder(/Deployment formation/)).toHaveValue('Flank left with Wedge');

    // Delete saved squad
    await page.getByRole('button', { name: /Saved \(1\)/ }).click();
    await page.getByTitle('Delete saved squad').click();
    await expect(page.getByText(/No saved squadrons yet/i)).toBeVisible();

    monitor.assertClean();
  });

  test('generates permalink URL, QR code, plain text, XWS export, and imports XWS JSON', async ({ page, context }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    await page.getByLabel('Squadron Name').fill('Red Five Test');
    await page.getByRole('button', { name: 'X-wing', exact: true }).click();
    await page.getByLabel('Pilot').first().selectOption({ label: 'PS 9 — • Wedge Antilles (29 pts)' });
    await page.getByLabel('Astromech slot').selectOption({ label: '• R2-D2 (+4)' });

    // Open Share / XWS modal
    await page.getByRole('button', { name: 'Share / XWS' }).click();
    await expect(page.getByRole('heading', { name: /Share & XWS/i })).toBeVisible();

    // Verify Permalink URL & QR code image
    const shareUrl = await page.locator('input[readonly]').inputValue();
    expect(shareUrl).toContain('#squad=');
    const qrImg = page.getByAltText('XWS QR Code');
    await expect(qrImg).toBeVisible();
    const qrSrc = await qrImg.getAttribute('src');
    expect(qrSrc).toMatch(/^data:image\/png;base64,/);
    await expectVisibleImagesLoaded(page);

    // Open the permalink in a brand-new tab and verify exact restoration!
    const sharedPage = await context.newPage();
    const sharedMonitor = attachErrorMonitor(sharedPage);
    await sharedPage.goto(shareUrl);
    await expect(sharedPage.getByLabel('Squadron Name')).toHaveValue('Red Five Test');
    await expect(sharedPage.getByText('33 pts').first()).toBeVisible();
    sharedMonitor.assertClean();
    await sharedPage.close();

    // Plain Text tab
    await page.getByRole('button', { name: 'Plain Text' }).click();
    const plainText = await page.locator('textarea[readonly]').inputValue();
    expect(plainText).toContain('Red Five Test (33/100)');
    expect(plainText).toContain('Wedge Antilles');
    expect(plainText).toContain('R2-D2');

    // XWS Export tab
    await page.getByRole('button', { name: 'XWS Export' }).click();
    const xwsRaw = await page.locator('textarea[readonly]').inputValue();
    const xwsObj = JSON.parse(xwsRaw);
    expect(xwsObj.faction).toBe('rebel');
    expect(xwsObj.points).toBe(33);
    expect(xwsObj.pilots[0].name).toBe('wedgeantilles');

    // XWS Import tab: first test invalid JSON error
    await page.getByRole('button', { name: 'XWS Import' }).click();
    const xwsInput = page.locator('.fixed textarea');
    await xwsInput.fill('{not valid json');
    await page.getByRole('button', { name: 'Import XWS Squad' }).click();
    await expect(page.getByText('Invalid JSON syntax.')).toBeVisible();

    // Import valid Imperial XWS squad with slot-granting title (Royal Guard TIE)
    const imperialXws = JSON.stringify({
      name: 'Imperial Aces',
      faction: 'imperial',
      version: '1.0.0',
      pilots: [
        {
          name: 'soontirfel',
          ship: 'tieinterceptor',
          upgrades: {
            ept: ['pushthelimit'],
            title: ['royalguardtie'],
            mod: ['autothrusters', 'stealthdevice'],
          },
        },
      ],
    });
    await xwsInput.fill(imperialXws);
    await page.getByRole('button', { name: 'Import XWS Squad' }).click();

    // Modal closes, switches to Empire, loads Soontir Fel (27 + 3 + 0 + 2 + 3 = 35 pts)
    await expect(page.getByRole('heading', { name: /Share & XWS/i })).not.toBeVisible();
    await expect(page.getByLabel('Squadron Name')).toHaveValue('Imperial Aces');
    await expect(page.getByRole('main').getByText('35 pts', { exact: true })).toBeVisible();

    monitor.assertClean();
  });

  test('renders clean printable squad sheet under print media emulation', async ({ page }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    await page.getByLabel('Squadron Name').fill('Print Test Flight');
    await page.getByRole('button', { name: 'X-wing', exact: true }).click();
    await page.getByLabel('Pilot').first().selectOption({ label: 'PS 9 — • Wedge Antilles (29 pts)' });
    await page.getByLabel('Elite slot').selectOption({ label: 'Push the Limit (+3)' });

    await page.emulateMedia({ media: 'print' });

    const printRoot = page.locator('.print-only');
    await expect(printRoot).toBeVisible();
    await expect(printRoot).toContainText('Print Test Flight');
    await expect(printRoot).toContainText('32 / 100 pts');
    await expect(printRoot).toContainText('Wedge Antilles');
    await expect(printRoot).toContainText('Push the Limit');
    await expect(page.locator('.no-print')).not.toBeVisible();

    monitor.assertClean();
  });
});
