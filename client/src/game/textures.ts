/** 코드로 그린 그림을 Phaser 텍스처/애니메이션으로 등록 */
import Phaser from 'phaser';
import { FOOD_IDS } from '../../../shared/protocol';
import { WORLD, type PropKind } from '../../../shared/map';
import { buildCharacterSheet, characterKey, DIR_ROWS, FRAME_H, FRAME_W, SHEET_COLS } from './art/characters';
import { buildCrumb, buildFood, buildHeart, buildRippleSheet, buildStar, buildSteam, buildSweat } from './art/foods';
import { bakeGround, worldLightMap } from './art/ground';
import { buildBalloon, buildDrop, buildEmote, buildHammer, buildImpact, buildPlane } from './art/social';
import { EMOTES } from '../../../shared/social';
import { BIG_TREE, buildDot, buildFlameSheet, buildGlow, buildProp, buildShadow, buildSparkle, ORNAMENTS, propTextureKey } from './art/props';
import { PixelCanvas } from './art/pixel';
import { P } from './art/palette';

function addSheet(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement, fw: number, fh: number, count: number) {
  const tex = scene.textures.addCanvas(key, canvas)!;
  for (let i = 0; i < count; i++) tex.add(i, 0, i * fw, 0, fw, fh);
}

const decoCanvas = document.createElement('canvas');
decoCanvas.width = BIG_TREE.w;
decoCanvas.height = BIG_TREE.h;

const BALL = [P.red, P.amber, P.blueLight, P.cream, P.redLight, P.amberLight];
/** 장식 하나 그리기 (i 번째 메시지) */
export function paintOrnament(ctx: CanvasRenderingContext2D, i: number, ox = 0, oy = 0) {
  const o = ORNAMENTS[i % ORNAMENTS.length];
  const x = ox + o.x;
  const y = oy + o.y;
  const c = BALL[(i * 7) % BALL.length];
  ctx.fillStyle = P.amberDark;
  ctx.fillRect(x, y - 2, 1, 1);
  ctx.fillStyle = c;
  ctx.fillRect(x - 1, y - 1, 3, 3);
  ctx.fillRect(x, y + 2, 1, 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 1, y - 1, 1, 1);
}
/** 나선으로 감은 전구 줄 (phase 로 깜빡임) */
export function paintTreeLights(ctx: CanvasRenderingContext2D, ox = 0, oy = 0, upto = 1, phase = 0) {
  const cx = BIG_TREE.w / 2;
  for (let i = 0; i < 120; i++) {
    const t = i / 120;
    if (t > upto) break;
    const y = BIG_TREE.h - 26 - t * 128;
    const half = 60 * (1 - t * 0.95);
    const u = Math.sin(i * 0.52);
    const x = Math.round(cx + u * half);
    ctx.fillStyle = (i + phase) % 3 === 0 ? '#fff3cf' : '#ffd98a';
    ctx.fillRect(ox + x, oy + Math.round(y + Math.cos(i * 0.52) * 3), 1, 1);
  }
}
export function drawTreeDeco(scene: Phaser.Scene, n: number) {
  const ctx = decoCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, decoCanvas.width, decoCanvas.height);
  paintTreeLights(ctx, 0, 0, 1);
  for (let i = 0; i < n; i++) paintOrnament(ctx, i);
  (scene.textures.get('treeDeco') as Phaser.Textures.CanvasTexture).refresh();
}
export function buildTreeStar() {
  const pc = new PixelCanvas(17, 17);
  for (let y = 0; y < 17; y++)
    for (let x = 0; x < 17; x++) {
      const a = Math.atan2(y - 8, x - 8) + Math.PI / 2;
      const k = Math.abs(((a / (Math.PI * 2)) * 5 + 50) % 1 - 0.5) * 2;
      const r = 3.2 + k * 4.4;
      const d = Math.hypot(x - 8, y - 8);
      if (d <= r) pc.set(x, y, x < 8 && y < 9 ? P.glowLight : d > r - 1.2 ? P.amber : P.glow);
    }
  pc.outline(P.amberDark);
  return pc.flush();
}
function buildGiftIcon() {
  const pc = new PixelCanvas(11, 11);
  pc.rect(1, 4, 9, 6, P.red);
  pc.rect(1, 3, 9, 2, P.redLight);
  pc.rect(5, 2, 1, 8, P.cream);
  pc.set(4, 1, P.cream);
  pc.set(6, 1, P.cream);
  pc.outline(P.ink);
  return pc.flush();
}

