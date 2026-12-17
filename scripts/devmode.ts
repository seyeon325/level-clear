/** 개발 서버의 진행 단계를 바꿈: npx tsx scripts/devmode.ts free (비밀번호는 dev:server 스크립트의 것) */
import { readFileSync } from 'node:fs';
import type { Mode } from '../shared/level';
import { Bot } from './lib';
const pw = /ADMIN_PASSWORD=(\S+)/.exec(readFileSync('package.json', 'utf8'))![1];
const b = new Bot(0, '운영', 0, 'uid-devmode-00000');
await b.admin(pw);
console.log(await b.adm({ op: 'mode', mode: process.argv[2] as Mode }));
process.exit(0);
