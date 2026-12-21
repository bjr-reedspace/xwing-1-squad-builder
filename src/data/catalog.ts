import rawShips from './raw/ships.json';
import rawPilots from './raw/pilots.json';
import rawUpgrades from './raw/upgrades.json';
import rawConditions from './raw/conditions.json';
import rawSources from './raw/sources.json';
import rawReferenceCards from './raw/reference-cards.json';
import rawDamageCore from './raw/damage-deck-core.json';
import rawDamageTfa from './raw/damage-deck-core-tfa.json';
import rawDamageTransport from './raw/damage-deck-rebel-transport.json';
import type {
  Condition,
  DamageCard,
  GameMode,
  ObstacleDef,
  Pilot,
  PrimaryFaction,
  ReferenceCard,
  Ship,
  SourcePack,
  SubFaction,
  Upgrade,
} from '../types/xwing';

export const SHIPS = rawShips as Ship[];
export const PILOTS = rawPilots as Pilot[];
export const UPGRADES = rawUpgrades as Upgrade[];
export const CONDITIONS = rawConditions as Condition[];
export const SOURCES = rawSources as unknown as SourcePack[];
export const REFERENCE_CARDS = rawReferenceCards as ReferenceCard[];
export const DAMAGE_DECKS: Record<string, { label: string; backImage: string; cards: DamageCard[] }> = {
  core: {
    label: 'Original Core Set',
    backImage: 'damage-decks/core/back.png',
    cards: rawDamageCore as DamageCard[],
  },
  'core-tfa': {
    label: 'The Force Awakens Core Set',
    backImage: 'damage-decks/core-tfa/back.png',
    cards: rawDamageTfa as DamageCard[],
  },
  'rebel-transport': {
    label: 'Huge Ship (Rebel Transport)',
    backImage: 'damage-decks/rebel-transport/back-fore.png',
    cards: rawDamageTransport as DamageCard[],
  },
};

export const PRIMARY_FACTIONS: PrimaryFaction[] = [
  'Rebel Alliance',
  'Galactic Empire',
  'Scum and Villainy',
];

export const FACTION_META: Record<
  PrimaryFaction,
  {
    short: string;
    subFactions: SubFaction[];
    icon: string;
    accent: string;
    badge: string;
    border: string;
    ring: string;
  }
> = {
  'Rebel Alliance': {
    short: 'Rebels',
    subFactions: ['Rebel Alliance', 'Resistance'],
    icon: 'factions/rebel-alliance.png',
    accent: 'text-red-400',
    badge: 'bg-red-500/15 text-red-300 border-red-500/40',
    border: 'border-red-500/40',
    ring: 'ring-red-500/40',
  },
  'Galactic Empire': {
    short: 'Empire',
    subFactions: ['Galactic Empire', 'First Order'],
    icon: 'factions/galactic-empire.png',
    accent: 'text-sky-400',
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
    border: 'border-sky-500/40',
    ring: 'ring-sky-500/40',
  },
  'Scum and Villainy': {
    short: 'Scum',
    subFactions: ['Scum and Villainy'],
    icon: 'factions/scum-and-villainy.png',
    accent: 'text-amber-400',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    border: 'border-amber-500/40',
    ring: 'ring-amber-500/40',
  },
};

export const GAME_MODE_META: Record<
  GameMode,
  {
    label: string;
    defaultPoints: number;
    maxEpicPoints: number;
    allowHuge: boolean;
    maxSmallSame?: number;
    maxLargeSame?: number;
  }
> = {
  standard: {
    label: 'Standard (100)',
    defaultPoints: 100,
    maxEpicPoints: 0,
    allowHuge: false,
  },
  epic: {
    label: 'Epic (300)',
    defaultPoints: 300,
    maxEpicPoints: 5,
    allowHuge: true,
    maxSmallSame: 12,
    maxLargeSame: 6,
  },
  'team-epic': {
    label: 'Team Epic (200)',
    defaultPoints: 200,
    maxEpicPoints: 3,
    allowHuge: true,
    maxSmallSame: 8,
    maxLargeSame: 4,
  },
  custom: {
    label: 'Custom',
    defaultPoints: 100,
    maxEpicPoints: 99,
    allowHuge: true,
  },
};

