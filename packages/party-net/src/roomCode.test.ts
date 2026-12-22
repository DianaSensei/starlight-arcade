import { describe, expect, it } from 'vitest';
import { generateRoomCode, normalizeRoomCode, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from './roomCode';
import { seededRandom } from './netsim';

describe('room codes', () => {
  it('makes readable codes of the right length', () => {
    const r = seededRandom(5);
    for (let i = 0; i < 200; i++) {
      const c = generateRoomCode(r);
      expect(c).toHaveLength(ROOM_CODE_LENGTH);
      for (const ch of c) expect(ROOM_CODE_ALPHABET).toContain(ch);
      expect(normalizeRoomCode(c)).toBe(c);
    }
    expect(generateRoomCode(() => 0.999999999)).toHaveLength(ROOM_CODE_LENGTH);
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });
  it('normalizes what people type and refuses the rest', () => {
    expect(normalizeRoomCode(' ab-c 23 ')).toBe('ABC23');
    expect(normalizeRoomCode('abc')).toBe('ABC');
    for (const bad of ['', 'ab', 'abcdefghi', 'ab/cd', 'ábcde', '../x', 'a b!']) expect(normalizeRoomCode(bad)).toBeNull();
  });
});
