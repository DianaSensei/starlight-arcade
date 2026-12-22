import { describe, expect, it } from 'vitest';
import { sanitizeInput, steerBody, wrapAngle } from './body';
import { ACCEL, DT, FRICTION, MAX_SPEED } from './constants';
import type { Body } from './types';

const body = (over: Partial<Body> = {}): Body => ({ id: 'a', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, facing: 0, alive: true, grounded: true, shoveCooldown: 0, outTick: -1, ...over });
const speed = (b: Body) => Math.hypot(b.vx, b.vz);

describe('sanitizeInput', () => {
  it('keeps good values and clamps the move to length 1', () => {
    expect(sanitizeInput({ mx: 0.3, mz: -0.4, shove: true })).toEqual({ mx: 0.3, mz: -0.4, shove: true, dash: false });
    const s = sanitizeInput({ mx: 3, mz: 4 });
    expect(Math.hypot(s.mx, s.mz)).toBeCloseTo(1, 9);
  });
  it('turns junk into no keys held', () => {
    expect(sanitizeInput({ mx: NaN, mz: Infinity, shove: 'yes' as unknown as boolean })).toEqual({ mx: 0, mz: 0, shove: false, dash: false });
    expect(sanitizeInput(undefined)).toEqual({ mx: 0, mz: 0, shove: false, dash: false });
  });
});

describe('wrapAngle', () => {
  it('brings angles into -PI..PI', () => {
    expect(wrapAngle(0.5 + 4 * Math.PI)).toBeCloseTo(0.5, 9);
    expect(wrapAngle(-0.5 - 4 * Math.PI)).toBeCloseTo(-0.5, 9);
    expect(wrapAngle(Math.PI + 0.1)).toBeCloseTo(-Math.PI + 0.1, 9);
    expect(wrapAngle(0.5)).toBeCloseTo(0.5, 9);
  });
});

describe('steerBody', () => {
  it('accelerates to the top speed and no further', () => {
    const b = body();
    let peak = 0;
    for (let t = 0; t < 60; t++) {
      steerBody(b, { mx: 1, mz: 0, shove: false, dash: false });
      peak = Math.max(peak, speed(b));
    }
    expect(peak).toBeLessThanOrEqual(MAX_SPEED + 1e-9);
    expect(speed(b)).toBeCloseTo(MAX_SPEED, 9);
  });
  it('reaches the top speed in about MAX_SPEED / ACCEL seconds', () => {
    const b = body();
    const need = Math.ceil(MAX_SPEED / ACCEL / DT);
    for (let t = 0; t < need - 1; t++) steerBody(b, { mx: 0, mz: 1, shove: false, dash: false });
    expect(speed(b)).toBeLessThan(MAX_SPEED);
    steerBody(b, { mx: 0, mz: 1, shove: false, dash: false });
    expect(speed(b)).toBeCloseTo(MAX_SPEED, 9);
  });
  it('stops with friction once the keys are released', () => {
    const b = body({ vx: MAX_SPEED });
    const need = Math.ceil(MAX_SPEED / FRICTION / DT);
    for (let t = 0; t < need; t++) steerBody(b, { mx: 0, mz: 0, shove: false, dash: false });
    expect(speed(b)).toBe(0);
  });
  it('wears off a speed above the top', () => {
    const b = body({ vx: 12 });
    for (let t = 0; t < 40; t++) steerBody(b, { mx: 1, mz: 0, shove: false, dash: false });
    expect(b.vx).toBeCloseTo(MAX_SPEED, 9);
  });
  it('turns toward the way it runs, not at once', () => {
    const b = body({ facing: 0 });
    steerBody(b, { mx: 1, mz: 0, shove: false, dash: false });
    expect(b.facing).toBeGreaterThan(0);
    for (let t = 0; t < 30; t++) steerBody(b, { mx: 1, mz: 0, shove: false, dash: false });
    expect(b.facing).toBeCloseTo(Math.PI / 2, 6);
  });
  it('keeps the facing while nearly still', () => {
    const b = body({ facing: 1 });
    steerBody(b, { mx: 0, mz: 0, shove: false, dash: false });
    expect(b.facing).toBe(1);
  });
});
