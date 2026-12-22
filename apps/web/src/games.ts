import { GAME_IDS, MAX_PLAYERS, type GameId, type RoundEvent } from '@starlight/party-sim';
import { TEAM_NAME } from './palette';
import { remark, type RoundLog } from './roundLog';
import type { IconName } from './ui/icons';

/**
 * The games of the hub. Everything the screens say about a game lives here, so a new game is one new entry (plus its
 * rules in party-sim): the hub card, the in-game top bar and scoreboard, and the results table all read this.
 */

/** One player as the screens see them, whichever game is on. */
export interface PlayerView {
  id: string;
  name: string;
  alive: boolean;
  /** Stars held, tiles owned or goals scored; 0 in the survival games. */
  score: number;
  mine: boolean;
  /** Bean colour, 0..7. */
  color: number;
  /** Holding the bomb. */
  carry: boolean;
  /** 0 or 1 in a team game, else -1. */
  team: number;
}

/** The goal being celebrated: which side, by whom ('' for an own goal). */
export interface GoalView {
  team: number;
  name: string;
}

/** What a game's text is built from. Both the local game and the online one fill it in. */
export interface RoundView {
  phase: 'countdown' | 'playing' | 'over';
  players: PlayerView[];
  /** Seconds since the round started, when known. */
  roundSec: number | null;
  /** Seconds left, for a game with a clock. */
  timeLeftSec: number | null;
  /** Seconds until the bomb goes off, or null while there is none. */
  bombSec: number | null;
  /** Goals of the two teams, or null in the games without teams. */
  goals: readonly [number, number] | null;
  /** The goal that just fell, for a moment. */
  goal: GoalView | null;
  placements: { id: string; place: number }[];
  /** Watching, not playing. */
  spectator: boolean;
  /** Falls this player caused so far. */
  myKos: number;
}

/** The middle of the top bar: the clock (or the fuse), and a word under it. */
export interface TopView {
  icon: IconName;
  text: string;
  note: string;
  /** Time is nearly up. */
  hot: boolean;
  /** Goals of the two teams on either side of the clock. */
  goals: readonly [number, number] | null;
}

/** How this player is doing, in the corner of the screen. */
export interface Standing {
  title: string;
  sub: string;
}

export interface BoardRow {
  /** Place so far, or null in the games where it is only decided by falling. */
  place: number | null;
  name: string;
  value: string;
  /** Drawn before the value. */
  icon: IconName | null;
  mine: boolean;
  /** Greyed out (fell, for the games where that ends your round). */
  out: boolean;
  /** Bean colour, 0..7, and 0 or 1 for the team, else -1. */
  color: number;
  team: number;
}

export interface GameDef {
  id: GameId;
  name: string;
  icon: IconName;
  /** CSS gradient for the cover art in the launcher. */
  cover: string;
  /** The colour the launcher glows while this game is in focus. */
  accent: string;
  /** How long one round takes, for the card (measured with computer players). */
  duration: string;
  /** Can be played in a room with others / alone against computer players. */
  online: boolean;
  offline: boolean;
  /** A short label such as "Sinh tồn" or "Tính điểm". */
  tag: string;
  blurb: string;
  /** What this very player should know before the start, shown under the countdown instead of the blurb. */
  intro?(v: RoundView): string;
  /** The line at the bottom of the screen while playing. */
  hint: string;
  minPlayers: number;
  maxPlayers: number;
  /** Ranked by `score`. */
  byScore?: boolean;
  /** What one point is called, in the games won by points. */
  unit?: string;
  /** The middle of the top bar while the round runs. */
  top(v: RoundView): TopView;
  board(v: RoundView): BoardRow[];
  /** How this player is doing, or null for somebody watching. */
  standing(v: RoundView): Standing | null;
  /** The last column of the results table. */
  value(v: RoundView, p: PlayerView): string;
  /** A short line over the screen for this player (fell, watching), or ''. */
  banner(v: RoundView): string;
}

const sec = (s: number): string => s.toFixed(1).replace('.', ',');

const alive = (v: RoundView): number => v.players.filter((p) => p.alive).length;
const me = (v: RoundView): PlayerView | undefined => v.players.find((p) => p.mine);
/** 83 is "1:23". */
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const line = (p: PlayerView, o: Partial<BoardRow> = {}): BoardRow => ({ place: null, name: p.name, value: '', icon: null, mine: p.mine, out: false, color: p.color, team: p.team, ...o });

