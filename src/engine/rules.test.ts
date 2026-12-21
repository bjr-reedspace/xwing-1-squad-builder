import { describe, expect, it } from 'vitest';
import { PILOTS, SHIPS_BY_NAME, SOURCES, UPGRADES } from '../data/catalog';
import {
  computeEffectiveDial,
  computeEffectiveSlots,
  computeEffectiveStats,
  computeShipPoints,
  computeSquadPoints,
  createEmptySquad,
  getEligibleUpgrades,
  validateSquad,
} from './rules';
import { decodeSquadFromHash, encodeSquadToHash, formatSquadAsText, fromXWS, toXWS } from './xws';

describe('X-Wing First Edition rules engine', () => {
  it('computes effective stats with grants (Veteran Instincts + Millennium Falcon)', () => {
    const ship = SHIPS_BY_NAME.get('YT-1300')!;
    const han = PILOTS.find((p) => p.xws === 'hansolo' && p.faction === 'Rebel Alliance')!;
    const vi = UPGRADES.find((u) => u.xws === 'veteraninstincts')!;
    const falcon = UPGRADES.find(
      (u) => u.xws === 'millenniumfalcon' && u.grants?.some((g) => g.name === 'Evade'),
    )!;

    const stats = computeEffectiveStats(ship, han, [vi, falcon]);
    expect(stats.skill).toBe(11);
    expect(stats.actions).toContain('Evade');
    expect(stats.base.skill).toBe(9);
  });

  it('applies pilot ship_override for Outer Rim Smuggler', () => {
    const ship = SHIPS_BY_NAME.get('YT-1300')!;
    const smuggler = PILOTS.find((p) => p.xws === 'outerrimsmuggler')!;
    const stats = computeEffectiveStats(ship, smuggler, []);
    expect(stats.attack).toBe(2);
    expect(stats.hull).toBe(6);
    expect(stats.shields).toBe(4);
  });

  it('grants dynamic upgrade slots and applies TIE/x7 slot removal', () => {
    const awing = SHIPS_BY_NAME.get('A-wing')!;
    const jake = PILOTS.find((p) => p.xws === 'jakefarrell')!;
    const testPilot = UPGRADES.find((u) => u.xws === 'awingtestpilot')!;

    const baseSlots = computeEffectiveSlots(awing, jake, []);
    const expandedSlots = computeEffectiveSlots(awing, jake, [testPilot]);
    expect(baseSlots.filter((s) => s === 'Elite')).toHaveLength(1);
    expect(expandedSlots.filter((s) => s === 'Elite')).toHaveLength(2);

    const defender = SHIPS_BY_NAME.get('TIE Defender')!;
    const vessery = PILOTS.find((p) => p.xws === 'colonelvessery')!;
    const tiex7 = UPGRADES.find((u) => u.xws === 'tiex7')!;
    const defenderSlots = computeEffectiveSlots(defender, vessery, [tiex7]);
    expect(defenderSlots).not.toContain('Cannon');
    expect(defenderSlots).not.toContain('Missile');
  });

  it('handles negative-point refits cleanly (Chardaan Refit -2)', () => {
    const jake = PILOTS.find((p) => p.xws === 'jakefarrell')!;
    const refit = UPGRADES.find((u) => u.xws === 'chardaanrefit')!;
    const pts = computeShipPoints({
      uid: '1',
      shipName: 'A-wing',
      pilotId: jake.id,
      upgrades: { 1: refit.id },
    });
    expect(pts).toBe((jake.points as number) - 2);
  });

  it('updates maneuver dials for R2, Unhinged, Nien Nunb, and Twin Ion Engine Mk. II', () => {
    const xwing = SHIPS_BY_NAME.get('X-wing')!;
    const r2 = UPGRADES.find((u) => u.xws === 'r2astromech')!;
    const r2Dial = computeEffectiveDial(xwing, [r2]);
    expect(r2Dial.find((m) => m.speed === 2 && m.bearing === 'T')).toMatchObject({
      difficulty: 'G',
      modified: true,
    });

    const ywing = SHIPS_BY_NAME.get('Y-wing')!;
    const unhinged = UPGRADES.find((u) => u.xws === 'unhingedastromech')!;
    const unhingedDial = computeEffectiveDial(ywing, [unhinged]);
    expect(unhingedDial.find((m) => m.speed === 3 && m.bearing === 'T')).toMatchObject({
      difficulty: 'G',
      modified: true,
    });

    const nien = UPGRADES.find((u) => u.xws === 'niennunb' && u.slot === 'Crew')!;
    const yt1300 = SHIPS_BY_NAME.get('YT-1300')!;
    const nienDial = computeEffectiveDial(yt1300, [nien]);
    expect(nienDial.find((m) => m.speed === 4 && m.bearing === 'F')).toMatchObject({
      difficulty: 'G',
      modified: true,
    });

    const tie = SHIPS_BY_NAME.get('TIE Fighter')!;
    const mk2 = UPGRADES.find((u) => u.xws === 'twinionenginemkii')!;
    const mk2Dial = computeEffectiveDial(tie, [mk2]);
    expect(mk2Dial.find((m) => m.speed === 3 && m.bearing === 'B')).toMatchObject({
      difficulty: 'G',
      modified: true,
    });
  });

  it('filters eligible upgrades by faction, ship, size, and limited', () => {
    const xwing = SHIPS_BY_NAME.get('X-wing')!;
    const wedge = PILOTS.find((p) => p.xws === 'wedgeantilles')!;
    const crewOptions = getEligibleUpgrades('Crew', 0, xwing, wedge, {
      uid: 's1',
      shipName: 'X-wing',
      pilotId: wedge.id,
      upgrades: {},
    });
    expect(crewOptions.some((u) => u.faction === 'Galactic Empire')).toBe(false);
    expect(crewOptions.some((u) => u.faction === 'Scum and Villainy')).toBe(false);
  });

  it('validates points, huge ships, unique conflicts, squadLimited, obstacles, and collection', () => {
    const squad = createEmptySquad('Rebel Alliance');
    const hanPilot = PILOTS.find((p) => p.xws === 'hansolo' && p.faction === 'Rebel Alliance')!;
    const hanCrew = UPGRADES.find((u) => u.xws === 'hansolo' && u.slot === 'Crew')!;
    const transport = PILOTS.find((p) => p.ship === 'GR-75 Medium Transport')!;

    squad.ships.push(
      { uid: 's1', shipName: 'YT-1300', pilotId: hanPilot.id, upgrades: { 1: hanCrew.id } },
      { uid: 's2', shipName: 'GR-75 Medium Transport', pilotId: transport.id, upgrades: {} },
    );
    squad.obstacles = ['coreasteroid0', 'coreasteroid1', 'coreasteroid2', 'coreasteroid3'];
    squad.maxPoints = 50;

    const coreSet = SOURCES.find((s) => s.name === 'Core Set')!;
    const issues = validateSquad(squad, { [coreSet.id]: 1 });
    const codes = new Set(issues.map((i) => i.code));
    expect(codes.has('points-over-limit')).toBe(true);
    expect(codes.has('huge-not-allowed')).toBe(true);
    expect(codes.has('unique-conflict')).toBe(true);
    expect(codes.has('too-many-obstacles')).toBe(true);
    expect(codes.has('collection-ship')).toBe(true);

    // Attanni Mindlink max 2 per squad
    const scumSquad = createEmptySquad('Scum and Villainy');
    const fenn = PILOTS.find((p) => p.xws === 'fennrau' && p.faction === 'Scum and Villainy')!;
    const attanni = UPGRADES.find((u) => u.xws === 'attannimindlink')!;
    scumSquad.ships.push(
      { uid: 'a1', shipName: fenn.ship, pilotId: fenn.id, upgrades: { 0: attanni.id } },
      { uid: 'a2', shipName: fenn.ship, pilotId: fenn.id, upgrades: { 0: attanni.id } },
      { uid: 'a3', shipName: fenn.ship, pilotId: fenn.id, upgrades: { 0: attanni.id } },
    );
    const scumIssues = validateSquad(scumSquad);
    expect(scumIssues.some((i) => i.code === 'squad-limited')).toBe(true);
  });

  it('round-trips squads cleanly through XWS, URL hash, and plain text', () => {
    const squad = createEmptySquad('Rebel Alliance');
    squad.name = 'Red Squadron ★';
    squad.notes = 'Focus fire on aces';
    const wedge = PILOTS.find((p) => p.xws === 'wedgeantilles')!;
    const ptl = UPGRADES.find((u) => u.xws === 'pushthelimit')!;
    const r2d2 = UPGRADES.find((u) => u.xws === 'r2d2' && u.slot === 'Astromech')!;
    squad.ships.push({
      uid: 's1',
      shipName: 'X-wing',
      pilotId: wedge.id,
      upgrades: { 0: ptl.id, 2: r2d2.id },
    });
    squad.obstacles = ['coreasteroid0', 'coreasteroid1', 'coreasteroid2'];

    const xws = toXWS(squad);
    expect(xws.faction).toBe('rebel');
    expect(xws.pilots).toHaveLength(1);
    expect(xws.points).toBe(computeSquadPoints(squad));

    const imported = fromXWS(xws);
    expect(imported.error).toBeUndefined();
    expect(imported.warnings).toHaveLength(0);
    expect(imported.squad?.ships).toHaveLength(1);
    expect(computeSquadPoints(imported.squad!)).toBe(computeSquadPoints(squad));

    // Error handling for bad XWS
    expect(fromXWS({ faction: 'unknown', pilots: [] }).error).toBeDefined();
    expect(fromXWS('not-an-object').error).toBeDefined();

    // URL hash round-trip with UTF-8
    const hash = encodeSquadToHash(squad);
    const decoded = decodeSquadFromHash(hash);
    expect(decoded?.name).toBe('Red Squadron ★');
    expect(decoded?.notes).toBe('Focus fire on aces');
    expect(decoded?.obstacles).toEqual(squad.obstacles);
    expect(computeSquadPoints(decoded!)).toBe(computeSquadPoints(squad));
    expect(decodeSquadFromHash('#squad=%%%invalid%%%')).toBeNull();

    // Plain text export
    const text = formatSquadAsText(squad);
    expect(text).toContain('Red Squadron ★');
    expect(text).toContain('Wedge Antilles');
    expect(text).toContain('Push the Limit');
    expect(text).toContain('Focus fire on aces');
  });
});
