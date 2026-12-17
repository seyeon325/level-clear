/**
 * 작은 JSON 파일 저장 도우미
 *  - 임시 파일에 쓰고 바꿔치기 → 저장 중 꺼져도 파일이 깨지지 않음
 *  - 읽기에 실패한 파일은 덮어쓰지 않고 따로 보관한 뒤, 가장 최근 정상 사본으로 되돌림
 *  - 저장에 실패하면 계속 다시 시도하고, 상태를 운영 화면에 알림
 */
import { closeSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs';
import path from 'node:path';

const KEEP = 60;

export interface SaveState {
  /** 마지막 저장 성공 시각 (0 = 아직 없음) */
  okAt: number;
  /** 계속 실패 중이면 이유 */
  error: string | null;
  fails: number;
  /** 켜질 때 읽기에 문제가 있었으면 안내 문구 */
  boot: string | null;
  /** 마지막 사본 시각 · 사본 수 */
  snapAt: number;
  snaps: number;
}

export class JsonFile<T> {
  private timer: NodeJS.Timeout | null = null;
  private retry: NodeJS.Timeout | null = null;
  private changed = false;
  readonly state: SaveState = { okAt: 0, error: null, fails: 0, boot: null, snapAt: 0, snaps: 0 };
  private dir: string;

  constructor(
    private file: string,
    private get: () => T,
  ) {
    this.dir = path.join(path.dirname(file), 'backups');
  }

  /** 켜질 때 한 번. valid 를 통과한 내용만 받아들임 (null = 첫 실행이거나 되살릴 사본이 없음) */
  read(valid: (raw: unknown) => boolean): unknown {
    let text: string | null = null;
    let problem = '';
    try {
      text = readFileSync(this.file, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') problem = (e as Error).message;
    }
    if (text !== null) {
      try {
        const raw = JSON.parse(text) as unknown;
        if (valid(raw)) {
          this.state.okAt = statSync(this.file).mtimeMs;
          this.state.snaps = this.list().length;
          return raw;
        }
        problem = '내용이 올바르지 않음';
      } catch (e) {
        problem = (e as Error).message;
      }
    }
    const list = this.list();
    this.state.snaps = list.length;
    if (!problem && !list.length) return null; // 정말 첫 실행
    if (problem) {
      console.error(`[저장] ${path.basename(this.file)} 을 읽지 못했어요: ${problem}`);
      try {
        renameSync(this.file, `${this.file}.broken-${Date.now()}`); // 원본은 지우지 않고 보관
      } catch {
        /* 옮길 수 없으면 그대로 */
      }
    }
    for (const f of list.reverse()) {
      try {
        const raw = JSON.parse(readFileSync(path.join(this.dir, f), 'utf8')) as unknown;
        if (!valid(raw)) continue;
        this.state.boot = `기록 파일에 문제가 있어 사본(${f})으로 시작했어요. 참가자 기록을 확인해주세요.`;
        console.error(`[저장] ${this.state.boot}`);
        return raw;
      } catch {
        /* 다음 사본 */
      }
    }
    this.state.boot = '기록 파일을 읽지 못해 빈 상태로 시작했어요. 백업 파일로 복원해주세요.';
    console.error(`[저장] ${this.state.boot}`);
    return null;
  }

  /** 잠시 모아서 저장 */
  save() {
    this.timer ??= setTimeout(() => {
      this.timer = null;
      this.flush();
    }, 300);
  }

  /** 바로 저장하고 성공 여부를 돌려줌 (포인트·메시지·당첨 기록처럼 중요한 변경) */
  flush(): boolean {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      mkdirSync(path.dirname(this.file), { recursive: true });
      this.write(this.file);
      this.state.okAt = Date.now();
      if (this.state.error) console.log('[저장] 다시 저장되기 시작했어요');
      this.state.error = null;
      this.state.fails = 0;
      this.changed = true;
      return true;
    } catch (e) {
      this.state.error = (e as Error).message;
      this.state.fails++;
      console.error(`[저장 실패 ${this.state.fails}] ${path.basename(this.file)}:`, this.state.error);
      this.retry ??= setTimeout(() => {
        this.retry = null;
        this.flush();
      }, 2000);
      return false;
    }
  }

  private write(to: string) {
    const fd = openSync(`${to}.tmp`, 'w');
    try {
      const buf = Buffer.from(JSON.stringify(this.get()), 'utf8');
      for (let o = 0; o < buf.length; ) o += writeSync(fd, buf, o);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(`${to}.tmp`, to);
  }

  private list(): string[] {
    try {
      return readdirSync(this.dir).filter((f) => f.endsWith('.json')).sort();
    } catch {
      return [];
    }
  }

  /** 시각이 붙은 사본 남기기. force 가 아니면 바뀐 것이 있을 때만 */
  snapshot(tag: string, force = false): boolean {
    if (!force && !this.changed) return true;
    try {
      mkdirSync(this.dir, { recursive: true });
      const t = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/\D/g, '');
      this.write(path.join(this.dir, `${t}-${tag}.json`));
      this.changed = false;
      this.state.snapAt = Date.now();
      // 자동 사본만 정리하고, 중요한 순간의 사본은 남겨 둠
      const auto = this.list().filter((f) => f.endsWith('-auto.json'));
      for (const f of auto.slice(0, Math.max(0, auto.length - KEEP))) unlinkSync(path.join(this.dir, f));
      this.state.snaps = this.list().length;
      return true;
    } catch (e) {
      console.error('[사본 실패]', (e as Error).message);
      return false;
    }
  }
}