/** Survival games: still standing or not, the ones out at the bottom. */
const standingBoard = (v: RoundView): BoardRow[] => [...v.players].sort((a, b) => Number(b.alive) - Number(a.alive)).map((p) => line(p, { out: !p.alive, icon: p.alive ? null : 'fall' }));

/** Games won by points: the ranking so far; equal points share a place. */
const scoreBoard = (icon: IconName | null) => (v: RoundView): BoardRow[] =>
  [...v.players].sort((a, b) => b.score - a.score).map((p) => line(p, { place: 1 + v.players.filter((q) => q.score > p.score).length, value: String(p.score), icon }));

const survivalTop = (v: RoundView): TopView => ({ icon: 'clock', text: clock(v.roundSec ?? 0), note: `Còn ${alive(v)}/${v.players.length} người`, hot: false, goals: null });
const clockTop = (v: RoundView): TopView => ({ icon: 'clock', text: clock(Math.ceil(v.timeLeftSec ?? 0)), note: '', hot: v.timeLeftSec !== null && v.timeLeftSec <= 10, goals: null });
/** "Đỏ 2 – 1 Xanh" */
const scoreLine = (v: RoundView): string => (v.goals ? `${TEAM_NAME[0]} ${v.goals[0]} – ${v.goals[1]} ${TEAM_NAME[1]}` : '');

const survivalStanding = (v: RoundView): Standing | null => {
  const m = me(v);
  if (!m) return null;
  return { title: m.alive ? 'Đang trụ' : 'Đã bị loại', sub: v.myKos > 0 ? `Đẩy rơi ${v.myKos} người` : m.alive ? 'Người cuối cùng thắng' : 'Xem tiếp tới hết ván' };
};

/** "Hạng 2", "Kém Chi: 2 sao". */
const scoreStanding = (unit: string) => (v: RoundView): Standing | null => {
  const m = me(v);
  if (!m) return null;
  const others = v.players.filter((p) => !p.mine).sort((a, b) => b.score - a.score);
  if (others.length === 0) return { title: `${m.score} ${unit}`, sub: '' };
  const place = 1 + others.filter((p) => p.score > m.score).length;
  const first = others[0];
  const gap = m.score - first.score;
  return { title: `Hạng ${place}`, sub: gap === 0 ? `Bằng ${first.name}` : `${gap > 0 ? 'Hơn' : 'Kém'} ${first.name}: ${Math.abs(gap)} ${unit}` };
};
const survivalValue = (v: RoundView, p: PlayerView): string => {
  // Alone there is nobody to be put out by: show how long the round lasted instead of calling the player out.
  if (v.players.length === 1) return v.roundSec === null ? '' : `${sec(v.roundSec)} s`;
  return p.alive ? 'Trụ đến cuối' : 'Bị loại';
};
const survivalBanner = (v: RoundView): string => {
  if (v.spectator) return 'Bạn đang xem, vòng sau sẽ được chơi';
  const m = me(v);
  return v.phase === 'playing' && m && !m.alive ? 'Bạn đã rơi' : '';
};

