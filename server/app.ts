import http from 'node:http';
import { randomUUID } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticatorTransport,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { AppDatabase, SESSION_TTL_MS } from './db.js';
import type { AuditOutcome, ServerConfig, SessionRecord, UserRecord, UserRole } from './types.js';

export const SESSION_COOKIE_NAME = 'xwing_session';
const MAX_BODY_BYTES = 64 * 1024;
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const VALID_ROLES = new Set<UserRole>(['admin', 'builder', 'viewer']);
const VALID_OUTCOMES = new Set<AuditOutcome>(['success', 'denied', 'failure']);
const ALLOWED_CLIENT_AUDIT_ACTIONS = new Set<string>([
  'tab.view',
  'squad.new',
  'squad.export_xws',
  'squad.import_xws',
  'squad.print',
  'squad.share_copy',
  'browser.inspect',
]);

interface AuthContext {
  user: UserRecord;
  session: SessionRecord;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

function parseCookies(header: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!header) return map;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) map.set(k, decodeURIComponent(v));
  }
  return map;
}

function buildSessionCookie(rawToken: string, ttlSeconds: number, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(ttlSeconds))}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function buildClearCookie(secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function getClientIp(req: http.IncomingMessage): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket.remoteAddress ?? 'unknown').slice(0, 64);
}

function getUserAgent(req: http.IncomingMessage): string {
  const ua = req.headers['user-agent'];
  return typeof ua === 'string' ? ua.slice(0, 200) : '';
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body too large.');
    }
    chunks.push(buf);
  }

  if (total === 0) return {};
  const raw = Buffer.concat(chunks).toString('utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Invalid JSON body.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, 'Request body must be a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string | string[]> = {},
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(Buffer.byteLength(payload)),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    ...extraHeaders,
  });
  res.end(payload);
}

