/** 충돌 격자 · 결정적 난수 (마을·아레나 공용) */
import { COLLISION_CELL, FOOT_H, FOOT_W } from './constants';

// ---------------------------------------------------------------- 충돌 격자

export class CollisionGrid {
  readonly cols: number;
  readonly rows: number;
  readonly data: Uint8Array;
  constructor(readonly worldW: number, readonly worldH: number, readonly cell = COLLISION_CELL) {
    this.cols = Math.ceil(worldW / cell);
    this.rows = Math.ceil(worldH / cell);
    this.data = new Uint8Array(this.cols * this.rows);
  }
  private fillRect(x: number, y: number, w: number, h: number, v: 0 | 1) {
    const c0 = Math.max(0, Math.floor(x / this.cell));
    const r0 = Math.max(0, Math.floor(y / this.cell));
    const c1 = Math.min(this.cols - 1, Math.floor((x + w - 0.001) / this.cell));
    const r1 = Math.min(this.rows - 1, Math.floor((y + h - 0.001) / this.cell));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.data[r * this.cols + c] = v;
  }
  blockRect(x: number, y: number, w: number, h: number) {
    this.fillRect(x, y, w, h, 1);
  }
  clearRect(x: number, y: number, w: number, h: number) {
    this.fillRect(x, y, w, h, 0);
  }
  blockedAt(px: number, py: number): boolean {
    if (px < 0 || py < 0 || px >= this.worldW || py >= this.worldH) return true;
    return this.data[Math.floor(py / this.cell) * this.cols + Math.floor(px / this.cell)] === 1;
  }
  /** 발 박스(캐릭터 좌표 기준)가 놓일 수 있는지 */
  canStand(x: number, y: number): boolean {
    const l = x - FOOT_W / 2;
    const r = x + FOOT_W / 2 - 0.01;
    const t = y - FOOT_H;
    const b = y - 0.01;
    for (let py = t; ; py = Math.min(py + this.cell, b)) {
      for (let px = l; ; px = Math.min(px + this.cell, r)) {
        if (this.blockedAt(px, py)) return false;
        if (px >= r) break;
      }
      if (py >= b) break;
    }
    return true;
  }
  /** 축 분리 이동 — 벽을 따라 미끄러지듯 움직입니다 */
  move(x: number, y: number, dx: number, dy: number): { x: number; y: number } {
    let nx = x;
    let ny = y;
    if (dx !== 0) {
      if (this.canStand(x + dx, y)) nx = x + dx;
      else {
        // 모서리에 살짝 걸렸을 때 자연스럽게 비켜가기
        for (const nudge of [2, -2, 4, -4]) {
          if (this.canStand(x + dx, y + nudge) && this.canStand(x, y + nudge)) {
            nx = x + dx;
            ny = y + nudge * 0.5;
            break;
          }
        }
      }
    }
    if (dy !== 0) {
      if (this.canStand(nx, ny + dy)) ny = ny + dy;
      else {
        for (const nudge of [2, -2, 4, -4]) {
          if (this.canStand(nx + nudge, ny + dy) && this.canStand(nx + nudge, ny)) {
            ny = ny + dy;
            nx = nx + nudge * 0.5;
            break;
          }
        }
      }
    }
    return { x: nx, y: ny };
  }
  /** (x,y) 에서 가장 가까운 설 수 있는 위치 */
  nearest(x: number, y: number, maxR = 72): { x: number; y: number } | null {
    if (this.canStand(x, y)) return { x, y };
    for (let r = 2; r <= maxR; r += 2) {
      let best: { x: number; y: number; d: number } | null = null;
      const steps = Math.max(8, Math.round(r * 1.5));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const cx = Math.round(x + Math.cos(a) * r);
        const cy = Math.round(y + Math.sin(a) * r);
        if (!this.canStand(cx, cy)) continue;
        const d = Math.hypot(cx - x, cy - y);
        if (!best || d < best.d) best = { x: cx, y: cy, d };
      }
      if (best) return { x: best.x, y: best.y };
    }
    return null;
  }
}

// ---------------------------------------------------------------- 결정적 난수

export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