export function registerStaticTextures(scene: Phaser.Scene) {
  const t = scene.textures;
  if (t.exists('ground')) return;
  t.addCanvas('ground', bakeGround());

  const kinds = new Set<string>();
  for (const p of WORLD.props) {
    const key = propTextureKey(p.kind, p.label);
    if (kinds.has(key)) continue;
    kinds.add(key);
    const art = buildProp(p.kind as PropKind, p.label);
    if (art.frames) {
      addSheet(scene, key, art.canvas, art.frames.w, art.frames.h, art.frames.count);
    } else t.addCanvas(key, art.canvas);
  }

  const flame = buildFlameSheet();
  addSheet(scene, 'flame', flame.canvas, flame.w, flame.h, flame.count);
  const ripple = buildRippleSheet();
  addSheet(scene, 'ripple', ripple.canvas, ripple.w, ripple.h, ripple.count);
  t.addCanvas('glow', buildGlow(64));
  t.addCanvas('glowWarm', buildGlow(64, '255,190,160'));
  t.addCanvas('glowCold', buildGlow(64, '190,225,255'));
  t.addCanvas('night', worldLightMap())!.setFilter(Phaser.Textures.FilterMode.LINEAR);
  t.addCanvas('treeStar', buildTreeStar());
  t.addCanvas('treeDeco', decoCanvas);
  t.addCanvas('giftIcon', buildGiftIcon());
  t.addCanvas('shadow', buildShadow());
  t.addCanvas('sparkle', buildSparkle());
  t.addCanvas('ember', buildDot('#ffc65a', 2));
  t.addCanvas('mote', buildDot('#ffffff', 1));
  t.addCanvas('mote2', buildDot('#e8f1f8', 2));
  t.addCanvas('heart', buildHeart());
  t.addCanvas('star', buildStar());
  t.addCanvas('sweat', buildSweat());
  t.addCanvas('steam', buildSteam(12));
  t.addCanvas('crumb', buildCrumb());
  for (const id of FOOD_IDS) t.addCanvas(`food-${id}`, buildFood(id));
  for (const e of EMOTES) t.addCanvas(`emote-${e}`, buildEmote(e));
  t.addCanvas('plane', buildPlane());
  t.addCanvas('balloon', buildBalloon());
  t.addCanvas('drop', buildDrop());
  t.addCanvas('hammer', buildHammer());
  t.addCanvas('impact', buildImpact());

  const anims = scene.anims;
  anims.create({ key: 'flame', frames: anims.generateFrameNumbers('flame', { start: 0, end: 3 }), frameRate: 9, repeat: -1 });
  anims.create({ key: 'ripple', frames: anims.generateFrameNumbers('ripple', { start: 0, end: 1 }), frameRate: 3, repeat: -1 });
  // 카피바라: 눈을 천천히 감았다 떴다
  anims.create({
    key: 'capyBath',
    frames: [
      { key: 'prop-capyBath', frame: 0, duration: 2600 },
      { key: 'prop-capyBath', frame: 1, duration: 300 },
      { key: 'prop-capyBath', frame: 2, duration: 3400 },
      { key: 'prop-capyBath', frame: 1, duration: 300 },
    ],
    frameRate: 10,
    repeat: -1,
  });
  anims.create({
    key: 'capyRest',
    frames: [
      { key: 'prop-capyRest', frame: 0, duration: 3200 },
      { key: 'prop-capyRest', frame: 1, duration: 2200 },
    ],
    frameRate: 10,
    repeat: -1,
  });
}

/** 캐릭터 시트를 필요할 때 생성 */
export function ensureCharacter(scene: Phaser.Scene, look: number): string {
  const key = characterKey(look);
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.addCanvas(key, buildCharacterSheet(look))!;
  DIR_ROWS.forEach((dir, row) => {
    for (let c = 0; c < SHEET_COLS; c++) tex.add(`${dir}${c}`, 0, c * FRAME_W, row * FRAME_H, FRAME_W, FRAME_H);
  });
  // 손 흔들기 / 춤
  scene.anims.create({ key: `${key}-wave`, frames: [{ key, frame: 'p1' }, { key, frame: 'p2' }], frameRate: 6, repeat: -1 });
  scene.anims.create({
    key: `${key}-dance`,
    frames: [
      { key, frame: 'p1' },
      { key, frame: 'd2' },
      { key, frame: 'p4' },
      { key, frame: 'd4' },
    ],
    frameRate: 5,
    repeat: -1,
  });
  for (const dir of ['d', 'u', 's'] as const) {
    scene.anims.create({
      key: `${key}-idle-${dir}`,
      frames: [
        { key, frame: `${dir}0`, duration: 2600 },
        { key, frame: `${dir}1`, duration: 40 },
      ],
      frameRate: 8,
      repeat: -1,
    });
    scene.anims.create({
      key: `${key}-walk-${dir}`,
      frames: [2, 3, 4, 5].map((i) => ({ key, frame: `${dir}${i}` })),
      frameRate: 9,
      repeat: -1,
    });
  }
  // 온천: 노곤한 표정으로 살짝 출렁
  scene.anims.create({
    key: `${key}-relax`,
    frames: [
      { key, frame: 'e2', duration: 900 },
      { key, frame: 'e5', duration: 900 },
    ],
    frameRate: 4,
    repeat: -1,
  });
  // 먹기: 냠 → 오물 반복
  scene.anims.create({
    key: `${key}-chew`,
    frames: [
      { key, frame: 'e3', duration: 120 },
      { key, frame: 'e4', duration: 160 },
    ],
    frameRate: 8,
    repeat: -1,
  });
  return key;
}
