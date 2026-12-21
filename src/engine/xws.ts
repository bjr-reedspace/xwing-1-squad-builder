import {
  PILOTS,
  PILOTS_BY_ID,
  SHIPS_BY_NAME,
  SHIPS_BY_XWS,
  UPGRADES,
  UPGRADES_BY_ID,
  toPrimaryFaction,
} from '../data/catalog';
import {
  computeEffectiveSlots,
  computeShipPoints,
  computeSquadPoints,
  getEquippedUpgrades,
} from './rules';
import {
  MAX_HASH_CHARS,
  MAX_NOTES_LEN,
  MAX_SHIPS_PER_SQUAD,
  MAX_SLOT_INDEX,
  MAX_SQUAD_NAME_LEN,
  VALID_MODES,
  clampPoints,
  newSquadId,
  sanitizeObstacles,
  sanitizeString,
} from './sanitize';
import type { GameMode, PrimaryFaction, Squad, SquadShip, UpgradeSlot, XWSSquad } from '../types/xwing';

const TO_XWS_FACTION = new Map<PrimaryFaction, XWSSquad['faction']>([
  ['Rebel Alliance', 'rebel'],
  ['Galactic Empire', 'imperial'],
  ['Scum and Villainy', 'scum'],
]);

const FROM_XWS_FACTION = new Map<string, PrimaryFaction>([
  ['rebel', 'Rebel Alliance'],
  ['rebels', 'Rebel Alliance'],
  ['imperial', 'Galactic Empire'],
  ['empire', 'Galactic Empire'],
  ['scum', 'Scum and Villainy'],
]);

const TO_XWS_SLOT = new Map<UpgradeSlot, string>([
  ['Astromech', 'amd'],
  ['Bomb', 'bomb'],
  ['Cannon', 'cannon'],
  ['Cargo', 'cargo'],
  ['Crew', 'crew'],
  ['Elite', 'ept'],
  ['Hardpoint', 'hardpoint'],
  ['Illicit', 'illicit'],
  ['Missile', 'missile'],
  ['Modification', 'mod'],
  ['Salvaged Astromech', 'samd'],
  ['System', 'system'],
  ['Team', 'team'],
  ['Tech', 'tech'],
  ['Title', 'title'],
  ['Torpedo', 'torpedo'],
  ['Turret', 'turret'],
]);

const FROM_XWS_SLOT = new Map<string, UpgradeSlot>([
  ['amd', 'Astromech'],
  ['astromech', 'Astromech'],
  ['astromechdroid', 'Astromech'],
  ['bomb', 'Bomb'],
  ['cannon', 'Cannon'],
  ['cargo', 'Cargo'],
  ['crew', 'Crew'],
  ['ept', 'Elite'],
  ['elite', 'Elite'],
  ['elitepilottalent', 'Elite'],
  ['hardpoint', 'Hardpoint'],
  ['illicit', 'Illicit'],
  ['missile', 'Missile'],
  ['mod', 'Modification'],
  ['modification', 'Modification'],
  ['samd', 'Salvaged Astromech'],
  ['salvagedastromech', 'Salvaged Astromech'],
  ['system', 'System'],
  ['team', 'Team'],
  ['tech', 'Tech'],
  ['title', 'Title'],
  ['torpedo', 'Torpedo'],
  ['turret', 'Turret'],
]);

const MAX_UPGRADES_PER_SLOT = 10;

export function toXWS(squad: Squad): XWSSquad {
  const pilots: XWSSquad['pilots'] = [];

  for (const ss of squad.ships) {
    if (ss.pilotId === null) continue;
    const pilot = PILOTS_BY_ID.get(ss.pilotId);
    const ship = SHIPS_BY_NAME.get(ss.shipName);
    if (!pilot || !ship) continue;

    const upgradesBySlot: Record<string, string[]> = {};
    for (const uid of Object.values(ss.upgrades)) {
      const u = UPGRADES_BY_ID.get(uid);
      if (!u) continue;
      const xwsSlot = TO_XWS_SLOT.get(u.slot);
      if (!xwsSlot) continue;
      if (!Object.hasOwn(upgradesBySlot, xwsSlot)) upgradesBySlot[xwsSlot] = [];
      upgradesBySlot[xwsSlot].push(u.xws);
    }

    pilots.push({
      name: pilot.xws,
      ship: ship.xws,
      points: computeShipPoints(ss),
      ...(Object.keys(upgradesBySlot).length > 0 ? { upgrades: upgradesBySlot } : {}),
    });
  }

  return {
    name: sanitizeString(squad.name, MAX_SQUAD_NAME_LEN, 'Unnamed Squadron'),
    ...(squad.notes ? { description: sanitizeString(squad.notes, MAX_NOTES_LEN) } : {}),
    faction: TO_XWS_FACTION.get(squad.faction) ?? 'rebel',
    points: computeSquadPoints(squad),
    version: '1.0.0',
    pilots,
    ...(squad.obstacles.length > 0 ? { obstacles: sanitizeObstacles(squad.obstacles) } : {}),
    vendor: {
      xwingBuilder: {
        builder: 'X-Wing Squad Builder',
      },
    },
  };
}

