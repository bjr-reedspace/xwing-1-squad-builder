import {
  GAME_MODE_META,
  PILOTS_BY_ID,
  SHIPS_BY_NAME,
  SOURCES,
  UPGRADES,
  UPGRADES_BY_ID,
  shipHasTitles,
  toPrimaryFaction,
} from '../data/catalog';
import { newSquadId } from './sanitize';
import type {
  CollectionCounts,
  EffectiveShipStats,
  ManeuverBearing,
  ManeuverDifficulty,
  ParsedManeuver,
  Pilot,
  Ship,
  Squad,
  SquadShip,
  Upgrade,
  UpgradeSlot,
  ValidationIssue,
} from '../types/xwing';

export function getEquippedUpgrades(squadShip: SquadShip): Upgrade[] {
  const list: Upgrade[] = [];
  for (const id of Object.values(squadShip.upgrades)) {
    const u = UPGRADES_BY_ID.get(id);
    if (u) list.push(u);
  }
  return list;
}

export function computeEffectiveSlots(
  ship: Ship | undefined,
  pilot: Pilot | undefined,
  equipped: Upgrade[],
): UpgradeSlot[] {
  if (!ship || !pilot) return [];
  const slots: UpgradeSlot[] = [...pilot.slots];

  // Grants from pilot itself
  if (pilot.grants) {
    for (const g of pilot.grants) {
      if (g.type === 'slot') {
        slots.push(g.name as UpgradeSlot);
      }
    }
  }

  // Implicit Title (if ship has any titles) and Modification
  if (shipHasTitles(ship.name)) {
    slots.push('Title');
  }
  slots.push('Modification');

  // Grants from equipped upgrades (slot additions)
  for (const u of equipped) {
    if (u.grants) {
      for (const g of u.grants) {
        if (g.type === 'slot') {
          slots.push(g.name as UpgradeSlot);
        }
      }
    }
  }

  // Well-known First Edition slot-modifying titles/upgrades
  const xwsSet = new Set(equipped.map((u) => u.xws));
  if (xwsSet.has('tiex7')) {
    // TIE/x7 removes Cannon and Missile slots
    for (const removed of ['Cannon', 'Missile'] as UpgradeSlot[]) {
      const idx = slots.indexOf(removed);
      if (idx !== -1) slots.splice(idx, 1);
    }
  }

  return slots;
}

export function computeEffectiveStats(
  ship: Ship,
  pilot: Pilot,
  equipped: Upgrade[],
): EffectiveShipStats {
  const baseAttack = pilot.ship_override?.attack ?? ship.attack ?? 0;
  const baseAgility = pilot.ship_override?.agility ?? ship.agility;
  const baseHull = pilot.ship_override?.hull ?? ship.hull;
  const baseShields = pilot.ship_override?.shields ?? ship.shields;
  const baseSkill = pilot.skill;

  let skill = baseSkill;
  let attack = baseAttack;
  let agility = baseAgility;
  let hull = baseHull;
  let shields = baseShields;
  const energy = ship.energy;

  const actions = [...ship.actions];
  const firingArcs = [...(ship.firing_arcs ?? ['Front'])];

  const allGrants = [
    ...(pilot.grants ?? []),
    ...equipped.flatMap((u) => u.grants ?? []),
  ];

  for (const g of allGrants) {
    if (g.type === 'stats' && typeof g.value === 'number') {
      switch (g.name) {
        case 'skill':
          if (typeof skill === 'number') skill = Math.max(0, skill + g.value);
          break;
        case 'attack':
          attack = Math.max(0, attack + g.value);
          break;
        case 'agility':
          agility = Math.max(0, agility + g.value);
          break;
        case 'hull':
          hull = Math.max(0, hull + g.value);
          break;
        case 'shields':
          shields = Math.max(0, shields + g.value);
          break;
      }
    } else if (g.type === 'action') {
      if (!actions.includes(g.name)) actions.push(g.name);
    } else if (g.type === 'firing_arc') {
      if (!firingArcs.includes(g.name)) firingArcs.push(g.name);
    }
  }

  return {
    skill,
    attack,
    agility,
    hull,
    shields,
    energy,
    actions,
    firingArcs,
    base: {
      skill: baseSkill,
      attack: baseAttack,
      agility: baseAgility,
      hull: baseHull,
      shields: baseShields,
    },
  };
}

