import { gameInfo } from '../games';
import { TEAM_HEX } from '../palette';
import type { FeedLine, HudState, Playable, Who } from '../playable';
import type { FeedKind } from '../roundLog';
import type { Projector } from '../scene/project';
import { clear, h, Keyed } from './dom';
import { face } from './face';
import { icon, type IconName } from './icons';
import { Nameplates } from './nameplates';

interface Look {
  icon: IconName;
  name: string;
  /** Background, and the ink on it. */
  bg: string;
  ink: string;
}
/** The mid-round events, and the powers (index = EVENT_*, POWER_* in party-sim). */
const EVENTS: readonly (Look | null)[] = [
  null,
  { icon: 'wind', name: 'Gió thổi', bg: '#d6f1ff', ink: '#114b73' },
  { icon: 'star', name: 'Sao vàng nhân đôi', bg: '#ffd54a', ink: '#4a3200' },
  { icon: 'quake', name: 'Động đất', bg: '#ff9a6b', ink: '#4a1500' },
  { icon: 'brush', name: 'Cọ lớn', bg: '#ffb3e2', ink: '#5a0f42' },
];
const POWERS: readonly (Look | null)[] = [
  null,
  { icon: 'dash', name: 'Tăng tốc', bg: '#ffd54a', ink: '#4a3200' },
  { icon: 'shield', name: 'Khiên', bg: '#a9d4ff', ink: '#0f3a6b' },
  { icon: 'glove', name: 'Đẩy mạnh', bg: '#ff9a82', ink: '#521208' },
];
const FEED_ICON: Record<FeedKind, IconName> = { shove: 'push', ko: 'fall', fall: 'fall', bomb: 'bomb', boom: 'bomb', goal: 'ball' };
/** Seconds the keys stay explained at the start of a round. */
const HINT_SEC = 7;

const show = (e: HTMLElement, on: boolean): void => {
  const d = on ? '' : 'none';
  if (e.style.display !== d) e.style.display = d;
};
const pill = (cls: string): { el: HTMLElement; set(l: Look, frac: number, extra?: Node | null): void } => {
  const el = h('div', { cls });
  const fill = h('i', { cls: 'meter__fill' });
  let shown = '';
  return {
    el,
    set(l, frac, extra = null) {
      const key = l.name + (extra ? (extra as HTMLElement).style.transform : '');
      if (key !== shown) {
        shown = key;
        for (const p of ['--ec', '--pc']) el.style.setProperty(p, l.bg);
        for (const p of ['--ei', '--pi']) el.style.setProperty(p, l.ink);
        el.replaceChildren(icon(l.icon), h('span', { text: l.name }), ...(extra ? [extra] : []), h('span', { cls: 'meter' }, fill));
      }
      fill.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
    },
  };
};

/** The screen of a running round: the clock, who is ahead, the news, and what this player can do. Only the menu button takes clicks. */
export class HudScreen {
  readonly el = h('div', { cls: 'screen hud' });
  private readonly plates = new Nameplates();
  private readonly gameKey = new Keyed();
  private readonly topKey = new Keyed();
  private readonly boardKey = new Keyed();
  private readonly meKey = new Keyed();
  private readonly gameCard = h('div', { cls: 'card hud__game' });
  private readonly clock = h('div', { cls: 'card hud__clock' });
  private readonly note = h('div', { cls: 'hud__note' });
  private readonly event = pill('hud__event');
  private readonly power = pill('hud__power');
  private readonly board = h('div', { cls: 'card hud__board' });
  private readonly feed = h('div', { cls: 'hud__feed' });
  private readonly feedRows = new Map<number, HTMLElement>();
  private readonly me = h('div', { cls: 'card hud__me' });
  private readonly push = h('div', { cls: 'key key--push' }, icon('push', 'Đẩy'), h('kbd', { text: 'Space' }));
  private readonly dash = h('div', { cls: 'key key--dash' }, icon('dash', 'Lao'), h('kbd', { text: 'Shift' }));
  private readonly keys = h('div', { cls: 'hud__keys' }, this.push, this.dash);
  private readonly hint = h('div', { cls: 'hud__hint' });
  private readonly banner = h('div', { cls: 'hud__banner' });
  private readonly count = h('div', { cls: 'hud__count' });
  private readonly net = h('div', { cls: 'hud__net num' });
  private lastCount = -1;
  private startedAt = 0;
  private netAt = -Infinity;
  private wasLost = false;

