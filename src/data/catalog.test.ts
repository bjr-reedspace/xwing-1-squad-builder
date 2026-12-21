import { describe, expect, it } from 'vitest';
import {
  CONDITIONS,
  DAMAGE_DECKS,
  OBSTACLES,
  PILOTS,
  PILOTS_BY_ID,
  REFERENCE_CARDS,
  SHIPS,
  SHIPS_BY_ID,
  SHIPS_BY_NAME,
  SOURCES,
  UPGRADES,
  UPGRADES_BY_ID,
  getPilotsForShip,
  getShipsForFaction,
  imageUrl,
} from './catalog';

describe('X-Wing First Edition catalog integrity', () => {
  it('contains expected Waves 0-14 dataset counts', () => {
    expect(SHIPS).toHaveLength(56);
    expect(PILOTS).toHaveLength(297);
    expect(UPGRADES).toHaveLength(367);
    expect(CONDITIONS).toHaveLength(10);
    expect(REFERENCE_CARDS).toHaveLength(33);
    expect(SOURCES).toHaveLength(63);
    expect(OBSTACLES).toHaveLength(18);
    expect(Object.keys(DAMAGE_DECKS)).toEqual(['core', 'core-tfa', 'rebel-transport']);
  });

  it('links every pilot to an existing ship', () => {
    for (const pilot of PILOTS) {
      expect(SHIPS_BY_NAME.has(pilot.ship), `Missing ship "${pilot.ship}" for ${pilot.name}`).toBe(true);
    }
  });

  it('links every dualCard symmetrically to a valid upgrade', () => {
    const duals = UPGRADES.filter((u) => u.dualCard !== undefined);
    expect(duals.length).toBeGreaterThan(0);
    for (const u of duals) {
      const other = UPGRADES_BY_ID.get(u.dualCard!);
      expect(other, `Missing dualCard #${u.dualCard} for ${u.name}`).toBeDefined();
      expect(other!.dualCard).toBe(u.id);
    }
  });

  it('resolves all source pack ship, pilot, and upgrade IDs', () => {
    for (const src of SOURCES) {
      for (const idStr of Object.keys(src.contents.ships ?? {})) {
        expect(SHIPS_BY_ID.has(Number(idStr)), `Source "${src.name}" unknown ship #${idStr}`).toBe(true);
      }
      for (const idStr of Object.keys(src.contents.pilots ?? {})) {
        expect(PILOTS_BY_ID.has(Number(idStr)), `Source "${src.name}" unknown pilot #${idStr}`).toBe(true);
      }
      for (const idStr of Object.keys(src.contents.upgrades ?? {})) {
        expect(UPGRADES_BY_ID.has(Number(idStr)), `Source "${src.name}" unknown upgrade #${idStr}`).toBe(true);
      }
    }
  });

  it('rolls Resistance into Rebel Alliance and First Order into Galactic Empire', () => {
    const rebelPilots = getPilotsForShip('T-70 X-wing', 'Rebel Alliance');
    expect(rebelPilots.some((p) => p.faction === 'Resistance')).toBe(true);

    const impPilots = getPilotsForShip('TIE/fo Fighter', 'Galactic Empire');
    expect(impPilots.some((p) => p.faction === 'First Order')).toBe(true);

    const standardRebels = getShipsForFaction('Rebel Alliance', false);
    const epicRebels = getShipsForFaction('Rebel Alliance', true);
    expect(epicRebels.length).toBeGreaterThan(standardRebels.length);
    expect(standardRebels.every((s) => s.size !== 'huge')).toBe(true);
  });

  it('URL-encodes spaces and special characters in image paths', () => {
    expect(imageUrl('pilots/Rebel Alliance/T-70 X-wing/poe-dameron.png')).toBe(
      '/images/pilots/Rebel%20Alliance/T-70%20X-wing/poe-dameron.png',
    );
    expect(imageUrl(undefined)).toBeUndefined();
  });
});
