import React from 'react';
import type { ManeuverBearing, ManeuverDifficulty, ParsedManeuver } from '../types/xwing';

interface ManeuverDialProps {
  maneuvers: ParsedManeuver[];
  compact?: boolean;
}

const CORE_BEARINGS: ManeuverBearing[] = ['T', 'B', 'F', 'N', 'Y'];
const EXTRA_BEARINGS: ManeuverBearing[] = ['K', 'L', 'P', 'E', 'R', 'A', 'S', 'D', 'O'];

const BEARING_NAMES: Record<ManeuverBearing, string> = {
  T: 'Turn Left',
  B: 'Bank Left',
  F: 'Straight',
  N: 'Bank Right',
  Y: 'Turn Right',
  K: 'Koiogran Turn',
  L: "Segnor's Loop Left",
  P: "Segnor's Loop Right",
  E: 'Tallon Roll Left',
  R: 'Tallon Roll Right',
  A: 'Reverse Bank Left',
  S: 'Reverse Straight',
  D: 'Reverse Bank Right',
  O: 'Stationary',
};

const DIFF_COLOR: Record<ManeuverDifficulty, string> = {
  G: 'text-emerald-400',
  W: 'text-slate-100',
  R: 'text-rose-400',
};

const BearingIcon: React.FC<{ bearing: ManeuverBearing; className?: string }> = ({
  bearing,
  className = 'h-4 w-4',
}) => {
  switch (bearing) {
    case 'F':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M12 19V5M7 10l5-5 5 5" />
        </svg>
      );
    case 'T':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M17 19v-7a3 3 0 0 0-3-3H6M10 5 6 9l4 4" />
        </svg>
      );
    case 'Y':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M7 19v-7a3 3 0 0 1 3-3h8M14 5l4 4-4 4" />
        </svg>
      );
    case 'B':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M16 19c0-5-3-9-9-12M7 12V7h5" />
        </svg>
      );
    case 'N':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M8 19c0-5 3-9 9-12M17 12V7h-5" />
        </svg>
      );
    case 'K':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M9 19V9a3 3 0 0 1 6 0v7M11.5 13.5 15 17l3.5-3.5" />
        </svg>
      );
    case 'L':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M16 19c0-5-3-9-8-11l-1 4M4 11l3 1 1-3" />
          <path d="M8 8c-2 2-2 5 0 7" />
        </svg>
      );
    case 'P':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M8 19c0-5 3-9 8-11l1 4M20 11l-3 1-1-3" />
          <path d="M16 8c2 2 2 5 0 7" />
        </svg>
      );
    case 'E':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M17 19v-8a3 3 0 0 0-3-3H8v8M5 13l3 3 3-3" />
        </svg>
      );
    case 'R':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M7 19v-8a3 3 0 0 1 3-3h6v8M13 13l3 3 3-3" />
        </svg>
      );
    case 'S':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M12 5v14M7 14l5 5 5-5" />
        </svg>
      );
    case 'A':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M16 5c0 5-3 9-9 12M7 12v5h5" />
        </svg>
      );
    case 'D':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M8 5c0 5 3 9 9 12M17 12v5h-5" />
        </svg>
      );
    case 'O':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
          <rect x="7" y="7" width="10" height="10" rx="2" />
        </svg>
      );
  }
};

export const ManeuverDial: React.FC<ManeuverDialProps> = ({ maneuvers, compact = false }) => {
  if (maneuvers.length === 0) {
    return (
      <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-500">
        No standard maneuver dial (Huge / custom ship)
      </div>
    );
  }

  const bySpeed = new Map<number, Map<ManeuverBearing, ParsedManeuver>>();
  const presentExtras = new Set<ManeuverBearing>();
  let minSpeed = 5;
  let maxSpeed = 0;

  for (const m of maneuvers) {
    if (m.speed < minSpeed) minSpeed = m.speed;
    if (m.speed > maxSpeed) maxSpeed = m.speed;
    if (!bySpeed.has(m.speed)) bySpeed.set(m.speed, new Map());
    bySpeed.get(m.speed)!.set(m.bearing, m);
    if (EXTRA_BEARINGS.includes(m.bearing)) {
      presentExtras.add(m.bearing);
    }
  }

  const columns: ManeuverBearing[] = [
    ...CORE_BEARINGS,
    ...EXTRA_BEARINGS.filter((b) => presentExtras.has(b)),
  ];

  const speeds: number[] = [];
  for (let s = maxSpeed; s >= minSpeed; s -= 1) {
    if (bySpeed.has(s)) speeds.push(s);
  }

  return (
    <div className="inline-block rounded-lg border border-slate-800 bg-slate-950/80 p-2">
      <div className="space-y-1">
        {speeds.map((speed) => {
          const row = bySpeed.get(speed)!;
          return (
            <div key={speed} className="flex items-center gap-1">
              <span
                className={`inline-flex shrink-0 items-center justify-center font-mono font-bold text-slate-400 ${
                  compact ? 'h-5 w-4 text-[11px]' : 'h-6 w-5 text-xs'
                }`}
              >
                {speed}
              </span>
              {columns.map((bearing) => {
                const m = row.get(bearing);
                return (
                  <div
                    key={bearing}
                    title={
                      m
                        ? `${speed} ${BEARING_NAMES[bearing]} (${
                            m.difficulty === 'G' ? 'Green' : m.difficulty === 'R' ? 'Red' : 'White'
                          }${m.modified ? ' • modified by upgrade' : ''})`
                        : undefined
                    }
                    className={`relative flex items-center justify-center rounded ${
                      compact ? 'h-5 w-5' : 'h-6 w-6'
                    } ${
                      m
                        ? `bg-slate-900/90 ${DIFF_COLOR[m.difficulty]} ${
                            m.modified ? 'ring-1 ring-emerald-400/70' : ''
                          }`
                        : 'bg-slate-900/20'
                    }`}
                  >
                    {m && <BearingIcon bearing={bearing} className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
};