  /** The fps and ping line (a setting). */
  showStats = true;
  /** Where things of the arena are on the page; without it there are no names over the beans. */
  project: Projector | null = null;

  constructor(onMenu: () => void) {
    this.el.append(
      this.plates.el,
      h('div', { cls: 'hud__left' }, h('button', { cls: 'btn btn--icon hud__menu', title: 'Menu (Esc)', onclick: onMenu }, icon('menu', 'Menu')), this.gameCard),
      h('div', { cls: 'hud__top' }, this.clock, this.note, this.event.el, this.banner),
      this.board,
      this.feed,
      h('div', { cls: 'hud__bottom' }, this.power.el, h('div', { cls: 'hud__self' }, this.me, this.keys)),
      this.hint,
      this.net,
      this.count,
    );
  }

  render(s: HudState, fps: number, game: Playable | null = null): void {
    const playing = s.phase === 'playing';
    if (game && this.project) this.plates.update(game, this.project);
    this.counting(s);

    // Things that change every frame are written straight; the rest only when they change.
    const ready = (e: HTMLElement, f: number) => {
      const v = Math.max(0, Math.min(1, f)).toFixed(2);
      if (e.dataset.ready === v) return;
      e.dataset.ready = v;
      e.style.setProperty('--ready', v);
      e.classList.toggle('key--ready', f >= 1);
    };
    ready(this.push, s.shoveReady);
    ready(this.dash, s.dashReady);
    show(this.keys, !s.spectating && !s.board.some((r) => r.mine && r.out));
    const ev = playing ? (EVENTS[s.event.kind] ?? null) : null;
    show(this.event.el, !!ev);
    // Which way the wind blows: the arrow points right, direction 0 is up.
    if (ev) this.event.set(ev, s.event.frac, s.event.kind === 1 ? h('span', { cls: 'hud__wind', style: { transform: `rotate(${s.event.dir * 45 - 90}deg)` } }, icon('push')) : null);
    const pw = playing ? (POWERS[s.power] ?? null) : null;
    show(this.power.el, !!pw);
    if (pw) this.power.set(pw, s.powerFrac);
    const lost = s.status !== 'online';
    show(this.net, this.showStats || lost);
    this.net.classList.toggle('hud__net--bad', lost);
    // Four times a second is as fast as anybody reads.
    const now = performance.now();
    if (now - this.netAt > 250 || lost !== this.wasLost) {
      this.netAt = now;
      this.wasLost = lost;
      this.net.textContent = `${lost ? 'Mất kết nối, đang nối lại  ·  ' : ''}${Math.round(fps)} fps${s.pingMs !== null ? `  ·  ${Math.round(s.pingMs)} ms` : ''}`;
    }
    if (this.banner.textContent !== s.banner) this.banner.textContent = s.banner;
    this.banner.classList.toggle('hud__banner--first', !playing);

    this.drawGame(s);
    this.drawTop(s, playing);
    this.drawBoard(s, playing);
    this.drawFeed(playing ? s.feed : []);
    this.drawMe(s);
  }

  /** 3, 2, 1; and the keys explained until a few seconds into the round. */
  private counting(s: HudState): void {
    if (s.phase === 'countdown') {
      this.startedAt = 0;
      const n = Math.max(1, Math.ceil(s.countdown));
      if (n === this.lastCount) return;
      this.lastCount = n;
      this.count.textContent = String(n);
      this.count.classList.remove('pop');
      void this.count.offsetWidth; // restart the animation
      this.count.classList.add('pop');
      this.hint.classList.remove('hud__hint--off');
    } else {
      if (this.lastCount !== -1) {
        this.lastCount = -1;
        this.count.textContent = '';
      }
      if (this.startedAt === 0) this.startedAt = performance.now();
      this.hint.classList.toggle('hud__hint--off', performance.now() - this.startedAt > HINT_SEC * 1000);
    }
  }

