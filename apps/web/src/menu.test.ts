import { describe, expect, it } from 'vitest';
import { cleanTypedName, defaultServerBase, parseRooms, roomsUrl, roomUrl } from './menu';

describe('menu helpers', () => {
  it('finds the party server on the machine that served the page', () => {
    expect(defaultServerBase({ protocol: 'http:', hostname: '192.168.1.20' })).toBe('ws://192.168.1.20:8789/party');
    expect(defaultServerBase({ protocol: 'https:', hostname: 'play.example.com' })).toBe('wss://play.example.com:8789/party');
  });
  it('builds a room address', () => {
    expect(roomUrl('ws://h:8789/party', 'K7P2M')).toBe('ws://h:8789/party/K7P2M');
    expect(roomUrl('ws://h:8789/party/', 'K7P2M')).toBe('ws://h:8789/party/K7P2M');
  });
  it('trims and cuts names', () => {
    expect(cleanTypedName('  An  ')).toBe('An');
    expect(cleanTypedName('x'.repeat(40))).toHaveLength(16);
  });
  it('finds the public room list next to the socket', () => {
    expect(roomsUrl('ws://h:8789/party')).toBe('http://h:8789/rooms');
    expect(roomsUrl('wss://play.example.com:8789/party/')).toBe('https://play.example.com:8789/rooms');
  });
  it('keeps only well formed rooms from the server', () => {
    expect(parseRooms('no')).toBeNull();
    const ok = { code: 'K7P2M', game: 'stars', players: 2, max: 8, inRound: false, host: 'An' };
    expect(parseRooms([ok, { ...ok, game: 'chess' }, { code: 1 }, null])).toEqual([ok]);
  });
});