export const OBSTACLES: ObstacleDef[] = [
  ...[0, 1, 2, 3, 4, 5].map((i) => ({
    id: `coreasteroid${i}`,
    name: `Core Asteroid ${i + 1}`,
    kind: 'asteroid' as const,
    source: 'Core Set',
    image: `obstacles/coreasteroid${i}.png`,
  })),
  ...[0, 1, 2, 3, 4, 5].map((i) => ({
    id: `core2asteroid${i}`,
    name: `TFA Asteroid ${i + 1}`,
    kind: 'asteroid' as const,
    source: 'TFA Core Set',
    image: `obstacles/core2asteroid${i}.png`,
  })),
  ...[0, 1, 2].map((i) => ({
    id: `vt49decimatordebris${i}`,
    name: `Decimator Debris ${i + 1}`,
    kind: 'debris' as const,
    source: 'VT-49 Decimator',
    image: `obstacles/vt49decimatordebris${i}.png`,
  })),
  ...[0, 1, 2].map((i) => ({
    id: `yt2400debris${i}`,
    name: `YT-2400 Debris ${i + 1}`,
    kind: 'debris' as const,
    source: 'YT-2400 Freighter',
    image: `obstacles/yt2400debris${i}.png`,
  })),
];

export const SHIPS_BY_ID = new Map<number, Ship>(SHIPS.map((s) => [s.id, s]));
export const SHIPS_BY_NAME = new Map<string, Ship>(SHIPS.map((s) => [s.name, s]));
export const SHIPS_BY_XWS = new Map<string, Ship>(SHIPS.map((s) => [s.xws, s]));

export const PILOTS_BY_ID = new Map<number, Pilot>(PILOTS.map((p) => [p.id, p]));
export const UPGRADES_BY_ID = new Map<number, Upgrade>(UPGRADES.map((u) => [u.id, u]));
export const CONDITIONS_BY_NAME = new Map<string, Condition>(CONDITIONS.map((c) => [c.name, c]));
export const OBSTACLES_BY_ID = new Map<string, ObstacleDef>(OBSTACLES.map((o) => [o.id, o]));

const shipsWithTitles = new Set<string>();
for (const u of UPGRADES) {
  if (u.slot === 'Title' && u.ship) {
    for (const s of u.ship) {
      shipsWithTitles.add(s);
    }
  }
}

export function shipHasTitles(shipName: string): boolean {
  return shipsWithTitles.has(shipName);
}

// Reverse index: card type -> card id -> list of source pack names
const pilotSources = new Map<number, string[]>();
const upgradeSources = new Map<number, string[]>();
const shipSources = new Map<number, string[]>();

for (const src of SOURCES) {
  if (src.contents.pilots) {
    for (const idStr of Object.keys(src.contents.pilots)) {
      const id = Number(idStr);
      const list = pilotSources.get(id) ?? [];
      list.push(src.name);
      pilotSources.set(id, list);
    }
  }
  if (src.contents.upgrades) {
    for (const idStr of Object.keys(src.contents.upgrades)) {
      const id = Number(idStr);
      const list = upgradeSources.get(id) ?? [];
      list.push(src.name);
      upgradeSources.set(id, list);
    }
  }
  if (src.contents.ships) {
    for (const idStr of Object.keys(src.contents.ships)) {
      const id = Number(idStr);
      const list = shipSources.get(id) ?? [];
      list.push(src.name);
      shipSources.set(id, list);
    }
  }
}

export function getPilotSources(pilotId: number): string[] {
  return pilotSources.get(pilotId) ?? [];
}

export function getUpgradeSources(upgradeId: number): string[] {
  return upgradeSources.get(upgradeId) ?? [];
}

export function getShipSources(shipId: number): string[] {
  return shipSources.get(shipId) ?? [];
}

export function toPrimaryFaction(faction: SubFaction): PrimaryFaction {
  if (faction === 'Rebel Alliance' || faction === 'Resistance') return 'Rebel Alliance';
  if (faction === 'Galactic Empire' || faction === 'First Order') return 'Galactic Empire';
  return 'Scum and Villainy';
}

export function getShipsForFaction(faction: PrimaryFaction, allowHuge = true): Ship[] {
  const subs = new Set(FACTION_META[faction].subFactions);
  return SHIPS.filter(
    (s) => (allowHuge || s.size !== 'huge') && s.faction.some((f) => subs.has(f)),
  ).sort((a, b) => a.name.localeCompare(b.name));
}

export function getPilotsForShip(shipName: string, faction: PrimaryFaction): Pilot[] {
  const subs = new Set(FACTION_META[faction].subFactions);
  return PILOTS.filter((p) => p.ship === shipName && subs.has(p.faction)).sort((a, b) => {
    const sa = typeof a.skill === 'number' ? a.skill : -1;
    const sb = typeof b.skill === 'number' ? b.skill : -1;
    if (sb !== sa) return sb - sa;
    return a.name.localeCompare(b.name);
  });
}

export function imageUrl(relPath?: string): string | undefined {
  if (!relPath) return undefined;
  const segments = relPath.split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..' || s.includes('\\'))) {
    return undefined;
  }
  return `/images/${segments.map((seg) => encodeURIComponent(seg)).join('/')}`;
}
