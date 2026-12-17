/**
 * 메인 광장 씬: 맵 렌더링, 내 캐릭터 이동/전송, 다른 참가자 보간, 카메라,
 * 장소·좌석·음식 상호작용 감지.
 * mode 'player' = 참가자 화면 / 'screen' = 운영자 관전 화면
 */
import Phaser from 'phaser';
import { CAMPFIRE_R, ICE_SPEED, MOVE_SPEED, SEAT_RANGE, SEND_HZ, WORLD_H, WORLD_W } from '../../../../shared/constants';
import type { FxEvent } from '../../../../shared/protocol';
import { sfx } from '../../audio/Sound';
import { onIce, placeAt, TREE, WORLD, zoneAt, type Place, type Zone } from '../../../../shared/map';
import type { Dir, FoodId, PlayerInfo } from '../../../../shared/protocol';
import type { Network } from '../../net/Network';
import type { WorldStore } from '../../state/WorldStore';
import type { WorldOverlay } from '../../ui/WorldOverlay';
import { LIGHT_SCALE } from '../art/ground';
import { BIG_TREE, ORNAMENTS, propTextureKey } from '../art/props';
import { Avatar } from '../entities/Avatar';
import type { InputController } from '../InputController';
import { drawTreeDeco, registerStaticTextures } from '../textures';

/** 지금 할 수 있는 상호작용 (HUD 버튼 표시용) */
export interface InteractState {
  /** 이용할 수 있는 장소 (전시장·푸드코트·게임 방 …) */
  place: Place | null;
  food: FoodId | null;
  eating: boolean;
  /** 가장 가까운 빈 좌석 */
  seat: { id: string; kind: string; d: number } | null;
  /** 앉아 있는 좌석 */
  seated: { id: string; kind: string } | null;
  /** 근처 4인 테이블이 꽉 참 */
  tableFull: boolean;
  /** 내 자리 앞 테이블에 놓인 음식 */
  tableFood: FoodId | null;
  inFire: boolean;
  /** 가장 가까운 다른 참가자 */
  player: { id: number; name: string; d: number } | null;
  following: number | null;
  frozen: boolean;
}

export interface GameContext {
  mode: 'player' | 'screen';
  store: WorldStore;
  net: Network;
  overlay: WorldOverlay;
  input?: InputController;
  onZoneChange?: (zone: Zone | null) => void;
  onInteract?: (s: InteractState) => void;
  onPlaceTap?: (p: Place) => void;
  onPlayerTap?: (id: number) => void;
  /** 관전 화면: 추적 대상이 사라졌을 때 */
  onTrackLost?: () => void;
  onReady?: () => void;
}

export type ScreenCamMode = 'all' | 'follow' | 'track' | 'free' | 'photo';

const SEP_RADIUS = 9;

/** 조작이 멈췄을 때 (버튼 없음) */
const FROZEN_STATE: InteractState = {
  place: null, food: null, eating: false, seat: null, seated: null, tableFull: false, tableFood: null, inFire: false, player: null, following: null, frozen: true,
};

export class WorldScene extends Phaser.Scene {
  private ctx!: GameContext;
  private avatars = new Map<number, Avatar>();
  private self: Avatar | null = null;
  private sendAcc = 0;
  private lastSent = { x: NaN, y: NaN, dir: 0 as Dir, moving: false };
  private zone: Zone | null = null;
  private interactKey = '';
  private unsubs: (() => void)[] = [];
  screenCamMode: ScreenCamMode = 'all';
  trackId: number | null = null;
  private freeCam = { x: WORLD_W / 2, y: WORLD_H / 2, z: 0 };
  private tableImgs = new Map<string, Phaser.GameObjects.Image>();
  private treeGlow: Phaser.GameObjects.Image | null = null;
  /** 이벤트 연출용 카메라 목표 (발견 장면: 운영자 + 발견자). 관전 화면은 기존 관전 카메라가 이 목표를 따라감 */
  private focus: { x: number; y: number }[] | null = null;
  private focusZoom = 0;

  constructor() {
    super('world');
  }

  init(data: { ctx: GameContext }) {
    this.ctx = data.ctx;
  }

  create() {
    registerStaticTextures(this);
    this.buildWorld();

    const cam = this.cameras.main;
    cam.setRoundPixels(false); // 아래 followSelf 에서 화면 1px 단위로 직접 맞춤
    cam.setBackgroundColor('#1b2433');
    if (this.ctx.mode === 'player') cam.setBounds(0, 0, WORLD_W, WORLD_H);
    this.applyZoom();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.applyZoom, this);

