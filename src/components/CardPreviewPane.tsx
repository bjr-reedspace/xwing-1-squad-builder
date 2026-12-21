import React, { useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import {
  CONDITIONS_BY_NAME,
  UPGRADES_BY_ID,
  getPilotSources,
  getUpgradeSources,
  imageUrl,
} from '../data/catalog';
import { computeEffectiveDial, computeEffectiveStats } from '../engine/rules';
import type { Pilot, Ship, Upgrade } from '../types/xwing';
import { CardText } from './CardText';
import { ManeuverDial } from './ManeuverDial';

export type PreviewTarget =
  | { kind: 'pilot'; ship: Ship; pilot: Pilot; equipped: Upgrade[] }
  | { kind: 'upgrade'; upgrade: Upgrade }
  | { kind: 'ship'; ship: Ship }
  | null;

interface CardPreviewPaneProps {
  target: PreviewTarget;
}

export const CardPreviewPane: React.FC<CardPreviewPaneProps> = ({ target }) => {
  const [flippedUpgradeId, setFlippedUpgradeId] = useState<number | null>(null);

  if (!target) {
    return (
      <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-800/80 text-slate-400">
          <Sparkles className="h-5 w-5" />
        </div>
        <h3 className="font-display text-sm font-semibold uppercase text-slate-300">
          Card Inspector
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Hover or select any pilot, ship, or upgrade to inspect full card art, effective stats, and live maneuver dial.
        </p>
      </div>
    );
  }

  if (target.kind === 'upgrade') {
    const activeUpgrade =
      flippedUpgradeId && target.upgrade.dualCard === flippedUpgradeId
        ? UPGRADES_BY_ID.get(flippedUpgradeId) ?? target.upgrade
        : target.upgrade;
    const sources = getUpgradeSources(activeUpgrade.id);
    const linkedConditions = (activeUpgrade.conditions ?? [])
      .map((name) => CONDITIONS_BY_NAME.get(name))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    return (
      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
              {activeUpgrade.slot} • {activeUpgrade.points} pts
            </div>
            <h3 className="text-base font-bold text-slate-100">
              {activeUpgrade.unique ? '• ' : ''}
              {activeUpgrade.name}
            </h3>
          </div>
          {target.upgrade.dualCard !== undefined && (
            <button
              type="button"
              onClick={() =>
                setFlippedUpgradeId((prev) =>
                  prev === target.upgrade.dualCard ? null : target.upgrade.dualCard!,
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Flip
            </button>
          )}
        </div>

        {activeUpgrade.image && (
          <div className="flex justify-center">
            <img
              src={imageUrl(activeUpgrade.image)}
              alt={activeUpgrade.name}
              className="max-h-72 rounded-lg border border-slate-700/80 shadow-xl"
            />
          </div>
        )}

        {(activeUpgrade.attack !== undefined || activeUpgrade.range || activeUpgrade.energy !== undefined) && (
          <div className="flex flex-wrap gap-2 text-xs">
            {activeUpgrade.attack !== undefined && (
              <span className="rounded bg-red-950/70 px-2 py-0.5 font-semibold text-red-300">
                ATK {activeUpgrade.attack}
              </span>
            )}
            {activeUpgrade.range && (
              <span className="rounded bg-slate-800 px-2 py-0.5 font-semibold text-slate-200">
                Range {activeUpgrade.range}
              </span>
            )}
            {activeUpgrade.energy !== undefined && (
              <span className="rounded bg-purple-950/70 px-2 py-0.5 font-semibold text-purple-300">
                Energy {activeUpgrade.energy}
              </span>
            )}
          </div>
        )}

        <CardText text={activeUpgrade.text} />

        {activeUpgrade.ship && (
          <div className="text-xs text-slate-400">
            <span className="font-semibold text-slate-300">Ship only:</span>{' '}
            {activeUpgrade.ship.join(', ')}
          </div>
        )}

        {linkedConditions.length > 0 && (
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-purple-300">
              Linked Conditions
            </div>
            {linkedConditions.map((cond) => (
              <div key={cond.id} className="flex items-start gap-3 rounded-lg bg-slate-950/70 p-2">
                {cond.image && (
                  <img
                    src={imageUrl(cond.image)}
                    alt={cond.name}
                    className="h-24 rounded border border-slate-700"
                  />
                )}
                <div>
                  <div className="text-xs font-bold text-slate-100">{cond.name}</div>
                  <CardText text={cond.text} className="mt-1 text-xs" />
                </div>
              </div>
            ))}
          </div>
        )}

        {sources.length > 0 && (
          <div className="border-t border-slate-800 pt-2 text-[11px] text-slate-500">
            <span className="font-semibold text-slate-400">Found in:</span> {sources.join(', ')}
          </div>
        )}
      </div>
    );
  }

  if (target.kind === 'ship') {
    const dial = computeEffectiveDial(target.ship, []);
    return (
      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
            {target.ship.size} ship • {target.ship.faction.join(' / ')}
          </div>
          <h3 className="text-base font-bold text-slate-100">{target.ship.name}</h3>
        </div>
        <div className="grid grid-cols-4 gap-2 text-center text-xs">
          <StatBox label="ATK" value={target.ship.attack ?? 0} color="text-red-400" />
          <StatBox label="AGI" value={target.ship.agility} color="text-emerald-400" />
          <StatBox label="HULL" value={target.ship.hull} color="text-amber-300" />
          <StatBox label="SHD" value={target.ship.shields} color="text-sky-400" />
        </div>
        <div>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Maneuver Dial
          </div>
          <ManeuverDial maneuvers={dial} />
        </div>
      </div>
    );
  }

  const { ship, pilot, equipped } = target;
  const stats = computeEffectiveStats(ship, pilot, equipped);
  const dial = computeEffectiveDial(ship, equipped);
  const sources = getPilotSources(pilot.id);

  return (
    <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {pilot.faction} • {ship.name} ({ship.size})
        </div>
        <h3 className="text-base font-bold text-slate-100">
          {pilot.unique ? '• ' : ''}
          {pilot.name}{' '}
          <span className="font-mono text-sm font-semibold text-amber-300">
            ({pilot.points} pts)
          </span>
        </h3>
      </div>

      {pilot.image && (
        <div className="flex justify-center">
          <img
            src={imageUrl(pilot.image)}
            alt={pilot.name}
            className="max-h-80 rounded-lg border border-slate-700/80 shadow-xl"
          />
        </div>
      )}

      <div className="grid grid-cols-5 gap-1.5 text-center text-xs">
        <StatBox
          label="PS"
          value={stats.skill}
          base={stats.base.skill}
          color="text-amber-400"
        />
        <StatBox
          label="ATK"
          value={stats.attack}
          base={stats.base.attack}
          color="text-red-400"
        />
        <StatBox
          label="AGI"
          value={stats.agility}
          base={stats.base.agility}
          color="text-emerald-400"
        />
        <StatBox
          label="HULL"
          value={stats.hull}
          base={stats.base.hull}
          color="text-yellow-300"
        />
        <StatBox
          label="SHD"
          value={stats.shields}
          base={stats.base.shields}
          color="text-sky-400"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {stats.actions.map((action) => (
          <span
            key={action}
            className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-200"
          >
            {action}
          </span>
        ))}
      </div>

      {pilot.text && <CardText text={pilot.text} />}

      <div>
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <span>Maneuver Dial</span>
          {dial.some((m) => m.modified) && (
            <span className="text-emerald-400">Modified by upgrades</span>
          )}
        </div>
        <ManeuverDial maneuvers={dial} />
      </div>

      {sources.length > 0 && (
        <div className="border-t border-slate-800 pt-2 text-[11px] text-slate-500">
          <span className="font-semibold text-slate-400">Found in:</span> {sources.join(', ')}
        </div>
      )}
    </div>
  );
};

const StatBox: React.FC<{
  label: string;
  value: number | '?';
  base?: number | '?';
  color: string;
}> = ({ label, value, base, color }) => {
  const modified = base !== undefined && base !== value;
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/70 py-1.5">
      <div className="text-[10px] font-semibold text-slate-500">{label}</div>
      <div className={`font-mono text-sm font-bold ${color}`}>
        {value}
        {modified && <span className="ml-0.5 text-[10px] text-slate-400">({base})</span>}
      </div>
    </div>
  );
};
