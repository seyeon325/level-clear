import { BRAND_PAL, LOGO } from '../game/art/brandData';
/** DOM 헬퍼 + 픽셀 스타일 아이콘 */

type Attrs = Record<string, string | number | boolean | undefined | ((e: Event) => void)>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'html') el.innerHTML = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

/** 8×8 격자 픽셀 아이콘 (문자열 → SVG) */
function pixelIcon(rows: string[], color = 'currentColor'): string {
  const size = rows.length;
  let rects = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '#') rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  });
  return `<svg viewBox="0 0 ${rows[0].length} ${size}" fill="${color}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

export const ICON = {
  heart: pixelIcon(['.##..##.', '########', '########', '########', '.######.', '..####..', '...##...', '........']),
  chat: pixelIcon(['.######.', '########', '#.#..#.#', '########', '.######.', '..##....', '..#.....', '........']),
  smile: pixelIcon(['.######.', '########', '##.##.##', '########', '#.####.#', '##....##', '########', '.######.']),
  bag: pixelIcon(['..####..', '.#....#.', '########', '########', '###..###', '########', '########', '.######.']),
  door: pixelIcon(['.######.', '.######.', '.######.', '.####.#.', '.######.', '.######.', '.######.', '########']),
  camera: pixelIcon(['..###...', '########', '##.##.##', '#.####.#', '#.####.#', '##.##.##', '########', '........']),
  hand: pixelIcon(['..#.#...', '..#.#.#.', '..#####.', '#.#####.', '#######.', '.######.', '..####..', '..####..']),
  people: pixelIcon([
    '..##..##..',
    '.####.###.',
    '.####.###.',
    '..##..##..',
    '.####.###.',
    '######.###',
    '######.###',
    '######.###',
  ]),
  menu: pixelIcon(['........', '########', '########', '........', '########', '########', '........', '########', '########']),
  close: pixelIcon(['##....##', '###..###', '.######.', '..####..', '..####..', '.######.', '###..###', '##....##']),
  crown: pixelIcon(['#..##..#', '##.##.##', '########', '########', '.######.', '.######.', '........']),
  sprout: pixelIcon(['##....##', '###..###', '.##..##.', '..####..', '...##...', '...##...', '...##...']),
  pin: pixelIcon(['..####..', '.######.', '###..###', '###..###', '.######.', '..####..', '...##...', '...##...']),
  expand: pixelIcon(['###..###', '##....##', '#......#', '........', '........', '#......#', '##....##', '###..###']),
  wifi: pixelIcon(['.######.', '#......#', '..####..', '.#....#.', '...##...', '...##...']),
  eye: pixelIcon(['..####..', '.#....#.', '#..##..#', '#..##..#', '.#....#.', '..####..']),
  qr: pixelIcon(['###.#.###', '#.#..#.#', '###.#.###', '...#.#...', '#.##.##.#', '...#..#..', '###.##.#.', '#.#..#.##', '###.#.#.#']),
  users: pixelIcon(['.##.', '####', '.##.', '####', '####']),
  check: pixelIcon(['.......#', '......##', '#....##.', '##..##..', '.####...', '..##....']),
  lock: pixelIcon(['..####..', '.#....#.', '.#....#.', '########', '###..###', '###..###', '########']),
  sparkle: pixelIcon(['...#...', '...#...', '..###..', '#######', '..###..', '...#...', '...#...']),
};

export function icon(name: keyof typeof ICON, cls = 'ico'): HTMLSpanElement {
  return h('span', { class: cls, html: ICON[name] });
}

/** 여러 자식 한 번에 교체 */
export function fill(el: HTMLElement, ...children: (Node | string | null | undefined | false)[]) {
  el.replaceChildren(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
  return el;
}

/** 버튼 하나 */
export function btn(label: string | Node, onclick: () => void, cls = '') {
  return h('button', { type: 'button', class: `btn ${cls}`, onclick }, label);
}

/** 픽셀 캔버스를 정수배로 확대한 복사본 */
export function pixelImg(src: HTMLCanvasElement, scale = 3, cls = '') {
  const c = h('canvas', { width: src.width * scale, height: src.height * scale, class: cls });
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** LEVEL CLEAR! 로고 — 5×7 도트 글자에 눈이 쌓인 간판 */
let logoBase: HTMLCanvasElement | null = null;
/** 공식 로고(세로형) 원본 픽셀. 밤 배경에서도 읽히도록 짙은 테두리만 두름 */
export function drawLogo(): HTMLCanvasElement {
  if (logoBase) return logoBase;
  const U = 2;
  const PAD = 3;
  const c = document.createElement('canvas');
  c.width = 45 * U + PAD * 2;
  c.height = 29 * U + PAD * 2 + 1;
  const g = c.getContext('2d')!;
  const each = (fn: (x: number, y: number, col: string) => void) =>
    LOGO.slice(0, 29).forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && fn(PAD + x * U, PAD + y * U, BRAND_PAL[ch.charCodeAt(0) - 65])));
  g.fillStyle = '#1c1838';
  each((x, y) => g.fillRect(x - 2, y - 2, U + 4, U + 5));
  each((x, y, col) => {
    g.fillStyle = col;
    g.fillRect(x, y, U, U);
  });
  return (logoBase = c);
}
export function logo(scale: number) {
  return pixelImg(drawLogo(), scale, 'lc-logo');
}

export function timeText(at: number) {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
