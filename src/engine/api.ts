import {
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { sanitizeCollection, sanitizeSquad } from './sanitize';
import type { CollectionCounts, Squad } from '../types/xwing';

export type UserRole = 'admin' | 'builder' | 'viewer';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  disabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface SessionInfo {
  id: string;
  createdAt: string;
  expiresAt: string;
  ttlRemainingSeconds: number;
}

export interface AuthSessionResponse {
  user: AuthUser;
  session: SessionInfo;
  passkeysCount?: number;
}

export interface PasskeySummary {
  id: string;
  label: string;
  deviceType: string | null;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface AuditEntry {
  id: number;
  ts: string;
  userId: string | null;
  username: string | null;
  role: string | null;
  sessionId: string | null;
  action: string;
  resource: string | null;
  outcome: 'success' | 'denied' | 'failure';
  metadata: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
}

export interface AdminUserSummary extends AuthUser {
  passkeyCount: number;
  activeSessionCount: number;
}

export interface AdminSessionSummary {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
  ttlRemainingSeconds: number;
  ip: string | null;
  isCurrent: boolean;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'same-origin',
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      typeof data.code === 'string' ? data.code : undefined,
    );
  }
  return data as T;
}

export async function fetchSession(): Promise<AuthSessionResponse | null> {
  try {
    return await apiFetch<AuthSessionResponse>('/api/auth/me');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401 && err.code !== 'SESSION_EXPIRED') {
      return null;
    }
    throw err;
  }
}

export async function registerWithPasskey(
  username: string,
  displayName: string,
  label = 'Passkey',
): Promise<AuthSessionResponse> {
  const { challengeId, options } = await apiFetch<{
    challengeId: string;
    options: PublicKeyCredentialCreationOptionsJSON;
  }>('/api/auth/register/options', {
    method: 'POST',
    body: JSON.stringify({ username, displayName }),
  });

  const attestation = await startRegistration({ optionsJSON: options });

  return apiFetch<AuthSessionResponse>('/api/auth/register/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, label, response: attestation }),
  });
}

export async function loginWithPasskey(username?: string): Promise<AuthSessionResponse> {
  const { challengeId, options } = await apiFetch<{
    challengeId: string;
    options: PublicKeyCredentialRequestOptionsJSON;
  }>('/api/auth/login/options', {
    method: 'POST',
    body: JSON.stringify(username ? { username } : {}),
  });

  const assertion = await startAuthentication({ optionsJSON: options });

  return apiFetch<AuthSessionResponse>('/api/auth/login/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, response: assertion }),
  });
}

export async function logoutSession(): Promise<void> {
  await apiFetch('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) });
}

export async function fetchMyPasskeys(): Promise<PasskeySummary[]> {
  const res = await apiFetch<{ passkeys: PasskeySummary[] }>('/api/auth/passkeys');
  return res.passkeys;
}

export async function addAdditionalPasskey(label: string): Promise<void> {
  const { challengeId, options } = await apiFetch<{
    challengeId: string;
    options: PublicKeyCredentialCreationOptionsJSON;
  }>('/api/auth/passkeys/options', {
    method: 'POST',
    body: JSON.stringify({}),
  });

  const attestation = await startRegistration({ optionsJSON: options });

  await apiFetch('/api/auth/passkeys/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, label, response: attestation }),
  });
}

export async function fetchRemoteSquads(): Promise<Squad[]> {
  const res = await apiFetch<{ squads: unknown[] }>('/api/squads');
  const clean: Squad[] = [];
  for (const item of res.squads) {
    const s = sanitizeSquad(item);
    if (s) clean.push(s);
  }
  return clean;
}

export async function saveRemoteSquad(squad: Squad): Promise<Squad> {
  const res = await apiFetch<{ squad: unknown }>(`/api/squads/${encodeURIComponent(squad.id)}`, {
    method: 'PUT',
    body: JSON.stringify(squad),
  });
  return sanitizeSquad(res.squad) ?? squad;
}

export async function deleteRemoteSquad(id: string): Promise<void> {
  await apiFetch(`/api/squads/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchRemoteCollection(): Promise<CollectionCounts> {
  const res = await apiFetch<{ collection: unknown }>('/api/collection');
  return sanitizeCollection(res.collection);
}

export async function saveRemoteCollection(collection: CollectionCounts): Promise<CollectionCounts> {
  const res = await apiFetch<{ collection: unknown }>('/api/collection', {
    method: 'PUT',
    body: JSON.stringify({ collection }),
  });
  return sanitizeCollection(res.collection);
}

export function trackAuditEvent(
  action: string,
  resource?: string,
  metadata?: Record<string, unknown>,
): void {
  apiFetch('/api/audit/events', {
    method: 'POST',
    body: JSON.stringify({ action, resource, metadata }),
  }).catch(() => {
    // Non-blocking audit telemetry
  });
}

export async function fetchMyAuditLogs(limit = 50): Promise<AuditEntry[]> {
  const res = await apiFetch<{ logs: AuditEntry[] }>(`/api/audit/me?limit=${limit}`);
  return res.logs;
}

export async function fetchAdminUsers(): Promise<AdminUserSummary[]> {
  const res = await apiFetch<{ users: AdminUserSummary[] }>('/api/admin/users');
  return res.users;
}

export async function updateAdminUserRole(userId: string, role: UserRole): Promise<void> {
  await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

export async function updateAdminUserStatus(userId: string, disabled: boolean): Promise<void> {
  await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ disabled }),
  });
}

export async function fetchAdminSessions(): Promise<AdminSessionSummary[]> {
  const res = await apiFetch<{ sessions: AdminSessionSummary[] }>('/api/admin/sessions');
  return res.sessions;
}

export async function revokeAdminSession(sessionId: string): Promise<void> {
  await apiFetch(`/api/admin/sessions/${encodeURIComponent(sessionId)}/revoke`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function fetchAdminAuditLogs(filters: {
  username?: string;
  action?: string;
  outcome?: string;
  limit?: number;
}): Promise<AuditEntry[]> {
  const params = new URLSearchParams();
  if (filters.username) params.set('username', filters.username);
  if (filters.action) params.set('action', filters.action);
  if (filters.outcome) params.set('outcome', filters.outcome);
  if (filters.limit) params.set('limit', String(filters.limit));
  const res = await apiFetch<{ logs: AuditEntry[] }>(`/api/admin/audit?${params.toString()}`);
  return res.logs;
}
