import fs from 'node:fs';
import path from 'node:path';
import { createApiServer, SESSION_TTL_MS } from './app.js';
import { AppDatabase } from './db.js';
import type { ServerConfig } from './types.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const DB_PATH = process.env.DB_PATH ?? '/data/xwing.db';
const RP_ID = process.env.RP_ID ?? 'localhost';
const RP_NAME = process.env.RP_NAME ?? 'X-Wing Squad Builder';
const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS ??
  'http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080,http://localhost:4173,http://127.0.0.1:4173'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';

if (DB_PATH !== ':memory:') {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
}

const config: ServerConfig = {
  rpName: RP_NAME,
  rpID: RP_ID,
  allowedOrigins: ALLOWED_ORIGINS,
  cookieSecure: COOKIE_SECURE,
  sessionTtlMs: SESSION_TTL_MS,
  challengeTtlMs: 5 * 60 * 1000,
  rateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 60),
  rateLimitWindowMs: 5 * 60 * 1000,
};

const db = new AppDatabase(DB_PATH);
const server = createApiServer(config, db);

server.listen(PORT, HOST, () => {
  console.log(
    `ts=${new Date().toISOString()} action=server.start outcome=success host=${HOST} port=${PORT} rp_id=${RP_ID} session_ttl_hours=24`,
  );
});

const shutdown = () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