export function fromXWS(raw: unknown): { squad?: Squad; error?: string; warnings: string[] } {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'XWS payload must be a JSON object.', warnings };
  }
  const obj = raw as Record<string, unknown>;
  const factionKey = typeof obj.faction === 'string' ? obj.faction.toLowerCase() : '';
  const faction = FROM_XWS_FACTION.get(factionKey);
  if (!faction) {
    return { error: 'Unknown or missing XWS faction.', warnings };
  }
  if (!Array.isArray(obj.pilots)) {
    return { error: 'XWS payload is missing a pilots array.', warnings };
  }
  if (obj.pilots.length > MAX_SHIPS_PER_SQUAD) {
    return {
      error: `XWS payload exceeds maximum of ${MAX_SHIPS_PER_SQUAD} ships.`,
      warnings,
    };
  }

  const squadShips: SquadShip[] = [];

  for (const rawPilot of obj.pilots) {
    if (!rawPilot || typeof rawPilot !== 'object' || Array.isArray(rawPilot)) {
      warnings.push('Malformed pilot entry skipped.');
      continue;
    }
    const xp = rawPilot as Record<string, unknown>;
    if (typeof xp.ship !== 'string' || typeof xp.name !== 'string') {
      warnings.push('Pilot entry missing valid ship or pilot name skipped.');
      continue;
    }

    const ship = SHIPS_BY_XWS.get(xp.ship);
    if (!ship) {
      warnings.push(`Unknown ship "${xp.ship.slice(0, 40)}" skipped.`);
      continue;
    }
    const pilot = PILOTS.find(
      (p) =>
        p.xws === xp.name &&
        p.ship === ship.name &&
        toPrimaryFaction(p.faction) === faction,
    );
    if (!pilot) {
      warnings.push(`Unknown pilot "${xp.name.slice(0, 40)}" for ${ship.name} skipped.`);
      continue;
    }

    const ss: SquadShip = {
      uid: `xws-${squadShips.length}-${newSquadId('s')}`,
      shipName: ship.name,
      pilotId: pilot.id,
      upgrades: {},
    };

    if (xp.upgrades && typeof xp.upgrades === 'object' && !Array.isArray(xp.upgrades)) {
      const entries = Object.entries(xp.upgrades as Record<string, unknown>).sort(([a], [b]) => {
        if (a === 'title') return -1;
        if (b === 'title') return 1;
        return 0;
      });

      for (const [xwsSlot, names] of entries) {
        const slot = FROM_XWS_SLOT.get(xwsSlot.toLowerCase());
        if (!slot || !Array.isArray(names)) {
          warnings.push(`Unknown upgrade slot "${xwsSlot.slice(0, 32)}" ignored.`);
          continue;
        }
        const boundedNames = names.slice(0, MAX_UPGRADES_PER_SLOT);
        for (const xwsName of boundedNames) {
          if (typeof xwsName !== 'string') continue;
          const upgrade = UPGRADES.find((u) => u.xws === xwsName && u.slot === slot);
          if (!upgrade) {
            warnings.push(`Unknown upgrade "${xwsName.slice(0, 40)}" (${slot}) ignored.`);
            continue;
          }
          const slots = computeEffectiveSlots(ship, pilot, getEquippedUpgrades(ss));
          const freeIndex = slots.findIndex((s, i) => s === slot && ss.upgrades[i] === undefined);
          if (freeIndex === -1 || freeIndex >= MAX_SLOT_INDEX) {
            warnings.push(`No free ${slot} slot on ${pilot.name} for "${upgrade.name}".`);
            continue;
          }
          ss.upgrades[freeIndex] = upgrade.id;
        }
      }
    }

    squadShips.push(ss);
  }

  const totalPoints = squadShips.reduce((acc, s) => acc + computeShipPoints(s), 0);
  const hasHuge = squadShips.some((s) => SHIPS_BY_NAME.get(s.shipName)?.size === 'huge');
  const mode: GameMode = hasHuge || totalPoints > 100 ? 'epic' : 'standard';

  const cleanName =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, MAX_SQUAD_NAME_LEN)
      : 'Imported Squadron';

  return {
    squad: {
      id: newSquadId('imported'),
      name: cleanName,
      faction,
      mode,
      maxPoints: mode === 'epic' ? 300 : 100,
      ships: squadShips,
      obstacles: sanitizeObstacles(obj.obstacles),
      notes: sanitizeString(obj.description, MAX_NOTES_LEN, ''),
      updatedAt: new Date().toISOString(),
    },
    warnings,
  };
}

