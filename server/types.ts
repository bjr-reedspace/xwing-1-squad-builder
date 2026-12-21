export type UserRole = 'admin' | 'builder' | 'viewer';

export type AuditOutcome = 'success' | 'denied' | 'failure';

export interface UserRecord {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  disabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface PasskeyRecord {
  id: string;
  userId: string;
  publicKey: Uint8Array;
  counter: number;
  deviceType: string | null;
  backedUp: boolean;
  transports: string[];
  aaguid: string | null;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface ChallengeRecord {
  id: string;
  challenge: string;
  kind: 'register' | 'login' | 'add-passkey';
  userId: string | null;
  username: string | null;
  displayName: string | null;
  expiresAt: number;
}

export interface SessionRecord {
  id: string;
  tokenHash: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
  lastSeenAt: number;
  ip: string | null;
  userAgent: string | null;
  revokedAt: number | null;
}

export interface AuditLogRecord {
  id: number;
  ts: string;
  userId: string | null;
  username: string | null;
  role: string | null;
  sessionId: string | null;
  action: string;
  resource: string | null;
  outcome: AuditOutcome;
  metadata: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
}

export interface ServerConfig {
  rpName: string;
  rpID: string;
  allowedOrigins: string[];
  cookieSecure: boolean;
  sessionTtlMs: number;
  challengeTtlMs: number;
  rateLimitMax: number;
  rateLimitWindowMs: number;
  now?: () => number;
  emitLogfmt?: (line: string) => void;
}
