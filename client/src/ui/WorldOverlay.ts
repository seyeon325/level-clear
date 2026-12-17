/**
 * 캔버스 위에 띄우는 DOM 레이어: 이름표, 말풍선, 구역 라벨.
 * 한글을 픽셀 확대 없이 선명하게 보여주기 위해 DOM 으로 그립니다.
 */
import { gradeLabel } from '../../../shared/foods';
import type { Zone } from '../../../shared/map';
import type { PlayerInfo } from '../../../shared/protocol';
import { LOOKS } from '../game/art/characters';
import { ICON } from './dom';

interface Plate {
  el: HTMLDivElement;
  bubble: HTMLDivElement | null;
  bubbleTimer: number;
  wx: number;
  wy: number;
  w: number;
  h: number;
  sx: number;
  sy: number;
  lift: number;
  /** 모자 높이만큼 이름표를 더 올림 */
  extra: number;
  self: boolean;
  /** 붐벼서 이름표를 잠시 감춤 */
  hid: boolean;
}

export interface CameraLike {
  worldView: { x: number; y: number; width: number; height: number };
  zoom: number;
  /** 캔버스 안에서 카메라 뷰포트의 위치 */
  x: number;
  y: number;
}

const HEAD_OFFSET = 20; // 발에서 머리 위까지(px, 월드 단위)
const TALL_HATS = new Set(['reindeer', 'snowman', 'elf', 'santa', 'tree', 'shako', 'halo', 'gift', 'pom', 'gradcap']);

