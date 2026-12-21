import React from 'react';
import { OBSTACLES_BY_ID, PILOTS_BY_ID, SHIPS_BY_NAME } from '../data/catalog';
import {
  computeEffectiveStats,
  computeShipPoints,
  computeSquadPoints,
  getEquippedUpgrades,
} from '../engine/rules';
import { sanitizeObstacles } from '../engine/sanitize';
import type { Squad } from '../types/xwing';

interface PrintSquadViewProps {
  squad: Squad;
}

export const PrintSquadView: React.FC<PrintSquadViewProps> = ({ squad }) => {
  const totalPoints = computeSquadPoints(squad);
  const modeLabel = typeof squad.mode === 'string' ? squad.mode.toUpperCase() : 'STANDARD';
  const validObstacles = sanitizeObstacles(squad.obstacles);
  const cleanNotes = typeof squad.notes === 'string' ? squad.notes.trim() : '';

  return (
    <div className="print-only p-6 text-slate-900">
      <div className="flex items-baseline justify-between border-b-2 border-slate-900 pb-2">
        <div>
          <h1 className="text-2xl font-bold">{squad.name}</h1>
          <div className="text-sm text-slate-600">
            {squad.faction} • {modeLabel}
          </div>
        </div>
        <div className="font-mono text-xl font-bold">
          {totalPoints} / {squad.maxPoints} pts
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {squad.ships.map((ss, idx) => {
          const ship = SHIPS_BY_NAME.get(ss.shipName);
          const pilot = ss.pilotId !== null ? PILOTS_BY_ID.get(ss.pilotId) : undefined;
          const equipped = getEquippedUpgrades(ss);
          const stats = ship && pilot ? computeEffectiveStats(ship, pilot, equipped) : null;
          const pts = computeShipPoints(ss);

          return (
            <div key={ss.uid} className="break-inside-avoid rounded border border-slate-300 p-3">
              <div className="flex items-baseline justify-between">
                <div className="text-base font-bold">
                  {idx + 1}. {pilot?.unique ? '• ' : ''}
                  {pilot?.name ?? 'No Pilot'} — <span className="font-normal">{ss.shipName}</span>
                </div>
                <div className="font-mono font-bold">{pts} pts</div>
              </div>

              {stats && (
                <div className="mt-1 flex gap-4 font-mono text-xs text-slate-700">
                  <span>PS: {stats.skill}</span>
                  <span>ATK: {stats.attack}</span>
                  <span>AGI: {stats.agility}</span>
                  <span>HULL: {stats.hull}</span>
                  <span>SHD: {stats.shields}</span>
                  <span>Actions: {stats.actions.join(', ')}</span>
                </div>
              )}

              {pilot?.text && (
                <p className="mt-1 text-xs text-slate-700">
                  {pilot.text.replace(/<[^>]{0,200}>/g, ' ')}
                </p>
              )}

              {equipped.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-xs">
                  {equipped.map((u, uIdx) => (
                    <li key={`${u.id}-${uIdx}`}>
                      <strong>
                        {u.unique ? '• ' : ''}
                        {u.name}
                      </strong>{' '}
                      ({u.slot}, {u.points} pts): {u.text.replace(/<[^>]{0,200}>/g, ' ')}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {validObstacles.length > 0 && (
        <div className="mt-4 text-xs">
          <strong>Obstacles:</strong>{' '}
          {validObstacles.map((id) => OBSTACLES_BY_ID.get(id)?.name ?? id).join(', ')}
        </div>
      )}

      {cleanNotes && (
        <div className="mt-3 text-xs">
          <strong>Notes:</strong> {cleanNotes}
        </div>
      )}
    </div>
  );
};
