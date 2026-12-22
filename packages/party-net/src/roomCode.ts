/** Room codes: a few letters and digits a person can read out loud (no 0/O, 1/I/L). Pure: the caller supplies randomness. */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 5;

/** A fresh code. `rand` returns floats in [0, 1). */
export function generateRoomCode(rand: () => number): string {
  let s = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) s += ROOM_CODE_ALPHABET[Math.min(ROOM_CODE_ALPHABET.length - 1, Math.floor(rand() * ROOM_CODE_ALPHABET.length))];
  return s;
}

/**
 * What a person typed (any case, spaces and dashes allowed) to the canonical code, or null when it cannot be a code.
 * Accepts 3 to 8 characters of A-Z and 0-9 so codes a server made with another length still work.
 */
export function normalizeRoomCode(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z0-9]{3,8}$/.test(s) ? s : null;
}
