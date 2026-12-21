import {
  OBSTACLES_BY_ID,
  PILOTS_BY_ID,
  PRIMARY_FACTIONS,
  SHIPS_BY_NAME,
  SOURCES,
  UPGRADES_BY_ID,
} from '../data/catalog';
import type {
  CollectionCounts,
  GameMode,
  PrimaryFaction,
  Squad,
  SquadShip,
} from '../types/xwing';

export const MAX_SQUAD_NAME_LEN = 100;
export const MAX_NOTES_LEN = 2000;
export const MAX_SHIPS_PER_SQUAD = 30;
export const MAX_SLOT_INDEX = 32;
export const MAX_XWS_BYTES = 64_000;
export const MAX_HASH_CHARS = 16_000;
export const MIN_POINTS = 10;
export const MAX_POINTS = 1000;
export const MAX_SAVED_SQUADS = 200;
export const MAX_COLLECTION_QTY = 99;

export const VALID_FACTIONS = new Set<string>(PRIMARY_FACTIONS);
export const VALID_MODES = new Set<string>(['standard', 'epic', 'team-epic', 'custom']);
const VALID_SOURCE_IDS = new Set<number>(SOURCES.map((s) => s.id));
const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function newSquadId(prefix = 'sq'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function clampPoints(value: unknown, fallback = 100): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(MAX_POINTS, Math.max(MIN_POINTS, Math.round(value)));
}

export function sanitizeString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.slice(0, maxLen);
}

export function sanitizeObstacles(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && OBSTACLES_BY_ID.has(item) && !seen.has(item)) {
      seen.add(item);
      result.push(item);
      if (result.length >= 3) break;
    }
  }
  return result;
}

export function sanitizeSquadShip(raw: unknown, idx: number): SquadShip | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.shipName !== 'string' || !SHIPS_BY_NAME.has(obj.shipName)) {
    return null;
  }

  let pilotId: number | null = null;
  if (obj.pilotId !== null && obj.pilotId !== undefined) {
    if (typeof obj.pilotId === 'number' && Number.isInteger(obj.pilotId) && PILOTS_BY_ID.has(obj.pilotId)) {
      pilotId = obj.pilotId;
    }
  }

  const upgrades: Record<number, number> = {};
  if (obj.upgrades && typeof obj.upgrades === 'object' && !Array.isArray(obj.upgrades)) {
    for (const [k, v] of Object.entries(obj.upgrades as Record<string, unknown>)) {
      if (!/^\d+$/.test(k)) continue;
      const slotIdx = Number(k);
      if (!Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx >= MAX_SLOT_INDEX) continue;
      if (typeof v === 'number' && Number.isInteger(v) && UPGRADES_BY_ID.has(v)) {
        upgrades[slotIdx] = v;
      }
    }
  }

  const uid =
    typeof obj.uid === 'string' && obj.uid.trim().length > 0
      ? obj.uid.slice(0, 64)
      : `ship-${idx}-${newSquadId('s')}`;

  return {
    uid,
    shipName: obj.shipName,
    pilotId,
    upgrades,
  };
}

export function sanitizeSquad(raw: unknown): Squad | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.faction !== 'string' || !VALID_FACTIONS.has(obj.faction)) {
    return null;
  }
  const faction = obj.faction as PrimaryFaction;

  const mode: GameMode =
    typeof obj.mode === 'string' && VALID_MODES.has(obj.mode)
      ? (obj.mode as GameMode)
      : 'standard';

  const ships: SquadShip[] = [];
  if (Array.isArray(obj.ships)) {
    for (let i = 0; i < Math.min(obj.ships.length, MAX_SHIPS_PER_SQUAD); i += 1) {
      const clean = sanitizeSquadShip(obj.ships[i], i);
      if (clean) ships.push(clean);
    }
  }

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.slice(0, 64)
      : newSquadId();

  const name = sanitizeString(obj.name, MAX_SQUAD_NAME_LEN, 'Unnamed Squadron') || 'Unnamed Squadron';
  const notes = sanitizeString(obj.notes, MAX_NOTES_LEN, '');
  const updatedAt =
    typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt))
      ? obj.updatedAt
      : new Date().toISOString();

  return {
    id,
    name,
    faction,
    mode,
    maxPoints: clampPoints(obj.maxPoints, mode === 'epic' ? 300 : mode === 'team-epic' ? 200 : 100),
    ships,
    obstacles: sanitizeObstacles(obj.obstacles),
    notes,
    updatedAt,
  };
}

export function sanitizeCollection(raw: unknown): CollectionCounts {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: CollectionCounts = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d+$/.test(k)) continue;
    const id = Number(k);
    if (!VALID_SOURCE_IDS.has(id)) continue;
    if (typeof v === 'number' && Number.isInteger(v) && v > 0) {
      result[id] = Math.min(MAX_COLLECTION_QTY, v);
    }
  }
  return result;
}

export function sanitizeDownloadFilename(rawName: unknown, extension = '.xws.json'): string {
  const str = typeof rawName === 'string' ? rawName : '';
  let base = str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!base || WINDOWS_RESERVED_NAMES.test(base)) {
    base = 'squad';
  }
  return `${base}${extension}`;
}
