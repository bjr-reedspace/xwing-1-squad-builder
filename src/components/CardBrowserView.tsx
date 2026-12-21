import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import {
  CONDITIONS,
  DAMAGE_DECKS,
  PILOTS,
  PRIMARY_FACTIONS,
  REFERENCE_CARDS,
  SHIPS,
  SHIPS_BY_NAME,
  SOURCES,
  UPGRADES,
  getPilotSources,
  getShipSources,
  getUpgradeSources,
  imageUrl,
  toPrimaryFaction,
} from '../data/catalog';
import { computeEffectiveDial } from '../engine/rules';
import type { Pilot, PrimaryFaction, Upgrade, UpgradeSlot } from '../types/xwing';
import { CardText } from './CardText';
import { ManeuverDial } from './ManeuverDial';

type Category =
  | 'pilots'
  | 'upgrades'
  | 'ships'
  | 'conditions'
  | 'damage'
  | 'reference'
  | 'sources';

const UPGRADE_SLOTS: UpgradeSlot[] = [
  'Elite',
  'System',
  'Cannon',
  'Turret',
  'Torpedo',
  'Missile',
  'Bomb',
  'Astromech',
  'Salvaged Astromech',
  'Crew',
  'Illicit',
  'Tech',
  'Cargo',
  'Hardpoint',
  'Team',
  'Title',
  'Modification',
];

