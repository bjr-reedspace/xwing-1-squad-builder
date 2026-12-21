import type { AuditOutcome } from './types.js';

export interface LogfmtEvent {
  ts: string;
  action: string;
  outcome: AuditOutcome;
  user?: string | null;
  role?: string | null;
  sessionId?: string | null;
  resource?: string | null;
  ip?: string | null;
  detail?: string | null;
}

function escapeLogfmtValue(raw: string): string {
  const cleaned = raw.replace(/[\r\n\t\x00-\x1f]/g, ' ').trim();
  if (cleaned === '' || /[\s="]/.test(cleaned)) {
    return `"${cleaned.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return cleaned;
}

/**
 * Formats an audit event as logfmt with `ts` first.
 */
export function formatLogfmt(evt: LogfmtEvent): string {
  const pairs: Array<[string, string]> = [
    ['ts', evt.ts],
    ['action', evt.action],
    ['outcome', evt.outcome],
  ];
  if (evt.user) pairs.push(['user', evt.user]);
  if (evt.role) pairs.push(['role', evt.role]);
  if (evt.sessionId) pairs.push(['session_id', evt.sessionId]);
  if (evt.resource) pairs.push(['resource', evt.resource]);
  if (evt.ip) pairs.push(['ip', evt.ip]);
  if (evt.detail) pairs.push(['detail', evt.detail]);

  return pairs.map(([k, v]) => `${k}=${escapeLogfmtValue(v)}`).join(' ');
}