export class WorldOverlay {
  readonly root: HTMLDivElement;
  private plates = new Map<number, Plate>();
  private zoneEls: { el: HTMLDivElement; x: number; y: number }[] = [];
  private pops: { el: HTMLDivElement; x: number; y: number }[] = [];

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'world-overlay';
    parent.appendChild(this.root);
  }

  upsert(info: PlayerInfo, isSelf: boolean) {
    let p = this.plates.get(info.id);
    if (!p) {
      const el = document.createElement('div');
      el.className = 'plate';
      this.root.appendChild(el);
      p = { el, bubble: null, bubbleTimer: 0, wx: info.x, wy: info.y, w: 0, h: 0, sx: 0, sy: 0, lift: 0, extra: 0, self: isSelf, hid: false };
      this.plates.set(info.id, p);
    }
    const hat = LOOKS[info.look]?.hat;
    p.extra = hat === 'bunny' ? 6 : hat && TALL_HATS.has(hat) ? 3 : 0;
    const el = p.el;
    el.classList.toggle('self', isSelf);
    el.classList.toggle('senior', info.role === 'senior');
    el.classList.toggle('junior', info.role === 'junior');
    el.classList.toggle('away', info.status === 'away');
    el.replaceChildren();
    // [학년] 표시 — 색과 아이콘으로 선배/후배 구분
    const badge = document.createElement('span');
    badge.className = 'plate-role';
    badge.title = info.role === 'senior' ? '선배' : '후배';
    const ico = document.createElement('i');
    ico.innerHTML = info.role === 'senior' ? ICON.crown : ICON.sprout;
    badge.append(ico, gradeLabel(info.grade, info.gradeText));
    el.classList.toggle('gone', !!info.game);
    const name = document.createElement('span');
    name.className = 'plate-name';
    name.textContent = info.nickname;
    el.append(badge, name);
    if (info.vr) {
      const t = document.createElement('span');
      t.className = 'plate-vr';
      t.textContent = 'VR';
      t.title = 'VR PLAYER';
      el.append(t);
    }
    if (info.status === 'away') {
      const s = document.createElement('span');
      s.className = 'plate-away';
      s.textContent = '연결 끊김';
      el.append(s);
    }
    p.w = 0; // 다음 렌더에서 다시 측정
  }

  /** 표시 설정 (이름표·말풍선 숨기기) */
  setHidden(o: { names: boolean; bubbles: boolean }) {
    this.root.classList.toggle('hide-names', o.names);
    this.root.classList.toggle('hide-bubbles', o.bubbles);
  }

  /** 월드 위치에 잠깐 떠오르는 쪽지 (새 게시물 알림) */
  pop(wx: number, wy: number, text: string, color = '#fff1a8') {
    const el = document.createElement('div');
    el.className = 'world-pop';
    el.style.setProperty('--bg', color);
    el.textContent = text;
    this.root.appendChild(el);
    this.pops.push({ el, x: wx, y: wy });
    setTimeout(() => el.classList.add('out'), 4200);
    setTimeout(() => {
      el.remove();
      this.pops = this.pops.filter((p) => p.el !== el);
    }, 4700);
  }

  /** 머리 위 짧은 말풍선 */
  bubble(id: number, text: string, ms = 1800, cls = '') {
    const p = this.plates.get(id);
    if (!p) return;
    if (!p.bubble) {
      p.bubble = document.createElement('div');
      p.bubble.className = 'bubble';
      this.root.appendChild(p.bubble);
    }
    p.bubble.textContent = text;
    p.bubble.className = `bubble ${cls}`;
    p.bubble.classList.remove('out');
    clearTimeout(p.bubbleTimer);
    p.bubbleTimer = window.setTimeout(() => {
      p.bubble?.classList.add('out');
      p.bubbleTimer = window.setTimeout(() => {
        p.bubble?.remove();
        p.bubble = null;
      }, 300);
    }, ms);
  }

  remove(id: number) {
    const p = this.plates.get(id);
    if (!p) return;
    p.el.remove();
    p.bubble?.remove();
    clearTimeout(p.bubbleTimer);
    this.plates.delete(id);
  }

  clear() {
    for (const id of [...this.plates.keys()]) this.remove(id);
  }

  setWorldPos(id: number, x: number, y: number) {
    const p = this.plates.get(id);
    if (p) {
      p.wx = x;
      p.wy = y;
    }
  }

  addZoneLabels(zones: Zone[]) {
    for (const z of zones) {
      const el = document.createElement('div');
      el.className = `zone-label ${z.id === 'expo' ? 'expo' : ''}`;
      const name = document.createElement('span');
      name.textContent = z.name;
      el.append(name);
      this.root.appendChild(el);
      this.zoneEls.push({ el, x: z.label.x, y: z.label.y });
    }
  }

  render(cam: CameraLike, viewW: number, viewH: number) {
    const v = cam.worldView;
    const z = cam.zoom;
    const list: Plate[] = [];
    for (const p of this.plates.values()) {
      if (!p.w) {
        p.w = p.el.offsetWidth;
        p.h = p.el.offsetHeight;
      }
      p.sx = (p.wx - v.x) * z + cam.x;
      p.sy = (p.wy - HEAD_OFFSET - p.extra - v.y) * z + cam.y;
      p.lift = 0;
      const visible = p.sx > -80 && p.sx < viewW + 80 && p.sy > -40 && p.sy < viewH + 60;
      p.el.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) list.push(p);
    }
    // 붐비면 가까운 사람 이름부터: 나는 항상, 멀리 있는 사람은 감춤 (경계에서 깜빡이지 않게 여유를 둠)
    const me = list.find((p) => p.self);
    const ox = me ? me.sx : viewW / 2;
    const oy = me ? me.sy : viewH / 2;
    const dist = (p: Plate) => Math.hypot(p.sx - ox, p.sy - oy) * (p.hid ? 1.12 : 1);
    const keep = me ? 12 : 26;
    const rank = list.map((p) => ({ p, d: dist(p) })).sort((a, b) => Number(b.p.self) - Number(a.p.self) || a.d - b.d);
    rank.forEach((r, i) => (r.p.hid = i >= keep));
    const shown = rank.slice(0, keep).map((r) => r.p);
    // 이름표끼리 겹치면 위로 쌓기 (나 먼저, 그다음 아래쪽 캐릭터)
    shown.sort((a, b) => Number(b.self) - Number(a.self) || b.sy - a.sy);
    for (let i = 0; i < shown.length; i++) {
      const a = shown[i];
      for (let guard = 0; guard < 6; guard++) {
        let bumped = false;
        for (let j = 0; j < i; j++) {
          const b = shown[j];
          if (b.hid) continue;
          const ay = a.sy - a.lift;
          const by = b.sy - b.lift;
          if (Math.abs(a.sx - b.sx) < (a.w + b.w) / 2 + 2 && Math.abs(ay - by) < a.h + 1) {
            a.lift = a.sy - (by - a.h - 1);
            bumped = true;
          }
        }
        if (!bumped) break;
      }
      // 세 줄 넘게 쌓이면 누구 이름인지 알 수 없으니 감춤
      if (!a.self && a.lift > (a.h + 1) * 2.5) {
        a.hid = true;
        a.lift = 0;
      }
    }
    for (const p of list) {
      if (p.hid) p.el.style.visibility = 'hidden';
      const top = Math.round(p.sy - p.h - p.lift);
      p.el.style.transform = `translate3d(${Math.round(p.sx - p.w / 2)}px, ${top}px, 0)`;
      p.el.classList.toggle('stacked', p.lift > 0);
      if (p.bubble) p.bubble.style.transform = `translate3d(${Math.round(p.sx)}px, ${top - 4}px, 0) translate(-50%, -100%)`;
    }
    for (const pp of this.pops)
      pp.el.style.transform = `translate3d(${Math.round((pp.x - v.x) * z + cam.x)}px, ${Math.round((pp.y - v.y) * z + cam.y)}px, 0) translate(-50%, -100%)`;
    for (const zl of this.zoneEls) {
      zl.el.style.transform = `translate3d(${Math.round((zl.x - v.x) * z + cam.x)}px, ${Math.round((zl.y - v.y) * z + cam.y)}px, 0) translate(-50%, -50%)`;
    }
  }

  destroy() {
    this.root.remove();
  }
}
