import { describe, expect, it } from 'vitest';
import { Harness } from './harness';
import { parseClientMessage } from './protocol';

const GOOD = { latencyMs: 20, jitterMs: 4 };
const idle = () => ({ mx: 0, mz: 0, shove: false });

describe('bean colours', () => {
  it('gives the colour asked for, and the first free one when it is taken', () => {
    const h = new Harness({ seed: 1 });
    const a = h.addClient('An', GOOD, idle as never, 60, { color: 5 });
    h.run(300);
    const b = h.addClient('Binh', GOOD, idle as never, 60, { color: 5 });
    const c = h.addClient('Chi', GOOD, idle as never, 60);
    h.run(600);
    const colors = (id: string) => a.client.view().roster.find((r) => r.name === id)!.color;
    expect(colors('An')).toBe(5);
    expect(colors('Binh')).not.toBe(5);
    expect(new Set([colors('An'), colors('Binh'), colors('Chi')]).size).toBe(3);
    expect(b.client.view().roster.map((r) => r.color)).toEqual(a.client.view().roster.map((r) => r.color));
    void c;
  });

  it('keeps a colour when the player reconnects', () => {
    const h = new Harness({ seed: 2 });
    const a = h.addClient('An', GOOD, idle as never, 60, { color: 2 });
    h.addClient('Binh', GOOD, idle as never, 60, { color: 2 });
    h.run(400);
    const before = a.client.view().roster.map((r) => [r.name, r.color]);
    h.run(400);
    expect(a.client.view().roster.map((r) => [r.name, r.color])).toEqual(before);
  });

  it('refuses a colour out of range', () => {
    const ok = { t: 'hello', v: 3, name: 'An' };
    expect(parseClientMessage(JSON.stringify({ ...ok, color: 7 }))).toMatchObject({ color: 7 });
    for (const color of [8, -1, 1.5, 'red']) expect(parseClientMessage(JSON.stringify({ ...ok, color }))).toBeNull();
  });
});

describe('public rooms', () => {
  it('is listed only if the first player asked for it, with the game and the host', () => {
    const open = new Harness({ seed: 3 });
    open.addClient('An', GOOD, idle as never, 60, { isPublic: true });
    open.run(200);
    open.addClient('Binh', GOOD, idle as never, 60);
    open.run(400);
    expect(open.room.publicInfo('ABC12')).toEqual({ code: 'ABC12', game: 'collapse', players: 2, max: 8, inRound: false, host: 'An' });

    const priv = new Harness({ seed: 4 });
    priv.addClient('An', GOOD);
    priv.run(200);
    priv.addClient('Binh', GOOD, idle as never, 60, { isPublic: true }); // a latecomer cannot make it public
    priv.run(400);
    expect(priv.room.publicInfo('ABC12')).toBeNull();
  });

  it('is not listed when empty, and says when a round is on', () => {
    const h = new Harness({ seed: 5 });
    expect(h.room.publicInfo('ABC12')).toBeNull();
    const a = h.addClient('An', GOOD, idle as never, 60, { isPublic: true });
    h.run(200);
    const b = h.addClient('Binh', GOOD);
    h.run(400);
    a.client.setReady(true);
    b.client.setReady(true);
    h.runUntil(() => h.room.phase !== 'lobby', 5000);
    expect(h.room.publicInfo('ABC12')!.inRound).toBe(true);
  });
});
