import { GAMES, gameInfo } from '../../games';
import { bestGame, type HistoryFilter, type MatchRecord, type Totals } from '../../history';
import { BEAN_HEX } from '../../palette';
import { ago } from '../../store';
import { h } from '../dom';
import { face } from '../face';
import { icon, type IconName } from '../icons';
import type { LauncherCtx } from './ctx';
import { cover, keepTyping, segments } from './parts';

const COLOR_NAME = ['Đỏ', 'Xanh dương', 'Vàng', 'Xanh lá', 'Tím', 'Cam', 'Xanh ngọc', 'Hồng'];

/** The name and the bean. Every change is kept at once. */
function identity(ctx: LauncherCtx): HTMLElement {
  const name = h('input', { cls: 'input', value: ctx.store.profile.name, placeholder: 'Tên của bạn', maxLength: 16 });
  name.setAttribute('aria-label', 'Tên của bạn');
  const portrait = h('div', { cls: 'who__face' });
  const colors = h('div', { cls: 'who__colors' });
  const draw = () => {
    const c = ctx.store.profile.color;
    portrait.replaceChildren(face(c));
    colors.replaceChildren(
      ...BEAN_HEX.map((hex, k) => h('button', { cls: `swatch${c === k ? ' swatch--on' : ''}`, style: { background: hex }, title: COLOR_NAME[k], onclick: () => pick(k) })),
      h('button', { cls: `seg swatch__any${c < 0 ? ' seg--on' : ''}`, text: 'Màu nào cũng được', onclick: () => pick(-1) }),
    );
  };
  const pick = (color: number) => {
    ctx.store.setProfile({ color });
    ctx.changed();
    draw();
    colors.querySelector<HTMLElement>('.swatch--on, .seg--on')?.focus();
  };
  name.addEventListener('input', () => {
    ctx.store.setProfile({ name: name.value });
    ctx.changed();
  });
  name.addEventListener('keydown', (e) => {
    keepTyping(e);
    if (e.key !== 'Enter' || !name.value.trim()) return;
    // The focus moves to a game: without this the same key press would go on and start it.
    e.preventDefault();
    ctx.go({ page: 'home' });
  });
  draw();
  return h('div', { cls: 'who' }, portrait, name, colors, h('p', { cls: 'soft', text: 'Trùng màu với người vào trước thì phòng đổi màu cho bạn.' }));
}

function numbers(t: Totals): HTMLElement {
  const line = (label: string, value: string) => h('div', { cls: 'numbers__row' }, h('span', { text: label }), h('b', { cls: 'big num', text: value }));
  const best = bestGame(t);
  return h('div', { cls: 'numbers' },
    line('Ván đã chơi', String(t.rounds)),
    line('Tỉ lệ thắng', t.rounds > 0 ? `${Math.round((t.wins / t.rounds) * 100)}%` : '–'),
    line('Chuỗi thắng dài nhất', String(t.bestStreak)),
    h('div', { cls: 'numbers__title', text: 'Thắng theo game' }),
    h('div', { cls: 'bars' }, ...GAMES.map((g) => {
      const s = t.games[g.id];
      const rate = s && s.rounds > 0 ? s.wins / s.rounds : 0;
      const title = s ? `${g.name}: thắng ${s.wins}/${s.rounds} ván` : `${g.name}: chưa chơi`;
      return h('div', { cls: `bar${s ? '' : ' bar--none'}`, title },
        h('span', { cls: 'bar__value num', text: s ? `${Math.round(rate * 100)}%` : '–' }), h('span', { cls: 'bar__track' }, h('span', { cls: 'bar__fill', style: { height: `${Math.round(rate * 100)}%`, background: g.accent } })), icon(g.icon, title));
    })),
    best ? h('p', { cls: 'soft', text: `Mạnh nhất ở ${gameInfo(best).name}` }) : null);
}

const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** "Thắng", "3/4", or how a team did. */
function outcome(r: MatchRecord): string {
  if (r.won) return 'Thắng';
  if (r.players.length < 2) return 'Xong';
  if (r.players.some((p) => p.team >= 0)) return r.players.every((p) => p.place === 1) ? 'Hoà' : 'Thua';
  return `${r.place}/${r.players.length}`;
}

