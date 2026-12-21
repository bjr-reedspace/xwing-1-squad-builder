import { expect, test } from '@playwright/test';
import { attachErrorMonitor, registerAndSignInWithPasskey } from './helpers';

test.describe('Security hardening & untrusted input resilience', () => {
  test('blocks unauthenticated API access and enforces CSRF origin checks', async ({ request }) => {
    const squadsRes = await request.get('/api/squads');
    expect(squadsRes.status()).toBe(401);

    const adminRes = await request.get('/api/admin/audit');
    expect(adminRes.status()).toBe(401);

    const badOrigin = await request.post('/api/auth/logout', {
      headers: { Origin: 'https://evil.example' },
    });
    expect(badOrigin.status()).toBe(403);
  });

  test('handles crafted URL hashes safely without crashing and shows shared notice', async ({ page }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    // 1. Prototype-key faction hash should be safely ignored
    const protoHash = Buffer.from(JSON.stringify({ f: 'constructor', s: [] })).toString('base64');
    await page.goto(`/#squad=${encodeURIComponent(protoHash)}`);
    await expect(page.getByText('Squadron Bay Empty')).toBeVisible();

    // 2. Crafted valid-faction hash with bad mode & unknown ship should sanitize and show notice
    const craftedHash = Buffer.from(
      JSON.stringify({
        n: 'Crafted Shared Squad',
        f: 'rebel',
        m: 'not-a-mode',
        p: 5000,
        o: ['coreasteroid0', '<img src=x onerror=alert(1)>'],
        s: [
          ['BogusShip', 0, []],
          ['X-wing', 0, []],
        ],
      }),
    ).toString('base64');

    await page.goto(`/#squad=${encodeURIComponent(craftedHash)}`);
    await expect(page.getByText(/Loaded shared squadron "Crafted Shared Squad"/i)).toBeVisible();
    await expect(page.getByLabel('Squadron Name')).toHaveValue('Crafted Shared Squad');
    await expect(page.getByLabel('Pilot')).toHaveCount(1);
    await expect(page.getByLabel('Max Points')).toHaveValue('1000');

    // Dismiss banner
    await page.getByLabel('Dismiss shared notice').click();
    await expect(page.getByText(/Loaded shared squadron/i)).not.toBeVisible();

    monitor.assertClean();
  });

  test('rejects prototype-key and type-confused XWS JSON imports cleanly and reports QR overflow', async ({ page }) => {
    const monitor = attachErrorMonitor(page, { ignoreExpected401: true });
    await registerAndSignInWithPasskey(page);

    // Fill maximum notes (2000 chars) + ships so XWS exceeds QR limit -> explicit QR error shown
    await page.getByRole('button', { name: 'X-wing', exact: true }).click();
    await page.getByRole('button', { name: 'X-wing', exact: true }).click();
    await page.getByPlaceholder(/Deployment formation/).fill('A'.repeat(2000));

    await page.getByRole('button', { name: 'Share / XWS' }).click();
    await expect(page.getByText(/too large for a QR code/i)).toBeVisible();

    // Switch to XWS Import and test malicious inputs
    await page.getByRole('button', { name: 'XWS Import' }).click();
    const xwsInput = page.locator('.fixed textarea');

    await xwsInput.fill(JSON.stringify({ faction: 'constructor', pilots: [] }));
    await page.getByRole('button', { name: 'Import XWS Squad' }).click();
    await expect(page.getByText(/Unknown or missing XWS faction/i)).toBeVisible();

    await xwsInput.fill(JSON.stringify({ faction: 12345, pilots: [] }));
    await page.getByRole('button', { name: 'Import XWS Squad' }).click();
    await expect(page.getByText(/Unknown or missing XWS faction/i)).toBeVisible();

    monitor.assertClean();
  });
});
