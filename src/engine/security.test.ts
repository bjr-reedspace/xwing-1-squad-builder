import { describe, expect, it } from 'vitest';
import { imageUrl } from '../data/catalog';
import {
  MAX_HASH_CHARS,
  MAX_NOTES_LEN,
  MAX_POINTS,
  MAX_SHIPS_PER_SQUAD,
  MAX_SQUAD_NAME_LEN,
  MIN_POINTS,
  sanitizeCollection,
  sanitizeDownloadFilename,
  sanitizeSquad,
} from './sanitize';
import { decodeSquadFromHash, fromXWS } from './xws';

function toBase64Hash(obj: unknown): string {
  const json = JSON.stringify(obj);
  const b64 = Buffer.from(json, 'utf8').toString('base64');
  return `#squad=${encodeURIComponent(b64)}`;
}

describe('Security hardening: deserialization, sanitization, and path guards', () => {
  it('blocks prototype-chain lookups and non-string type confusion in fromXWS', () => {
    expect(fromXWS({ faction: 'constructor', pilots: [] }).error).toBeDefined();
    expect(fromXWS({ faction: 'toString', pilots: [] }).error).toBeDefined();
    expect(fromXWS({ faction: '__proto__', pilots: [] }).error).toBeDefined();
    expect(fromXWS({ faction: 12345, pilots: [] }).error).toBeDefined();
    expect(fromXWS({ faction: { bad: true }, pilots: [] }).error).toBeDefined();
    expect(fromXWS([]).error).toBeDefined();

    // Oversized pilots array rejected
    const tooMany = Array.from({ length: MAX_SHIPS_PER_SQUAD + 1 }, () => ({
      name: 'wedgeantilles',
      ship: 'xwing',
    }));
    expect(fromXWS({ faction: 'rebel', pilots: tooMany }).error).toContain('maximum');

    // Malformed pilot entries and prototype upgrade slots handled safely without throwing
    const res = fromXWS({
      faction: 'rebel',
      name: 999,
      description: { notAString: true },
      obstacles: ['coreasteroid0', 'invalid-obs', 42, 'coreasteroid0'],
      pilots: [
        null,
        'bad-entry',
        { ship: 123, name: null },
        {
          ship: 'xwing',
          name: 'wedgeantilles',
          upgrades: {
            constructor: ['pushthelimit'],
            toString: ['r2d2'],
            ept: [123, 'pushthelimit'],
          },
        },
      ],
    });
    expect(res.error).toBeUndefined();
    expect(res.squad?.name).toBe('Imported Squadron');
    expect(res.squad?.notes).toBe('');
    expect(res.squad?.obstacles).toEqual(['coreasteroid0']);
    expect(res.squad?.ships).toHaveLength(1);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('hardens decodeSquadFromHash against prototype keys, bad modes, bad IDs, and oversized hashes', () => {
    // Oversized hash rejected
    expect(decodeSquadFromHash(`#squad=${'A'.repeat(MAX_HASH_CHARS + 10)}`)).toBeNull();

    // Prototype-key faction rejected
    expect(decodeSquadFromHash(toBase64Hash({ f: 'constructor', s: [] }))).toBeNull();
    expect(decodeSquadFromHash(toBase64Hash({ f: 'toString', s: [] }))).toBeNull();

    // Crafted payload with invalid mode, unknown ship/pilot/upgrade/obstacles, and out-of-range points
    const decoded = decodeSquadFromHash(
      toBase64Hash({
        n: 'X'.repeat(300),
        f: 'rebel',
        m: 'evil-mode',
        p: 999999,
        t: 'N'.repeat(5000),
        o: ['coreasteroid0', '<script>alert(1)</script>'],
        s: [
          ['NonExistentShip', 0, []],
          [
            'X-wing',
            0,
            [
              [-1, 1],
              [999, 1],
              ['__proto__', 1],
              [0, 999999],
              [0, 1],
            ],
          ],
        ],
      }),
    );

    expect(decoded).not.toBeNull();
    expect(decoded!.mode).toBe('standard');
    expect(decoded!.maxPoints).toBe(MAX_POINTS);
    expect(decoded!.name.length).toBe(MAX_SQUAD_NAME_LEN);
    expect(decoded!.notes.length).toBe(MAX_NOTES_LEN);
    expect(decoded!.obstacles).toEqual(['coreasteroid0']);
    expect(decoded!.ships).toHaveLength(1);
    expect(decoded!.ships[0].upgrades).toEqual({ 0: 1 });
  });

  it('sanitizes untrusted localStorage squads and collection payloads safely', () => {
    expect(sanitizeSquad(null)).toBeNull();
    expect(sanitizeSquad([])).toBeNull();
    expect(sanitizeSquad({ faction: 'Invalid Faction', mode: 'standard', ships: [] })).toBeNull();

    const cleaned = sanitizeSquad({
      faction: 'Galactic Empire',
      mode: '__proto__',
      maxPoints: -50,
      ships: [{ shipName: 'FakeShip', pilotId: 0, upgrades: {} }, { shipName: 'TIE Fighter', pilotId: 99999, upgrades: { __proto__: 1, 0: 8 } }],
      obstacles: ['coreasteroid1', 'fake'],
      notes: 12345,
    });
    expect(cleaned).not.toBeNull();
    expect(cleaned!.mode).toBe('standard');
    expect(cleaned!.maxPoints).toBe(MIN_POINTS);
    expect(cleaned!.ships).toHaveLength(1);
    expect(cleaned!.ships[0].pilotId).toBeNull();
    expect(cleaned!.ships[0].upgrades).toEqual({ 0: 8 });
    expect(cleaned!.obstacles).toEqual(['coreasteroid1']);
    expect(cleaned!.notes).toBe('');

    expect(sanitizeCollection([1, 2, 3])).toEqual({});
    expect(
      sanitizeCollection({
        '0': 2,
        '-1': 5,
        '99999': 3,
        constructor: 1,
        '1': 500,
        '2': 1.5,
      }),
    ).toEqual({ 0: 2, 1: 99 });
  });

  it('sanitizes download filenames including punctuation-only, Windows reserved, and long names', () => {
    expect(sanitizeDownloadFilename('!!!???')).toBe('squad.xws.json');
    expect(sanitizeDownloadFilename('CON')).toBe('squad.xws.json');
    expect(sanitizeDownloadFilename('nul')).toBe('squad.xws.json');
    expect(sanitizeDownloadFilename('COM1')).toBe('squad.xws.json');
    expect(sanitizeDownloadFilename('  Red--Squadron!!  ')).toBe('red-squadron.xws.json');
    expect(sanitizeDownloadFilename('a'.repeat(120)).length).toBeLessThanOrEqual(64 + '.xws.json'.length);
  });

  it('rejects path traversal and backslash segments in imageUrl', () => {
    expect(imageUrl('../etc/passwd')).toBeUndefined();
    expect(imageUrl('pilots/../../secret.png')).toBeUndefined();
    expect(imageUrl('pilots/./test.png')).toBeUndefined();
    expect(imageUrl('pilots\\test.png')).toBeUndefined();
    expect(imageUrl('/leading/slash.png')).toBeUndefined();
    expect(imageUrl('pilots/Rebel Alliance/X-wing/wedge-antilles.png')).toBe(
      '/images/pilots/Rebel%20Alliance/X-wing/wedge-antilles.png',
    );
  });
});
