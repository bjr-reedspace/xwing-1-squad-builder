import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Clock,
  KeyRound,
  Plus,
  RefreshCw,
  Shield,
  Users,
  XCircle,
} from 'lucide-react';
import {
  ApiError,
  addAdditionalPasskey,
  fetchAdminAuditLogs,
  fetchAdminSessions,
  fetchAdminUsers,
  fetchMyAuditLogs,
  fetchMyPasskeys,
  revokeAdminSession,
  updateAdminUserRole,
  updateAdminUserStatus,
  type AdminSessionSummary,
  type AdminUserSummary,
  type AuditEntry,
  type AuthUser,
  type PasskeySummary,
  type SessionInfo,
  type UserRole,
} from '../engine/api';

interface AuditAdminViewProps {
  user: AuthUser;
  session: SessionInfo;
  onSessionInvalid: (msg: string) => void;
}

type SubTab = 'my-activity' | 'users' | 'sessions' | 'global-audit';

export function formatTtl(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  return `${hrs}h ${mins}m`;
}

export const AuditAdminView: React.FC<AuditAdminViewProps> = ({
  user,
  session,
  onSessionInvalid,
}) => {
  const isAdmin = user.role === 'admin';
  const [subTab, setSubTab] = useState<SubTab>('my-activity');
  const [passkeys, setPasskeys] = useState<PasskeySummary[]>([]);
  const [myLogs, setMyLogs] = useState<AuditEntry[]>([]);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [sessions, setSessions] = useState<AdminSessionSummary[]>([]);
  const [globalLogs, setGlobalLogs] = useState<AuditEntry[]>([]);
  const [filterUser, setFilterUser] = useState('');
  const [filterAction, setFilterAction] = useState('');
  const [filterOutcome, setFilterOutcome] = useState('');
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleErr = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && (err.status === 401 || err.code === 'SESSION_EXPIRED')) {
        onSessionInvalid(err.message);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Request failed.');
    },
    [onSessionInvalid],
  );

  const refresh = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [keys, mine] = await Promise.all([fetchMyPasskeys(), fetchMyAuditLogs(100)]);
      setPasskeys(keys);
      setMyLogs(mine);

      if (isAdmin) {
        const [u, s, g] = await Promise.all([
          fetchAdminUsers(),
          fetchAdminSessions(),
          fetchAdminAuditLogs({
            username: filterUser || undefined,
            action: filterAction || undefined,
            outcome: filterOutcome || undefined,
            limit: 150,
          }),
        ]);
        setUsers(u);
        setSessions(s);
        setGlobalLogs(g);
      }
    } catch (err) {
      handleErr(err);
    }
  }, [isAdmin, filterUser, filterAction, filterOutcome, handleErr]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleAddPasskey = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await addAdditionalPasskey(newKeyLabel.trim() || 'Backup Passkey');
      setNewKeyLabel('');
      setStatusMsg('Additional Passkey registered.');
      await refresh();
    } catch (err) {
      handleErr(err);
    }
  };

  const handleRoleChange = async (targetUserId: string, role: UserRole) => {
    setErrorMsg(null);
    try {
      await updateAdminUserRole(targetUserId, role);
      setStatusMsg(`Updated role to ${role}.`);
      await refresh();
    } catch (err) {
      handleErr(err);
    }
  };

  const handleToggleDisable = async (target: AdminUserSummary) => {
    setErrorMsg(null);
    try {
      await updateAdminUserStatus(target.id, !target.disabled);
      setStatusMsg(target.disabled ? `Re-enabled ${target.username}.` : `Disabled ${target.username} and revoked active sessions.`);
      await refresh();
    } catch (err) {
      handleErr(err);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setErrorMsg(null);
    try {
      await revokeAdminSession(sessionId);
      setStatusMsg('Session revoked.');
      await refresh();
    } catch (err) {
      handleErr(err);
    }
  };

  return (
    <div className="space-y-4">
      {/* Session & Passkeys Header */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold uppercase text-white">
              <Shield className="h-5 w-5 text-sky-400" />
              {isAdmin ? 'Access Control & Audit Console' : 'Session, Passkeys & Activity'}
            </h2>
            <p className="text-xs text-slate-400">
              Signed in as <strong className="text-slate-200">{user.displayName}</strong> (@{user.username}) • Role:{' '}
              <span className="font-semibold uppercase text-sky-300">{user.role}</span> • Session expires{' '}
              <span className="font-mono text-slate-300">{new Date(session.expiresAt).toLocaleString()}</span> ({formatTtl(session.ttlRemainingSeconds)} remaining)
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('my-activity')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              subTab === 'my-activity'
                ? 'bg-sky-600 text-white'
                : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            My Activity &amp; Passkeys ({passkeys.length})
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setSubTab('users')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  subTab === 'users'
                    ? 'bg-sky-600 text-white'
                    : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Users &amp; Roles ({users.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('sessions')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  subTab === 'sessions'
                    ? 'bg-sky-600 text-white'
                    : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                Active Sessions ({sessions.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('global-audit')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  subTab === 'global-audit'
                    ? 'bg-sky-600 text-white'
                    : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                Global Audit Log ({globalLogs.length})
              </button>
            </>
          )}
        </div>

        {statusMsg && (
          <div className="mt-3 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-1.5 text-xs text-emerald-200">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </div>

      {/* My Activity & Passkeys */}
      {subTab === 'my-activity' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display flex items-center gap-1.5 text-xs font-bold uppercase text-slate-200">
                <KeyRound className="h-4 w-4 text-sky-400" />
                Registered Passkeys
              </h3>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newKeyLabel}
                  onChange={(e) => setNewKeyLabel(e.target.value)}
                  placeholder="Backup device label..."
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => void handleAddPasskey()}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Passkey
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {passkeys.map((k) => (
                <div
                  key={k.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                >
                  <div className="font-semibold text-slate-100">{k.label}</div>
                  <div className="text-[11px] text-slate-400">
                    ID: {k.id.slice(0, 14)}… • {k.backedUp ? 'Synced Passkey' : 'Device-bound'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Created {new Date(k.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <AuditTable title="My Recent Activity" logs={myLogs} />
        </div>
      )}

      {/* Admin: Users & RBAC */}
      {subTab === 'users' && isAdmin && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2.5">User</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Passkeys</th>
                <th className="px-4 py-2.5">Sessions</th>
                <th className="px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-slate-100">{u.displayName}</div>
                    <div className="text-[11px] text-slate-400">@{u.username}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      aria-label={`Role for ${u.username}`}
                      value={u.role}
                      disabled={u.id === user.id}
                      onChange={(e) => void handleRoleChange(u.id, e.target.value as UserRole)}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 disabled:opacity-50"
                    >
                      <option value="admin">admin</option>
                      <option value="builder">builder</option>
                      <option value="viewer">viewer</option>
                    </select>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        u.disabled
                          ? 'bg-rose-950 text-rose-300'
                          : 'bg-emerald-950 text-emerald-300'
                      }`}
                    >
                      {u.disabled ? 'Disabled' : 'Active'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-300">{u.passkeyCount}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-300">{u.activeSessionCount}</td>
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      disabled={u.id === user.id}
                      onClick={() => void handleToggleDisable(u)}
                      className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                    >
                      {u.disabled ? 'Enable' : 'Disable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Admin: Active Sessions */}
      {subTab === 'sessions' && isAdmin && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-2.5">User</th>
                <th className="px-4 py-2.5">IP</th>
                <th className="px-4 py-2.5">TTL Remaining</th>
                <th className="px-4 py-2.5">Expires At</th>
                <th className="px-4 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {sessions.map((s) => (
                <tr key={s.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5">
                    <span className="font-semibold text-slate-100">@{s.username}</span>{' '}
                    <span className="text-[10px] uppercase text-sky-400">({s.role})</span>
                    {s.isCurrent && (
                      <span className="ml-1.5 rounded bg-sky-900/70 px-1.5 py-0.5 text-[10px] text-sky-200">
                        Current
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-400">{s.ip ?? '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-emerald-300">
                    {formatTtl(s.ttlRemainingSeconds)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-400">
                    {new Date(s.expiresAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => void handleRevokeSession(s.id)}
                      className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-950/50 px-2 py-1 text-xs text-rose-200 hover:bg-rose-900/60"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Revoke
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Admin: Global Audit Log */}
      {subTab === 'global-audit' && isAdmin && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <input
              type="text"
              value={filterUser}
              onChange={(e) => setFilterUser(e.target.value)}
              placeholder="Filter username..."
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
            />
            <input
              type="text"
              value={filterAction}
              onChange={(e) => setFilterAction(e.target.value)}
              placeholder="Filter action (e.g. squad.save)..."
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
            />
            <select
              value={filterOutcome}
              onChange={(e) => setFilterOutcome(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
            >
              <option value="">All Outcomes</option>
              <option value="success">success</option>
              <option value="denied">denied</option>
              <option value="failure">failure</option>
            </select>
          </div>
          <AuditTable title="Global Audit Trail" logs={globalLogs} />
        </div>
      )}
    </div>
  );
};

const AuditTable: React.FC<{ title: string; logs: AuditEntry[] }> = ({ title, logs }) => (
  <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
    <div className="border-b border-slate-800 px-4 py-2.5 font-display text-xs font-bold uppercase text-slate-300">
      {title}
    </div>
    <table className="w-full text-left text-xs">
      <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400">
        <tr>
          <th className="px-4 py-2">Timestamp</th>
          <th className="px-4 py-2">User</th>
          <th className="px-4 py-2">Action</th>
          <th className="px-4 py-2">Outcome</th>
          <th className="px-4 py-2">Resource / Details</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-800/80">
        {logs.length === 0 ? (
          <tr>
            <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
              No audit events recorded yet.
            </td>
          </tr>
        ) : (
          logs.map((entry) => (
            <tr key={entry.id} className="hover:bg-slate-800/30">
              <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px] text-slate-400">
                {new Date(entry.ts).toLocaleString()}
              </td>
              <td className="px-4 py-2">
                <span className="font-semibold text-slate-200">{entry.username ?? 'anon'}</span>
                {entry.role && (
                  <span className="ml-1 text-[10px] uppercase text-slate-500">({entry.role})</span>
                )}
              </td>
              <td className="px-4 py-2 font-mono text-sky-300">{entry.action}</td>
              <td className="px-4 py-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    entry.outcome === 'success'
                      ? 'bg-emerald-950 text-emerald-300'
                      : entry.outcome === 'denied'
                        ? 'bg-amber-950 text-amber-300'
                        : 'bg-rose-950 text-rose-300'
                  }`}
                >
                  {entry.outcome}
                </span>
              </td>
              <td className="max-w-xs truncate px-4 py-2 font-mono text-[11px] text-slate-400">
                {entry.resource ?? ''}
                {entry.metadata ? ` ${JSON.stringify(entry.metadata)}` : ''}
              </td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  </div>
);