export const GAMES: readonly GameDef[] = [
  {
    id: 'collapse',
    name: 'Sàn sụp',
    icon: 'brick',
    cover: 'linear-gradient(135deg,#ff9a5a,#d6455d)',
    accent: '#ff6a4d',
    duration: '45–70 giây',
    online: true,
    offline: true,
    tag: 'Sinh tồn',
    blurb: 'Đứng lâu một ô là ô đó sụp. Người cuối cùng còn đứng là thắng.',
    hint: 'Chạy liên tục, đẩy người khác ra mép',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    top: survivalTop,
    board: standingBoard,
    standing: survivalStanding,
    value: survivalValue,
    banner: survivalBanner,
  },
  {
    id: 'stars',
    name: 'Tranh sao',
    icon: 'star',
    cover: 'linear-gradient(135deg,#ffd34d,#ff8e3c)',
    accent: '#ffb020',
    duration: '60 giây',
    online: true,
    offline: true,
    tag: 'Tính điểm',
    blurb: 'Nhặt nhiều sao nhất trong 60 giây. Rơi khỏi sàn mất nửa số sao.',
    hint: 'Nhặt sao, đẩy người cầm nhiều sao ra mép',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    byScore: true,
    unit: 'sao',
    top: clockTop,
    board: scoreBoard('star'),
    standing: scoreStanding('sao'),
    value: (_v, p) => `${p.score} sao`,
    banner: (v) => (v.spectator ? 'Bạn đang xem, vòng sau sẽ được chơi' : ''),
  },
  {
    id: 'bomb',
    name: 'Bom nóng',
    icon: 'bomb',
    cover: 'linear-gradient(135deg,#ff5a3c,#5b1a5e)',
    accent: '#ff4a2e',
    duration: '15–50 giây',
    online: true,
    offline: true,
    tag: 'Sinh tồn',
    blurb: 'Ai ôm bom lúc nổ là bị loại. Đẩy trúng người khác để truyền bom đi.',
    hint: 'Ôm bom thì đuổi và đẩy, không ôm thì chạy cho xa',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    top: (v) => ({ ...survivalTop(v), icon: 'bomb', text: v.bombSec === null ? '…' : String(Math.ceil(v.bombSec)), hot: v.bombSec !== null && v.bombSec <= 3 }),
    board: (v) => standingBoard(v).map((r) => (!r.out && v.players.some((p) => p.carry && p.name === r.name && p.color === r.color) ? { ...r, icon: 'bomb' } : r)),
    standing: (v) => (me(v)?.carry ? { title: 'Đang ôm bom', sub: 'Đẩy trúng ai thì bom sang người đó' } : survivalStanding(v)),
    value: survivalValue,
    banner: (v) => {
      const m = me(v);
      if (v.spectator || v.phase !== 'playing' || !m) return survivalBanner(v);
      if (!m.alive) return 'Bạn đã bị loại';
      return m.carry ? 'Bạn đang ôm bom!' : '';
    },
  },
  {
    id: 'soccer',
    name: 'Đá bóng đội',
    icon: 'ball',
    cover: 'linear-gradient(135deg,#7ee26b,#0f8f6a 60%,#0b5d6e)',
    accent: '#35c46a',
    duration: '40–90 giây',
    online: true,
    offline: true,
    tag: 'Đồng đội',
    blurb: 'Hai đội, một quả bóng. Đội nào vào 3 bàn trước, hoặc dẫn khi hết 90 giây, là thắng.',
    intro: (v) => {
      const m = me(v);
      if (!m || m.team < 0) return '';
      return m.team === 0 ? `Bạn ở đội ${TEAM_NAME[0]}: sút vào khung bên phải →` : `Bạn ở đội ${TEAM_NAME[1]}: ← sút vào khung bên trái`;
    },
    hint: 'Chạy vào bóng để dẫn, Space cạnh bóng để sút theo hướng đang bấm',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    top: (v) => ({ ...clockTop(v), goals: v.goals, note: v.timeLeftSec !== null && v.timeLeftSec <= 0 ? 'Bàn thắng vàng!' : '' }),
    board: (v) => [...v.players].sort((a, b) => a.team - b.team || b.score - a.score).map((p) => line(p, { value: p.score > 0 ? String(p.score) : '', icon: p.score > 0 ? 'ball' : null })),
    standing: (v) => {
      const m = me(v);
      return m && m.team >= 0 ? { title: `Đội ${TEAM_NAME[m.team]}`, sub: m.score > 0 ? `Bạn ghi ${m.score} bàn` : 'Space để sút' } : null;
    },
    value: (_v, p) => `${p.score} bàn`,
    banner: (v) => {
      if (v.goal) return `VÀO! ${v.goal.name ? `${v.goal.name} ghi bàn cho` : 'Phản lưới, bàn thắng cho'} đội ${TEAM_NAME[v.goal.team]}`;
      return v.spectator ? 'Bạn đang xem, vòng sau sẽ được chơi' : '';
    },
  },
  {
    id: 'sweep',
    name: 'Thanh quét',
    icon: 'spin',
    cover: 'linear-gradient(135deg,#5ac8ff,#6c4be0)',
    accent: '#6c7bff',
    duration: '50–90 giây',
    online: true,
    offline: true,
    tag: 'Sinh tồn',
    blurb: 'Hai thanh quay ngày càng nhanh hất bạn đi, sàn sụp dần từ mép. Trụ lâu nhất thắng.',
    hint: 'Chạy trước thanh quét hoặc đứng ở giữa',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    top: survivalTop,
    board: standingBoard,
    standing: survivalStanding,
    value: survivalValue,
    banner: survivalBanner,
  },
  {
    id: 'paint',
    name: 'Chiếm ô',
    icon: 'brush',
    cover: 'linear-gradient(135deg,#ff5fa8,#7a4dff 55%,#28c7ff)',
    accent: '#d84dff',
    duration: '60 giây',
    online: true,
    offline: true,
    tag: 'Tính điểm',
    blurb: 'Chạy qua ô nào, ô đó thành màu của bạn. Hết 60 giây, ai nhiều ô nhất thắng.',
    hint: 'Giành ô của người khác. Rơi là mất nửa số ô',
    minPlayers: 1,
    maxPlayers: MAX_PLAYERS,
    byScore: true,
    unit: 'ô',
    top: clockTop,
    board: scoreBoard(null),
    standing: scoreStanding('ô'),
    value: (_v, p) => `${p.score} ô`,
    banner: (v) => (v.spectator ? 'Bạn đang xem, vòng sau sẽ được chơi' : ''),
  },
];

