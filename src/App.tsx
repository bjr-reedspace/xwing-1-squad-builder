import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Clock, Link2, LogOut, Package, Shield, X } from 'lucide-react';
import { AuditAdminView, formatTtl } from './components/AuditAdminView';
import { AuthGate } from './components/AuthGate';
import { CardBrowserView } from './components/CardBrowserView';
import { CollectionView } from './components/CollectionView';
import { PrintSquadView } from './components/PrintSquadView';
import { SquadBuilderView } from './components/SquadBuilderView';
import { FACTION_META, PRIMARY_FACTIONS, imageUrl } from './data/catalog';
import {
  ApiError,
  deleteRemoteSquad,
  fetchRemoteCollection,
  fetchRemoteSquads,
  fetchSession,
  logoutSession,
  saveRemoteCollection,
  saveRemoteSquad,
  trackAuditEvent,
  type AuthSessionResponse,
  type AuthUser,
  type SessionInfo,
} from './engine/api';
import { createEmptySquad } from './engine/rules';
import { decodeSquadFromHash } from './engine/xws';
import type { CollectionCounts, PrimaryFaction, Squad } from './types/xwing';

type ActiveTab = PrimaryFaction | 'browser' | 'collection' | 'audit';

export const App: React.FC = () => {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [authBanner, setAuthBanner] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('Rebel Alliance');
  const [squadsByFaction, setSquadsByFaction] = useState<Record<PrimaryFaction, Squad>>(() => ({
    'Rebel Alliance': createEmptySquad('Rebel Alliance'),
    'Galactic Empire': createEmptySquad('Galactic Empire'),
    'Scum and Villainy': createEmptySquad('Scum and Villainy'),
  }));
  const [savedSquads, setSavedSquads] = useState<Squad[]>([]);
  const [collection, setCollection] = useState<CollectionCounts>({});
  const [sharedNotice, setSharedNotice] = useState<string | null>(null);

  const invalidateSession = useCallback((msg: string) => {
    setUser(null);
    setSession(null);
    setSavedSquads([]);
    setCollection({});
    setAuthBanner(msg);
  }, []);

  const loadUserWorkspace = useCallback(async () => {
    try {
      const [squads, col] = await Promise.all([fetchRemoteSquads(), fetchRemoteCollection()]);
      setSavedSquads(squads);
      setCollection(col);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.code === 'SESSION_EXPIRED')) {
        invalidateSession(err.message);
      }
    }
  }, [invalidateSession]);

  // Check active 24h session on boot
  useEffect(() => {
    let active = true;
    fetchSession()
      .then((res) => {
        if (!active) return;
        if (res) {
          setUser(res.user);
          setSession(res.session);
          void loadUserWorkspace();
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError) {
          setAuthBanner(err.message);
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadUserWorkspace]);

  // Tick 24h session TTL countdown every 30s and auto-lock when expired
  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(() => {
      const remaining = Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1000);
      if (remaining <= 0) {
        invalidateSession('Your 24-hour session has expired. Please sign in again with your Passkey.');
      } else {
        setSession((prev) => (prev ? { ...prev, ttlRemainingSeconds: remaining } : null));
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [session, invalidateSession]);

  // Load shared squad from URL hash on mount and hashchange
  useEffect(() => {
    const hydrateFromHash = () => {
      if (!window.location.hash) return;
      const shared = decodeSquadFromHash(window.location.hash);
      if (shared) {
        setSquadsByFaction((prev) => ({ ...prev, [shared.faction]: shared }));
        setActiveTab(shared.faction);
        setSharedNotice(`Loaded shared squadron "${shared.name}" from URL.`);
      }
    };
    hydrateFromHash();
    window.addEventListener('hashchange', hydrateFromHash);
    return () => window.removeEventListener('hashchange', hydrateFromHash);
  }, []);

  const handleAuthenticated = (auth: AuthSessionResponse) => {
    setAuthBanner(null);
    setUser(auth.user);
    setSession(auth.session);
    void loadUserWorkspace();
  };

  const handleSignOut = async () => {
    try {
      await logoutSession();
    } finally {
      setUser(null);
      setSession(null);
      setSavedSquads([]);
      setCollection({});
      setAuthBanner('You have been signed out.');
    }
  };

  const handleSwitchTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    trackAuditEvent('tab.view', tab);
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-400">
        Verifying session...
      </div>
    );
  }

  if (!user || !session) {
    return <AuthGate bannerMessage={authBanner} onAuthenticated={handleAuthenticated} />;
  }

  const canEdit = user.role === 'admin' || user.role === 'builder';
  const currentFaction: PrimaryFaction =
    activeTab === 'browser' || activeTab === 'collection' || activeTab === 'audit'
      ? 'Rebel Alliance'
      : activeTab;
  const activeSquad = squadsByFaction[currentFaction];

  const handleChangeSquad = (next: Squad) => {
    setSquadsByFaction((prev) => ({ ...prev, [next.faction]: next }));
    setActiveTab(next.faction);
  };

  const handleSaveSquad = async (sq: Squad): Promise<{ ok: boolean; error?: string }> => {
    try {
      const saved = await saveRemoteSquad(sq);
      setSavedSquads((prev) => {
        const exists = prev.some((s) => s.id === saved.id);
        return exists ? prev.map((s) => (s.id === saved.id ? saved : s)) : [saved, ...prev];
      });
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.code === 'SESSION_EXPIRED')) {
        invalidateSession(err.message);
      }
      return { ok: false, error: err instanceof Error ? err.message : 'Unable to save squadron.' };
    }
  };

  const handleDeleteSavedSquad = async (id: string) => {
    try {
      await deleteRemoteSquad(id);
      setSavedSquads((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.code === 'SESSION_EXPIRED')) {
        invalidateSession(err.message);
      }
    }
  };

  const handleCollectionChange = async (next: CollectionCounts) => {
    if (!canEdit) return;
    setCollection(next);
    try {
      const saved = await saveRemoteCollection(next);
      setCollection(saved);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.code === 'SESSION_EXPIRED')) {
        invalidateSession(err.message);
      }
    }
  };

  return (
    <>
      <div className="no-print min-h-screen pb-12">
        <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10">
                <img
                  src={imageUrl('factions/rebel-alliance.png')}
                  alt=""
                  className="h-6 w-6 object-contain"
                />
              </div>
              <div>
                <h1 className="font-display text-base font-bold uppercase tracking-wider text-white">
                  X-Wing Squad Builder
                </h1>
                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <span>{user.displayName}</span>
                  <span className="rounded bg-sky-950 px-1.5 py-0.2 font-semibold uppercase text-sky-300">
                    {user.role}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-500" title="24-hour session TTL remaining">
                    <Clock className="h-3 w-3" />
                    {formatTtl(session.ttlRemainingSeconds)}
                  </span>
                </div>
              </div>
            </div>

            <nav className="flex flex-wrap items-center gap-1.5">
              {PRIMARY_FACTIONS.map((faction) => {
                const meta = FACTION_META[faction];
                const active = activeTab === faction;
                return (
                  <button
                    key={faction}
                    type="button"
                    onClick={() => handleSwitchTab(faction)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? `${meta.badge}`
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <img src={imageUrl(meta.icon)} alt="" className="h-4 w-4 object-contain" />
                    {meta.short}
                  </button>
                );
              })}

              <div className="mx-1 h-5 w-px bg-slate-800" />

              <button
                type="button"
                onClick={() => handleSwitchTab('browser')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'browser'
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                    : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Card Browser
              </button>

              <button
                type="button"
                onClick={() => handleSwitchTab('collection')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'collection'
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                    : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <Package className="h-3.5 w-3.5" />
                Collection
              </button>

              <button
                type="button"
                onClick={() => handleSwitchTab('audit')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === 'audit'
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                    : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                {user.role === 'admin' ? 'Admin & Audit' : 'Activity'}
              </button>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-rose-500/40 hover:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 pt-5">
          {sharedNotice && (
            <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-sky-950/40 px-4 py-2 text-xs text-sky-200">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 shrink-0 text-sky-400" />
                <span>{sharedNotice}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss shared notice"
                onClick={() => setSharedNotice(null)}
                className="rounded p-0.5 text-sky-300 hover:bg-sky-900/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeTab === 'browser' ? (
            <CardBrowserView />
          ) : activeTab === 'collection' ? (
            <CollectionView
              collection={collection}
              canEdit={canEdit}
              onChange={(next) => void handleCollectionChange(next)}
            />
          ) : activeTab === 'audit' ? (
            <AuditAdminView
              user={user}
              session={session}
              onSessionInvalid={invalidateSession}
            />
          ) : (
            <SquadBuilderView
              squad={activeSquad}
              savedSquads={savedSquads}
              collection={collection}
              canEdit={canEdit}
              onChangeSquad={handleChangeSquad}
              onSaveSquad={handleSaveSquad}
              onLoadSquad={handleChangeSquad}
              onDeleteSavedSquad={(id) => void handleDeleteSavedSquad(id)}
            />
          )}
        </main>
      </div>

      <PrintSquadView squad={activeSquad} />
    </>
  );
};

export default App;
