/** 지금 있는 곳·상황에 맞는 배경음악과 환경음 · 게임 사건 효과음 */
import { WORLD, type Zone } from '../../../shared/map';
import type { GameId } from '../../../shared/level';
import type { WorldStore } from '../state/WorldStore';
import { sfx, sound, type TrackId } from './Sound';

const GAME_TRACK: Record<GameId, TrackId> = { mafia: 'night', hide: 'night', snow: 'calm', dig: 'calm', territory: 'game', liar: 'campfire', dodge: 'game', omok: 'calm', rps: 'game' };

export class SoundDirector {
  private zone: Zone | null = null;
  private timer: number;

  constructor(
    private store: WorldStore,
    private screen = false,
  ) {
    const s = store;
    const up = () => this.update();
    s.on('event', (e, p) => {
      up();
      if (e.draw.phase !== p.draw.phase || e.draw.startedAt !== p.draw.startedAt) {
        if (e.draw.phase === 'rolling') sfx('draw.roll');
        if (e.draw.phase === 'reveal') sfx('draw.win');
      }
    });
    s.on('room', up);
    s.on('view', up);
    s.on('reset', up);
    s.on('got', (g) => sfx(g.quest ? 'quest' : 'coin'));
    s.on('notice', () => sfx('ui.notice'));
    s.on('chat', (m) => m.from !== s.selfId && sfx('chat.recv'));
    s.on('gchat', (m) => m.from !== s.selfId && m.ch !== 'sys' && sfx('chat.recv'));
    s.on('eat', (i) => sfx('food.eat', { at: i }));
    s.on('pose', (i, k) => ['jump', 'wave', 'dance'].includes(k) && sfx(`pose.${k}`, { at: i }));
    s.on('fx', (f) => {
      const at = s.players.get(f.to ?? f.from)?.info;
      sfx(f.kind === 'gift' ? 'find' : `act.${f.kind}`, at ? { at } : {});
    });
    s.on('patch', (i, p) => p.bath !== undefined && sfx(p.bath ? 'bath.in' : 'bath.out', { at: i }));
    s.on('delta', (d) => {
      switch (d.k) {
        case 'snow': return void (d.by === s.selfId ? sfx('snow.dig') : sfx('snow.dig', { vol: 0.25 }));
        case 'find': return sfx('find');
        case 'piece': return sfx('dig.pick', { vol: d.by === s.selfId ? 1 : 0.4 });
        case 'gem': return sfx('find');
        case 'inspect': return sfx('hide.knock');
        case 'caught': return sfx('hide.caught');
        case 'rustle': return sfx('hide.rustle');
        case 'throw': return sfx('ball.throw');
        case 'hit': return sfx('ball.hit');
        case 'catch': return sfx('ball.catch');
      }
    });
    this.timer = window.setInterval(() => this.ambient(), 400);
    this.update();
  }

  setZone(z: Zone | null) {
    this.zone = z;
    this.update();
  }

  private track(): TrackId | null {
    const { ev, room, view } = this.store;
    const p = ev.ending.phase;
    if (p !== 'off' && (this.screen || !ev.ending.preview)) return p === 'tree' || p === 'fire' || p === 'title' ? 'finale' : 'ending';
    if (this.screen) {
      if (ev.screen === 'draw' && ev.draw.phase !== 'idle') return ev.draw.phase === 'rolling' ? null : ev.draw.phase === 'reveal' || ev.draw.phase === 'list' ? 'award' : 'lucky';
      if (ev.mode === 'official' || ev.mode === 'closed') return null;
      if (ev.screen === 'qa') return 'campfire';
      return 'village';
    }
    if (view && room) {
      if (room.game === 'expo') return 'gallery';
      if (view.g === 'mafia' && view.phase !== 'night') return 'campfire';
      return GAME_TRACK[room.game];
    }
    if (ev.mode === 'official') return null;
    if (this.zone?.id === 'campfire' || this.zone?.id === 'mafia') return 'campfire';
    if (this.zone?.id === 'expo') return 'gallery';
    if (this.zone?.id === 'spring') return 'calm';
    return 'village';
  }
  private update() {
    sound().music(this.track());
  }
  private ambient() {
    const me = this.store.self;
    const inGame = !!this.store.view;
    if (!me || inGame || this.store.endingOn) return sound().ambient(0, this.store.view?.g === 'mafia' ? 0.6 : 0);
    const near = (p: { x: number; y: number }, r: number) => Math.max(0, 1 - Math.hypot(me.x - p.x, me.y - p.y) / r);
    const fire2 = WORLD.places.find((p) => p.id === 'mafia')!;
    sound().ambient(near(WORLD.spots.spring, 170), Math.max(near(WORLD.spots.campfire, 170), near(fire2, 170)));
  }
  destroy() {
    clearInterval(this.timer);
  }
}
