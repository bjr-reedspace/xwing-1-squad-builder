import { MAX_SAVED_SQUADS, sanitizeCollection, sanitizeSquad } from './sanitize';
import type { CollectionCounts, Squad } from '../types/xwing';

export const SQUADS_KEY = 'xwing-builder:squads:v1';
export const COLLECTION_KEY = 'xwing-builder:collection:v1';

export function loadSavedSquads(): Squad[] {
  try {
    const raw = localStorage.getItem(SQUADS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: Squad[] = [];
    for (const entry of parsed.slice(0, MAX_SAVED_SQUADS)) {
      const clean = sanitizeSquad(entry);
      if (clean) valid.push(clean);
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveSquadsToStorage(squads: Squad[]): boolean {
  try {
    localStorage.setItem(SQUADS_KEY, JSON.stringify(squads.slice(0, MAX_SAVED_SQUADS)));
    return true;
  } catch {
    return false;
  }
}

export function loadCollection(): CollectionCounts {
  try {
    const raw = localStorage.getItem(COLLECTION_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return sanitizeCollection(parsed);
  } catch {
    return {};
  }
}

export function saveCollectionToStorage(collection: CollectionCounts): boolean {
  try {
    localStorage.setItem(COLLECTION_KEY, JSON.stringify(sanitizeCollection(collection)));
    return true;
  } catch {
    return false;
  }
}

export function clearAllAppStorage(): void {
  try {
    localStorage.removeItem(SQUADS_KEY);
    localStorage.removeItem(COLLECTION_KEY);
  } catch {
    // Ignore restricted storage errors
  }
}