export function createApiHandler(config: ServerConfig, db: AppDatabase): http.RequestListener {
  const now = config.now ?? (() => Date.now());
  const allowedOriginSet = new Set(config.allowedOrigins);
  const authRateMap = new Map<string, number[]>();

  function checkRateLimit(ip: string): boolean {
    const t = now();
    const cutoff = t - config.rateLimitWindowMs;
    const timestamps = (authRateMap.get(ip) ?? []).filter((x) => x > cutoff);
    if (timestamps.length >= config.rateLimitMax) {
      authRateMap.set(ip, timestamps);
      return false;
    }
    timestamps.push(t);
    authRateMap.set(ip, timestamps);
    return true;
  }

  function assertCsrfOrigin(req: http.IncomingMessage): void {
    const method = (req.method ?? 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
    const origin = req.headers.origin;
    if (typeof origin !== 'string' || !allowedOriginSet.has(origin)) {
      throw new HttpError(403, 'Forbidden origin.', 'CSRF_ORIGIN_REJECTED');
    }
  }

  function authenticate(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    ip: string,
    ua: string,
  ): AuthContext | null {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies.get(SESSION_COOKIE_NAME);
    if (!rawToken) return null;

    const session = db.getSessionByRawToken(rawToken);
    if (!session) {
      res.setHeader('Set-Cookie', buildClearCookie(config.cookieSecure));
      return null;
    }

    const nowMs = now();
    const nowIso = new Date(nowMs).toISOString();

    if (session.revokedAt !== null) {
      res.setHeader('Set-Cookie', buildClearCookie(config.cookieSecure));
      return null;
    }

    if (nowMs >= session.expiresAt) {
      db.revokeSession(session.id, nowMs);
      const user = db.getUserById(session.userId);
      db.recordAudit({
        ts: nowIso,
        userId: session.userId,
        username: user?.username ?? null,
        role: user?.role ?? null,
        sessionId: session.id,
        action: 'auth.session.expired',
        outcome: 'failure',
        metadata: { ttlHours: Math.round(config.sessionTtlMs / 3_600_000) },
        ip,
        userAgent: ua,
      });
      res.setHeader('Set-Cookie', buildClearCookie(config.cookieSecure));
      throw new HttpError(401, 'Session expired (24-hour TTL exceeded). Please sign in again.', 'SESSION_EXPIRED');
    }

    const user = db.getUserById(session.userId);
    if (!user) {
      db.revokeSession(session.id, nowMs);
      res.setHeader('Set-Cookie', buildClearCookie(config.cookieSecure));
      return null;
    }

    if (user.disabled) {
      db.revokeSession(session.id, nowMs);
      db.recordAudit({
        ts: nowIso,
        userId: user.id,
        username: user.username,
        role: user.role,
        sessionId: session.id,
        action: 'auth.session.denied',
        outcome: 'denied',
        metadata: { reason: 'account_disabled' },
        ip,
        userAgent: ua,
      });
      res.setHeader('Set-Cookie', buildClearCookie(config.cookieSecure));
      throw new HttpError(403, 'This account has been disabled by an administrator.', 'ACCOUNT_DISABLED');
    }

    db.touchSession(session.id, nowMs);
    return { user, session };
  }

  function requireAuth(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    ip: string,
    ua: string,
  ): AuthContext {
    const ctx = authenticate(req, res, ip, ua);
    if (!ctx) {
      throw new HttpError(401, 'Authentication required.', 'UNAUTHENTICATED');
    }
    return ctx;
  }

  function requireRole(
    ctx: AuthContext,
    allowed: UserRole[],
    action: string,
    resource: string,
    ip: string,
    ua: string,
  ): void {
    if (!allowed.includes(ctx.user.role)) {
      db.recordAudit({
        ts: new Date(now()).toISOString(),
        userId: ctx.user.id,
        username: ctx.user.username,
        role: ctx.user.role,
        sessionId: ctx.session.id,
        action,
        resource,
        outcome: 'denied',
        metadata: { requiredRoles: allowed },
        ip,
        userAgent: ua,
      });
      throw new HttpError(403, `Role "${ctx.user.role}" is not permitted to perform this action.`, 'FORBIDDEN');
    }
  }

  return async (req, res) => {
    const ip = getClientIp(req);
    const ua = getUserAgent(req);
    const method = (req.method ?? 'GET').toUpperCase();
    const url = new URL(req.url ?? '/', 'http://localhost');
    const pathname = url.pathname;

    try {
      // Health check (no auth or CSRF required)
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { ok: true, sessionTtlHours: Math.round(config.sessionTtlMs / 3_600_000) });
        return;
      }

      assertCsrfOrigin(req);

      // Rate-limit authentication endpoints
      if (pathname.startsWith('/api/auth/register') || pathname.startsWith('/api/auth/login')) {
        if (!checkRateLimit(ip)) {
          throw new HttpError(429, 'Too many authentication attempts. Please wait and try again.');
        }
      }

      // ---------- Auth Routes ----------

      if (method === 'GET' && pathname === '/api/auth/me') {
        const ctx = requireAuth(req, res, ip, ua);
        const nowMs = now();
        const ttlRemainingSeconds = Math.max(0, Math.floor((ctx.session.expiresAt - nowMs) / 1000));
        const passkeys = db.listPasskeysByUser(ctx.user.id);
        sendJson(res, 200, {
          user: ctx.user,
          session: {
            id: ctx.session.id,
            createdAt: new Date(ctx.session.createdAt).toISOString(),
            expiresAt: new Date(ctx.session.expiresAt).toISOString(),
            ttlRemainingSeconds,
          },
          passkeysCount: passkeys.length,
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/register/options') {
        const body = await readJsonBody(req);
        const username = typeof body.username === 'string' ? body.username.trim() : '';
        const displayName =
          typeof body.displayName === 'string' && body.displayName.trim()
            ? body.displayName.trim().slice(0, 64)
            : username;

        if (!USERNAME_RE.test(username)) {
          throw new HttpError(
            400,
            'Username must be 3–32 characters (letters, numbers, ".", "_", or "-").',
          );
        }

        const existing = db.getUserByUsername(username);
        if (existing) {
          throw new HttpError(409, 'That username is already registered.');
        }

        const nowMs = now();
        db.purgeExpiredChallenges(nowMs);
        const userId = randomUUID();

        const options = await generateRegistrationOptions({
          rpName: config.rpName,
          rpID: config.rpID,
          userID: new Uint8Array(Buffer.from(userId, 'utf8')),
          userName: username,
          userDisplayName: displayName,
          attestationType: 'none',
          authenticatorSelection: {
            residentKey: 'required',
            userVerification: 'required',
          },
        });

        const challengeId = db.createChallenge({
          challenge: options.challenge,
          kind: 'register',
          userId,
          username,
          displayName,
          expiresAt: nowMs + config.challengeTtlMs,
        });

        db.recordAudit({
          ts: new Date(nowMs).toISOString(),
          username,
          action: 'auth.register.start',
          outcome: 'success',
          ip,
          userAgent: ua,
        });

        sendJson(res, 200, { challengeId, options });
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/register/verify') {
        const body = await readJsonBody(req);
        const challengeId = typeof body.challengeId === 'string' ? body.challengeId : '';
        const label =
          typeof body.label === 'string' && body.label.trim()
            ? body.label.trim().slice(0, 64)
            : 'Passkey';
        const response = body.response as RegistrationResponseJSON | undefined;

        const nowMs = now();
        const nowIso = new Date(nowMs).toISOString();

        const challengeRec = db.consumeChallenge(challengeId, 'register', nowMs);
        if (!challengeRec || !challengeRec.userId || !challengeRec.username || !response) {
          db.recordAudit({
            ts: nowIso,
            action: 'auth.register.fail',
            outcome: 'failure',
            metadata: { reason: 'invalid_or_expired_challenge' },
            ip,
            userAgent: ua,
          });
          throw new HttpError(400, 'Registration challenge expired or invalid. Please try again.');
        }

        let verification;
        try {
          verification = await verifyRegistrationResponse({
            response,
            expectedChallenge: challengeRec.challenge,
            expectedOrigin: config.allowedOrigins,
            expectedRPID: config.rpID,
            requireUserVerification: true,
          });
        } catch (err) {
          db.recordAudit({
            ts: nowIso,
            username: challengeRec.username,
            action: 'auth.register.fail',
            outcome: 'failure',
            metadata: { reason: err instanceof Error ? err.message : 'verification_error' },
            ip,
            userAgent: ua,
          });
          throw new HttpError(400, 'Passkey verification failed.');
        }

        if (!verification.verified || !verification.registrationInfo) {
          db.recordAudit({
            ts: nowIso,
            username: challengeRec.username,
            action: 'auth.register.fail',
            outcome: 'failure',
            metadata: { reason: 'not_verified' },
            ip,
            userAgent: ua,
          });
          throw new HttpError(400, 'Passkey registration could not be verified.');
        }

        if (db.getUserByUsername(challengeRec.username)) {
          throw new HttpError(409, 'That username was just registered.');
        }

        const role: UserRole = db.countUsers() === 0 ? 'admin' : 'builder';
        const user = db.createUser({
          id: challengeRec.userId,
          username: challengeRec.username,
          displayName: challengeRec.displayName ?? challengeRec.username,
          role,
          nowIso,
        });

        const { credential, credentialDeviceType, credentialBackedUp, aaguid } =
          verification.registrationInfo;

        db.createPasskey({
          id: credential.id,
          userId: user.id,
          publicKey: new Uint8Array(credential.publicKey),
          counter: credential.counter,
          deviceType: credentialDeviceType ?? null,
          backedUp: Boolean(credentialBackedUp),
          transports: credential.transports ?? [],
          aaguid: aaguid ?? null,
          label,
          nowIso,
        });

        const { session, rawToken } = db.createSession({
          userId: user.id,
          nowMs,
          ttlMs: config.sessionTtlMs,
          ip,
          userAgent: ua,
        });

        db.recordAudit({
          ts: nowIso,
          userId: user.id,
          username: user.username,
          role: user.role,
          sessionId: session.id,
          action: 'auth.register.success',
          resource: `passkey:${credential.id.slice(0, 12)}`,
          outcome: 'success',
          metadata: { role, deviceType: credentialDeviceType, backedUp: credentialBackedUp },
          ip,
          userAgent: ua,
        });

        sendJson(
          res,
          201,
          {
            user,
            session: {
              id: session.id,
              createdAt: new Date(session.createdAt).toISOString(),
              expiresAt: new Date(session.expiresAt).toISOString(),
              ttlRemainingSeconds: Math.floor(config.sessionTtlMs / 1000),
            },
          },
          {
            'Set-Cookie': buildSessionCookie(
              rawToken,
              config.sessionTtlMs / 1000,
              config.cookieSecure,
            ),
          },
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/login/options') {
        const body = await readJsonBody(req);
        const username = typeof body.username === 'string' ? body.username.trim() : '';
        const nowMs = now();
        db.purgeExpiredChallenges(nowMs);

        let allowCredentials:
          | Array<{ id: string; transports?: AuthenticatorTransport[] }>
          | undefined;
        let targetUserId: string | null = null;

        if (username) {
          const user = db.getUserByUsername(username);
          if (user && !user.disabled) {
            targetUserId = user.id;
            const keys = db.listPasskeysByUser(user.id);
            if (keys.length > 0) {
              allowCredentials = keys.map((k) => ({
                id: k.id,
                transports: k.transports as AuthenticatorTransport[],
              }));
            }
          }
        }

        const options = await generateAuthenticationOptions({
          rpID: config.rpID,
          allowCredentials,
          userVerification: 'required',
        });

        const challengeId = db.createChallenge({
          challenge: options.challenge,
          kind: 'login',
          userId: targetUserId,
          username: username || null,
          expiresAt: nowMs + config.challengeTtlMs,
        });

        db.recordAudit({
          ts: new Date(nowMs).toISOString(),
          username: username || null,
          action: 'auth.login.start',
          outcome: 'success',
          ip,
          userAgent: ua,
        });

        sendJson(res, 200, { challengeId, options });
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/login/verify') {
        const body = await readJsonBody(req);
        const challengeId = typeof body.challengeId === 'string' ? body.challengeId : '';
        const response = body.response as AuthenticationResponseJSON | undefined;
        const nowMs = now();
        const nowIso = new Date(nowMs).toISOString();

        const challengeRec = db.consumeChallenge(challengeId, 'login', nowMs);
        if (!challengeRec || !response || typeof response.id !== 'string') {
          db.recordAudit({
            ts: nowIso,
            action: 'auth.login.fail',
            outcome: 'failure',
            metadata: { reason: 'invalid_or_expired_challenge' },
            ip,
            userAgent: ua,
          });
          throw new HttpError(400, 'Sign-in challenge expired or invalid. Please try again.');
        }

        const passkey = db.getPasskeyById(response.id);
        if (!passkey) {
          db.recordAudit({
            ts: nowIso,
            action: 'auth.login.fail',
            outcome: 'failure',
            metadata: { reason: 'unknown_passkey' },
            ip,
            userAgent: ua,
          });
          throw new HttpError(401, 'Passkey not recognized.');
        }

        const user = db.getUserById(passkey.userId);
        if (!user) {
          throw new HttpError(401, 'User account not found.');
        }
        if (user.disabled) {
          db.recordAudit({
            ts: nowIso,
            userId: user.id,
            username: user.username,
            role: user.role,
            action: 'auth.login.denied',
            outcome: 'denied',
            metadata: { reason: 'account_disabled' },
            ip,
            userAgent: ua,
          });
          throw new HttpError(403, 'This account has been disabled by an administrator.');
        }

        let verification;
        try {
          verification = await verifyAuthenticationResponse({
            response,
            expectedChallenge: challengeRec.challenge,
            expectedOrigin: config.allowedOrigins,
            expectedRPID: config.rpID,
            credential: {
              id: passkey.id,
              publicKey: passkey.publicKey as Uint8Array<ArrayBuffer>,
              counter: passkey.counter,
              transports: passkey.transports as AuthenticatorTransport[],
            },
            requireUserVerification: true,
          });
        } catch (err) {
          db.recordAudit({
            ts: nowIso,
            userId: user.id,
            username: user.username,
            role: user.role,
            action: 'auth.login.fail',
            outcome: 'failure',
            metadata: { reason: err instanceof Error ? err.message : 'verification_error' },
            ip,
            userAgent: ua,
          });
          throw new HttpError(401, 'Passkey authentication failed.');
        }

        if (!verification.verified) {
          db.recordAudit({
            ts: nowIso,
            userId: user.id,
            username: user.username,
            role: user.role,
            action: 'auth.login.fail',
            outcome: 'failure',
            metadata: { reason: 'not_verified' },
            ip,
            userAgent: ua,
          });
          throw new HttpError(401, 'Passkey authentication failed.');
        }

        db.updatePasskeyUsage(passkey.id, verification.authenticationInfo.newCounter, nowIso);
        db.updateUserLastLogin(user.id, nowIso);

        const { session, rawToken } = db.createSession({
          userId: user.id,
          nowMs,
          ttlMs: config.sessionTtlMs,
          ip,
          userAgent: ua,
        });

        db.recordAudit({
          ts: nowIso,
          userId: user.id,
          username: user.username,
          role: user.role,
          sessionId: session.id,
          action: 'auth.login.success',
          resource: `passkey:${passkey.id.slice(0, 12)}`,
          outcome: 'success',
          ip,
          userAgent: ua,
        });

        sendJson(
          res,
          200,
          {
            user: { ...user, lastLoginAt: nowIso },
            session: {
              id: session.id,
              createdAt: new Date(session.createdAt).toISOString(),
              expiresAt: new Date(session.expiresAt).toISOString(),
              ttlRemainingSeconds: Math.floor(config.sessionTtlMs / 1000),
            },
          },
          {
            'Set-Cookie': buildSessionCookie(
              rawToken,
              config.sessionTtlMs / 1000,
              config.cookieSecure,
            ),
          },
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const ctx = authenticate(req, res, ip, ua);
        const nowMs = now();
        if (ctx) {
          db.revokeSession(ctx.session.id, nowMs);
          db.recordAudit({
            ts: new Date(nowMs).toISOString(),
            userId: ctx.user.id,
            username: ctx.user.username,
            role: ctx.user.role,
            sessionId: ctx.session.id,
            action: 'auth.logout',
            outcome: 'success',
            ip,
            userAgent: ua,
          });
        }
        sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': buildClearCookie(config.cookieSecure) },
        );
        return;
      }

      // ---------- Authenticated Passkey Management ----------

      if (method === 'GET' && pathname === '/api/auth/passkeys') {
        const ctx = requireAuth(req, res, ip, ua);
        const keys = db.listPasskeysByUser(ctx.user.id).map((k) => ({
          id: k.id,
          label: k.label,
          deviceType: k.deviceType,
          backedUp: k.backedUp,
          createdAt: k.createdAt,
          lastUsedAt: k.lastUsedAt,
        }));
        sendJson(res, 200, { passkeys: keys });
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/passkeys/options') {
        const ctx = requireAuth(req, res, ip, ua);
        const nowMs = now();
        const existing = db.listPasskeysByUser(ctx.user.id);
        const options = await generateRegistrationOptions({
          rpName: config.rpName,
          rpID: config.rpID,
          userID: new Uint8Array(Buffer.from(ctx.user.id, 'utf8')),
          userName: ctx.user.username,
          userDisplayName: ctx.user.displayName,
          attestationType: 'none',
          excludeCredentials: existing.map((k) => ({
            id: k.id,
            transports: k.transports as AuthenticatorTransport[],
          })),
          authenticatorSelection: {
            residentKey: 'required',
            userVerification: 'required',
          },
        });
        const challengeId = db.createChallenge({
          challenge: options.challenge,
          kind: 'add-passkey',
          userId: ctx.user.id,
          username: ctx.user.username,
          displayName: ctx.user.displayName,
          expiresAt: nowMs + config.challengeTtlMs,
        });
        sendJson(res, 200, { challengeId, options });
        return;
      }

      if (method === 'POST' && pathname === '/api/auth/passkeys/verify') {
        const ctx = requireAuth(req, res, ip, ua);
        const body = await readJsonBody(req);
        const challengeId = typeof body.challengeId === 'string' ? body.challengeId : '';
        const label =
          typeof body.label === 'string' && body.label.trim()
            ? body.label.trim().slice(0, 64)
            : 'Additional Passkey';
        const response = body.response as RegistrationResponseJSON | undefined;
        const nowMs = now();
        const nowIso = new Date(nowMs).toISOString();

        const challengeRec = db.consumeChallenge(challengeId, 'add-passkey', nowMs);
        if (!challengeRec || challengeRec.userId !== ctx.user.id || !response) {
          throw new HttpError(400, 'Passkey challenge expired or invalid.');
        }

        const verification = await verifyRegistrationResponse({
          response,
          expectedChallenge: challengeRec.challenge,
          expectedOrigin: config.allowedOrigins,
          expectedRPID: config.rpID,
          requireUserVerification: true,
        });

        if (!verification.verified || !verification.registrationInfo) {
          throw new HttpError(400, 'Could not verify additional passkey.');
        }

        const { credential, credentialDeviceType, credentialBackedUp, aaguid } =
          verification.registrationInfo;

        db.createPasskey({
          id: credential.id,
          userId: ctx.user.id,
          publicKey: new Uint8Array(credential.publicKey),
          counter: credential.counter,
          deviceType: credentialDeviceType ?? null,
          backedUp: Boolean(credentialBackedUp),
          transports: credential.transports ?? [],
          aaguid: aaguid ?? null,
          label,
          nowIso,
        });

        db.recordAudit({
          ts: nowIso,
          userId: ctx.user.id,
          username: ctx.user.username,
          role: ctx.user.role,
          sessionId: ctx.session.id,
          action: 'auth.passkey.add',
          resource: `passkey:${credential.id.slice(0, 12)}`,
          outcome: 'success',
          metadata: { label },
          ip,
          userAgent: ua,
        });

        sendJson(res, 201, { ok: true, passkeyId: credential.id });
        return;
      }

      // ---------- Squads API (Per-User Isolation + RBAC) ----------

      if (method === 'GET' && pathname === '/api/squads') {
        const ctx = requireAuth(req, res, ip, ua);
        const squads = db.listSquadsForUser(ctx.user.id);
        sendJson(res, 200, { squads });
        return;
      }

      const squadMatch = pathname.match(/^\/api\/squads\/([a-zA-Z0-9_-]{1,64})$/);
      if (squadMatch && method === 'PUT') {
        const ctx = requireAuth(req, res, ip, ua);
        const squadId = squadMatch[1];
        requireRole(ctx, ['admin', 'builder'], 'squad.save', `squad:${squadId}`, ip, ua);

        const body = await readJsonBody(req);
        const nowIso = new Date(now()).toISOString();
        const name = typeof body.name === 'string' ? body.name.slice(0, 100) : 'Unnamed Squadron';
        const faction = typeof body.faction === 'string' ? body.faction : '';
        if (
          faction !== 'Rebel Alliance' &&
          faction !== 'Galactic Empire' &&
          faction !== 'Scum and Villainy'
        ) {
          throw new HttpError(400, 'Invalid squad faction.');
        }

        const saved = { ...body, id: squadId, name, updatedAt: nowIso };
        db.upsertSquadForUser(ctx.user.id, squadId, saved, nowIso);
        db.recordAudit({
          ts: nowIso,
          userId: ctx.user.id,
          username: ctx.user.username,
          role: ctx.user.role,
          sessionId: ctx.session.id,
          action: 'squad.save',
          resource: `squad:${squadId}`,
          outcome: 'success',
          metadata: { name, faction, shipCount: Array.isArray(body.ships) ? body.ships.length : 0 },
          ip,
          userAgent: ua,
        });
        sendJson(res, 200, { squad: saved });
        return;
      }

      if (squadMatch && method === 'DELETE') {
        const ctx = requireAuth(req, res, ip, ua);
        const squadId = squadMatch[1];
        requireRole(ctx, ['admin', 'builder'], 'squad.delete', `squad:${squadId}`, ip, ua);

        const deleted = db.deleteSquadForUser(ctx.user.id, squadId);
        db.recordAudit({
          ts: new Date(now()).toISOString(),
          userId: ctx.user.id,
          username: ctx.user.username,
          role: ctx.user.role,
          sessionId: ctx.session.id,
          action: 'squad.delete',
          resource: `squad:${squadId}`,
          outcome: deleted ? 'success' : 'failure',
          ip,
          userAgent: ua,
        });
        sendJson(res, deleted ? 200 : 404, { deleted });
        return;
      }

      // ---------- Collection API (Per-User Isolation + RBAC) ----------

      if (method === 'GET' && pathname === '/api/collection') {
        const ctx = requireAuth(req, res, ip, ua);
        const collection = db.getCollectionForUser(ctx.user.id);
        sendJson(res, 200, { collection });
        return;
      }

      if (method === 'PUT' && pathname === '/api/collection') {
        const ctx = requireAuth(req, res, ip, ua);
        requireRole(ctx, ['admin', 'builder'], 'collection.update', 'collection', ip, ua);

        const body = await readJsonBody(req);
        const rawCol = body.collection;
        if (!rawCol || typeof rawCol !== 'object' || Array.isArray(rawCol)) {
          throw new HttpError(400, 'Invalid collection object.');
        }

        const clean: Record<string, number> = {};
        let totalPacks = 0;
        for (const [k, v] of Object.entries(rawCol as Record<string, unknown>)) {
          if (!/^\d+$/.test(k)) continue;
          if (typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 99) {
            clean[k] = v;
            totalPacks += v;
          }
        }

        const nowIso = new Date(now()).toISOString();
        db.upsertCollectionForUser(ctx.user.id, clean, nowIso);
        db.recordAudit({
          ts: nowIso,
          userId: ctx.user.id,
          username: ctx.user.username,
          role: ctx.user.role,
          sessionId: ctx.session.id,
          action: 'collection.update',
          resource: 'collection',
          outcome: 'success',
          metadata: { totalPacks, distinctPacks: Object.keys(clean).length },
          ip,
          userAgent: ua,
        });
        sendJson(res, 200, { collection: clean });
        return;
      }

      // ---------- Client Tool Audit Tracking & Personal Activity ----------

      if (method === 'POST' && pathname === '/api/audit/events') {
        const ctx = requireAuth(req, res, ip, ua);
        const body = await readJsonBody(req);
        const action = typeof body.action === 'string' ? body.action : '';
        if (!ALLOWED_CLIENT_AUDIT_ACTIONS.has(action)) {
          throw new HttpError(400, 'Unsupported audit event action.');
        }
        const resource =
          typeof body.resource === 'string' ? body.resource.slice(0, 120) : null;
        const metadata =
          body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
            ? (body.metadata as Record<string, unknown>)
            : null;

        db.recordAudit({
          ts: new Date(now()).toISOString(),
          userId: ctx.user.id,
          username: ctx.user.username,
          role: ctx.user.role,
          sessionId: ctx.session.id,
          action,
          resource,
          outcome: 'success',
          metadata,
          ip,
          userAgent: ua,
        });
        sendJson(res, 202, { ok: true });
        return;
      }

      if (method === 'GET' && pathname === '/api/audit/me') {
        const ctx = requireAuth(req, res, ip, ua);
        const limit = Number(url.searchParams.get('limit') ?? 50);
        const logs = db.listAuditLogs({
          userId: ctx.user.id,
          limit: Number.isFinite(limit) ? limit : 50,
        });
        sendJson(res, 200, { logs });
        return;
      }

      // ---------- Admin RBAC & Audit Console ----------

      if (method === 'GET' && pathname === '/api/admin/users') {
        const ctx = requireAuth(req, res, ip, ua);
        requireRole(ctx, ['admin'], 'admin.users.list', 'users', ip, ua);
        sendJson(res, 200, { users: db.listUsers(now()) });
        return;
      }

      const roleMatch = pathname.match(/^\/api\/admin\/users\/([a-zA-Z0-9_-]{1,64})\/role$/);
      if (roleMatch && method === 'PATCH') {
        const ctx = requireAuth(req, res, ip, ua);
        const targetId = roleMatch[1];
        requireRole(ctx, ['admin'], 'admin.role.change', `user:${targetId}`, ip, ua);

        const body = await readJsonBody(req);
        const nextRole = body.role as UserRole;
        if (typeof nextRole !== 'string' || !VALID_ROLES.has(nextRole)) {
          throw new HttpError(400, 'Role must be admin, builder, or viewer.');
        }

        const target = db.getUserById(targetId);
        if (!target) throw new HttpError(404, 'User not found.');
        if (target.id === ctx.user.id && nextRole !== 'admin') {
          throw new HttpError(400, 'You cannot remove your own admin role.');
        }
        if (target.role === 'admin' && nextRole !== 'admin' && db.countActiveAdmins() <= 1) {
          throw new HttpError(400, 'Cannot demote the last active administrator.');
        }

        db.updateUserRole(target.id, nextRole);
        db.recordAudit({
          ts: new Date(now()).toISOString(),
          userId: ctx.user.id,
          username: ctx.user.username,
          role: ctx.user.role,
          sessionId: ctx.session.id,
          action: 'admin.role.change',
          resource: `user:${target.username}`,
          outcome: 'success',
          metadata: { from: target.role, to: nextRole },
          ip,
          userAgent: ua,
        });
        sendJson(res, 200, { ok: true, userId: target.id, role: nextRole });
        return;
      }

      const statusMatch = pathname.match(/^\/api\/admin\/users\/([a-zA-Z0-9_-]{1,64})\/status$/);
      if (statusMatch && method === 'PATCH') {
        const ctx = requireAuth(req, res, ip, ua);
        const targetId = statusMatch[1];
        requireRole(ctx, ['admin'], 'admin.user.status', `user:${targetId}`, ip, ua);

        const body = await readJsonBody(req);
        if (typeof body.disabled !== 'boolean') {
          throw new HttpError(400, 'disabled must be a boolean.');
        }

        const target = db.getUserById(targetId);
        if (!target) throw new HttpError(404, 'User not found.');
        if (target.id === ctx.user.id && body.disabled) {
          throw new HttpError(400, 'You cannot disable your own account.');
        }

        db.setUserDisabled(target.id, body.disabled);
        const revokedCount = body.disabled ? db.revokeAllSessionsForUser(target.id, now()) : 0;

        db.recordAudit({
          ts: new Date(now()).toISOString(),
          userId: ctx.user.id,
          username: ctx.user.username,
          role: ctx.user.role,
          sessionId: ctx.session.id,
          action: body.disabled ? 'admin.user.disable' : 'admin.user.enable',
          resource: `user:${target.username}`,
          outcome: 'success',
          metadata: { revokedSessions: revokedCount },
          ip,
          userAgent: ua,
        });
        sendJson(res, 200, { ok: true, userId: target.id, disabled: body.disabled, revokedCount });
        return;
      }

      if (method === 'GET' && pathname === '/api/admin/sessions') {
        const ctx = requireAuth(req, res, ip, ua);
        requireRole(ctx, ['admin'], 'admin.sessions.list', 'sessions', ip, ua);
        const nowMs = now();
        const sessions = db.listActiveSessions(nowMs).map((s) => ({
          id: s.id,
          userId: s.userId,
          username: s.username,
          displayName: s.displayName,
          role: s.role,
          createdAt: new Date(s.createdAt).toISOString(),
          expiresAt: new Date(s.expiresAt).toISOString(),
          lastSeenAt: new Date(s.lastSeenAt).toISOString(),
          ttlRemainingSeconds: Math.max(0, Math.floor((s.expiresAt - nowMs) / 1000)),
          ip: s.ip,
          isCurrent: s.id === ctx.session.id,
        }));
        sendJson(res, 200, { sessions });
        return;
      }

      const revokeMatch = pathname.match(/^\/api\/admin\/sessions\/([a-zA-Z0-9_-]{1,64})\/revoke$/);
      if (revokeMatch && method === 'POST') {
        const ctx = requireAuth(req, res, ip, ua);
        const sessionId = revokeMatch[1];
        requireRole(ctx, ['admin'], 'admin.session.revoke', `session:${sessionId}`, ip, ua);

        const revoked = db.revokeSession(sessionId, now());
        db.recordAudit({
          ts: new Date(now()).toISOString(),
          userId: ctx.user.id,
          username: ctx.user.username,
          role: ctx.user.role,
          sessionId: ctx.session.id,
          action: 'admin.session.revoke',
          resource: `session:${sessionId}`,
          outcome: revoked ? 'success' : 'failure',
          ip,
          userAgent: ua,
        });
        sendJson(res, revoked ? 200 : 404, { revoked });
        return;
      }

      if (method === 'GET' && pathname === '/api/admin/audit') {
        const ctx = requireAuth(req, res, ip, ua);
        requireRole(ctx, ['admin'], 'admin.audit.read', 'audit_logs', ip, ua);

        const username = url.searchParams.get('username') ?? undefined;
        const action = url.searchParams.get('action') ?? undefined;
        const rawOutcome = url.searchParams.get('outcome');
        const outcome =
          rawOutcome && VALID_OUTCOMES.has(rawOutcome as AuditOutcome)
            ? (rawOutcome as AuditOutcome)
            : undefined;
        const limit = Number(url.searchParams.get('limit') ?? 100);

        const logs = db.listAuditLogs({
          username: username || undefined,
          action: action || undefined,
          outcome,
          limit: Number.isFinite(limit) ? limit : 100,
        });
        sendJson(res, 200, { logs });
        return;
      }

      sendJson(res, 404, { error: 'Not found.' });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message, ...(err.code ? { code: err.code } : {}) });
        return;
      }
      sendJson(res, 500, { error: 'Internal server error.' });
    }
  };
}

export function createApiServer(config: ServerConfig, db: AppDatabase): http.Server {
  return http.createServer(createApiHandler(config, db));
}

export { SESSION_TTL_MS };
