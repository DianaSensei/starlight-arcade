import type { Body, Input, Placement, Round, RoundEvent } from '../types';

/** What a rule may look at besides the round: this tick's keys (one per body, in body order) and the list to report to. */
export interface TickContext {
  inputs: readonly Input[];
  events: RoundEvent[];
}

/**
 * What makes one game different from the others. `stepRound` runs the parts all games share (running, shoving,
 * colliding, falling, power-ups, mid-round events) and calls these at fixed points of the tick. All of it must be
 * repeatable: no clock, and random numbers only from the round (`random` in ops.ts).
 */
export interface GameRules {
  /** The mid-round events this game can have (EVENT_*). */
  events: readonly number[];
  /** The round ends by itself after this many ticks. */
  limitTicks: number;
  /** The clock players see counting down, ticks, for the games played to one. */
  clock?: number;
  /** How hard a shove is in this game, against SHOVE_IMPULSE (default 1). */
  shoveFactor?: number;
  setup?(r: Round): void;
  /** After the shoves (their events are in `ctx.events`), before anyone moves. */
  beforeMove?(r: Round, ctx: TickContext): void;
  /** After everyone moved and the shaking tiles counted down: what makes the floor go. */
  floor?(r: Round, ctx: TickContext): void;
  /** After events and power-ups: scoring and the like. */
  play?(r: Round, ctx: TickContext): void;
  /** A body has fallen out. Return true when it is back in the round; otherwise it is out. */
  fell?(r: Round, b: Body, ctx: TickContext): boolean;
  /** Whether the round is decided before its time is up. */
  over(r: Round): boolean;
  /** The final ranking, best place first. */
  rank(r: Round): Placement[];
}
