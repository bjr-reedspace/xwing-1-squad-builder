import { expect, type CDPSession, type Page } from '@playwright/test';

export interface ErrorMonitor {
  consoleErrors: string[];
  pageErrors: string[];
  failedResponses: string[];
  assertClean: () => void;
}

/**
 * Attaches listeners to catch any console.error, uncaught pageerror, or unexpected HTTP >=400 responses.
 * Expected unauthenticated `/api/auth/me` 401 checks before login can be ignored via `ignoreAuthChecks`.
 */
export function attachErrorMonitor(page: Page, opts: { ignoreExpected401?: boolean } = {}): ErrorMonitor {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedResponses: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (opts.ignoreExpected401 && text.includes('status of 401')) return;
      consoleErrors.push(text);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      if (opts.ignoreExpected401 && res.status() === 401 && res.url().includes('/api/auth/me')) {
        return;
      }
      failedResponses.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    consoleErrors,
    pageErrors,
    failedResponses,
    assertClean() {
      expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([]);
      expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
      expect(failedResponses, `Failed HTTP responses: ${failedResponses.join('; ')}`).toEqual([]);
    },
  };
}

/**
 * Attaches a real Chromium CDP virtual CTAP2 resident-key WebAuthn authenticator (simulating a Passkey).
 */
export async function attachVirtualPasskeyAuthenticator(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return cdp;
}

let userSeq = 0;

/**
 * Registers a fresh user with a real cryptographic WebAuthn Passkey via the UI and waits until authenticated.
 */
export async function registerAndSignInWithPasskey(
  page: Page,
  username?: string,
  displayName?: string,
): Promise<{ username: string; displayName: string; cdp: CDPSession }> {
  const uname = username ?? `pilot_${Date.now()}_${++userSeq}`;
  const dname = displayName ?? `Pilot ${userSeq}`;
  const cdp = await attachVirtualPasskeyAuthenticator(page);

  await page.goto('/');
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await page.getByLabel('Username').fill(uname);
  await page.getByLabel('Display Name').fill(dname);
  await page.getByLabel('Passkey Label').fill('Test Passkey');
  await page.getByRole('button', { name: 'Register with Passkey' }).click();

  await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
  return { username: uname, displayName: dname, cdp };
}

/**
 * Verifies that every visible <img> inside the given locator (or full page) has loaded with naturalWidth > 0.
 */
export async function expectVisibleImagesLoaded(page: Page, scopeSelector = 'body'): Promise<number> {
  const results = await page.locator(`${scopeSelector} img`).evaluateAll(async (imgs) => {
    const visible = (imgs as HTMLImageElement[]).filter((img) => {
      const rect = img.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    await Promise.all(
      visible.map(
        (img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
                setTimeout(() => resolve(), 5000);
              }),
      ),
    );
    return visible.map((img) => ({
      src: img.getAttribute('src'),
      complete: img.complete,
      naturalWidth: img.naturalWidth,
    }));
  });

  expect(results.length, 'Expected at least one visible image').toBeGreaterThan(0);
  const broken = results.filter((r) => !r.complete || r.naturalWidth === 0);
  expect(broken, `Broken images found: ${JSON.stringify(broken)}`).toEqual([]);
  return results.length;
}
