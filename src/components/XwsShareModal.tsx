import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, QrCode, Share2, Upload, X } from 'lucide-react';
import QRCode from 'qrcode';
import { trackAuditEvent } from '../engine/api';
import { MAX_XWS_BYTES, sanitizeDownloadFilename } from '../engine/sanitize';
import {
  encodeSquadToHash,
  formatSquadAsText,
  fromXWS,
  toXWS,
} from '../engine/xws';
import type { Squad } from '../types/xwing';

interface XwsShareModalProps {
  squad: Squad;
  onClose: () => void;
  onImport: (squad: Squad) => void;
}

type Tab = 'share' | 'xws-export' | 'xws-import' | 'text';

const MAX_QR_CHARS = 2200;

export const XwsShareModal: React.FC<XwsShareModalProps> = ({
  squad,
  onClose,
  onImport,
}) => {
  const [tab, setTab] = useState<Tab>('share');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);

  const xwsJson = JSON.stringify(toXWS(squad), null, 2);
  const xwsMinimal = JSON.stringify(toXWS(squad));
  const shareUrl = `${window.location.origin}${window.location.pathname}${encodeSquadToHash(squad)}`;
  const plainText = formatSquadAsText(squad);

  useEffect(() => {
    let active = true;
    if (xwsMinimal.length > MAX_QR_CHARS) {
      setQrUrl('');
      setQrError('Squad is too large for a QR code — shorten notes or share via XWS JSON.');
      return;
    }
    setQrError(null);
    QRCode.toDataURL(xwsMinimal, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#f8fafc' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) {
          setQrUrl('');
          setQrError('Could not generate QR code for this squad.');
        }
      });
    return () => {
      active = false;
    };
  }, [xwsMinimal]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      trackAuditEvent(key === 'xws' ? 'squad.export_xws' : 'squad.share_copy', squad.name);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard API unavailable (e.g., non-secure context)
    }
  };

  const downloadXws = () => {
    const blob = new Blob([xwsJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeDownloadFilename(squad.name, '.xws.json');
    a.click();
    trackAuditEvent('squad.export_xws', squad.name);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImport = () => {
    setImportError(null);
    setImportWarnings([]);
    if (importText.length > MAX_XWS_BYTES) {
      setImportError(`XWS payload exceeds maximum allowed size (${MAX_XWS_BYTES} bytes).`);
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(importText);
    } catch {
      setImportError('Invalid JSON syntax.');
      return;
    }
    try {
      const res = fromXWS(parsed);
      if (res.error || !res.squad) {
        setImportError(res.error ?? 'Unable to import XWS.');
        return;
      }
      setImportWarnings(res.warnings);
      trackAuditEvent('squad.import_xws', res.squad.name);
      onImport(res.squad);
      if (res.warnings.length === 0) {
        onClose();
      }
    } catch {
      setImportError('Malformed XWS payload could not be processed.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Share2 className="h-5 w-5 text-sky-400" />
            <h2 className="font-display text-base font-bold uppercase text-slate-100">
              Share &amp; XWS Import / Export
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex border-b border-slate-800 px-5 pt-2">
          {(
            [
              ['share', 'Link & QR'],
              ['text', 'Plain Text'],
              ['xws-export', 'XWS Export'],
              ['xws-import', 'XWS Import'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`border-b-2 px-3 py-2 text-xs font-semibold uppercase tracking-wide transition ${
                tab === id
                  ? 'border-sky-400 text-sky-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-5">
          {tab === 'share' && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase text-slate-400">
                  Permalink URL (no backend required)
                </label>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={shareUrl}
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => copyText('url', shareUrl)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500"
                  >
                    {copiedKey === 'url' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copiedKey === 'url' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="flex flex-col items-center rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-400">
                  <QrCode className="h-4 w-4 text-sky-400" />
                  XWS QR Code
                </div>
                {qrError ? (
                  <div className="py-8 text-center text-xs text-amber-300">{qrError}</div>
                ) : qrUrl ? (
                  <img
                    src={qrUrl}
                    alt="XWS QR Code"
                    className="h-56 w-56 rounded-lg bg-white p-2 shadow"
                  />
                ) : (
                  <div className="py-10 text-xs text-slate-500">Generating QR code...</div>
                )}
              </div>
            </div>
          )}

          {tab === 'text' && (
            <div className="space-y-3">
              <textarea
                readOnly
                rows={12}
                value={plainText}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200"
              />
              <button
                type="button"
                onClick={() => copyText('text', plainText)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500"
              >
                {copiedKey === 'text' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copiedKey === 'text' ? 'Copied' : 'Copy Text List'}
              </button>
            </div>
          )}

          {tab === 'xws-export' && (
            <div className="space-y-3">
              <textarea
                readOnly
                rows={13}
                value={xwsJson}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => copyText('xws', xwsJson)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  {copiedKey === 'xws' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copiedKey === 'xws' ? 'Copied' : 'Copy XWS JSON'}
                </button>
                <button
                  type="button"
                  onClick={downloadXws}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  <Download className="h-4 w-4" />
                  Download .xws.json
                </button>
              </div>
            </div>
          )}

          {tab === 'xws-import' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Paste XWS 1.0 JSON exported from YASB or another compatible builder.
              </p>
              <textarea
                rows={11}
                value={importText}
                maxLength={MAX_XWS_BYTES}
                onChange={(e) => setImportText(e.target.value)}
                placeholder='{"faction":"rebel","pilots":[{"name":"wedgeantilles","ship":"xwing"}]}'
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              {importError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-300">
                  {importError}
                </div>
              )}
              {importWarnings.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-950/50 px-3 py-2 text-xs text-amber-200">
                  <div className="font-semibold">Imported with warnings:</div>
                  <ul className="mt-1 list-disc pl-4">
                    {importWarnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
              <button
                type="button"
                onClick={handleImport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Upload className="h-4 w-4" />
                Import XWS Squad
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
