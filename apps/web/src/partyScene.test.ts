import { describe, expect, it } from 'vitest';
import { lineUp, stepsFor, type Finisher } from './partyScene';

const at = (id: string, place: number, team = -1): Finisher => ({ id, color: 0, team, place });

describe('lineUp', () => {
  it('puts this player in the middle and the others on either side as they came', () => {
    const people = ['a', 'b', 'me', 'c', 'd'].map((id) => ({ id, mine: id === 'me' }));
    expect(lineUp(people).map((p) => p.id)).toEqual(['d', 'b', 'me', 'a', 'c']);
  });
  it('works for somebody who only watches', () => {
    expect(lineUp([{ id: 'a', mine: false }, { id: 'b', mine: false }]).length).toBe(2);
    expect(lineUp([])).toEqual([]);
  });
});

describe('stepsFor', () => {
  it('has a step for each of the first three, the winner in the middle and highest', () => {
    const steps = stepsFor([at('c', 3), at('a', 1), at('d', 4), at('b', 2)]);
    expect(steps.map((s) => s.who[0].id)).toEqual(['a', 'b', 'c']);
    expect(steps.map((s) => s.label)).toEqual(['1', '2', '3']);
    expect(steps[0].x).toBe(0);
    expect(steps[0].height).toBeGreaterThan(steps[1].height);
    expect(steps[1].height).toBeGreaterThan(steps[2].height);
  });
  it('equal places stand equally high', () => {
    const [a, b, c] = stepsFor([at('a', 1), at('b', 1), at('c', 3)]);
    expect(a.height).toBe(b.height);
    expect(c.height).toBeLessThan(b.height);
  });
  it('a team shares one long step; after a draw everybody is on it', () => {
    const won = stepsFor([at('a', 1, 0), at('b', 1, 0), at('c', 3, 1)]);
    expect(won.length).toBe(1);
    expect(won[0].who.map((f) => f.id)).toEqual(['a', 'b']);
    expect(won[0].label).toBe('Đỏ');
    const draw = stepsFor([at('a', 1, 0), at('c', 1, 1)]);
    expect(draw[0].label).toBe('Hoà');
    expect(draw[0].who.length).toBe(2);
  });
  it('copes with a round alone, and with nobody', () => {
    expect(stepsFor([at('a', 1)]).length).toBe(1);
    expect(stepsFor([])).toEqual([]);
  });
});