// A registry entry for every game the simulation knows, or the hub would have a card with nothing behind it.
for (const id of GAME_IDS) if (!GAMES.some((g) => g.id === id)) throw new Error(`game "${id}" has no hub entry`);

export const gameInfo = (id: GameId): GameDef => GAMES.find((g) => g.id === id) ?? GAMES[0];

/** Whatever is in the address (?game=stars), or the first game. */
export const gameFromQuery = (raw: string | null): GameId => ((GAME_IDS as readonly string[]).includes(raw ?? '') ? (raw as GameId) : 'collapse');

export interface ResultRow {
  id: string;
  place: number;
  name: string;
  value: string;
  mine: boolean;
  /** Bean colour, 0..7. */
  color: number;
  /** 0 or 1 in a team game, else -1. */
  team: number;
  /** A word on how their round went ("3 lần đẩy rơi"), or ''. */
  note: string;
  /** Stars, tiles or goals. */
  score: number;
  /** Points this round added in the cup, or null outside one. */
  gained: number | null;
}

/** "Trụ 34 giây" for somebody put out of the round, when it was seen whole. */
function lasted(log: RoundLog | null, p: PlayerView): string {
  const at = log?.complete && !p.alive ? log.tally(p.id).outAt : null;
  return at === null ? '' : `Trụ ${Math.round(at)} giây`;
}

/** The results table, best place first. `log`: what happened in the round, when all of it was seen. */
export function resultRows(def: GameDef, v: RoundView, log: RoundLog | null = null): ResultRow[] {
  const byId = new Map(v.players.map((p) => [p.id, p]));
  return v.placements
    .map((pl) => ({ pl, p: byId.get(pl.id) }))
    .filter((x): x is { pl: { id: string; place: number }; p: PlayerView } => !!x.p)
    .map(({ pl, p }) => ({ id: p.id, place: pl.place, name: p.name, value: lasted(log, p) || def.value(v, p), mine: p.mine, color: p.color, team: p.team, score: p.score, note: log?.complete ? remark(log.tally(p.id)) : '', gained: null }));
}

/** The big line of the results: win, place, or a plain end for someone watching or playing alone. */
export function resultTitle(v: RoundView, def?: GameDef): { title: string; subtitle: string; won: boolean } {
  const m = me(v);
  const place = v.placements.find((p) => p.id === m?.id)?.place ?? null;
  if (!m || v.spectator) return { title: 'Kết quả', subtitle: scoreLine(v), won: false };
  if (v.players.length === 1) return { title: 'Hết vòng', subtitle: scoreLine(v), won: false };
  if (v.goals && m.team >= 0) {
    const [own, other] = m.team === 0 ? v.goals : [v.goals[1], v.goals[0]];
    return { title: own > other ? 'Đội bạn thắng!' : own < other ? 'Đội bạn thua' : 'Hoà', subtitle: scoreLine(v), won: own > other };
  }
  const subtitle = def?.byScore ? (def.standing(v)?.sub ?? '') : v.myKos > 0 ? `Đẩy rơi ${v.myKos} người` : '';
  if (place === 1) return { title: 'Bạn thắng!', subtitle, won: true };
  return { title: `Hạng ${place ?? '?'}/${v.players.length}`, subtitle, won: false };
}

/** Remembers the last goal for the time it is celebrated, from the events as they pass by. */
export class GoalMemory {
  private at = -Infinity;
  private last: { team: number; id: string } | null = null;

  /** `now`: seconds into the round. */
  note(events: readonly RoundEvent[], now: number): void {
    for (const e of events) {
      if (e.t !== 'goal') continue;
      this.last = { team: e.team, id: e.id };
      this.at = now;
    }
  }

  /** The goal to show at `now`, or null. */
  view(now: number, nameOf: (id: string) => string): GoalView | null {
    if (!this.last || now < this.at || now - this.at > 1.6) return null;
    return { team: this.last.team, name: this.last.id ? nameOf(this.last.id) : '' };
  }
}

export { sec as formatSeconds };