export const CardBrowserView: React.FC = () => {
  const [category, setCategory] = useState<Category>('pilots');
  const [query, setQuery] = useState('');
  const [factionFilter, setFactionFilter] = useState<PrimaryFaction | 'ALL'>('ALL');
  const [slotFilter, setSlotFilter] = useState<UpgradeSlot | 'ALL'>('ALL');
  const [damageDeckKey, setDamageDeckKey] = useState<string>('core');
  const [selectedPilot, setSelectedPilot] = useState<Pilot | null>(null);
  const [selectedUpgrade, setSelectedUpgrade] = useState<Upgrade | null>(null);

  const q = query.trim().toLowerCase();

  const filteredPilots = useMemo(() => {
    return PILOTS.filter((p) => {
      if (factionFilter !== 'ALL' && toPrimaryFaction(p.faction) !== factionFilter) return false;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.ship.toLowerCase().includes(q) &&
        !(p.text ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [factionFilter, q]);

  const filteredUpgrades = useMemo(() => {
    return UPGRADES.filter((u) => {
      if (slotFilter !== 'ALL' && u.slot !== slotFilter) return false;
      if (factionFilter !== 'ALL' && u.faction && u.faction !== factionFilter) return false;
      if (
        q &&
        !u.name.toLowerCase().includes(q) &&
        !u.slot.toLowerCase().includes(q) &&
        !u.text.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    }).sort((a, b) => a.points - b.points || a.name.localeCompare(b.name));
  }, [slotFilter, factionFilter, q]);

  const filteredShips = useMemo(() => {
    return SHIPS.filter((s) => {
      if (factionFilter !== 'ALL' && !s.faction.some((f) => toPrimaryFaction(f) === factionFilter)) {
        return false;
      }
      if (q && !s.name.toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [factionFilter, q]);

  const filteredConditions = useMemo(
    () =>
      CONDITIONS.filter(
        (c) => !q || c.name.toLowerCase().includes(q) || c.text.toLowerCase().includes(q),
      ),
    [q],
  );

  const filteredReference = useMemo(
    () =>
      REFERENCE_CARDS.filter(
        (r) => !q || r.title.toLowerCase().includes(q) || r.subtitle.toLowerCase().includes(q),
      ),
    [q],
  );

  const filteredSources = useMemo(
    () =>
      SOURCES.filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          String(s.wave).toLowerCase().includes(q) ||
          (s.sku ?? '').toLowerCase().includes(q),
      ),
    [q],
  );

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['pilots', `Pilots (${PILOTS.length})`],
              ['upgrades', `Upgrades (${UPGRADES.length})`],
              ['ships', `Ships (${SHIPS.length})`],
              ['conditions', `Conditions (${CONDITIONS.length})`],
              ['damage', 'Damage Decks'],
              ['reference', `Reference (${REFERENCE_CARDS.length})`],
              ['sources', `Expansions (${SOURCES.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                category === id
                  ? 'bg-sky-600 text-white'
                  : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, ship, or ability text..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-9 pr-3 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {(category === 'pilots' || category === 'upgrades' || category === 'ships') && (
            <select
              value={factionFilter}
              onChange={(e) => setFactionFilter(e.target.value as PrimaryFaction | 'ALL')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200"
            >
              <option value="ALL">All Factions</option>
              {PRIMARY_FACTIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          )}

          {category === 'upgrades' && (
            <select
              value={slotFilter}
              onChange={(e) => setSlotFilter(e.target.value as UpgradeSlot | 'ALL')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200"
            >
              <option value="ALL">All Slots</option>
              {UPGRADE_SLOTS.map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>
          )}

          {category === 'damage' && (
            <select
              value={damageDeckKey}
              onChange={(e) => setDamageDeckKey(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200"
            >
              {Object.entries(DAMAGE_DECKS).map(([key, deck]) => (
                <option key={key} value={key}>
                  {deck.label} ({deck.cards.length} types)
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Category Grids */}
      {category === 'pilots' && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredPilots.map((pilot) => (
            <button
              key={pilot.id}
              type="button"
              onClick={() => setSelectedPilot(pilot)}
              className="group flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 p-2 text-left transition hover:border-sky-500/60"
            >
              {pilot.image && (
                <img
                  src={imageUrl(pilot.image)}
                  alt={pilot.name}
                  loading="lazy"
                  className="aspect-[300/418] w-full rounded-lg object-cover transition group-hover:scale-[1.02]"
                />
              )}
              <div className="mt-2 truncate text-xs font-bold text-slate-100">
                {pilot.unique ? '• ' : ''}
                {pilot.name}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="truncate">{pilot.ship}</span>
                <span className="font-mono font-semibold text-amber-300">{pilot.points}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {category === 'upgrades' && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
          {filteredUpgrades.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => setSelectedUpgrade(u)}
              className="group flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 p-2 text-left transition hover:border-sky-500/60"
            >
              {u.image && (
                <img
                  src={imageUrl(u.image)}
                  alt={u.name}
                  loading="lazy"
                  className="aspect-[194/300] w-full rounded-lg object-cover transition group-hover:scale-[1.02]"
                />
              )}
              <div className="mt-2 truncate text-xs font-bold text-slate-100">
                {u.unique ? '• ' : ''}
                {u.name}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="truncate">{u.slot}</span>
                <span className="font-mono font-semibold text-amber-300">{u.points}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {category === 'ships' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredShips.map((ship) => (
            <div
              key={ship.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4"
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-100">{ship.name}</h3>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                    {ship.size}
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-slate-400">{ship.faction.join(' · ')}</div>
                <div className="mt-2 flex gap-3 font-mono text-xs font-bold">
                  <span className="text-red-400">ATK {ship.attack ?? 0}</span>
                  <span className="text-emerald-400">AGI {ship.agility}</span>
                  <span className="text-yellow-300">HULL {ship.hull}</span>
                  <span className="text-sky-400">SHD {ship.shields}</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">{ship.actions.join(' · ')}</div>
              </div>
              <div>
                <ManeuverDial maneuvers={computeEffectiveDial(ship, [])} compact />
              </div>
              {getShipSources(ship.id).length > 0 && (
                <div className="text-[11px] text-slate-500">
                  {getShipSources(ship.id).join(', ')}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {category === 'conditions' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredConditions.map((c) => (
            <div
              key={c.id}
              className="flex gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3"
            >
              {c.image && (
                <img
                  src={imageUrl(c.image)}
                  alt={c.name}
                  loading="lazy"
                  className="h-36 shrink-0 rounded-lg border border-slate-700"
                />
              )}
              <div>
                <h3 className="text-sm font-bold text-slate-100">{c.name}</h3>
                <CardText text={c.text} className="mt-1 text-xs" />
              </div>
            </div>
          ))}
        </div>
      )}

      {category === 'damage' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {DAMAGE_DECKS[damageDeckKey].cards
            .filter((d) => !q || d.name.toLowerCase().includes(q) || d.text.toLowerCase().includes(q))
            .map((card) => (
              <div
                key={card.name}
                className="flex gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3"
              >
                <img
                  src={imageUrl(card.image)}
                  alt={card.name}
                  loading="lazy"
                  className="h-36 shrink-0 rounded-lg border border-slate-700"
                />
                <div>
                  <div className="text-[11px] font-semibold uppercase text-rose-400">
                    {card.type} • {card.amount}× in deck
                  </div>
                  <h3 className="text-sm font-bold text-slate-100">{card.name}</h3>
                  <CardText text={card.text} className="mt-1 text-xs" />
                </div>
              </div>
            ))}
        </div>
      )}

      {category === 'reference' && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredReference.map((ref) => (
            <div
              key={ref.id}
              className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70 p-2"
            >
              <img
                src={imageUrl(ref.image)}
                alt={ref.title}
                loading="lazy"
                className="w-full rounded-lg border border-slate-800"
              />
              <div className="mt-2 text-xs font-bold text-slate-100">{ref.title}</div>
              <div className="text-[11px] text-slate-400">{ref.subtitle}</div>
            </div>
          ))}
        </div>
      )}

      {category === 'sources' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredSources.map((src) => (
            <div
              key={src.id}
              className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3"
            >
              {src.thumb && (
                <img
                  src={imageUrl(src.thumb)}
                  alt={src.name}
                  loading="lazy"
                  className="h-20 w-20 shrink-0 rounded-lg bg-slate-950 object-contain p-1"
                />
              )}
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase text-sky-400">
                  Wave {src.wave} {src.sku ? `• ${src.sku}` : ''}
                </div>
                <div className="truncate text-sm font-bold text-slate-100">{src.name}</div>
                {src.release_date && (
                  <div className="text-[11px] text-slate-500">Released {src.release_date}</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pilot Detail Lightbox */}
      {selectedPilot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setSelectedPilot(null)}
        >
          <div
            className="flex max-w-2xl flex-col gap-4 rounded-2xl border border-slate-700 bg-slate-900 p-5 sm:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            {selectedPilot.image && (
              <img
                src={imageUrl(selectedPilot.image)}
                alt={selectedPilot.name}
                className="mx-auto max-h-96 rounded-xl border border-slate-700"
              />
            )}
            <div className="flex-1 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase text-sky-400">
                    {selectedPilot.faction} • {selectedPilot.ship}
                  </div>
                  <h3 className="text-lg font-bold text-white">
                    {selectedPilot.unique ? '• ' : ''}
                    {selectedPilot.name} ({selectedPilot.points} pts)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPilot(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <CardText text={selectedPilot.text} />
              {SHIPS_BY_NAME.get(selectedPilot.ship) && (
                <ManeuverDial
                  maneuvers={computeEffectiveDial(SHIPS_BY_NAME.get(selectedPilot.ship)!, [])}
                  compact
                />
              )}
              <div className="text-xs text-slate-400">
                <strong>Sources:</strong> {getPilotSources(selectedPilot.id).join(', ') || '—'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upgrade Detail Lightbox */}
      {selectedUpgrade && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setSelectedUpgrade(null)}
        >
          <div
            className="flex max-w-xl flex-col gap-4 rounded-2xl border border-slate-700 bg-slate-900 p-5 sm:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            {selectedUpgrade.image && (
              <img
                src={imageUrl(selectedUpgrade.image)}
                alt={selectedUpgrade.name}
                className="mx-auto max-h-80 rounded-xl border border-slate-700"
              />
            )}
            <div className="flex-1 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase text-amber-400">
                    {selectedUpgrade.slot} • {selectedUpgrade.points} pts
                  </div>
                  <h3 className="text-lg font-bold text-white">
                    {selectedUpgrade.unique ? '• ' : ''}
                    {selectedUpgrade.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUpgrade(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <CardText text={selectedUpgrade.text} />
              <div className="text-xs text-slate-400">
                <strong>Sources:</strong> {getUpgradeSources(selectedUpgrade.id).join(', ') || '—'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