export function encodeSquadToHash(squad: Squad): string {
  const compact = {
    n: sanitizeString(squad.name, MAX_SQUAD_NAME_LEN, 'Unnamed Squadron'),
    f: TO_XWS_FACTION.get(squad.faction) ?? 'rebel',
    m: VALID_MODES.has(squad.mode) ? squad.mode : 'standard',
    p: clampPoints(squad.maxPoints, 100),
    s: squad.ships.slice(0, MAX_SHIPS_PER_SQUAD).map((ss) => [
      ss.shipName,
      ss.pilotId,
      Object.entries(ss.upgrades).map(([idx, uid]) => [Number(idx), uid]),
    ]),
    o: sanitizeObstacles(squad.obstacles),
    t: sanitizeString(squad.notes, MAX_NOTES_LEN, ''),
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `#squad=${encodeURIComponent(btoa(bin))}`;
}

export function decodeSquadFromHash(hash: string): Squad | null {
  if (typeof hash !== 'string' || hash.length > MAX_HASH_CHARS) return null;
  const match = hash.match(/squad=([^&]+)/);
  if (!match || match[1].length > MAX_HASH_CHARS) return null;

  try {
    const bin = atob(decodeURIComponent(match[1]));
    if (bin.length > MAX_HASH_CHARS) return null;
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const parsedRaw: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
      return null;
    }
    const parsed = parsedRaw as Record<string, unknown>;
    const factionKey = typeof parsed.f === 'string' ? parsed.f.toLowerCase() : '';
    const faction = FROM_XWS_FACTION.get(factionKey);
    if (!faction) return null;

    const mode: GameMode =
      typeof parsed.m === 'string' && VALID_MODES.has(parsed.m)
        ? (parsed.m as GameMode)
        : 'standard';

    const ships: SquadShip[] = [];
    if (Array.isArray(parsed.s)) {
      for (let idx = 0; idx < Math.min(parsed.s.length, MAX_SHIPS_PER_SQUAD); idx += 1) {
        const entry = parsed.s[idx];
        if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;
        const shipName = entry[0];
        if (!SHIPS_BY_NAME.has(shipName)) continue;

        const rawPilotId = entry[1];
        const pilotId =
          typeof rawPilotId === 'number' &&
          Number.isInteger(rawPilotId) &&
          PILOTS_BY_ID.has(rawPilotId)
            ? rawPilotId
            : null;

        const upgrades: Record<number, number> = {};
        if (Array.isArray(entry[2])) {
          for (const pair of entry[2].slice(0, MAX_SLOT_INDEX)) {
            if (!Array.isArray(pair)) continue;
            const [slotIdx, uid] = pair;
            if (
              typeof slotIdx === 'number' &&
              Number.isInteger(slotIdx) &&
              slotIdx >= 0 &&
              slotIdx < MAX_SLOT_INDEX &&
              typeof uid === 'number' &&
              Number.isInteger(uid) &&
              UPGRADES_BY_ID.has(uid)
            ) {
              upgrades[slotIdx] = uid;
            }
          }
        }

        ships.push({
          uid: `url-${idx}-${newSquadId('s')}`,
          shipName,
          pilotId,
          upgrades,
        });
      }
    }

    const name =
      typeof parsed.n === 'string' && parsed.n.trim().length > 0
        ? parsed.n.trim().slice(0, MAX_SQUAD_NAME_LEN)
        : 'Shared Squadron';

    return {
      id: newSquadId('shared'),
      name,
      faction,
      mode,
      maxPoints: clampPoints(parsed.p, mode === 'epic' ? 300 : mode === 'team-epic' ? 200 : 100),
      ships,
      obstacles: sanitizeObstacles(parsed.o),
      notes: sanitizeString(parsed.t, MAX_NOTES_LEN, ''),
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function formatSquadAsText(squad: Squad): string {
  const total = computeSquadPoints(squad);
  const lines: string[] = [
    `${squad.name} (${total}/${squad.maxPoints}) — ${squad.faction}`,
    '='.repeat(56),
  ];

  for (const ss of squad.ships) {
    const pilot = ss.pilotId !== null ? PILOTS_BY_ID.get(ss.pilotId) : undefined;
    const shipPts = computeShipPoints(ss);
    if (!pilot) {
      lines.push(`• ${ss.shipName} (No pilot selected)`);
      continue;
    }
    const upgList = Object.values(ss.upgrades)
      .map((id) => UPGRADES_BY_ID.get(id))
      .filter((u): u is NonNullable<typeof u> => Boolean(u));
    const upgSummary =
      upgList.length > 0
        ? ` + ${upgList.map((u) => `${u.name} (${u.points})`).join(' + ')}`
        : '';
    lines.push(`• ${pilot.name} (${ss.shipName}, ${pilot.points})${upgSummary} = [${shipPts}]`);
  }

  const validObs = sanitizeObstacles(squad.obstacles);
  if (validObs.length > 0) {
    lines.push('');
    lines.push(`Obstacles: ${validObs.join(', ')}`);
  }
  const cleanNotes = sanitizeString(squad.notes, MAX_NOTES_LEN).trim();
  if (cleanNotes) {
    lines.push('');
    lines.push(`Notes: ${cleanNotes}`);
  }
  return lines.join('\n');
}
