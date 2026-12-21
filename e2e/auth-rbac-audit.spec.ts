import { expect, test } from '@playwright/test';
import { attachErrorMonitor, registerAndSignInWithPasskey } from './helpers';

test.describe('Passkey Auth, 24h Session, RBAC, and Audit Console', () => {
  test('full lifecycle: auth gate, first-user admin registration, discoverable Passkey sign-in, RBAC viewer downgrade, global audit trail, and session revocation', async ({
    browser,
  }) => {
    // 1. Admin browser context (first user ever in fresh E2E SQLite DB -> admin role)
    const adminCtx = await browser.newContext();
    const adminPage = await adminCtx.newPage();
    const adminMonitor = attachErrorMonitor(adminPage, { ignoreExpected401: true });

    await adminPage.goto('/');
    await expect(adminPage.getByRole('button', { name: 'Sign In with Passkey' })).toBeVisible();
    await expect(adminPage.getByText(/24-Hour Audited Sessions/i)).toBeVisible();

    await registerAndSignInWithPasskey(adminPage, 'admin_ackbar', 'Admiral Ackbar');
    await expect(adminPage.getByText('admin', { exact: true }).first()).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Admin & Audit' })).toBeVisible();
    await expect(adminPage.getByTitle('24-hour session TTL remaining')).toContainText(/23h|24h/);

    // Sign out and sign back in with discoverable (usernameless) Passkey
    await adminPage.getByRole('button', { name: 'Sign Out' }).click();
    await expect(adminPage.getByText('You have been signed out.')).toBeVisible();
    await adminPage.getByRole('button', { name: 'Sign In with Passkey' }).click();
    await expect(adminPage.getByRole('button', { name: 'Sign Out' })).toBeVisible();
    await expect(adminPage.getByText('Admiral Ackbar')).toBeVisible();

    // 2. Second user browser context -> defaults to builder role
    const builderCtx = await browser.newContext();
    const builderPage = await builderCtx.newPage();
    const builderMonitor = attachErrorMonitor(builderPage, { ignoreExpected401: true });

    await registerAndSignInWithPasskey(builderPage, 'pilot_biggs', 'Biggs Darklighter');
    await expect(builderPage.getByText('builder', { exact: true }).first()).toBeVisible();
    await expect(builderPage.getByRole('button', { name: 'Activity' })).toBeVisible();

    // Builder saves a squad (audited!)
    await builderPage.getByLabel('Squadron Name').fill('Biggs Red Three');
    await builderPage.getByRole('button', { name: 'X-wing', exact: true }).click();
    await builderPage.getByRole('button', { name: 'Save Squad' }).click();
    await expect(builderPage.getByRole('button', { name: 'Saved!' })).toBeVisible();

    // 3. Admin opens Admin & Audit console, verifies Global Audit Log, demotes pilot_biggs to viewer
    await adminPage.getByRole('button', { name: 'Admin & Audit' }).click();
    await adminPage.getByRole('button', { name: /Global Audit Log/ }).click();
    await expect(adminPage.getByText('auth.register.success').first()).toBeVisible();
    await expect(adminPage.getByText('squad.save').first()).toBeVisible();

    await adminPage.getByRole('button', { name: /Users & Roles/ }).click();
    await adminPage.getByLabel('Role for pilot_biggs').selectOption('viewer');
    await expect(adminPage.getByText('Updated role to viewer.')).toBeVisible();

    // Reload builderPage -> now sees viewer role and Save Squad is disabled (read-only)
    await builderPage.reload();
    await expect(builderPage.getByText('viewer', { exact: true }).first()).toBeVisible();
    await expect(builderPage.getByRole('button', { name: 'Save Squad' })).toBeDisabled();

    // 4. Admin revokes pilot_biggs's active session -> builderPage is locked out on next check!
    await adminPage.getByRole('button', { name: /Active Sessions/ }).click();
    const biggsRow = adminPage.locator('tr', { hasText: '@pilot_biggs' });
    await biggsRow.getByRole('button', { name: 'Revoke' }).click();
    await expect(adminPage.getByText('Session revoked.')).toBeVisible();

    await builderPage.reload();
    await expect(builderPage.getByRole('button', { name: 'Sign In with Passkey' })).toBeVisible();

    adminMonitor.assertClean();
    builderMonitor.assertClean();
    await builderCtx.close();
    await adminCtx.close();
  });
});
