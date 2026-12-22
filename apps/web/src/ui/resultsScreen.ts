import { gameInfo, type ResultRow } from '../games';
import { beanHex } from '../palette';
import type { Playable, ResultsState } from '../playable';
import { clear, h, Keyed } from './dom';
import { hintBar } from './hints';

const MEDALS = ['🥇', '🥈', '🥉'];

/** One line of the ranking: place, bean, name, a bar for how well it went, and the value. Rows come in from the bottom up. */
function row(r: ResultRow, k: number, total: number): HTMLElement {
  const hex = beanHex(r.color);
  return h(
    'div',
    { cls: `rs__row rs__row--${Math.min(r.place, 4)}${r.mine ? ' rs__row--me' : ''}`, style: { '--c': hex, '--ratio': String(r.ratio), animationDelay: `${(total - 1 - k) * 90 + 250}ms` } },
    h('span', { cls: 'rs__place', text: r.place <= 3 ? MEDALS[r.place - 1] : String(r.place) }),
    h('span', { cls: 'rs__bean' }),
    h('span', { cls: 'rs__name', text: r.name }),
    h('span', { cls: 'rs__bar' }, h('span', { cls: 'rs__fill' })),
    h('span', { cls: 'rs__value', text: r.value }),
  );
}

/** The rows to show: the top few, and always this player's own, with a gap mark when places are skipped. */
function shown(rows: ResultRow[]): (ResultRow | null)[] {
  const TOP = 5;
  if (rows.length <= TOP + 1) return rows;
  const mine = rows.find((r) => r.mine);
  const top: (ResultRow | null)[] = rows.slice(0, TOP);
  if (mine && !top.includes(mine)) top.push(null, mine);
  return top;
}

/** The cup so far: round counter and points, best first (the winner's line is crowned once it is over). */
function cupBlock(c: NonNullable<ResultsState['cup']>): HTMLElement {
  const best = c.standings[0]?.pts ?? 0;
  return h(
    'div',
    { cls: 'rs__cup' },
    h('div', { cls: 'rs__cuptitle', text: c.final ? '🏆 Kết thúc giải đấu' : `🏆 Giải đấu · vòng ${c.done}/${c.total}` }),
    ...c.standings.map((p, k) =>
      h(
        'div',
        { cls: `rs__cuprow${p.me ? ' rs__cuprow--me' : ''}` },
        h('span', { cls: 'rs__cupplace', text: c.final && p.pts === best ? '👑' : String(k + 1) }),
        h('span', { cls: 'rs__bean', style: { '--c': beanHex(p.color), width: '16px', height: '16px' } }),
        h('span', { cls: 'rs__cupname', text: p.name }),
        h('span', { cls: 'rs__cuppts', text: `${p.pts} đ` }),
      ),
    ),
  );
}

/** The end of a round: the headline, the ranking, and one way on. It stays until the player moves on. */
export class ResultsScreen {
  readonly el = h('div', { cls: 'screen results' });
  private readonly keyed = new Keyed();

  constructor(private readonly game: () => Playable) {}

  render(s: ResultsState): void {
    if (!this.keyed.changed(s)) return;
    const g = this.game();
    const def = gameInfo(s.game);
    clear(this.el);
    const list = shown(s.rows);
    this.el.append(
      h(
        'div',
        { cls: 'rs', style: { '--accent-game': def.accent } },
        h('div', { cls: 'rs__game', text: `${def.icon} ${def.name}` }),
        h('div', { cls: 'rs__title results__title', text: s.title }),
        s.subtitle ? h('div', { cls: 'rs__sub', text: s.subtitle }) : null,
        h('div', { cls: 'rs__list' }, ...list.map((r, k) => (r ? row(r, k, list.length) : h('div', { cls: 'rs__gap', text: '⋯' })))),
        s.cup ? cupBlock(s.cup) : null,
        h(
          'div',
          { cls: 'rs__actions' },
          s.canAgain ? h('button', { cls: 'btn btn--go', text: 'Chơi lại', onclick: () => g.again() }) : null,
          s.canAgain ? h('button', { cls: 'btn btn--ghost', text: 'Về sảnh', onclick: () => g.toHub() }) : null,
          s.canContinue ? h('button', { cls: 'btn btn--go', text: 'Tiếp tục', onclick: () => g.toHub() }) : null,
        ),
      ),
      hintBar(s.canAgain ? [['←→', 'Chọn'], ['Enter', 'Xác nhận']] : [['Enter', 'Tiếp tục']]),
    );
    this.el.querySelector<HTMLElement>('.btn--go')?.focus();
  }
}
