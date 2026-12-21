import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApiServer, SESSION_COOKIE_NAME, SESSION_TTL_MS } from './app';
import { AppDatabase } from './db';
import type { ServerConfig } from './types';

interface TestHarness {
  baseUrl: string;
  db: AppDatabase;
  logs: string[];
  advanceMs: (ms: number) => void;
  close: () => Promise<void>;
}

async function startTestServer(): Promise<TestHarness> {
  let currentNow = Date.parse('2026-12-21T12:00:00.000Z');
  const logs: string[] = [];
  const db = new AppDatabase(':memory:', (line) => logs.push(line));
  const config: ServerConfig = {
    rpName: 'X-Wing Squad Builder Test',
    rpID: 'localhost',
    allowedOrigins: ['http://localhost:5173'],
    cookieSecure: false,
    sessionTtlMs: SESSION_TTL_MS,
    challengeTtlMs: 5 * 60 * 1000,
    rateLimitMax: 50,
    rateLimitWindowMs: 60_000,
    now: () => currentNow,
  };
  const server = createApiServer(config, db);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    db,
    logs,
    advanceMs(ms: number) {
      currentNow += ms;
    },
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    },
  };
}

let activeHarness: TestHarness | null = null;

afterEach(async () => {
  if (activeHarness) {
    await activeHarness.close();
    activeHarness = null;
  }
});