    const { store } = this.ctx;
    this.unsubs.push(
      store.on('reset', () => this.rebuildAvatars()),
      store.on('join', (info) => this.addAvatar(info, true)),
      store.on('leave', (info) => this.removeAvatar(info.id)),
      store.on('status', (info, status) => {
        const a = this.avatars.get(info.id);
        a?.setAway(status === 'away');
        this.ctx.overlay.upsert(info, info.id === store.selfId);
      }),
      store.on('correct', (x, y) => {
        if (!this.self) return;
        this.self.setPose(x, y, this.self.dir, false);
        this.lastSent.x = NaN;
      }),
      store.on('patch', (info, patch) => {
        const a = this.avatars.get(info.id);
        if (!a) return;
        if (patch.food !== undefined) a.setFood(patch.food);
        if (patch.seat !== undefined) a.setSeat(patch.seat);
        if (patch.game !== undefined) a.setGone(!!patch.game);
        if (patch.x !== undefined && patch.y !== undefined) {
          const fromX = a.x;
          const fromY = a.y;
          const short = patch.seat === undefined && Math.hypot(patch.x - fromX, patch.y - fromY) < 70;
          if (short && !a.scripted) {
            const tx = patch.x;
            const ty = patch.y;
            a.runScript(180, (t) => ({ x: fromX + (tx - fromX) * t, y: fromY + (ty - fromY) * t, frame: ty < fromY ? 'u3' : 'd3' }));
          }
          a.setPose(patch.x, patch.y, a.dir, false);
          if (a === this.self) this.lastSent.x = NaN;
        }
        this.ctx.overlay.upsert(info, info.id === store.selfId);
      }),
      store.on('eat', (info, food) => {
        this.avatars.get(info.id)?.playEat(food);
      }),
      store.on('emote', (info, kind) => this.avatars.get(info.id)?.showEmote(kind)),
      store.on('pose', (info, kind) => {
        const a = this.avatars.get(info.id);
        if (!a) return;
        a.playPoseAnim(kind);
        if (kind === 'dance') this.dancePuff(a);
      }),
      store.on('fx', (ev) => this.playFx(ev)),
      store.on('table', () => this.drawTableFood()),
      store.on('event', (e, p) => {
        if (e.wishes === p.wishes) return;
        this.lightTree(e.wishes);
        if (e.wishes > p.wishes && this.time.now - this.wishPop > 6000) {
          this.wishPop = this.time.now;
          this.ctx.overlay.pop(WORLD.spots.tree.x, WORLD.spots.tree.y - 120, '새 소원이 걸렸어요', '#f2d08e');
        }
      }),
    );
    this.rebuildAvatars();
    this.drawTableFood();
    this.lightTree(store.ev.wishes);

