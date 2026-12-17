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
const GLYPH: Record<string, string[]> = {
  L: ['##...', '##...', '##...', '##...', '##...', '#####', '#####'],
  E: ['#####', '#####', '##...', '####.', '##...', '#####', '#####'],
  V: ['##.##', '##.##', '##.##', '##.##', '##.##', '.###.', '..#..'],
  C: ['.####', '#####', '##...', '##...', '##...', '#####', '.####'],
  A: ['.###.', '#####', '##.##', '##.##', '#####', '##.##', '##.##'],
  R: ['####.', '#####', '##.##', '#####', '####.', '##.##', '##.##'],
  '!': ['##', '##', '##', '##', '..', '##', '##'],
};
let logoBase: HTMLCanvasElement | null = null;
export function drawLogo(): HTMLCanvasElement {
  if (logoBase) return logoBase;
  const U = 3;
  const lineW = (t: string) => [...t].reduce((a, c) => a + GLYPH[c][0].length * U + U, -U);
  const lines = ['LEVEL', 'CLEAR!'];
  const W = Math.max(...lines.map(lineW)) + 10;
  const H = 7 * U * 2 + 22;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const cells: { x: number; y: number; top: boolean; row: number }[] = [];
  lines.forEach((t, li) => {
    let x = Math.round((W - lineW(t)) / 2);
    const y0 = 5 + li * (7 * U + 7);
    for (const ch of t) {
      const gl = GLYPH[ch];
      gl.forEach((r, j) => {
        for (let i = 0; i < r.length; i++) if (r[i] === '#') cells.push({ x: x + i * U, y: y0 + j * U, top: j === 0 || gl[j - 1][i] !== '#', row: j });
      });
      x += gl[0].length * U + U;
    }
  });
  const put = (dx: number, dy: number, grow: number, col: string) => {
    g.fillStyle = col;
    for (const k of cells) g.fillRect(k.x + dx - grow, k.y + dy - grow, U + grow * 2, U + grow * 2);
  };
  put(0, 3, 2, '#12161e');
  put(0, 0, 2, '#12161e');
  put(0, 2, 0, '#8a5c2c');
  for (const k of cells) {
    g.fillStyle = k.row < 2 ? '#f2d08e' : k.row < 5 ? '#e3b56c' : '#c98f45';
    g.fillRect(k.x, k.y, U, U);
    if (k.top) {
      g.fillStyle = '#ffffff';
      g.fillRect(k.x, k.y - 1, U, 2);
      if ((k.x * 7 + k.y) % 5 === 0) g.fillRect(k.x, k.y + 1, 2, 1);
    }
  }
  return (logoBase = c);
}
export function logo(scale: number) {
  return pixelImg(drawLogo(), scale, 'lc-logo');
}

export function timeText(at: number) {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