export function computeEffectiveDial(
  ship: Ship,
  equipped: Upgrade[],
): ParsedManeuver[] {
  const rawDial = ship.dial ?? [];
  const xwsSet = new Set(equipped.map((u) => u.xws));

  const hasR2Astro = xwsSet.has('r2astromech');
  const hasUnhinged = xwsSet.has('unhingedastromech');
  const hasNienNunb = xwsSet.has('niennunb');
  const hasTwinIonMk2 = xwsSet.has('twinionenginemkii');

  return rawDial
    .filter((code) => code.length === 3)
    .map((code) => {
      const speed = Number(code[0]);
      const bearing = code[1] as ManeuverBearing;
      let difficulty = code[2] as ManeuverDifficulty;
      let modified = false;

      // R2 Astromech: 1- and 2-speed maneuvers become green
      if (hasR2Astro && (speed === 1 || speed === 2) && difficulty !== 'G') {
        difficulty = 'G';
        modified = true;
      }
      // Unhinged Astromech: 3-speed maneuvers become green
      if (hasUnhinged && speed === 3 && difficulty !== 'G') {
        difficulty = 'G';
        modified = true;
      }
      // Nien Nunb: all straight maneuvers become green
      if (hasNienNunb && bearing === 'F' && difficulty !== 'G') {
        difficulty = 'G';
        modified = true;
      }
      // Twin Ion Engine Mk. II: all bank maneuvers (B, N) become green
      if (hasTwinIonMk2 && (bearing === 'B' || bearing === 'N') && difficulty !== 'G') {
        difficulty = 'G';
        modified = true;
      }

      return { speed, bearing, difficulty, modified };
    });
}

export function computeShipPoints(squadShip: SquadShip): number {
  if (squadShip.pilotId === null) return 0;
  const pilot = PILOTS_BY_ID.get(squadShip.pilotId);
  if (!pilot || typeof pilot.points !== 'number') return 0;

  let total = pilot.points;
  for (const id of Object.values(squadShip.upgrades)) {
    const u = UPGRADES_BY_ID.get(id);
    if (u) total += u.points;
  }
  return Math.max(0, total);
}

export function computeSquadPoints(squad: Squad): number {
  return squad.ships.reduce((sum, s) => sum + computeShipPoints(s), 0);
}

export function computeEpicPoints(squad: Squad): number {
  return squad.ships.reduce((sum, s) => {
    const ship = SHIPS_BY_NAME.get(s.shipName);
    return sum + (ship?.epic_points ?? 0);
  }, 0);
}

export function getEligibleUpgrades(
  slot: UpgradeSlot,
  slotIndex: number,
  ship: Ship,
  pilot: Pilot,
  squadShip: SquadShip,
): Upgrade[] {
  const primaryFaction = toPrimaryFaction(pilot.faction);
  const currentId = squadShip.upgrades[slotIndex];

  // Limited upgrades already equipped in OTHER slots on this ship
  const otherLimitedIds = new Set<number>();
  for (const [idxStr, uid] of Object.entries(squadShip.upgrades)) {
    if (Number(idxStr) === slotIndex) continue;
    const u = UPGRADES_BY_ID.get(uid);
    if (u?.limited) otherLimitedIds.add(u.id);
  }

  return UPGRADES.filter((u) => {
    if (u.slot !== slot) return false;
    if (u.id === currentId) return true;
    if (u.faction && u.faction !== primaryFaction) return false;
    if (u.ship && !u.ship.includes(ship.name)) return false;
    if (u.size && !u.size.includes(ship.size)) return false;
    if (u.limited && otherLimitedIds.has(u.id)) return false;
    return true;
  }).sort((a, b) => {
    if (a.points !== b.points) return a.points - b.points;
    return a.name.localeCompare(b.name);
  });
}

