/**
 * 졸업전시 공식 사이트(https://2026arvrmd.com)에서 작품 정보와 대표 이미지를 가져와 정리합니다.
 *  실행: node scripts/fetch-expo.mjs
 *  - shared/expo-data.json          작품 목록 (이메일·SNS·인물 사진은 가져오지 않음)
 *  - client/public/expo/raw/*       원본 이미지 (scripts/expo-images.py 로 줄인 뒤 삭제)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const SITE = 'https://2026arvrmd.com';
const js = await (await fetch(`${SITE}/scripts/data.js`)).text();
const { designersData, globalWorksData } = new Function(`${js}; return { designersData, globalWorksData };`)();
const nameOf = new Map(designersData.map((d) => [d.studentId, { ko: d.nameKo, en: d.nameEn }]));
const url = (p) => encodeURI(p.replace(/^(\.\.\/)+/, `${SITE}/`));

const out = process.argv[2] ?? 'expo-raw';
mkdirSync(out, { recursive: true });
const works = [];
for (const w of globalWorksData) {
  const imgs = [w.thumbnail, ...(w.images ?? []).filter((x) => x !== w.thumbnail)].slice(0, 4);
  const files = [];
  for (const [i, p] of imgs.entries()) {
    const r = await fetch(url(p));
    if (!r.ok) {
      console.warn('이미지 없음', w.id, p, r.status);
      continue;
    }
    const f = `w${w.id}-${i}${path.extname(p).toLowerCase()}`;
    writeFileSync(path.join(out, f), Buffer.from(await r.arrayBuffer()));
    files.push(`w${w.id}-${i}`);
  }
  works.push({
    id: w.id,
    title: w.title,
    category: [w.category].flat(),
    designers: (w.teamIds ?? []).map((t) => nameOf.get(t)?.ko).filter(Boolean),
    desc: w.descKo.trim().replace(/\s+/g, ' '),
    images: files,
  });
  console.log(w.id, w.title, files.length);
}
writeFileSync('shared/expo-data.json', JSON.stringify({ source: SITE, works }, null, 1));
const motion = await (await fetch(`${SITE}/asset/motion/RPSLine.json`)).json();
motion.assets.forEach((a, i) => writeFileSync(path.join(out, `line${i}.png`), Buffer.from(a.p.split(',')[1], 'base64')));
console.log('작품', works.length, '· 디자이너', designersData.length);
