import { describe, expect, it } from 'vitest';
import { DT } from '@starlight/party-sim';
import { COUNTDOWN_SECONDS, LocalGame } from './game';
import { FixedStep } from './fixedStep';
import { Keyboard, moveFromKeys } from './input';

const idle = () => ({ mx: 0, mz: 0, shove: false });

describe('FixedStep', () => {
  it('gives whole ticks and keeps the remainder', () => {
    const s = new FixedStep(DT);
    expect(s.advance(DT * 2.5)).toBe(2);
    expect(s.alpha).toBeCloseTo(0.5, 9);
    expect(s.advance(DT * 0.6)).toBe(1);
    expect(s.alpha).toBeCloseTo(0.1, 9);
  });
  it('runs the same number of ticks whatever the frame rate', () => {
    for (const fps of [30, 45, 60, 144]) {
      const s = new FixedStep(DT);
      let n = 0;
      for (let f = 0; f < fps * 10; f++) n += s.advance(1 / fps);
      expect(Math.abs(n - 300)).toBeLessThanOrEqual(1);
    }
  });
  it('does not replay a long stall', () => {
    const s = new FixedStep(DT, 0.25);
    expect(s.advance(60)).toBeLessThanOrEqual(8);
    expect(s.advance(NaN)).toBe(0);
    expect(s.advance(-1)).toBe(0);
  });
});

describe('moveFromKeys', () => {
  it('maps WASD and arrows, W up the screen (+z) and D right (+x)', () => {
    expect(moveFromKeys(new Set(['KeyW']))).toEqual({ mx: 0, mz: 1 });
    expect(moveFromKeys(new Set(['KeyS']))).toEqual({ mx: 0, mz: -1 });
    expect(moveFromKeys(new Set(['KeyD']))).toEqual({ mx: 1, mz: 0 });
    expect(moveFromKeys(new Set(['ArrowLeft']))).toEqual({ mx: -1, mz: 0 });
  });
  it('cancels opposite keys and keeps diagonals at length 1', () => {
    expect(moveFromKeys(new Set(['KeyA', 'KeyD']))).toEqual({ mx: 0, mz: 0 });
    const d = moveFromKeys(new Set(['KeyW', 'KeyD']));
    expect(Math.hypot(d.mx, d.mz)).toBeCloseTo(1, 9);
  });
});

describe('Keyboard', () => {
  it('remembers a Space tap until a tick takes it, once', () => {
    const k = new Keyboard();
    const off = k.attach(window);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    expect(k.take().shove).toBe(true);
    expect(k.take().shove).toBe(false);
    off();
  });
  it('calls onRestart for R', () => {
    const k = new Keyboard();
    let n = 0;
    k.onRestart = () => n++;
    const off = k.attach(window);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
    off();
    expect(n).toBe(1);
  });
});

describe('LocalGame', () => {
  it('counts down, then plays, and the round does not move during the countdown', () => {
    const g = new LocalGame(() => 1);
    expect(g.phase).toBe('countdown');
    const z0 = g.round.bodies[0].z;
    g.update(COUNTDOWN_SECONDS - 0.1, () => ({ mx: 0, mz: 1, shove: false }));
    expect(g.phase).toBe('countdown');
    expect(g.round.tick).toBe(0);
    g.update(0.2, idle);
    expect(g.phase).toBe('playing');
    for (let f = 0; f < 60; f++) g.update(1 / 60, idle);
    expect(Math.abs(g.round.tick - 30)).toBeLessThanOrEqual(1);
    expect(g.round.bodies[0].z).toBe(z0);
  });
  it('ends when the only player falls, and restarts into a fresh countdown', () => {
    const g = new LocalGame(() => 2);
    g.update(COUNTDOWN_SECONDS + 0.01, idle);
    for (let f = 0; f < 600 && g.phase === 'playing'; f++) g.update(1 / 60, idle);
    expect(g.phase).toBe('over'); // standing still: the tile falls away
    expect(g.round.placements).toEqual([{ id: 'you', place: 1 }]);
    const gen = g.generation;
    g.restart();
    expect(g.phase).toBe('countdown');
    expect(g.round.tick).toBe(0);
    expect(g.generation).toBe(gen + 1);
  });
  it('reports events once', () => {
    const g = new LocalGame(() => 3);
    g.update(COUNTDOWN_SECONDS + 0.01, idle);
    for (let f = 0; f < 70; f++) g.update(1 / 60, idle);
    expect(g.takeEvents().some((e) => e.t === 'tileShake')).toBe(true);
    expect(g.takeEvents()).toEqual([]);
  });
  it('blends from the previous tick: alpha stays in 0..1 and prev is the earlier state', () => {
    const g = new LocalGame(() => 4);
    g.update(COUNTDOWN_SECONDS + 0.01, idle);
    const run = () => ({ mx: 0, mz: 1, shove: false });
    for (let f = 0; f < 10; f++) {
      g.update(0.02, run);
      expect(g.alpha).toBeGreaterThanOrEqual(0);
      expect(g.alpha).toBeLessThan(1);
    }
    const b = g.round.bodies[0];
    expect(g.prev[0].z).toBeLessThanOrEqual(b.z);
  });
  it('adds the asked number of bots, capped at seven, and they play by themselves', () => {
    expect(new LocalGame(() => 1, 3).ids).toEqual(['you', 'bot1', 'bot2', 'bot3']);
    expect(new LocalGame(() => 1, 50).ids.length).toBe(8);
    expect(new LocalGame(() => 1, -2).ids).toEqual(['you']);
    const g = new LocalGame(() => 7, 3);
    g.update(COUNTDOWN_SECONDS + 0.01, idle);
    for (let f = 0; f < 60 * 200 && g.phase === 'playing'; f++) g.update(1 / 60, idle);
    expect(g.phase).toBe('over'); // you stand still and fall; the bots then settle it
    expect(g.round.placements.length).toBe(4);
    expect(g.round.bodies.filter((b) => b.id !== 'you').some((b) => b.outTick > 60)).toBe(true);
  });
});