    this.game.events.on(Phaser.Core.Events.POST_RENDER, this.renderOverlay, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubs.forEach((u) => u());
      this.game.events.off(Phaser.Core.Events.POST_RENDER, this.renderOverlay, this);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.applyZoom, this);
    });
    this.ctx.onReady?.();
  }

  // -------------------------------------------------------------- 월드 구성

  private buildWorld() {
    this.add.image(0, 0, 'ground').setOrigin(0).setDepth(-10000);
    for (const p of WORLD.props) {
      const key = propTextureKey(p.kind, p.label);
      const obj = this.add.image(Math.round(p.x), Math.round(p.y), key);
      obj.setOrigin(0.5, 1).setFlipX(!!p.flip).setDepth(p.flat ? -5000 + p.y : p.y);
      if (p.kind === 'campfire') this.addCampfire(p.x, p.y);
      if (p.kind === 'lamp') this.addGlow(p.x, p.y - 36, 'glow', 0.5, 0.62);
      if (p.kind === 'lantern') this.addGlow(p.x, p.y - 17, 'glow', 0.45, 0.5);
      if (p.kind === 'house') for (const dx of [-25, 24]) this.addGlow(p.x + dx, p.y - 20, p.label === 'vr' ? 'glowCold' : 'glow', 0.32, 0.5);
      if (p.kind === 'stall') this.addGlow(p.x, p.y - 26, 'glow', 0.35, 0.9);
      if (p.kind === 'expo') this.addGlow(p.x, p.y - 22, 'glowCold', 0.3, 1.4);
      if (p.kind === 'house' && p.label !== 'vr' && p.label !== 'arena') this.addSmoke(p.x + 23, p.y - 84);
      if (p.kind === 'bigTree') {
        this.add.image(p.x, p.y, 'treeDeco').setOrigin(0.5, 1).setDepth(p.y + 0.2);
        // 장식은 밤 조명 위에서도 또렷하게
        this.add.image(p.x, p.y, 'treeDeco').setOrigin(0.5, 1).setDepth(8600).setAlpha(0.55).setBlendMode(Phaser.BlendModes.ADD);
        this.treeGlow = this.addGlow(p.x, p.y - 70, 'glow', 0.2, 2.6);
        const star = this.add.image(p.x, p.y - BIG_TREE.h + 10, 'treeStar').setDepth(8610);
        this.tweens.add({ targets: star, scale: 1.12, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
        this.addGlow(p.x, p.y - BIG_TREE.h + 10, 'glow', 0.6, 0.7);
      }
      if (p.kind === 'foodtruck') this.addTruckLights(p.x, p.y);
    }
    this.addRinkFx();
    this.addSnow();
    // 밤: 조명 지도를 곱해서 어둡게
    this.add.image(0, 0, 'night').setOrigin(0).setScale(LIGHT_SCALE).setDepth(8000).setBlendMode(Phaser.BlendModes.MULTIPLY);
    if (this.ctx.mode === 'player')
      for (const pl of WORLD.places) {
        const z = this.add.zone(pl.x, pl.y - 26, 76, 60).setInteractive({ useHandCursor: true });
        this.onTap(z, () => this.self && Math.hypot(this.self.x - pl.x, this.self.y - pl.y) < pl.r + 50 && this.ctx.onPlaceTap?.(pl));
        z.setDepth(-1);
      }
  }

  private addGlow(x: number, y: number, key: string, alpha: number, scale: number) {
    const g = this.add.image(x, y, key).setBlendMode(Phaser.BlendModes.ADD).setAlpha(alpha).setScale(scale);
    g.setDepth(8500);
    this.tweens.add({
      targets: g,
      alpha: alpha * 0.6,
      scale: scale * 0.92,
      duration: 1400 + Math.random() * 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    return g;
  }

  private addCampfire(x: number, y: number) {
    this.add.sprite(x, y - 5, 'flame').setOrigin(0.5, 1).setDepth(y + 0.2).play('flame');
    const glow = this.add
      .image(x, y - 8, 'glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(1.5)
      .setAlpha(0.55)
      .setDepth(8500);
    this.tweens.add({ targets: glow, alpha: 0.35, scale: 1.35, duration: 220, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.add
      .particles(x, y - 12, 'ember', {
        lifespan: { min: 700, max: 1400 },
        speedY: { min: -26, max: -12 },
        speedX: { min: -6, max: 6 },
        scale: { start: 1, end: 0.3 },
        alpha: { start: 1, end: 0 },
        frequency: 220,
        quantity: 1,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(8520);
  }

  private addTruckLights(x: number, y: number) {
    this.addGlow(x - 8, y - 36, 'glow', 0.42, 1.5);
  }

  /** 링크: 원을 그리며 도는 펭귄 두 마리 + 얼음 반짝임 + 알전구 줄 */
  private addRinkFx() {
    const { x: cx, y: cy } = WORLD.spots.rink;
    for (let k = 0; k < 2; k++) {
      const sp = this.add.sprite(cx, cy, 'penguin', 0).setOrigin(0.5, 1).play({ key: 'penguin', startFrame: k });
      const st = { a: k * Math.PI };
      this.tweens.add({
        targets: st,
        a: st.a + Math.PI * 2,
        duration: 15_000,
        repeat: -1,
        onUpdate: () => {
          const y = Math.round(cy + Math.sin(st.a) * 34);
          sp.setPosition(Math.round(cx + Math.cos(st.a) * 64), y).setDepth(y).setFlipX(Math.sin(st.a) < 0);
        },
      });
    }
    // 눈 턱을 따라 놓인 알전구
    const bulbs = this.add.graphics().setDepth(8400);
    const COL = [0xf2cf7a, 0xd4655f, 0xa8dcef, 0x8fc49a];
    for (let k = 0; k < 44; k++) {
      const a = (k / 44) * Math.PI * 2;
      let r = 40;
      while (r < 140 && onIce(cx + Math.cos(a) * r, cy + 2 + Math.sin(a) * r)) r++;
      if (Math.sin(a) < -0.9) continue;
      bulbs.fillStyle(COL[k % 4], 0.25).fillRect(Math.round(cx + Math.cos(a) * (r + 3)) - 2, Math.round(cy + Math.sin(a) * (r + 3)) - 2, 6, 6);
      bulbs.fillStyle(COL[k % 4]).fillRect(Math.round(cx + Math.cos(a) * (r + 3)), Math.round(cy + Math.sin(a) * (r + 3)), 2, 2);
    }
    for (let i = 0; i < 7; i++) {
      const sp = this.add.image(cx + (Math.random() - 0.5) * 150, cy + (Math.random() - 0.5) * 70, 'sparkle').setDepth(-4500).setAlpha(0);
      this.tweens.add({ targets: sp, alpha: { from: 0, to: 0.9 }, duration: 600, yoyo: true, repeat: -1, delay: Math.random() * 3000, repeatDelay: 1500 + Math.random() * 2500 });
    }
  }

  /** 내리는 눈 */
  private addSnow() {
    const low = this.ctx.mode === 'player' && (navigator.hardwareConcurrency ?? 8) <= 4;
    for (const [key, scale, speed, freq] of [['mote', 1, 13, 55], ['mote2', 1, 20, 130]] as [string, number, number, number][])
      this.add
        .particles(0, 0, key, {
          x: { min: -60, max: WORLD_W },
          y: { min: -80, max: WORLD_H - 20 },
          lifespan: 7000,
          speedX: { min: 3, max: 10 },
          speedY: { min: speed, max: speed + 10 },
          alpha: { onEmit: () => 0, onUpdate: (_p: unknown, _k: string, t: number) => Math.min(1, Math.sin(t * Math.PI) * 1.8) * 0.9 },
          scale,
          frequency: low ? freq * 2 : freq,
          quantity: 2,
          advance: 7000,
        })
        .setDepth(9000);
  }

  /** 굴뚝 연기 */
  private addSmoke(x: number, y: number) {
    this.add
      .particles(x, y, 'steam', { lifespan: 3600, speedY: { min: -12, max: -7 }, speedX: { min: 1, max: 6 }, scale: { start: 0.5, end: 1.9 }, alpha: { start: 0.3, end: 0 }, frequency: 620 })
      .setDepth(7900);
  }

  /** 메시지 한 장마다 트리 장식 하나 */
  private wishPop = -1e5;
  private lightTree(n: number) {
    drawTreeDeco(this, Math.min(n, ORNAMENTS.length));
    const a = 0.16 + Math.min(1, n / 60) * 0.3;
    if (this.treeGlow) {
      this.tweens.killTweensOf(this.treeGlow);
      this.tweens.add({ targets: this.treeGlow, alpha: { from: a, to: a * 0.6 }, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
  }

  private drawTableFood() {
    const t = this.ctx.store.tableFood;
    for (const [id, img] of this.tableImgs)
      if (!t[id]) {
        img.destroy();
        this.tableImgs.delete(id);
      }
    for (const [id, food] of Object.entries(t)) {
      const seat = WORLD.seats.find((x) => x.id === id);
      if (!seat) continue;
      const key = `food-${food}`;
      const old = this.tableImgs.get(id);
      if (old) {
        old.setTexture(key);
        continue;
      }
      const top = seat.dir === 0;
      this.tableImgs.set(id, this.add.image(seat.x, seat.y + (top ? 8 : -17), key).setOrigin(0.5, 1).setDepth(seat.y + (top ? 30 : 0) + 0.5 + (top ? 0 : 1)));
    }
  }

  // -------------------------------------------------------------- 참가자

  private rebuildAvatars() {
    for (const a of this.avatars.values()) a.destroy();
    this.avatars.clear();
    this.ctx.overlay.clear();
    this.self = null;
    for (const e of this.ctx.store.players.values()) this.addAvatar(e.info, false);
    this.lastSent.x = NaN;
    this.zone = null;
    this.interactKey = '';
  }

  private addAvatar(info: PlayerInfo, animate: boolean) {
    if (this.avatars.has(info.id)) this.removeAvatar(info.id);
    const isSelf = info.id === this.ctx.store.selfId;
    const a = new Avatar(this, info, isSelf, (_kind, text) => this.ctx.overlay.bubble(info.id, text));
    this.avatars.set(info.id, a);
    a.setGone(!!info.game);
    this.ctx.overlay.upsert(info, isSelf);
    if (!isSelf && this.ctx.mode === 'player') {
      a.sprite.setInteractive({ useHandCursor: true });
      this.onTap(a.sprite, () => this.ctx.onPlayerTap?.(info.id));
    }
    if (isSelf) {
      this.self = a;
      const cam = this.cameras.main;
      cam.centerOn(a.x, a.y);
      this.camAt = null;
    }
    if (animate) a.popIn();
  }

  private removeAvatar(id: number) {
    const a = this.avatars.get(id);
    if (!a) return;
    if (a === this.self) {
      this.cameras.main.stopFollow();
      this.self = null;
    }
    a.destroy();
    this.avatars.delete(id);
    this.ctx.overlay.remove(id);
    if (id === this.trackId) {
      this.trackId = null;
      this.screenCamMode = 'all';
      this.ctx.onTrackLost?.();
    }
  }

  // -------------------------------------------------------------- 카메라

  private applyZoom() {
    const cam = this.cameras.main;
    const w = this.scale.width;
    const h = this.scale.height;
    if (this.ctx.mode === 'player') {
      const base = Math.min(w, h);
      cam.setZoom(base < 520 ? 2 : base < 1100 ? 3 : 4);
      // 개발 모드 전용: ?zoom=6 처럼 확대해서 픽셀 확인
      const forced = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('zoom')) : 0;
      if (forced > 0) cam.setZoom(forced);
    } else {
      // 관전 화면: 위쪽 제목/인원 카드 아래에 맵이 오도록 뷰포트를 내림
      cam.setViewport(0, 0, w, h);
      cam.setZoom(this.fitZoom());
      cam.centerOn(WORLD_W / 2, WORLD_H / 2);
    }
  }

  private fitZoom() {
    const cam = this.cameras.main;
    return Math.max(cam.width / WORLD_W, cam.height / WORLD_H);
  }

  private updateScreenCamera(dt: number) {
    const cam = this.cameras.main;
    const fit = this.fitZoom();
    let tz = fit;
    let tx = WORLD_W / 2;
    let ty = WORLD_H / 2;
    const mode = this.screenCamMode;
    if (this.focus?.length) {
      // 이벤트 연출: 지정한 지점들이 모두 보이도록 (단체 사진 모드와 같은 방식)
      const t = this.focusTarget(cam.width, cam.height, fit, 3.4);
      const k = 1 - Math.pow(0.03, dt);
      cam.setZoom(cam.zoom + (t.z - cam.zoom) * k);
      cam.centerOn(cam.midPoint.x + (t.x - cam.midPoint.x) * k, cam.midPoint.y + (t.y - cam.midPoint.y) * k);
      return;
    }
    if (mode === 'free') {
      if (!this.freeCam.z) this.freeCam = { x: cam.midPoint.x, y: cam.midPoint.y, z: cam.zoom };
      tz = this.freeCam.z;
      tx = this.freeCam.x;
      ty = this.freeCam.y;
    }
    if (mode === 'track') {
      const a = this.trackId !== null ? this.avatars.get(this.trackId) : undefined;
      if (a) {
        tz = Phaser.Math.Clamp(fit * 2.6, fit, 4);
        const hw = cam.width / tz / 2;
        const hh = cam.height / tz / 2;
        tx = Phaser.Math.Clamp(a.displayX, hw, WORLD_W - hw);
        ty = Phaser.Math.Clamp(a.displayY - 8, hh, WORLD_H - hh);
      }
    }
    if (mode === 'follow' || mode === 'photo') {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const a of this.avatars.values()) {
        if (a.away || a.gone) continue;
        minX = Math.min(minX, a.x);
        maxX = Math.max(maxX, a.x);
        minY = Math.min(minY, a.y - 16);
        maxY = Math.max(maxY, a.y);
      }
      if (minX !== Infinity) {
        const pad = mode === 'photo' ? 48 : 90;
        const bw = maxX - minX + pad * 2;
        const bh = maxY - minY + pad * 2;
        tz = Phaser.Math.Clamp(Math.min(cam.width / bw, cam.height / bh), fit, 3.2);
        const hw = cam.width / tz / 2;
        const hh = cam.height / tz / 2;
        tx = Phaser.Math.Clamp((minX + maxX) / 2, Math.min(hw, WORLD_W / 2), Math.max(WORLD_W - hw, WORLD_W / 2));
        ty = Phaser.Math.Clamp((minY + maxY) / 2, Math.min(hh, WORLD_H / 2), Math.max(WORLD_H - hh, WORLD_H / 2));
      }
    }
    const k = 1 - Math.pow(0.04, dt);
    cam.setZoom(cam.zoom + (tz - cam.zoom) * k);
    const cx = cam.midPoint.x + (tx - cam.midPoint.x) * k;
    const cy = cam.midPoint.y + (ty - cam.midPoint.y) * k;
    cam.centerOn(cx, cy);
  }

  private focusTarget(w: number, h: number, minZ: number, maxZ: number) {
    const pts = this.focus!;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y - 22);
      maxY = Math.max(maxY, p.y);
    }
    const pad = 40;
    const z = Phaser.Math.Clamp(Math.min(w / (maxX - minX + pad * 2), h / (maxY - minY + pad * 2)), minZ, maxZ);
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z };
  }

  /**
   * 이벤트 연출 카메라: 지점들이 한 화면에 들어오게 확대 (null 이면 원래 카메라로 복귀)
   * 참가자 화면은 내 캐릭터 따라가기를 잠시 멈추고, 관전 화면은 관전 카메라가 그대로 이어받음
   */
  focusOn(points: { x: number; y: number }[] | null) {
    const cam = this.cameras.main;
    this.focus = points && points.length ? points : null;
    if (this.ctx.mode !== 'player') return;
    if (this.focus) {
      cam.stopFollow();
      cam.removeBounds();
    } else {
      cam.setBounds(0, 0, WORLD_W, WORLD_H);
      this.applyZoom();
      this.camAt = null;
    }
  }

  private updatePlayerFocus(dt: number) {
    const cam = this.cameras.main;
    const base = this.focusZoom || cam.zoom;
    if (!this.focusZoom) this.focusZoom = cam.zoom;
    const t = this.focusTarget(cam.width, cam.height, 1.2, Math.max(base, 2.5));
    const k = 1 - Math.pow(0.03, dt);
    cam.setZoom(cam.zoom + (t.z - cam.zoom) * k);
    cam.centerOn(cam.midPoint.x + (t.x - cam.midPoint.x) * k, cam.midPoint.y + (t.y - cam.midPoint.y) * k);
  }

  /** 별·종이 폭죽 */
  celebrate(x: number, y: number) {
    const colors = [0xd9a65d, 0xb5483f, 0x7d9fc0, 0xf1e8d8, 0x5d8064, 0xffffff];
    for (let i = 0; i < 46; i++) {
      const c = colors[i % colors.length];
      const star = i % 6 === 0;
      const o = star
        ? this.add.star(x, y - 14, 5, 1.5, 3.5, 0xffe066).setDepth(9400)
        : this.add.rectangle(x, y - 14, 2, 3, c).setDepth(9400);
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const sp = 40 + Math.random() * 70;
      const vx = Math.cos(ang) * sp;
      const vy = Math.sin(ang) * sp;
      const dur = 1400 + Math.random() * 900;
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: dur,
        onUpdate: (tw) => {
          const t = (tw.getValue() ?? 0) * (dur / 1000);
          o.setPosition(x + vx * t, y - 14 + vy * t + 70 * t * t);
          o.setRotation(t * 8 * (i % 2 ? 1 : -1));
          o.setAlpha(Math.min(1, 2.2 - t * 1.2));
        },
        onComplete: () => o.destroy(),
      });
    }
  }

  // -------------------------------------------------------------- 프레임 업데이트

  update(_time: number, deltaMs: number) {
    const dt = Math.min(0.05, deltaMs / 1000);
    const { store } = this.ctx;

    // 1) 다른 참가자: 서버 샘플 보간
    const renderT = store.renderTime();
    for (const [id, a] of this.avatars) {
      if (a === this.self) continue;
      const e = store.players.get(id);
      if (!e) continue;
      const s = store.sample(e, renderT);
      a.setPose(s.x, s.y, s.dir, s.moving && !a.away);
    }

    // 2) 내 캐릭터: 입력 → 충돌 → 전송
    if (this.self) this.updateSelf(dt);

    // 3) 겹침 완화 (시각적)
    this.separate(dt);
    for (const [id, a] of this.avatars) {
      a.sync();
      this.ctx.overlay.setWorldPos(id, a.displayX, a.displayY + a.headLift);
    }

    if (this.ctx.mode === 'screen') this.updateScreenCamera(dt);
    else if (this.focus) this.updatePlayerFocus(dt);
    else {
      this.focusZoom = 0;
      this.followSelf(dt);
    }
  }

  private camAt: { x: number; y: number } | null = null;
  /** 내 캐릭터 따라가기: 프레임 속도와 무관하게 부드럽게, 화면 픽셀에 딱 맞춰 떨림 방지 */
  private followSelf(dt: number) {
    if (!this.self) return;
    const cam = this.cameras.main;
    const { x, y } = this.self.sprite;
    if (!this.camAt || Math.hypot(this.camAt.x - x, this.camAt.y - y) > 400) this.camAt = { x, y };
    const k = 1 - Math.exp(-10 * dt);
    this.camAt.x += (x - this.camAt.x) * k;
    this.camAt.y += (y - this.camAt.y) * k;
    const z = cam.zoom;
    const left = (p: number, v: number, full: number) => Math.round((v >= full ? (full - v) / 2 : Math.max(0, Math.min(full - v, p - v / 2))) * z) / z;
    const vw = cam.width / z;
    const vh = cam.height / z;
    cam.setScroll(left(this.camAt.x, vw, WORLD_W) - cam.width / 2 + vw / 2, left(this.camAt.y, vh, WORLD_H) - cam.height / 2 + vh / 2);
  }

  /** 지금 속도 (얼음 위에서는 관성으로 이어짐) */
  private slide = { x: 0, y: 0 };
  private skateAt = 0;

  private updateSelf(dt: number) {
    const self = this.self!;
    const grid = WORLD.collision;
    let raw = this.ctx.input?.vector() ?? { x: 0, y: 0 };
    // 따라가기: 직접 움직이면 끝, 아니면 상대 쪽으로 자동 이동
    const followId = this.ctx.store.self?.followId ?? null;
    if (followId !== null) {
      if (raw.x || raw.y) this.ctx.net.socket.emit('unfollow');
      else {
        const t = this.avatars.get(followId);
        if (!t || t.gone || Math.hypot(t.x - self.x, t.y - self.y) > 260) this.ctx.net.socket.emit('unfollow');
        else {
          const ddx = t.x - self.x;
          const ddy = t.y - self.y;
          const d = Math.hypot(ddx, ddy);
          if (d > 22) raw = { x: ddx / d, y: ddy / d };
        }
      }
    }
    // 먹는 중·앉은 중·미끄럼틀 타는 중·숨바꼭질 블라인드 중에는 멈춤
    const frozen = this.ctx.store.frozen;
    const v = frozen || self.eating || self.seat || self.scripted ? { x: 0, y: 0 } : raw;
    const moving = v.x !== 0 || v.y !== 0;
    // 얼음 위: 서서히 빨라지고, 손을 떼도 미끄러짐
    const ice = !frozen && !self.seat && !self.scripted && onIce(self.x, self.y);
    if (ice) {
      const k = 1 - Math.exp(-(moving ? 2.6 : 1.3) * dt);
      this.slide.x += (v.x * MOVE_SPEED * ICE_SPEED - this.slide.x) * k;
      this.slide.y += (v.y * MOVE_SPEED * ICE_SPEED - this.slide.y) * k;
      if (Math.hypot(this.slide.x, this.slide.y) < 3) this.slide = { x: 0, y: 0 };
      else if (moving && Math.hypot(this.slide.x, this.slide.y) > 70 && this.time.now > this.skateAt) {
        this.skateAt = this.time.now + 430;
        sfx('skate');
      }
    } else this.slide = { x: v.x * MOVE_SPEED, y: v.y * MOVE_SPEED };
    let dx = this.slide.x * dt;
    let dy = this.slide.y * dt;

    // 다른 캐릭터와 너무 붙으면 살짝 밀려남
    for (const a of this.avatars.values()) {
      if (a === self || a.away || a.gone) continue;
      const ox = self.x - a.x;
      const oy = self.y - a.y;
      const d = Math.hypot(ox, oy);
      if (d < SEP_RADIUS) {
        const push = ((SEP_RADIUS - d) / SEP_RADIUS) * 26 * dt;
        const nx = d > 0.01 ? ox / d : Math.cos(self.info.id);
        const ny = d > 0.01 ? oy / d : Math.sin(self.info.id);
        dx += nx * push;
        dy += ny * push * 0.6;
      }
    }

    let dir = self.dir;
    if (moving) {
      if (Math.abs(v.x) > Math.abs(v.y) + 0.05) dir = v.x < 0 ? 2 : 3;
      else dir = v.y < 0 ? 1 : 0;
    }
    const next = dx || dy ? grid.move(self.x, self.y, dx, dy) : { x: self.x, y: self.y };
    if (ice && dt > 0) {
      // 벽에 닿으면 그 방향 관성은 사라짐
      if (Math.abs(next.x - self.x) < Math.abs(dx) * 0.3) this.slide.x = 0;
      if (Math.abs(next.y - self.y) < Math.abs(dy) * 0.3) this.slide.y = 0;
    }
    self.setPose(next.x, next.y, dir, moving);

    // 서버 전송 (변화가 있을 때만, 초당 SEND_HZ회)
    this.sendAcc += dt;
    const ls = this.lastSent;
    const changedState = ls.moving !== moving || ls.dir !== dir;
    const moved = Math.abs(ls.x - self.x) > 0.05 || Math.abs(ls.y - self.y) > 0.05 || Number.isNaN(ls.x);
    if (!self.seat && !self.scripted && ((changedState && !moving) || ((moved || changedState) && this.sendAcc >= 1 / SEND_HZ))) {
      this.sendAcc = 0;
      const x = Math.round(self.x * 10) / 10;
      const y = Math.round(self.y * 10) / 10;
      this.ctx.net.sendMove([x, y, dir, moving ? 1 : 0]);
      ls.x = self.x;
      ls.y = self.y;
      ls.dir = dir;
      ls.moving = moving;
    }

    const z = zoneAt(self.x, self.y);
    if (z !== this.zone) {
      this.zone = z;
      this.ctx.onZoneChange?.(z);
    }

    // 상호작용 가능 여부 (바뀔 때만 HUD 에 알림)
    const st: InteractState = frozen ? FROZEN_STATE : {
      place: self.seat ? null : placeAt(self.x, self.y)?.place ?? null,
      food: self.food,
      eating: self.eating,
      frozen: false,
      ...this.nearbyInfo(self),
    };
    // 거리(소수점)는 매 프레임 바뀌므로 비교에서 빼고 4px 단위로만 (버튼 DOM 이 계속 바뀌면 휴대폰 터치가 씹힘)
    const key = JSON.stringify(st, (k, v) => (k === 'd' && typeof v === 'number' ? Math.round(v / 6) : k === 'place' ? v?.id ?? null : v));
    if (key !== this.interactKey) {
      this.interactKey = key;
      this.ctx.onInteract?.(st);
    }
  }

  private separate(dt: number) {
    const list = [...this.avatars.values()];
    for (const a of list) {
      a.sepTX = 0;
      a.sepTY = 0;
    }
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const ox = b.x - a.x;
        const oy = b.y - a.y;
        if (Math.abs(ox) > SEP_RADIUS || Math.abs(oy) > SEP_RADIUS) continue;
        const d = Math.hypot(ox, oy);
        if (d >= SEP_RADIUS) continue;
        const f = (SEP_RADIUS - d) * 0.5;
        const nx = d > 0.01 ? ox / d : 1;
        const ny = d > 0.01 ? oy / d : 0;
        a.sepTX -= nx * f;
        a.sepTY -= ny * f * 0.5;
        b.sepTX += nx * f;
        b.sepTY += ny * f * 0.5;
      }
    const k = 1 - Math.pow(0.002, dt);
    for (const a of list) {
      if (a.isSelf) {
        a.sepX = a.sepY = 0;
        continue;
      }
      const tx = Phaser.Math.Clamp(a.sepTX, -6, 6);
      const ty = Phaser.Math.Clamp(a.sepTY, -3, 3);
      a.sepX += (tx - a.sepX) * k;
      a.sepY += (ty - a.sepY) * k;
    }
  }

  /**
   * 화면(캔버스) 위에서 누르고 뗀 '진짜 탭'만 처리.
   * Phaser 는 손가락을 뗄 때(pointerup)를 창 전체에서 받기 때문에, 그냥 두면 HUD 버튼(일어나기·표정·메뉴)을
   * 누를 때 그 뒤에 있는 캐릭터·게시판까지 같이 눌려 다른 창이 열림 → 휴대폰에서 버튼이 안 듣는 것처럼 보임
   */
  private onTap(obj: Phaser.GameObjects.GameObject, fn: () => void) {
    let downAt = -1;
    obj.on('pointerdown', (p: Phaser.Input.Pointer) => {
      downAt = p.event?.target === this.game.canvas ? this.time.now : -1;
    });
    obj.on('pointerup', (p: Phaser.Input.Pointer) => {
      const ok = downAt >= 0 && this.time.now - downAt < 800 && p.event?.target === this.game.canvas && p.getDistance() < 14;
      downAt = -1;
      if (ok) fn();
    });
  }

  /** 근처 좌석·참가자 판정 */
  private nearbyInfo(self: Avatar) {
    const store = this.ctx.store;
    const occupied = new Set<string>();
    for (const e of store.players.values()) if (e.info.seat) occupied.add(e.info.seat);
    let seat: InteractState['seat'] = null;
    let tableNear: string | null = null;
    if (!self.seat)
      for (const st of WORLD.seats) {
        const d = Math.hypot(self.x - st.x, self.y - st.y);
        if (d > SEAT_RANGE + 6) continue;
        if (st.kind === 'table') tableNear = st.group;
        if (!occupied.has(st.id) && (!seat || d < seat.d)) seat = { id: st.id, kind: st.kind, d };
      }
    const fire = WORLD.spots.campfire;
    let player: InteractState['player'] = null;
    for (const a of this.avatars.values()) {
      if (a === self || a.away || a.gone) continue;
      const d = Math.hypot(a.x - self.x, a.y - self.y);
      if (d < 64 && (!player || d < player.d)) player = { id: a.info.id, name: a.info.nickname, d };
    }
    return {
      tableFull: !seat && tableNear !== null && WORLD.seats.every((x) => x.group !== tableNear || occupied.has(x.id)),
      seat,
      seated: self.seat ? { id: self.seat.id, kind: self.seat.kind } : null,
      tableFood: self.seat ? store.tableFood[self.seat.id] ?? null : null,
      inFire: Math.hypot(self.x - fire.x, self.y - fire.y) <= CAMPFIRE_R,
      player,
      following: store.self?.followId ?? null,
    };
  }

  private dancePuff(a: Avatar) {
    a.emit('sparkle', 3);
  }

  /** 상호작용 연출 */
  private playFx(ev: FxEvent) {
    const from = this.avatars.get(ev.from);
    const to = ev.to !== undefined ? this.avatars.get(ev.to) : undefined;
    const bubble = (id: number, text: string) => this.ctx.overlay.bubble(id, text, 1400);
    if (!from || !to) return;
    const fx = from.displayX;
    const fy = from.displayY - 12;
    const tx = to.displayX;
    const ty = to.displayY - 12;
    const fly = (key: string, dur: number, arc: number, onHit: () => void, rotate = false) => {
      const img = this.add.image(fx, fy, key).setDepth(9400);
      if (key === 'plane' && tx < fx) img.setFlipX(true);
      const o = { t: 0 };
      this.tweens.add({
        targets: o,
        t: 1,
        duration: dur,
        onUpdate: () => {
          img.setPosition(fx + (tx - fx) * o.t, fy + (ty - fy) * o.t - Math.sin(o.t * Math.PI) * arc);
          if (rotate) img.setRotation(o.t * 6);
        },
        onComplete: () => {
          img.destroy();
          onHit();
        },
      });
    };
    switch (ev.kind) {
      case 'greet':
        bubble(ev.from, '안녕~!');
        this.time.delayedCall(500, () => to.showEmote('heart'));
        break;
      case 'gift':
        fly('giftIcon', 700, 22, () => {
          to.emit('sparkle', 5);
          to.showEmote('heart');
          bubble(ev.to!, '고마워!');
        });
        break;
      case 'heart':
        for (let i = 0; i < 4; i++) this.time.delayedCall(i * 120, () => fly('heart', 600, 18 + i * 4, () => to.emit('heart', 1)));
        this.time.delayedCall(700, () => to.showEmote('heart'));
        break;
      case 'clap':
        from.showEmote('clap');
        this.time.delayedCall(300, () => {
          to.emit('sparkle', 6);
          to.emit('star', 2);
        });
        break;
      case 'plane':
        fly('plane', 900, 10, () => {
          to.playPoseAnim('surprised');
          to.showEmote('question');
          bubble(ev.to!, '편지다!');
        });
        break;
      case 'balloon':
        fly('balloon', 650, 26, () => {
          to.emit('drop', 10);
          to.playPoseAnim('surprised');
          to.showEmote('panic');
          bubble(ev.to!, '앗 차가워!');
        }, true);
        break;
      case 'hammer': {
        const h = this.add.image(tx, ty - 22, 'hammer').setDepth(9450).setOrigin(0.5, 1).setRotation(-1);
        this.tweens.add({
          targets: h,
          rotation: 0.4,
          duration: 160,
          ease: 'Quad.In',
          onComplete: () => {
            to.squash(0.45, 240);
            const imp = this.add.image(tx, ty - 8, 'impact').setDepth(9460);
            this.tweens.add({ targets: [imp, h], alpha: 0, duration: 400, delay: 200, onComplete: () => (imp.destroy(), h.destroy()) });
            bubble(ev.to!, '뿅!');
          },
        });
        break;
      }
    }
  }

  /** 자유 카메라 조작 (관전 화면) */
  panBy(dx: number, dy: number) {
    const cam = this.cameras.main;
    if (this.screenCamMode !== 'free') {
      this.screenCamMode = 'free';
      this.freeCam = { x: cam.midPoint.x, y: cam.midPoint.y, z: cam.zoom };
    }
    this.freeCam.x = Phaser.Math.Clamp(this.freeCam.x + dx / cam.zoom, 0, WORLD_W);
    this.freeCam.y = Phaser.Math.Clamp(this.freeCam.y + dy / cam.zoom, 0, WORLD_H);
  }
  zoomBy(f: number) {
    const cam = this.cameras.main;
    if (this.screenCamMode !== 'free') {
      this.screenCamMode = 'free';
      this.freeCam = { x: cam.midPoint.x, y: cam.midPoint.y, z: cam.zoom };
    }
    this.freeCam.z = Phaser.Math.Clamp(this.freeCam.z * f, this.fitZoom(), 6);
  }
  resetFree() {
    this.freeCam.z = 0;
  }

  /** 트리 위치 (사진·연출용) */
  static readonly tree = TREE;
  get selfPos() {
    return this.self ? { x: this.self.x, y: this.self.y } : null;
  }
  /** 다음 프레임의 화면을 이미지로 (사진 찍기) */
  /** 화면에서 내 캐릭터가 있는 자리 (0~1) */
  selfOnScreen() {
    const v = this.cameras.main.worldView;
    return this.self ? { x: (this.self.x - v.x) / v.width, y: (this.self.y - 18 - v.y) / v.height } : { x: 0.5, y: 0.5 };
  }
  snapshot(): Promise<HTMLImageElement> {
    return new Promise((res) => this.game.renderer.snapshot((img) => res(img as HTMLImageElement)));
  }

  private renderOverlay() {
    const cam = this.cameras.main;
    this.ctx.overlay.render(cam, this.scale.width, this.scale.height);
  }
}
