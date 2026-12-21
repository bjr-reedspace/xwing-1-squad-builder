import React, { useState } from 'react';
import { Fingerprint, KeyRound, ShieldCheck, Smartphone, UserPlus } from 'lucide-react';
import { imageUrl } from '../data/catalog';
import {
  ApiError,
  loginWithPasskey,
  registerWithPasskey,
  type AuthSessionResponse,
} from '../engine/api';

interface AuthGateProps {
  bannerMessage?: string | null;
  onAuthenticated: (auth: AuthSessionResponse) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ bannerMessage, onAuthenticated }) => {
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [deviceLabel, setDeviceLabel] = useState('Primary Passkey');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const webAuthnSupported =
    typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined';

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const auth = await loginWithPasskey(username.trim() || undefined);
      onAuthenticated(auth);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error && err.name === 'NotAllowedError') {
        setError('Passkey prompt was cancelled or timed out. Please try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Passkey sign-in failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim()) {
      setError('Please enter a username.');
      return;
    }
    setBusy(true);
    try {
      const auth = await registerWithPasskey(
        username.trim(),
        displayName.trim() || username.trim(),
        deviceLabel.trim() || 'Passkey',
      );
      onAuthenticated(auth);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error && err.name === 'NotAllowedError') {
        setError('Passkey registration was cancelled or timed out.');
      } else {
        setError(err instanceof Error ? err.message : 'Passkey registration failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10">
            <img
              src={imageUrl('factions/rebel-alliance.png')}
              alt=""
              className="h-7 w-7 object-contain"
            />
          </div>
          <div>
            <h1 className="font-display text-lg font-bold uppercase tracking-wider text-white">
              X-Wing Squad Builder
            </h1>
            <p className="text-xs text-slate-400">
              Passkey Authentication • 24-Hour Audited Sessions
            </p>
          </div>
        </div>

        {bannerMessage && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-200">
            {bannerMessage}
          </div>
        )}

        {!webAuthnSupported && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200">
            WebAuthn Passkeys are not supported in this browser or context. Use a modern browser over HTTPS or localhost.
          </div>
        )}

        <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'signin'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'register'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Register
          </button>
        </div>

        {mode === 'signin' ? (
          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label htmlFor="signin-username" className="mb-1 block text-xs font-semibold text-slate-300">
                Username <span className="font-normal text-slate-500">(optional for Passkey autofill)</span>
              </label>
              <input
                id="signin-username"
                type="text"
                autoComplete="username webauthn"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Leave blank to choose passkey on device"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {error && (
              <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !webAuthnSupported}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-500 disabled:opacity-50"
            >
              <Fingerprint className="h-4 w-4" />
              {busy ? 'Waiting for Passkey...' : 'Sign In with Passkey'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label htmlFor="reg-username" className="mb-1 block text-xs font-semibold text-slate-300">
                Username
              </label>
              <input
                id="reg-username"
                type="text"
                required
                minLength={3}
                maxLength={32}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. wedge.antilles"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="reg-display" className="mb-1 block text-xs font-semibold text-slate-300">
                Display Name
              </label>
              <input
                id="reg-display"
                type="text"
                maxLength={64}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Wedge Antilles"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="reg-label" className="mb-1 block text-xs font-semibold text-slate-300">
                Passkey Label
              </label>
              <input
                id="reg-label"
                type="text"
                maxLength={64}
                value={deviceLabel}
                onChange={(e) => setDeviceLabel(e.target.value)}
                placeholder="e.g. Laptop / Phone / Security Key"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {error && (
              <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !webAuthnSupported}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              <Fingerprint className="h-4 w-4" />
              {busy ? 'Creating Passkey...' : 'Register with Passkey'}
            </button>

            <p className="text-[11px] text-slate-500">
              First registered user is automatically assigned the <strong className="text-slate-300">Admin</strong> role. Subsequent users default to <strong className="text-slate-300">Builder</strong>.
            </p>
          </form>
        )}

        <div className="space-y-2 border-t border-slate-800 pt-4 text-[11px] text-slate-400">
          <div className="flex items-start gap-2">
            <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span>
              Works with synced platform passkeys, cross-device QR passkeys, and standard FIDO2 security keys.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>
              Sessions expire automatically after 24 hours. All authentication and squad builder actions are audit logged.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
