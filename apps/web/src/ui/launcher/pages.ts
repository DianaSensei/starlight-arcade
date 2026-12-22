import { GAMES } from '../../games';
import { ago, QUALITY_PIXEL_CAP, type Look, type Quality, type Settings } from '../../store';
import { h } from '../dom';
import { face } from '../face';
import type { LauncherCtx } from './ctx';
import { joinBox, segments, toggle } from './parts';

export function joinPage(ctx: LauncherCtx): HTMLElement {
  return h('div', { cls: 'page' }, h('p', { cls: 'soft', text: 'Nhập mã mà bạn bè gửi cho bạn: 3 đến 8 chữ hoặc số.' }), joinBox(ctx));
}

export function friendsPage(ctx: LauncherCtx): HTMLElement {
  const list = ctx.store.recent;
  if (list.length === 0) return h('div', { cls: 'page' }, h('p', { cls: 'empty', text: 'Chưa có ai. Chơi cùng ai một lần là họ hiện ở đây.' }));
  return h('div', { cls: 'page' },
    h('p', { cls: 'soft', text: 'Những người bạn đã chơi cùng, lưu trên máy này.' }),
    h('div', { cls: 'list' }, ...list.map((x) => h('div', { cls: 'friend' }, face(x.color), h('b', { cls: 'grow', text: x.name }), h('span', { cls: 'soft', text: `${x.met} lần · ${ago(x.lastSeen, ctx.now())}` })))));
}

const QUALITY: readonly { id: Quality; label: string }[] = [{ id: 'low', label: 'Thấp' }, { id: 'normal', label: 'Vừa' }, { id: 'high', label: 'Cao' }];
const LOOK: readonly { id: Look; label: string }[] = [{ id: 'plaza', label: 'Quảng trường' }, { id: 'stage', label: 'Sân khấu' }];

const setting = (title: string, note: string, control: HTMLElement) => h('div', { cls: 'setting' }, h('div', { cls: 'grow' }, h('b', { text: title }), h('p', { cls: 'soft', text: note })), control);
const key = (k: string, d: string) => h('div', { cls: 'keyrow' }, h('kbd', { text: k }), h('span', { text: d }));

export function settingsPage(ctx: LauncherCtx): HTMLElement {
  const s = ctx.store.settings;
  // The page is drawn again after a change; the focus stays on the control that made it.
  const buttons = () => [...document.querySelectorAll<HTMLElement>('.sheet button')];
  const set = (v: Partial<Settings>) => {
    const at = buttons().indexOf(document.activeElement as HTMLElement);
    ctx.store.setSettings(v);
    ctx.go({ page: 'settings' });
    buttons()[at]?.focus();
  };
  return h('div', { cls: 'page' },
    h('div', { cls: 'list' },
      setting('Màn hình chính', 'Quảng trường: đi bộ tới cổng từng game. Sân khấu: một sàn đấu lớn của game đang chọn. Đổi xong, trang tải lại.', segments(LOOK, s.look, (look) => {
        if (look === s.look) return;
        ctx.store.setSettings({ look });
        location.reload();
      })),
      setting('Độ nét', `Vẽ tối đa ${String(QUALITY_PIXEL_CAP[s.quality]).replace('.', ',')} điểm ảnh cho mỗi điểm màn hình. Mức thấp cũng bớt hiệu ứng.`, segments(QUALITY, s.quality, (quality) => set({ quality }))),
      setting('Âm thanh', 'Tiếng bấm nút và tiếng trong trận.', toggle(s.sound, 'Âm thanh', () => set({ sound: !s.sound }))),
      setting('Hiện fps và ping', 'Ở góc dưới bên phải khi đang chơi.', toggle(s.showFps, 'Hiện fps và ping', () => set({ showFps: !s.showFps })))),
    h('h2', { cls: 'page__sub', text: 'Phím bấm' }),
    h('div', { cls: 'keys' }, key('W A S D hoặc mũi tên', 'Chạy'), key('Space', 'Đẩy, sút bóng'), key('Shift', 'Lướt'), key('Enter hoặc R', 'Sẵn sàng, chơi lại'), key(`1 – ${GAMES.length}`, 'Chọn game trong phòng (chủ phòng)'), key('Esc', 'Tạm dừng, đóng bảng')));
}