/** One round: a line that opens to the whole ranking. */
function round(ctx: LauncherCtx, r: MatchRecord): HTMLElement {
  const def = gameInfo(r.game);
  // In the survival games everybody but the winner falls once: not worth saying.
  const falls = def.byScore || r.game === 'soccer' ? r.falls : null;
  const more = [r.value, r.kos ? `đẩy rơi ${r.kos}` : '', falls ? `rơi ${falls} lần` : '', r.seconds !== null ? clock(r.seconds) : ''].filter(Boolean).join(' · ');
  const people = r.players.slice(0, 6);
  const detail = h('div', { cls: 'past__detail' });
  detail.style.display = 'none';
  const head = h('button', { cls: 'past__head', onclick: () => {
    const open = detail.style.display === 'none';
    if (open && !detail.firstChild) detail.append(...ranking(r));
    detail.style.display = open ? '' : 'none';
    head.setAttribute('aria-expanded', String(open));
  } },
  cover(def, 'cover--m'),
  h('span', { cls: `past__place big${r.won ? ' past__place--won' : ''}`, text: outcome(r) }),
  h('span', { cls: 'grow past__what' }, h('b', { text: def.name }), h('span', { cls: 'soft', text: more })),
  h('span', { cls: 'past__people' }, ...people.map((p) => face(p.color, p.team))),
  h('span', { cls: 'past__when soft' }, h('span', { text: ago(r.at, ctx.now()) }), h('span', { text: [r.company === 'bots' ? 'Với máy' : 'Với bạn bè', r.cup].filter(Boolean).join(' · ') })));
  head.setAttribute('aria-expanded', 'false');
  return h('div', { cls: 'past' }, head, detail);
}

function ranking(r: MatchRecord): HTMLElement[] {
  const rows = r.players.map((p) =>
    h('div', { cls: `rank${p.me ? ' rank--me' : ''}` }, h('span', { cls: 'rank__place num', text: String(p.place) }), face(p.color, p.team), h('b', { cls: 'rank__name', text: p.name }), h('span', { cls: 'soft grow', text: p.note }), h('b', { cls: 'num', text: p.value })));
  return [...rows, ...(r.awards.length ? [h('div', { cls: 'row row--wrap past__awards' }, ...r.awards.map((a) => h('span', { cls: 'tag', title: a.note }, icon('crown'), `${a.title}: ${a.name}`)))] : [])];
}

const FILTERS: readonly { id: HistoryFilter; label: string; icon?: IconName }[] = [{ id: 'all', label: 'Tất cả' }, { id: 'friends', label: 'Với bạn bè' }, { id: 'bots', label: 'Với máy' }];

/** Who you are and how you have done: the name and colour, the numbers, and every round kept on this machine. */
export function profilePage(ctx: LauncherCtx): HTMLElement {
  const fresh = ctx.store.profile.name === '';
  const page = h('div', { cls: 'page profile' });
  const stats = h('div', {});
  const log = h('div', { cls: 'profile__log' });
  const show = (f: HistoryFilter, refocus = false) => {
    const list = ctx.history.list(f);
    stats.replaceChildren(numbers(ctx.history.totals(f)));
    const bar = segments(FILTERS, f, (n) => show(n, true));
    log.replaceChildren(
      h('div', { cls: 'row' }, h('h2', { cls: 'page__sub grow', text: 'Lịch sử' }), bar),
      ctx.history.works ? '' : h('p', { cls: 'empty', text: 'Máy này không cho lưu lịch sử. Các trận sẽ mất khi bạn đóng trang.' }),
      list.length ? h('div', { cls: 'pasts' }, ...list.map((r) => round(ctx, r))) : h('p', { cls: 'empty', text: f === 'all' ? 'Chưa có trận nào. Chơi xong một ván là có.' : 'Chưa có trận nào ở mục này.' }),
    );
    if (refocus) bar.querySelector<HTMLElement>('.seg--on')?.focus();
  };
  if (fresh) {
    // The first visit: only the name and the colour, and a way on.
    page.classList.add('profile--new');
    page.append(identity(ctx), h('button', { cls: 'btn btn--go btn--big', text: 'Xong', onclick: () => (ctx.store.profile.name ? ctx.go({ page: 'home' }) : ctx.toast('Hãy đặt tên của bạn trước.')) }));
    return page;
  }
  show('all');
  page.append(h('div', { cls: 'profile__me' }, identity(ctx), stats), log);
  return page;
}