  private drawGame(s: HudState): void {
    if (!this.gameKey.changed([s.game, s.round, s.mapName, s.spectating])) return;
    const def = gameInfo(s.game);
    this.gameCard.replaceChildren(icon(def.icon), h('div', {}, h('div', { cls: 'big hud__name', text: def.name }), h('div', { cls: 'soft hud__sub', text: [s.round, s.mapName].filter(Boolean).join(' · ') })));
    this.hint.textContent = s.spectating ? 'Bạn đang xem, vòng sau sẽ được chơi' : def.hint;
  }

  private drawTop(s: HudState, playing: boolean): void {
    show(this.clock, playing);
    show(this.note, playing && s.top.note !== '');
    if (!playing || !this.topKey.changed(s.top)) return;
    const t = s.top;
    const goals = (k: 0 | 1) => (t.goals ? h('span', { cls: 'big num hud__goals', style: { background: TEAM_HEX[k] }, text: String(t.goals[k]) }) : '');
    this.clock.classList.toggle('hud__clock--hot', t.hot);
    this.clock.replaceChildren(goals(0), icon(t.icon), h('span', { cls: 'big num hud__time', text: t.text }), goals(1));
    this.note.textContent = t.note;
  }

  private drawBoard(s: HudState, playing: boolean): void {
    show(this.board, playing && s.board.length > 0);
    if (!playing || !this.boardKey.changed(s.board)) return;
    clear(this.board);
    this.board.append(
      ...s.board.map((r) =>
        h(
          'div',
          { cls: `score${r.mine ? ' score--me' : ''}${r.out ? ' score--out' : ''}` },
          r.place !== null ? h('span', { cls: 'score__place num', text: String(r.place) }) : null,
          face(r.color, r.team),
          h('span', { cls: 'score__name', text: r.name }),
          h('span', { cls: 'score__value num' }, r.icon ? icon(r.icon) : null, r.value),
        ),
      ),
    );
    // The news starts right under the list, however long it is (one line is 2.05em).
    this.feed.style.top = `${(2.9 + s.board.length * 2.08).toFixed(2)}em`;
  }

  private drawFeed(lines: readonly FeedLine[]): void {
    const live = new Set(lines.map((l) => l.key));
    for (const [key, el] of this.feedRows) {
      if (live.has(key)) continue;
      el.remove();
      this.feedRows.delete(key);
    }
    const who = (w: Who | null): Node[] => (w ? [face(w.color, w.team), h('span', { text: w.name })] : []);
    for (const l of lines) {
      if (this.feedRows.has(l.key)) continue;
      const mine = l.a?.mine || l.b?.mine;
      const mark = icon(FEED_ICON[l.kind]);
      const el = h('div', { cls: `feed feed--${l.kind}${mine ? ' feed--mine' : ''}` }, ...who(l.a), ...(l.a || !l.b ? [mark] : []), ...who(l.b), ...(l.a || !l.b ? [] : [mark]), l.note ? h('span', { cls: 'feed__note', text: l.note }) : null);
      this.feedRows.set(l.key, el);
      this.feed.append(el);
    }
  }

  private drawMe(s: HudState): void {
    const mine = s.board.find((r) => r.mine);
    show(this.me, s.phase === 'playing' && !!s.standing && !!mine);
    if (!s.standing || !mine || !this.meKey.changed([s.standing, mine.color, mine.team])) return;
    this.me.replaceChildren(face(mine.color, mine.team), h('div', {}, h('div', { cls: 'big hud__metitle', text: s.standing.title }), h('div', { cls: 'soft', text: s.standing.sub })));
  }
}
