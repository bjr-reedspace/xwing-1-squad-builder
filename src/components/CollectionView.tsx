import React, { useMemo, useState } from 'react';
import { Minus, Package, Plus, RotateCcw, Search } from 'lucide-react';
import { SOURCES, imageUrl } from '../data/catalog';
import type { CollectionCounts } from '../types/xwing';

interface CollectionViewProps {
  collection: CollectionCounts;
  canEdit: boolean;
  onChange: (next: CollectionCounts) => void;
}

export const CollectionView: React.FC<CollectionViewProps> = ({
  collection,
  canEdit,
  onChange,
}) => {
  const [query, setQuery] = useState('');

  const setCount = (sourceId: number, qty: number) => {
    const next = { ...collection };
    if (qty <= 0) {
      delete next[sourceId];
    } else {
      next[sourceId] = qty;
    }
    onChange(next);
  };

  const totals = useMemo(() => {
    let packs = 0;
    let ships = 0;
    let pilots = 0;
    let upgrades = 0;
    for (const src of SOURCES) {
      const qty = collection[src.id] ?? 0;
      if (qty <= 0) continue;
      packs += qty;
      ships += Object.values(src.contents.ships ?? {}).reduce((a, b) => a + b, 0) * qty;
      pilots += Object.values(src.contents.pilots ?? {}).reduce((a, b) => a + b, 0) * qty;
      upgrades += Object.values(src.contents.upgrades ?? {}).reduce((a, b) => a + b, 0) * qty;
    }
    return { packs, ships, pilots, upgrades };
  }, [collection]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SOURCES.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        String(s.wave).toLowerCase().includes(q) ||
        (s.sku ?? '').toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold uppercase text-white">
              <Package className="h-5 w-5 text-sky-400" />
              Your Expansion Collection
            </h2>
            <p className="text-xs text-slate-400">
              Track owned Core Sets and Expansion Packs. When at least one pack is tracked, the Squad Builder flags cards exceeding your collection.
            </p>
          </div>
          {totals.packs > 0 && canEdit && (
            <button
              type="button"
              onClick={() => onChange({})}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-900/50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Collection
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <SummaryStat label="Owned Packs" value={totals.packs} />
          <SummaryStat label="Ship Models" value={totals.ships} />
          <SummaryStat label="Pilot Cards" value={totals.pilots} />
          <SummaryStat label="Upgrade Cards" value={totals.upgrades} />
        </div>

        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by expansion name, wave, or SKU..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-9 pr-3 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((src) => {
          const qty = collection[src.id] ?? 0;
          return (
            <div
              key={src.id}
              className={`flex items-center gap-3 rounded-xl border p-3 transition ${
                qty > 0
                  ? 'border-sky-500/50 bg-sky-950/20'
                  : 'border-slate-800 bg-slate-900/60'
              }`}
            >
              {src.thumb && (
                <img
                  src={imageUrl(src.thumb)}
                  alt={src.name}
                  loading="lazy"
                  className="h-16 w-16 shrink-0 rounded-lg bg-slate-950 object-contain p-1"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-semibold uppercase text-slate-400">
                  Wave {src.wave} {src.sku ? `• ${src.sku}` : ''}
                </div>
                <div className="truncate text-xs font-bold text-slate-100">{src.name}</div>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Remove ${src.name}`}
                    onClick={() => setCount(src.id, qty - 1)}
                    disabled={!canEdit || qty === 0}
                    className="rounded-md border border-slate-700 bg-slate-800 p-1 text-slate-200 hover:bg-slate-700 disabled:opacity-35"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-6 text-center font-mono text-sm font-bold text-white">
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label={`Add ${src.name}`}
                    disabled={!canEdit}
                    onClick={() => setCount(src.id, qty + 1)}
                    className="rounded-md border border-slate-700 bg-slate-800 p-1 text-slate-200 hover:bg-slate-700 disabled:opacity-35"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const SummaryStat: React.FC<{ label: string; value: number }> = ({ label, value }) => (
  <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
    <div className="text-[11px] text-slate-400">{label}</div>
    <div className="font-mono text-lg font-bold text-sky-300">{value}</div>
  </div>
);
