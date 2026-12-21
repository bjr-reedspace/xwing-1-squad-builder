import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { formatLogfmt } from './logger.js';
import type {
  AuditLogRecord,
  AuditOutcome,
  ChallengeRecord,
  PasskeyRecord,
  SessionRecord,
  UserRecord,
  UserRole,
} from './types.js';

export const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export class AppDatabase {
  readonly db: DatabaseSync;
  private readonly emitLogfmt: (line: string) => void;

  constructor(dbPath: string, emitLogfmt: (line: string) => void = (line) => console.log(line)) {
    this.db = new DatabaseSync(dbPath);
    this.emitLogfmt = emitLogfmt;
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin','builder','viewer')),
        disabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        last_login_at TEXT
      );

      CREATE TABLE IF NOT EXISTS passkeys (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        public_key BLOB NOT NULL,
        counter INTEGER NOT NULL DEFAULT 0,
        device_type TEXT,
        backed_up INTEGER NOT NULL DEFAULT 0,
        transports TEXT NOT NULL DEFAULT '[]',
        aaguid TEXT,
        label TEXT NOT NULL DEFAULT 'Passkey',
        created_at TEXT NOT NULL,
        last_used_at TEXT
      );

      CREATE TABLE IF NOT EXISTS challenges (
        id TEXT PRIMARY KEY,
        challenge TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('register','login','add-passkey')),
        user_id TEXT,
        username TEXT,
        display_name TEXT,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        token_hash TEXT UNIQUE NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        ip TEXT,
        user_agent TEXT,
        revoked_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

      CREATE TABLE IF NOT EXISTS squads (
        id TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );

      CREATE TABLE IF NOT EXISTS collections (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts TEXT NOT NULL,
        user_id TEXT,
        username TEXT,
        role TEXT,
        session_id TEXT,
        action TEXT NOT NULL,
        resource TEXT,
        outcome TEXT NOT NULL CHECK(outcome IN ('success','denied','failure')),
        metadata_json TEXT,
        ip TEXT,
        user_agent TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs(ts DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
    `);
  }

  close(): void {
    this.db.close();
  }

  // ---------- Users ----------

  countUsers(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    return Number(row.cnt);
  }

  countActiveAdmins(): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND disabled = 0")
      .get() as { cnt: number };
    return Number(row.cnt);
  }

  createUser(params: {
    id?: string;
    username: string;
    displayName: string;
    role: UserRole;
    nowIso: string;
  }): UserRecord {
    const id = params.id ?? randomUUID();
    this.db
      .prepare(
        `INSERT INTO users (id, username, display_name, role, disabled, created_at, last_login_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(id, params.username, params.displayName, params.role, params.nowIso, params.nowIso);

    return {
      id,
      username: params.username,
      displayName: params.displayName,
      role: params.role,
      disabled: false,
      createdAt: params.nowIso,
      lastLoginAt: params.nowIso,
    };
  }

  getUserById(id: string): UserRecord | null {
    const row = this.db
      .prepare(
        'SELECT id, username, display_name, role, disabled, created_at, last_login_at FROM users WHERE id = ?',
      )
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  getUserByUsername(username: string): UserRecord | null {
    const row = this.db
      .prepare(
        'SELECT id, username, display_name, role, disabled, created_at, last_login_at FROM users WHERE lower(username) = lower(?)',
      )
      .get(username) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  listUsers(nowMs: number): Array<UserRecord & { passkeyCount: number; activeSessionCount: number }> {
    const rows = this.db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.role, u.disabled, u.created_at, u.last_login_at,
                (SELECT COUNT(*) FROM passkeys p WHERE p.user_id = u.id) AS passkey_count,
                (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_session_count
         FROM users u
         ORDER BY u.created_at ASC`,
      )
      .all(nowMs) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      ...this.mapUser(r),
      passkeyCount: Number(r.passkey_count ?? 0),
      activeSessionCount: Number(r.active_session_count ?? 0),
    }));
  }

  updateUserRole(userId: string, role: UserRole): boolean {
    const res = this.db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, userId);
    return Number(res.changes) > 0;
  }

  setUserDisabled(userId: string, disabled: boolean): boolean {
    const res = this.db
      .prepare('UPDATE users SET disabled = ? WHERE id = ?')
      .run(disabled ? 1 : 0, userId);
    return Number(res.changes) > 0;
  }

  updateUserLastLogin(userId: string, nowIso: string): void {
    this.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso, userId);
  }

  private mapUser(row: Record<string, unknown>): UserRecord {
    return {
      id: String(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      role: row.role as UserRole,
      disabled: Number(row.disabled) === 1,
      createdAt: String(row.created_at),
      lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
    };
  }

  // ---------- Passkeys ----------

  createPasskey(params: {
    id: string;
    userId: string;
    publicKey: Uint8Array;
    counter: number;
    deviceType?: string | null;
    backedUp: boolean;
    transports: string[];
    aaguid?: string | null;
    label: string;
    nowIso: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO passkeys (id, user_id, public_key, counter, device_type, backed_up, transports, aaguid, label, created_at, last_used_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        params.id,
        params.userId,
        params.publicKey,
        params.counter,
        params.deviceType ?? null,
        params.backedUp ? 1 : 0,
        JSON.stringify(params.transports),
        params.aaguid ?? null,
        params.label,
        params.nowIso,
        params.nowIso,
      );
  }

  getPasskeyById(id: string): PasskeyRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, user_id, public_key, counter, device_type, backed_up, transports, aaguid, label, created_at, last_used_at
         FROM passkeys WHERE id = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapPasskey(row) : null;
  }

  listPasskeysByUser(userId: string): PasskeyRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, user_id, public_key, counter, device_type, backed_up, transports, aaguid, label, created_at, last_used_at
         FROM passkeys WHERE user_id = ? ORDER BY created_at ASC`,
      )
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapPasskey(r));
  }

  updatePasskeyUsage(id: string, counter: number, nowIso: string): void {
    this.db
      .prepare('UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?')
      .run(counter, nowIso, id);
  }

  private mapPasskey(row: Record<string, unknown>): PasskeyRecord {
    const rawKey = row.public_key;
    const publicKey =
      rawKey instanceof Uint8Array
        ? new Uint8Array(rawKey)
        : new Uint8Array(Buffer.from(rawKey as ArrayBuffer));
    let transports: string[] = [];
    try {
      const parsed = JSON.parse(String(row.transports ?? '[]'));
      if (Array.isArray(parsed)) transports = parsed.filter((x): x is string => typeof x === 'string');
    } catch {
      transports = [];
    }
    return {
      id: String(row.id),
      userId: String(row.user_id),
      publicKey,
      counter: Number(row.counter),
      deviceType: row.device_type ? String(row.device_type) : null,
      backedUp: Number(row.backed_up) === 1,
      transports,
      aaguid: row.aaguid ? String(row.aaguid) : null,
      label: String(row.label ?? 'Passkey'),
      createdAt: String(row.created_at),
      lastUsedAt: row.last_used_at ? String(row.last_used_at) : null,
    };
  }

  // ---------- WebAuthn Challenges (Single-Use, Short TTL) ----------

  createChallenge(params: {
    challenge: string;
    kind: ChallengeRecord['kind'];
    userId?: string | null;
    username?: string | null;
    displayName?: string | null;
    expiresAt: number;
  }): string {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO challenges (id, challenge, kind, user_id, username, display_name, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        params.challenge,
        params.kind,
        params.userId ?? null,
        params.username ?? null,
        params.displayName ?? null,
        params.expiresAt,
      );
    return id;
  }

  consumeChallenge(id: string, kind: ChallengeRecord['kind'], nowMs: number): ChallengeRecord | null {
    const row = this.db
      .prepare(
        'SELECT id, challenge, kind, user_id, username, display_name, expires_at FROM challenges WHERE id = ? AND kind = ?',
      )
      .get(id, kind) as Record<string, unknown> | undefined;
    if (!row) return null;

    // Always delete on first use (replay protection)
    this.db.prepare('DELETE FROM challenges WHERE id = ?').run(id);

    const expiresAt = Number(row.expires_at);
    if (nowMs >= expiresAt) return null;

    return {
      id: String(row.id),
      challenge: String(row.challenge),
      kind: row.kind as ChallengeRecord['kind'],
      userId: row.user_id ? String(row.user_id) : null,
      username: row.username ? String(row.username) : null,
      displayName: row.display_name ? String(row.display_name) : null,
      expiresAt,
    };
  }

  purgeExpiredChallenges(nowMs: number): void {
    this.db.prepare('DELETE FROM challenges WHERE expires_at <= ?').run(nowMs);
  }

  // ---------- Sessions (24h Hard TTL) ----------

  createSession(params: {
    userId: string;
    nowMs: number;
    ttlMs: number;
    ip?: string | null;
    userAgent?: string | null;
  }): { session: SessionRecord; rawToken: string } {
    const id = randomUUID();
    const rawToken = generateSessionToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = params.nowMs + params.ttlMs;

    this.db
      .prepare(
        `INSERT INTO sessions (id, token_hash, user_id, created_at, expires_at, last_seen_at, ip, user_agent, revoked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .run(
        id,
        tokenHash,
        params.userId,
        params.nowMs,
        expiresAt,
        params.nowMs,
        params.ip ?? null,
        params.userAgent ?? null,
      );

    return {
      rawToken,
      session: {
        id,
        tokenHash,
        userId: params.userId,
        createdAt: params.nowMs,
        expiresAt,
        lastSeenAt: params.nowMs,
        ip: params.ip ?? null,
        userAgent: params.userAgent ?? null,
        revokedAt: null,
      },
    };
  }

  getSessionByRawToken(rawToken: string): SessionRecord | null {
    const tokenHash = hashToken(rawToken);
    const row = this.db
      .prepare(
        `SELECT id, token_hash, user_id, created_at, expires_at, last_seen_at, ip, user_agent, revoked_at
         FROM sessions WHERE token_hash = ?`,
      )
      .get(tokenHash) as Record<string, unknown> | undefined;
    return row ? this.mapSession(row) : null;
  }

  touchSession(sessionId: string, nowMs: number): void {
    this.db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(nowMs, sessionId);
  }

  revokeSession(sessionId: string, nowMs: number): boolean {
    const res = this.db
      .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
      .run(nowMs, sessionId);
    return Number(res.changes) > 0;
  }

  revokeAllSessionsForUser(userId: string, nowMs: number): number {
    const res = this.db
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .run(nowMs, userId);
    return Number(res.changes);
  }

  listActiveSessions(nowMs: number): Array<SessionRecord & { username: string; displayName: string; role: UserRole }> {
    const rows = this.db
      .prepare(
        `SELECT s.id, s.token_hash, s.user_id, s.created_at, s.expires_at, s.last_seen_at, s.ip, s.user_agent, s.revoked_at,
                u.username, u.display_name, u.role
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.revoked_at IS NULL AND s.expires_at > ?
         ORDER BY s.last_seen_at DESC`,
      )
      .all(nowMs) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      ...this.mapSession(r),
      username: String(r.username),
      displayName: String(r.display_name),
      role: r.role as UserRole,
    }));
  }

  private mapSession(row: Record<string, unknown>): SessionRecord {
    return {
      id: String(row.id),
      tokenHash: String(row.token_hash),
      userId: String(row.user_id),
      createdAt: Number(row.created_at),
      expiresAt: Number(row.expires_at),
      lastSeenAt: Number(row.last_seen_at),
      ip: row.ip ? String(row.ip) : null,
      userAgent: row.user_agent ? String(row.user_agent) : null,
      revokedAt: row.revoked_at !== null && row.revoked_at !== undefined ? Number(row.revoked_at) : null,
    };
  }

  // ---------- Per-User Squads & Collections ----------

  listSquadsForUser(userId: string): unknown[] {
    const rows = this.db
      .prepare('SELECT data_json FROM squads WHERE user_id = ? ORDER BY updated_at DESC')
      .all(userId) as Array<{ data_json: string }>;
    const list: unknown[] = [];
    for (const r of rows) {
      try {
        list.push(JSON.parse(r.data_json));
      } catch {
        // Ignore corrupted row
      }
    }
    return list;
  }

  upsertSquadForUser(userId: string, squadId: string, data: unknown, updatedAt: string): void {
    this.db
      .prepare(
        `INSERT INTO squads (id, user_id, data_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
      )
      .run(squadId, userId, JSON.stringify(data), updatedAt);
  }

  deleteSquadForUser(userId: string, squadId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM squads WHERE user_id = ? AND id = ?')
      .run(userId, squadId);
    return Number(res.changes) > 0;
  }

  getCollectionForUser(userId: string): Record<string, number> {
    const row = this.db
      .prepare('SELECT data_json FROM collections WHERE user_id = ?')
      .get(userId) as { data_json: string } | undefined;
    if (!row) return {};
    try {
      const parsed = JSON.parse(row.data_json);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, number>)
        : {};
    } catch {
      return {};
    }
  }

  upsertCollectionForUser(userId: string, data: Record<string, number>, updatedAt: string): void {
    this.db
      .prepare(
        `INSERT INTO collections (user_id, data_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
      )
      .run(userId, JSON.stringify(data), updatedAt);
  }

  // ---------- Audit Logging (SQLite + logfmt stdout) ----------

  recordAudit(params: {
    ts: string;
    userId?: string | null;
    username?: string | null;
    role?: string | null;
    sessionId?: string | null;
    action: string;
    resource?: string | null;
    outcome: AuditOutcome;
    metadata?: Record<string, unknown> | null;
    ip?: string | null;
    userAgent?: string | null;
  }): void {
    const metaJson = params.metadata ? JSON.stringify(params.metadata) : null;
    this.db
      .prepare(
        `INSERT INTO audit_logs (ts, user_id, username, role, session_id, action, resource, outcome, metadata_json, ip, user_agent)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        params.ts,
        params.userId ?? null,
        params.username ?? null,
        params.role ?? null,
        params.sessionId ?? null,
        params.action,
        params.resource ?? null,
        params.outcome,
        metaJson,
        params.ip ?? null,
        params.userAgent ?? null,
      );

    this.emitLogfmt(
      formatLogfmt({
        ts: params.ts,
        action: params.action,
        outcome: params.outcome,
        user: params.username ?? params.userId ?? 'anonymous',
        role: params.role ?? undefined,
        sessionId: params.sessionId ?? undefined,
        resource: params.resource ?? undefined,
        ip: params.ip ?? undefined,
        detail: metaJson ?? undefined,
      }),
    );
  }

  listAuditLogs(filters: {
    userId?: string;
    username?: string;
    action?: string;
    outcome?: AuditOutcome;
    limit?: number;
  }): AuditLogRecord[] {
    const clauses: string[] = [];
    const args: Array<string | number> = [];

    if (filters.userId) {
      clauses.push('user_id = ?');
      args.push(filters.userId);
    }
    if (filters.username) {
      clauses.push('lower(username) LIKE lower(?)');
      args.push(`%${filters.username}%`);
    }
    if (filters.action) {
      clauses.push('lower(action) LIKE lower(?)');
      args.push(`%${filters.action}%`);
    }
    if (filters.outcome) {
      clauses.push('outcome = ?');
      args.push(filters.outcome);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(500, Math.max(1, filters.limit ?? 100));
    args.push(limit);

    const rows = this.db
      .prepare(
        `SELECT id, ts, user_id, username, role, session_id, action, resource, outcome, metadata_json, ip, user_agent
         FROM audit_logs ${where}
         ORDER BY id DESC
         LIMIT ?`,
      )
      .all(...args) as Array<Record<string, unknown>>;

    return rows.map((r) => {
      let metadata: Record<string, unknown> | null = null;
      if (r.metadata_json) {
        try {
          metadata = JSON.parse(String(r.metadata_json)) as Record<string, unknown>;
        } catch {
          metadata = null;
        }
      }
      return {
        id: Number(r.id),
        ts: String(r.ts),
        userId: r.user_id ? String(r.user_id) : null,
        username: r.username ? String(r.username) : null,
        role: r.role ? String(r.role) : null,
        sessionId: r.session_id ? String(r.session_id) : null,
        action: String(r.action),
        resource: r.resource ? String(r.resource) : null,
        outcome: r.outcome as AuditOutcome,
        metadata,
        ip: r.ip ? String(r.ip) : null,
        userAgent: r.user_agent ? String(r.user_agent) : null,
      };
    });
  }
}
