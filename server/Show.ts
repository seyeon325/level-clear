/** 행사 진행기: 럭키 드로우 연출 단계 · 엔딩 시퀀스 (모두 서버 시각 기준이라 모든 화면이 함께 움직임) */
import {
  DRAW_IDLE, DRAW_ROLL_MS, ENDING_MS, ENDING_OFF, ENDING_ORDER, wishMs, workSceneMs,
  type DrawState, type EndingPhase, type EndingState, type EndingWork, type Winner, type Wish,
} from '../shared/level';
import type { LevelStore } from './LevelStore';

export interface ShowHooks {
  changed(): void;
  /** 엔딩에 쓸 목록을 모두에게 */
  lists(wishes: Wish[], works: EndingWork[]): void;
  /** 모든 방을 닫고 중앙 광장으로 */
  gather(): void;
  began(): void;
  ended(): void;
  won(no: number): void;
}

export class Show {
  draw: DrawState = { ...DRAW_IDLE };
  ending: EndingState;
  wishes: Wish[] = [];
  works: EndingWork[] = [];
  private drawTimer: NodeJS.Timeout | null = null;
  private timer: NodeJS.Timeout | null = null;
  private pausedLeft = 0;

  constructor(private store: LevelStore, private hooks: ShowHooks) {
    this.ending = { ...ENDING_OFF, ...store.d.ending };
    this.syncDraw();
  }

  // ---------------------------------------------------------------- 럭키 드로우

  syncDraw() {
    this.draw = { ...this.draw, winners: this.visibleWinners(), pool: this.store.pool().length, locked: this.store.d.drawPool !== null };
  }
  /** 굴러가는 동안에는 이번 당첨자를 어디에도 보내지 않음 */
  private hiddenWinner: number | null = null;
  private visibleWinners(): Winner[] {
    return this.store.winners().filter((w) => w.id !== this.hiddenWinner);
  }

  ready(rank: 1 | 2 | 3): string | null {
    if (this.draw.phase === 'rolling') return '추첨이 진행 중이에요.';
    this.draw = { ...this.draw, phase: 'ready', rank, winner: null };
    this.syncDraw();
    this.hooks.changed();
    return null;
  }
  go(): string | null {
    if (this.draw.phase === 'rolling') return '추첨이 진행 중이에요.';
    if (this.store.d.drawPool === null) return '먼저 ‘자격 확정’을 눌러 추첨 대상을 확정해주세요.';
    const r = this.store.draw(this.draw.rank);
    if (!r.ok) return r.reason;
    this.hiddenWinner = r.winner.id;
    this.draw = { ...this.draw, phase: 'rolling', startedAt: Date.now(), winner: null };
    this.syncDraw();
    this.hooks.changed();
    this.drawTimer = setTimeout(() => {
      this.hiddenWinner = null;
      this.draw = { ...this.draw, phase: 'reveal', winner: r.winner };
      this.syncDraw();
      this.hooks.changed();
      this.hooks.won(r.winner.no);
    }, DRAW_ROLL_MS);
    return null;
  }
  list() {
    if (this.draw.phase === 'rolling') return;
    this.draw = { ...this.draw, phase: 'list', winner: null };
    this.syncDraw();
    this.hooks.changed();
  }
  voided(id: number) {
    if (this.draw.winner?.id === id) this.draw = { ...this.draw, phase: 'ready', winner: null };
    this.syncDraw();
    this.hooks.changed();
  }

  // ---------------------------------------------------------------- 엔딩