function canonicalUniqueName(name: string): string {
  return name
    .replace(/\s*\([^)]*\)\s*/g, '')
    .replace(/["'“”]/g, '')
    .trim()
    .toLowerCase();
}

export function validateSquad(
  squad: Squad,
  collection?: CollectionCounts,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const modeMeta = GAME_MODE_META[squad.mode];
  const totalPoints = computeSquadPoints(squad);

  if (totalPoints > squad.maxPoints) {
    issues.push({
      severity: 'error',
      code: 'points-over-limit',
      message: `Squad exceeds point limit (${totalPoints} / ${squad.maxPoints} pts).`,
    });
  }

  const epicPoints = computeEpicPoints(squad);
  if (!modeMeta.allowHuge && squad.ships.some((s) => SHIPS_BY_NAME.get(s.shipName)?.size === 'huge')) {
    issues.push({
      severity: 'error',
      code: 'huge-not-allowed',
      message: `Huge ships are not legal in ${modeMeta.label} mode.`,
    });
  } else if (modeMeta.allowHuge && epicPoints > modeMeta.maxEpicPoints) {
    issues.push({
      severity: 'error',
      code: 'epic-points-over-limit',
      message: `Epic points exceeded (${epicPoints} / ${modeMeta.maxEpicPoints}).`,
    });
  }

  // Unique card tracking (cross-type by canonical name, e.g. Han Solo pilot + Han Solo crew)
  const uniqueCounts = new Map<string, { label: string; count: number }>();
  const squadLimitedCounts = new Map<number, { upgrade: Upgrade; count: number }>();
  const smallShipCounts = new Map<string, number>();
  const largeShipCounts = new Map<string, number>();

  for (const ss of squad.ships) {
    const ship = SHIPS_BY_NAME.get(ss.shipName);
    if (ship) {
      if (ship.size === 'small') {
        smallShipCounts.set(ship.name, (smallShipCounts.get(ship.name) ?? 0) + 1);
      } else if (ship.size === 'large') {
        largeShipCounts.set(ship.name, (largeShipCounts.get(ship.name) ?? 0) + 1);
      }
    }

    if (ss.pilotId !== null) {
      const pilot = PILOTS_BY_ID.get(ss.pilotId);
      if (pilot?.unique) {
        const key = canonicalUniqueName(pilot.name);
        const cur = uniqueCounts.get(key) ?? { label: pilot.name, count: 0 };
        cur.count += 1;
        uniqueCounts.set(key, cur);
      }
    }

    const limitedOnShip = new Map<number, number>();
    for (const uid of Object.values(ss.upgrades)) {
      const u = UPGRADES_BY_ID.get(uid);
      if (!u) continue;
      if (u.unique) {
        const key = canonicalUniqueName(u.name);
        const cur = uniqueCounts.get(key) ?? { label: u.name, count: 0 };
        cur.count += 1;
        uniqueCounts.set(key, cur);
      }
      if (u.limited) {
        limitedOnShip.set(u.id, (limitedOnShip.get(u.id) ?? 0) + 1);
      }
      if (u.squadLimited) {
        const cur = squadLimitedCounts.get(u.id) ?? { upgrade: u, count: 0 };
        cur.count += 1;
        squadLimitedCounts.set(u.id, cur);
      }
    }

    for (const [uid, cnt] of limitedOnShip.entries()) {
      if (cnt > 1) {
        const u = UPGRADES_BY_ID.get(uid);
        issues.push({
          severity: 'error',
          code: 'limited-duplicate',
          message: `"${u?.name}" is Limited (max 1 per ship).`,
        });
      }
    }
  }

  for (const { label, count } of uniqueCounts.values()) {
    if (count > 1) {
      issues.push({
        severity: 'error',
        code: 'unique-conflict',
        message: `Unique card "${label}" appears ${count} times in this squad.`,
      });
    }
  }

  for (const { upgrade, count } of squadLimitedCounts.values()) {
    if (upgrade.squadLimited && count > upgrade.squadLimited) {
      issues.push({
        severity: 'error',
        code: 'squad-limited',
        message: `"${upgrade.name}" is limited to ${upgrade.squadLimited} per squad (found ${count}).`,
      });
    }
  }

  if (modeMeta.maxSmallSame) {
    for (const [name, cnt] of smallShipCounts.entries()) {
      if (cnt > modeMeta.maxSmallSame) {
        issues.push({
          severity: 'error',
          code: 'epic-small-cap',
          message: `Too many ${name} ships (${cnt} / max ${modeMeta.maxSmallSame} in ${modeMeta.label}).`,
        });
      }
    }
  }

  if (modeMeta.maxLargeSame) {
    for (const [name, cnt] of largeShipCounts.entries()) {
      if (cnt > modeMeta.maxLargeSame) {
        issues.push({
          severity: 'error',
          code: 'epic-large-cap',
          message: `Too many ${name} ships (${cnt} / max ${modeMeta.maxLargeSame} in ${modeMeta.label}).`,
        });
      }
    }
  }

  if (squad.obstacles.length > 3) {
    issues.push({
      severity: 'error',
      code: 'too-many-obstacles',
      message: `Maximum 3 obstacles allowed (selected ${squad.obstacles.length}).`,
    });
  }

  // Optional Collection ownership check
  if (collection && Object.values(collection).some((n) => n > 0)) {
    const ownedShips = new Map<number, number>();
    const ownedPilots = new Map<number, number>();
    const ownedUpgrades = new Map<number, number>();

    for (const src of SOURCES) {
      const qty = collection[src.id] ?? 0;
      if (qty <= 0) continue;
      for (const [idStr, n] of Object.entries(src.contents.ships ?? {})) {
        const id = Number(idStr);
        ownedShips.set(id, (ownedShips.get(id) ?? 0) + n * qty);
      }
      for (const [idStr, n] of Object.entries(src.contents.pilots ?? {})) {
        const id = Number(idStr);
        ownedPilots.set(id, (ownedPilots.get(id) ?? 0) + n * qty);
      }
      for (const [idStr, n] of Object.entries(src.contents.upgrades ?? {})) {
        const id = Number(idStr);
        ownedUpgrades.set(id, (ownedUpgrades.get(id) ?? 0) + n * qty);
      }
    }

    const usedShips = new Map<number, number>();
    const usedPilots = new Map<number, number>();
    const usedUpgrades = new Map<number, number>();

    for (const ss of squad.ships) {
      const ship = SHIPS_BY_NAME.get(ss.shipName);
      if (ship) usedShips.set(ship.id, (usedShips.get(ship.id) ?? 0) + 1);
      if (ss.pilotId !== null) {
        usedPilots.set(ss.pilotId, (usedPilots.get(ss.pilotId) ?? 0) + 1);
      }
      for (const uid of Object.values(ss.upgrades)) {
        usedUpgrades.set(uid, (usedUpgrades.get(uid) ?? 0) + 1);
      }
    }

    for (const [id, used] of usedShips.entries()) {
      const have = ownedShips.get(id) ?? 0;
      if (used > have) {
        const ship = Array.from(SHIPS_BY_NAME.values()).find((s) => s.id === id);
        issues.push({
          severity: 'warning',
          code: 'collection-ship',
          message: `Collection: need ${used}× ${ship?.name ?? `Ship #${id}`} (own ${have}).`,
        });
      }
    }
    for (const [id, used] of usedPilots.entries()) {
      const have = ownedPilots.get(id) ?? 0;
      if (used > have) {
        const pilot = PILOTS_BY_ID.get(id);
        issues.push({
          severity: 'warning',
          code: 'collection-pilot',
          message: `Collection: need ${used}× ${pilot?.name ?? `Pilot #${id}`} (own ${have}).`,
        });
      }
    }
    for (const [id, used] of usedUpgrades.entries()) {
      const have = ownedUpgrades.get(id) ?? 0;
      if (used > have) {
        const u = UPGRADES_BY_ID.get(id);
        issues.push({
          severity: 'warning',
          code: 'collection-upgrade',
          message: `Collection: need ${used}× ${u?.name ?? `Upgrade #${id}`} (own ${have}).`,
        });
      }
    }
  }

  return issues;
}

export function createEmptySquad(faction: Squad['faction']): Squad {
  return {
    id: newSquadId('sq'),
    name: 'Unnamed Squadron',
    faction,
    mode: 'standard',
    maxPoints: 100,
    ships: [],
    obstacles: [],
    notes: '',
    updatedAt: new Date().toISOString(),
  };
}