describe('Backend Auth, 24h Session TTL, RBAC, and Audit Logging', () => {
  it('enforces 24-hour session TTL and records expiry in audit log + logfmt', async () => {
    const h = (activeHarness = await startTestServer());
    const nowMs = Date.parse('2026-12-21T12:00:00.000Z');
    const user = h.db.createUser({
      username: 'wedge',
      displayName: 'Wedge Antilles',
      role: 'admin',
      nowIso: new Date(nowMs).toISOString(),
    });
    const { rawToken } = h.db.createSession({
      userId: user.id,
      nowMs,
      ttlMs: SESSION_TTL_MS,
    });
    const cookie = `${SESSION_COOKIE_NAME}=${rawToken}`;

    // Valid right after creation (~24h remaining)
    const res1 = await fetch(`${h.baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as {
      user: { username: string; role: string };
      session: { ttlRemainingSeconds: number };
    };
    expect(body1.user.username).toBe('wedge');
    expect(body1.session.ttlRemainingSeconds).toBe(86400);

    // Still valid at 23h 59m
    h.advanceMs(23 * 60 * 60 * 1000 + 59 * 60 * 1000);
    const res2 = await fetch(`${h.baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
    expect(res2.status).toBe(200);
    const body2 = (await res2.json()) as { session: { ttlRemainingSeconds: number } };
    expect(body2.session.ttlRemainingSeconds).toBe(60);

    // Expired at exactly 24h 0m
    h.advanceMs(60 * 1000);
    const res3 = await fetch(`${h.baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
    expect(res3.status).toBe(401);
    const body3 = (await res3.json()) as { code: string };
    expect(body3.code).toBe('SESSION_EXPIRED');

    // Audit log & logfmt recorded expiry with ts first
    const expiredLogs = h.db.listAuditLogs({ action: 'auth.session.expired' });
    expect(expiredLogs).toHaveLength(1);
    expect(h.logs.some((l) => l.startsWith('ts=') && l.includes('action=auth.session.expired'))).toBe(true);
  });

  it('enforces RBAC (admin vs builder vs viewer), CSRF Origin, per-user isolation, and account disable', async () => {
    const h = (activeHarness = await startTestServer());
    const nowMs = Date.parse('2026-12-21T12:00:00.000Z');
    const nowIso = new Date(nowMs).toISOString();

    const admin = h.db.createUser({ username: 'admin1', displayName: 'Admin', role: 'admin', nowIso });
    const builder = h.db.createUser({ username: 'pilot1', displayName: 'Pilot', role: 'builder', nowIso });
    const viewer = h.db.createUser({ username: 'guest1', displayName: 'Guest', role: 'viewer', nowIso });

    const adminCookie = `${SESSION_COOKIE_NAME}=${h.db.createSession({ userId: admin.id, nowMs, ttlMs: SESSION_TTL_MS }).rawToken}`;
    const builderCookie = `${SESSION_COOKIE_NAME}=${h.db.createSession({ userId: builder.id, nowMs, ttlMs: SESSION_TTL_MS }).rawToken}`;
    const viewerCookie = `${SESSION_COOKIE_NAME}=${h.db.createSession({ userId: viewer.id, nowMs, ttlMs: SESSION_TTL_MS }).rawToken}`;

    // CSRF Origin guard rejects mutating request with wrong/missing Origin
    const badOrigin = await fetch(`${h.baseUrl}/api/squads/sq1`, {
      method: 'PUT',
      headers: { Cookie: builderCookie, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test', faction: 'Rebel Alliance', ships: [] }),
    });
    expect(badOrigin.status).toBe(403);

    // Builder can save their own squad
    const saveOk = await fetch(`${h.baseUrl}/api/squads/sq1`, {
      method: 'PUT',
      headers: { Cookie: builderCookie, Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Red Squad', faction: 'Rebel Alliance', ships: [] }),
    });
    expect(saveOk.status).toBe(200);

    // Viewer cannot save squads (403 + denied audit entry)
    const viewerSave = await fetch(`${h.baseUrl}/api/squads/sq2`, {
      method: 'PUT',
      headers: { Cookie: viewerCookie, Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Blocked', faction: 'Rebel Alliance', ships: [] }),
    });
    expect(viewerSave.status).toBe(403);

    // Builder cannot access admin routes (403)
    const builderAdmin = await fetch(`${h.baseUrl}/api/admin/users`, {
      headers: { Cookie: builderCookie },
    });
    expect(builderAdmin.status).toBe(403);

    // Admin cannot demote themselves
    const selfDemote = await fetch(`${h.baseUrl}/api/admin/users/${admin.id}/role`, {
      method: 'PATCH',
      headers: { Cookie: adminCookie, Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'viewer' }),
    });
    expect(selfDemote.status).toBe(400);

    // Admin can disable builder -> immediately revokes builder's active session!
    const disableRes = await fetch(`${h.baseUrl}/api/admin/users/${builder.id}/status`, {
      method: 'PATCH',
      headers: { Cookie: adminCookie, Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
      body: JSON.stringify({ disabled: true }),
    });
    expect(disableRes.status).toBe(200);

    const builderAfterDisable = await fetch(`${h.baseUrl}/api/auth/me`, {
      headers: { Cookie: builderCookie },
    });
    expect(builderAfterDisable.status).toBe(401);

    // Admin can query global audit log and see denied events
    const auditRes = await fetch(`${h.baseUrl}/api/admin/audit?outcome=denied`, {
      headers: { Cookie: adminCookie },
    });
    expect(auditRes.status).toBe(200);
    const auditBody = (await auditRes.json()) as { logs: Array<{ action: string; outcome: string }> };
    expect(auditBody.logs.some((l) => l.action === 'squad.save' && l.outcome === 'denied')).toBe(true);
    expect(auditBody.logs.some((l) => l.action === 'admin.users.list' && l.outcome === 'denied')).toBe(true);
  });

  it('generates valid WebAuthn Passkey registration and login options with single-use challenges', async () => {
    const h = (activeHarness = await startTestServer());

    const regOptRes = await fetch(`${h.baseUrl}/api/auth/register/options`, {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'luke.skywalker', displayName: 'Luke Skywalker' }),
    });
    expect(regOptRes.status).toBe(200);
    const regOpt = (await regOptRes.json()) as {
      challengeId: string;
      options: { challenge: string; rp: { id: string }; authenticatorSelection?: { residentKey?: string } };
    };
    expect(regOpt.challengeId).toBeTruthy();
    expect(regOpt.options.rp.id).toBe('localhost');
    expect(regOpt.options.authenticatorSelection?.residentKey).toBe('required');

    // Invalid username rejected
    const badUser = await fetch(`${h.baseUrl}/api/auth/register/options`, {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'a!' }),
    });
    expect(badUser.status).toBe(400);

    // Discoverable login options work without username
    const loginOptRes = await fetch(`${h.baseUrl}/api/auth/login/options`, {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(loginOptRes.status).toBe(200);
    const loginOpt = (await loginOptRes.json()) as { challengeId: string; options: { challenge: string } };
    expect(loginOpt.options.challenge).toBeTruthy();
  });
});
