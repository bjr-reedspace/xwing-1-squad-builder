import React from 'react';
import { Copy, RefreshCw, Trash2 } from 'lucide-react';
import {
  PILOTS_BY_ID,
  SHIPS_BY_NAME,
  UPGRADES_BY_ID,
  getPilotsForShip,
  getShipsForFaction,
  imageUrl,
} from '../data/catalog';
import {
  computeEffectiveSlots,
  computeEffectiveStats,
  computeShipPoints,
  getEligibleUpgrades,
  getEquippedUpgrades,
} from '../engine/rules';
import type { PrimaryFaction, SquadShip } from '../types/xwing';
import type { PreviewTarget } from './CardPreviewPane';

interface ShipCardProps {
  squadShip: SquadShip;
  faction: PrimaryFaction;
  allowHuge: boolean;
  onUpdate: (updated: SquadShip) => void;
  onClone: () => void;
  onRemove: () => void;
  onPreview: (target: PreviewTarget) => void;
}

export const ShipCard: React.FC<ShipCardProps> = ({
  squadShip,
  faction,
  allowHuge,
  onUpdate,
  onClone,
  onRemove,
  onPreview,
}) => {
  const ships = getShipsForFaction(faction, allowHuge);
  const ship = SHIPS_BY_NAME.get(squadShip.shipName);
  const pilots = getPilotsForShip(squadShip.shipName, faction);
  const pilot = squadShip.pilotId !== null ? PILOTS_BY_ID.get(squadShip.pilotId) : undefined;
  const equipped = getEquippedUpgrades(squadShip);
  const slots = computeEffectiveSlots(ship, pilot, equipped);
  const stats = ship && pilot ? computeEffectiveStats(ship, pilot, equipped) : null;
  const points = computeShipPoints(squadShip);

  const handleShipChange = (nextShipName: string) => {
    const nextPilots = getPilotsForShip(nextShipName, faction);
    const defaultPilot = nextPilots[0] ?? null;
    const nextShip = SHIPS_BY_NAME.get(nextShipName);
    const updated: SquadShip = {
      ...squadShip,
      shipName: nextShipName,
      pilotId: defaultPilot ? defaultPilot.id : null,
      upgrades: {},
    };
    onUpdate(updated);
    if (nextShip && defaultPilot) {
      onPreview({ kind: 'pilot', ship: nextShip, pilot: defaultPilot, equipped: [] });
    }
  };

  const handlePilotChange = (nextPilotId: number) => {
    const nextPilot = PILOTS_BY_ID.get(nextPilotId);
    const updated: SquadShip = {
      ...squadShip,
      pilotId: nextPilotId,
      upgrades: {},
    };
    onUpdate(updated);
    if (ship && nextPilot) {
      onPreview({ kind: 'pilot', ship, pilot: nextPilot, equipped: [] });
    }
  };

  const handleUpgradeChange = (slotIndex: number, rawVal: string) => {
    const nextUpgrades = { ...squadShip.upgrades };
    if (!rawVal) {
      delete nextUpgrades[slotIndex];
    } else {
      const uid = Number(rawVal);
      nextUpgrades[slotIndex] = uid;
      const u = UPGRADES_BY_ID.get(uid);
      if (u) onPreview({ kind: 'upgrade', upgrade: u });
    }

    // Prune any upgrade indexes that are now out-of-range after removing a slot-granting upgrade
    const tempEquipped = Object.values(nextUpgrades)
      .map((id) => UPGRADES_BY_ID.get(id))
      .filter((u): u is NonNullable<typeof u> => Boolean(u));
    const nextSlots = computeEffectiveSlots(ship, pilot, tempEquipped);
    for (const idxStr of Object.keys(nextUpgrades)) {
      const idx = Number(idxStr);
      if (idx >= nextSlots.length) {
        delete nextUpgrades[idx];
      }
    }

    onUpdate({ ...squadShip, upgrades: nextUpgrades });
  };

  const handleFlipDual = (slotIndex: number, dualId: number) => {
    const nextUpgrades = { ...squadShip.upgrades, [slotIndex]: dualId };
    onUpdate({ ...squadShip, upgrades: nextUpgrades });
    const u = UPGRADES_BY_ID.get(dualId);
    if (u) onPreview({ kind: 'upgrade', upgrade: u });
  };

  return (
    <div
      className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 shadow-sm transition hover:border-slate-700"
      onClick={() => {
        if (ship && pilot) {
          onPreview({ kind: 'pilot', ship, pilot, equipped });
        }
      }}
    >
      <div className="flex flex-wrap items-start gap-3">
        {pilot?.image && (
          <img
            src={imageUrl(pilot.image)}
            alt={pilot.name}
            className="hidden h-20 w-14 shrink-0 rounded border border-slate-700 object-cover sm:block"
          />
        )}

        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Ship"
              value={squadShip.shipName}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => handleShipChange(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm font-semibold text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {ships.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                  {s.size === 'huge' ? ' (Huge)' : ''}
                </option>
              ))}
            </select>

            <select
              aria-label="Pilot"
              value={squadShip.pilotId ?? ''}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => handlePilotChange(Number(e.target.value))}
              className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm font-semibold text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {pilots.map((p) => (
                <option key={p.id} value={p.id}>
                  PS {p.skill} — {p.unique ? '• ' : ''}
                  {p.name}
                  {p.faction === 'Resistance' || p.faction === 'First Order'
                    ? ` [${p.faction}]`
                    : ''}{' '}
                  ({p.points} pts)
                </option>
              ))}
            </select>

            <div className="ml-auto flex items-center gap-1.5">
              <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-sm font-bold text-amber-300">
                {points} pts
              </span>
              <button
                type="button"
                title="Clone ship"
                onClick={(e) => {
                  e.stopPropagation();
                  onClone();
                }}
                className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <Copy className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="Remove ship"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
                className="rounded-lg border border-rose-500/30 bg-rose-950/50 p-1.5 text-rose-300 hover:bg-rose-900/60"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {stats && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="font-mono font-bold text-amber-400">
                PS {stats.skill}
                {stats.skill !== stats.base.skill && (
                  <span className="text-slate-500"> ({stats.base.skill})</span>
                )}
              </span>
              <span className="font-mono font-bold text-red-400">
                ATK {stats.attack}
                {stats.attack !== stats.base.attack && (
                  <span className="text-slate-500"> ({stats.base.attack})</span>
                )}
              </span>
              <span className="font-mono font-bold text-emerald-400">
                AGI {stats.agility}
                {stats.agility !== stats.base.agility && (
                  <span className="text-slate-500"> ({stats.base.agility})</span>
                )}
              </span>
              <span className="font-mono font-bold text-yellow-300">
                HULL {stats.hull}
                {stats.hull !== stats.base.hull && (
                  <span className="text-slate-500"> ({stats.base.hull})</span>
                )}
              </span>
              <span className="font-mono font-bold text-sky-400">
                SHD {stats.shields}
                {stats.shields !== stats.base.shields && (
                  <span className="text-slate-500"> ({stats.base.shields})</span>
                )}
              </span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-400">{stats.actions.join(' · ')}</span>
            </div>
          )}

          {ship && pilot && slots.length > 0 && (
            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
              {slots.map((slot, idx) => {
                const selectedId = squadShip.upgrades[idx];
                const selectedUpgrade = selectedId !== undefined ? UPGRADES_BY_ID.get(selectedId) : undefined;
                const options = getEligibleUpgrades(slot, idx, ship, pilot, squadShip);

                return (
                  <div
                    key={`${slot}-${idx}`}
                    className="flex items-center gap-1.5"
                    onMouseEnter={() => {
                      if (selectedUpgrade) {
                        onPreview({ kind: 'upgrade', upgrade: selectedUpgrade });
                      }
                    }}
                  >
                    <select
                      aria-label={`${slot} slot`}
                      value={selectedId ?? ''}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => handleUpgradeChange(idx, e.target.value)}
                      className={`min-w-0 flex-1 rounded-lg border px-2 py-1 text-xs focus:border-sky-500 focus:outline-none ${
                        selectedUpgrade
                          ? 'border-sky-500/40 bg-slate-950 font-medium text-slate-100'
                          : 'border-slate-800 bg-slate-950/70 text-slate-400'
                      }`}
                    >
                      <option value="">— {slot} —</option>
                      {options.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.unique ? '• ' : ''}
                          {u.name} ({u.points >= 0 ? `+${u.points}` : u.points})
                        </option>
                      ))}
                    </select>
                    {selectedUpgrade?.dualCard !== undefined && (
                      <button
                        type="button"
                        title="Flip dual card"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleFlipDual(idx, selectedUpgrade.dualCard!);
                        }}
                        className="rounded-md border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:bg-slate-700"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