  private setPhase(phase: EndingPhase, idx = -1) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const was = this.ending.phase;
    this.ending = { ...this.ending, phase, at: Date.now(), idx, paused: false, total: phase === 'works' ? this.works.length : phase === 'msgs' ? this.wishes.length : 0 };
    if ((was === 'off' || was === 'soon') && phase !== 'soon' && !this.ending.preview) this.hooks.gather();
    this.schedule(this.sceneMs());
    this.hooks.changed();
  }
  /** 지금 장면이 자동으로 넘어갈 때까지의 시간 (null = 머무름) */
  private sceneMs(): number | null {
    const e = this.ending;
    switch (e.phase) {
      case 'soon': return ENDING_MS.soon;
      case 'expo': return ENDING_MS.expo;
      case 'montage': return ENDING_MS.montage;
      case 'gather': return ENDING_MS.gather;
      case 'tree': return ENDING_MS.tree;
      case 'fire': return ENDING_MS.fire;
      case 'works': return this.works[e.idx] ? workSceneMs(this.works[e.idx], e.workMs) : 0;
      case 'msgs': return this.wishes[e.idx] ? wishMs(this.wishes[e.idx].text, e.perMs) : 0;
      default: return null;
    }
  }
  private schedule(ms: number | null) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    // 안내(soon)와 짧은 연출은 수동 모드에서도 자동으로 이어짐. 메시지·작품은 수동 모드에서 사회자가 넘김
    const manualStop = !this.ending.auto && this.ending.phase !== 'soon';
    if (ms === null || manualStop || this.ending.paused) return;
    this.timer = setTimeout(() => this.next(), ms);
  }

  start(preview = false, from: EndingPhase = 'soon') {
    this.wishes = this.store.endingWishes();
    this.works = this.store.endingWorks();
    this.ending = { ...this.ending, ...this.store.d.ending, preview };
    this.hooks.lists(this.wishes, this.works);
    if (!preview) this.hooks.began();
    this.setPhase(from, from === 'works' || from === 'msgs' ? 0 : -1);
  }
  next() {
    const e = this.ending;
    if (e.phase === 'off') return;
    if (e.phase === 'works' && e.idx + 1 < this.works.length) return this.setPhase('works', e.idx + 1);
    if (e.phase === 'msgs' && e.idx + 1 < this.wishes.length) return this.setPhase('msgs', e.idx + 1);
    this.skip();
  }
  /** 다음 구간으로 (비어 있는 구간은 건너뜀) */
  skip() {
    const i = ENDING_ORDER.indexOf(this.ending.phase);
    for (let k = i + 1; k < ENDING_ORDER.length; k++) {
      const p = ENDING_ORDER[k];
      if (p === 'works' && !this.works.length) continue;
      if (p === 'msgs' && !this.wishes.length) continue;
      return this.setPhase(p, p === 'works' || p === 'msgs' ? 0 : -1);
    }
  }
  prev() {
    const e = this.ending;
    if ((e.phase === 'works' || e.phase === 'msgs') && e.idx > 0) return this.setPhase(e.phase, e.idx - 1);
    const i = ENDING_ORDER.indexOf(e.phase);
    for (let k = i - 1; k >= 1; k--) {
      const p = ENDING_ORDER[k];
      if (p === 'works' && !this.works.length) continue;
      if (p === 'msgs' && !this.wishes.length) continue;
      return this.setPhase(p, p === 'works' ? this.works.length - 1 : p === 'msgs' ? this.wishes.length - 1 : -1);
    }
  }
  jump(p: EndingPhase) {
    if (this.ending.phase === 'off') return this.start(false, p);
    this.setPhase(p, p === 'works' || p === 'msgs' ? 0 : -1);
  }
  pause(v: boolean) {
    const e = this.ending;
    if (e.phase === 'off' || e.paused === v) return;
    if (v) {
      this.pausedLeft = Math.max(800, (this.sceneMs() ?? 0) - (Date.now() - e.at));
      this.ending = { ...e, paused: true };
      this.schedule(null);
    } else {
      this.ending = { ...e, paused: false };
      this.schedule(this.sceneMs() === null ? null : this.pausedLeft);
    }
    this.hooks.changed();
  }
  replay() {
    this.setPhase(this.ending.phase === 'off' ? 'expo' : this.ending.phase, this.ending.idx);
  }
  set(o: { auto?: boolean; perMs?: number; workMs?: number }) {
    const d = this.store.d.ending;
    if (typeof o.auto === 'boolean') d.auto = o.auto;
    if (Number.isFinite(o.perMs)) d.perMs = Math.min(15_000, Math.max(1500, o.perMs!));
    if (Number.isFinite(o.workMs)) d.workMs = Math.min(15_000, Math.max(1500, o.workMs!));
    this.store.save();
    this.ending = { ...this.ending, ...d };
    if (this.ending.phase !== 'off' && !this.ending.paused) {
      const left = this.sceneMs();
      this.schedule(left === null ? null : Math.max(500, left - (Date.now() - this.ending.at)));
    }
    this.hooks.changed();
  }
  end() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const was = this.ending;
    this.ending = { ...ENDING_OFF, ...this.store.d.ending };
    if (was.phase !== 'off' && !was.preview) this.hooks.ended();
    this.hooks.changed();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    if (this.drawTimer) clearTimeout(this.drawTimer);
  }
}
