/** 참가자 화면이 함께 쓰는 것들: 서버 연결 · 상태 · 알림 · 창 열기 */
import type { LvReq } from '../../../shared/level';
import type { Network } from '../net/Network';
import type { WorldStore } from '../state/WorldStore';
import { h } from './dom';
import { Sheet } from './Sheet';

export class App {
  readonly root: HTMLElement;
  private toasts: HTMLElement;
  private current: Sheet | null = null;
  /** 마을 화면 없이 메뉴만 쓰는 간편 모드 */
  lite = false;
  /** 지금 서 있는 곳에서 사진 찍기 (마을·갤러리·간편 모드마다 다름) */
  openPhoto: () => void = () => this.toast('지금은 사진을 찍을 수 없어요.');

  constructor(
    parent: HTMLElement,
    readonly store: WorldStore,
    readonly net: Network,
  ) {
    this.root = parent;
    this.toasts = h('div', { class: 'toasts', role: 'status' });
    parent.append(this.toasts);
  }

  toast(text: string, cls = '', ms = 2800) {
    const t = h('div', { class: `toast ${cls}` }, text);
    this.toasts.prepend(t);
    while (this.toasts.children.length > 3) this.toasts.lastElementChild?.remove();
    setTimeout(() => t.remove(), ms);
  }

  /** 요청하고, 실패하면 이유를 알려줌 */
  async lv<T = Record<string, unknown>>(req: LvReq, quiet = false): Promise<(T & { ok: true }) | null> {
    const r = await this.net.lv(req);
    if (!r.ok) {
      if (!quiet) this.toast(r.reason);
      return null;
    }
    return r as T & { ok: true };
  }

  /** 창은 한 번에 하나만 */
  sheet(title: string, sub = '', cls = '', onClose?: () => void): Sheet {
    this.closeSheet();
    const s: Sheet = new Sheet(
      this.root,
      h('h2', { class: 'sheet-title' }, title, sub ? h('small', {}, sub) : null),
      () => {
        if (this.current === s) this.current = null;
        onClose?.();
      },
      cls,
    );
    this.current = s;
    return s;
  }
  track(s: Sheet) {
    this.current = s;
    return s;
  }
  closeSheet() {
    this.current?.close();
    this.current = null;
  }
  get sheetOpen() {
    return !!this.current?.isOpen;
  }
}

/** 창이 열려 있는 동안만 이벤트 듣기 */
export function whileOpen(sheet: Sheet, unsubs: (() => void)[]) {
  const t = setInterval(() => {
    if (sheet.isOpen) return;
    clearInterval(t);
    unsubs.forEach((u) => u());
  }, 300);
}
