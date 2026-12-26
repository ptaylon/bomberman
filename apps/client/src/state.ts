// Estado do jogo no navegador: guarda o que chegou do servidor, interpola os outros
// jogadores (um pouco no passado) e prevê o próprio boneco na hora.
import {
  DT, decodeTiles, idx, moveOnGrid, speedFor, walkableForMount, MAP_W,
  type BombSnap, type CarSnap, type ChestSnap, type GameEvent, type InitPayload, type MoveCtx, type Mover,
  type PickupSnap, type PlayerInput, type PlayerSnap, type Snapshot,
} from "@estopim/shared";

const INTERP_MS = 100;

interface Stamped {
  at: number;
  s: Snapshot;
}

export interface ViewPlayer extends PlayerSnap {
  rx: number;
  ry: number;
}

export class ClientState {
  me = "";
  tiles: Uint8Array = new Uint8Array(0);
  tileQueue: Array<[number, number]> = [];
  pickups = new Map<number, PickupSnap>();
  chests = new Map<number, ChestSnap>();
  pickupsVersion = 0;
  chestsVersion = 0;
  latest: Snapshot | null = null;
  private buf: Stamped[] = [];
  events: GameEvent[] = [];
  private chestCells = new Set<number>();

  // previsão do próprio boneco
  private pending: PlayerInput[] = [];
  pred: Mover = { x: 0, y: 0, dir: 0 };
  display = { x: 0, y: 0 };
  private seq = 0;
  private predicting = false;

  init(p: InitPayload) {
    this.me = p.you;
    this.tiles = decodeTiles(p.tiles);
    this.buf = [];
    this.pending = [];
    this.applySnap(p.snapshot);
    const mine = p.snapshot.players.find((x) => x.id === this.me);
    if (mine) {
      this.pred = { x: mine.x, y: mine.y, dir: mine.dir };
      this.display = { x: mine.x, y: mine.y };
    }
  }

  applySnap(s: Snapshot) {
    const now = performance.now();
    this.buf.push({ at: now, s });
    while (this.buf.length > 30) this.buf.shift();
    this.latest = s;
    if (s.tiles) {
      for (const [i, t] of s.tiles) {
        this.tiles[i] = t;
        this.tileQueue.push([i, t]);
      }
    }
    if (s.pickups) {
      this.pickups = new Map(s.pickups.map((p) => [p.id, p]));
      this.pickupsVersion++;
    }
    if (s.chests) {
      this.chests = new Map(s.chests.map((c) => [c.id, c]));
      this.chestCells = new Set(s.chests.map((c) => idx(c.x, c.y)));
      this.chestsVersion++;
    }
    if (s.events.length) this.events.push(...s.events);
    this.reconcile(s);
  }

  get mePlayer(): PlayerSnap | undefined {
    return this.latest?.players.find((p) => p.id === this.me);
  }

  // ---------- previsão ----------
  private ctx: MoveCtx = {
    blocked: (cx, cy, m) => {
      if (cx < 0 || cy < 0 || cx >= MAP_W || cy * MAP_W >= this.tiles.length) return true;
      const i = idx(cx, cy);
      if (!walkableForMount(this.tiles[i], this.mePlayer?.mount ?? null)) return true;
      if (this.chestCells.has(i)) return true;
      const bombs = this.latest?.bombs ?? [];
      for (const b of bombs) {
        if (b.fly >= 0) continue;
        if (Math.floor(b.x) === cx && Math.floor(b.y) === cy) {
          // dá para sair de cima da bomba em que você está
          if (Math.abs(b.x - m.x) < 0.85 && Math.abs(b.y - m.y) < 0.85) return false;
          return true;
        }
      }
      return false;
    },
  };

  private canPredict(p: PlayerSnap | undefined, s: Snapshot | null): boolean {
    return !!p && !!s && s.phase === "play" && p.alive && p.seat < 0 && !p.hook && !p.stun && !p.rolling;
  }

  private speed(p: PlayerSnap) {
    return speedFor(p.speed, p.pepper, p.mount);
  }

  private reconcile(s: Snapshot) {
    const p = s.players.find((x) => x.id === this.me);
    if (!p) return;
    this.pending = this.pending.filter((i) => i.seq > p.ack);
    if (!this.canPredict(p, s)) {
      this.predicting = false;
      this.pred = { x: p.x, y: p.y, dir: p.dir };
      return;
    }
    const m: Mover = { x: p.x, y: p.y, dir: p.dir };
    for (const inp of this.pending) moveOnGrid(this.ctx, m, inp.dx, inp.dy, this.speed(p) * DT);
    if (!this.predicting) this.display = { x: m.x, y: m.y };
    this.predicting = true;
    this.pred = m;
  }

  /** Monta o próximo comando e já move o boneco na tela, sem esperar o servidor. */
  makeInput(dx: number, dy: number, actions: Partial<PlayerInput>): PlayerInput {
    const input: PlayerInput = { seq: ++this.seq, dx, dy, ...actions };
    const p = this.mePlayer;
    if (this.canPredict(p, this.latest)) {
      moveOnGrid(this.ctx, this.pred, dx, dy, this.speed(p!) * DT);
      this.pending.push(input);
      if (this.pending.length > 40) this.pending.shift();
    }
    return input;
  }

  // ---------- interpolação ----------
  private pair(): [Snapshot, Snapshot, number] | null {
    if (!this.buf.length) return null;
    const t = performance.now() - INTERP_MS;
    let a = this.buf[0], b = this.buf[0];
    for (let i = 0; i < this.buf.length; i++) {
      if (this.buf[i].at <= t) a = this.buf[i];
      if (this.buf[i].at >= t) {
        b = this.buf[i];
        break;
      }
      b = this.buf[i];
    }
    const span = b.at - a.at;
    const k = span > 0 ? Math.min(1, Math.max(0, (t - a.at) / span)) : 1;
    return [a.s, b.s, k];
  }

  players(frameDt: number): ViewPlayer[] {
    const pr = this.pair();
    if (!pr) return [];
    const [a, b, k] = pr;
    const prev = new Map(a.players.map((p) => [p.id, p]));
    const out: ViewPlayer[] = [];
    const latestMap = new Map((this.latest?.players ?? []).map((p) => [p.id, p]));
    for (const p of b.players) {
      const q = prev.get(p.id) ?? p;
      const far = Math.abs(q.x - p.x) + Math.abs(q.y - p.y) > 3;
      let rx = far ? p.x : q.x + (p.x - q.x) * k;
      let ry = far ? p.y : q.y + (p.y - q.y) * k;
      let base: PlayerSnap = p;
      if (p.id === this.me) {
        const live = latestMap.get(p.id) ?? p;
        base = live;
        if (this.predicting && this.canPredict(live, this.latest)) {
          const f = 1 - Math.exp(-frameDt * 22);
          if (Math.abs(this.display.x - this.pred.x) + Math.abs(this.display.y - this.pred.y) > 2.5) {
            this.display = { x: this.pred.x, y: this.pred.y };
          }
          this.display.x += (this.pred.x - this.display.x) * f;
          this.display.y += (this.pred.y - this.display.y) * f;
          rx = this.display.x;
          ry = this.display.y;
          base = { ...live, dir: this.pred.dir };
        } else {
          this.display = { x: rx, y: ry };
        }
      }
      out.push({ ...base, rx, ry });
    }
    return out;
  }

  car(): CarSnap | null {
    const pr = this.pair();
    if (!pr) return null;
    const [a, b, k] = pr;
    const q = a.car, p = b.car;
    if (!p.alive || !q.alive || Math.abs(q.x - p.x) + Math.abs(q.y - p.y) > 3) return p;
    return { ...p, x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k };
  }

  bombs(): BombSnap[] {
    const pr = this.pair();
    if (!pr) return [];
    const [a, b, k] = pr;
    const prev = new Map(a.bombs.map((x) => [x.id, x]));
    // bombas recém-colocadas aparecem já (pelo snapshot mais novo), para quem soltou ver na hora
    const latest = this.latest?.bombs ?? [];
    const seen = new Set<number>();
    const out: BombSnap[] = [];
    const latestIds = new Set(latest.map((x) => x.id));
    for (const bb of b.bombs) {
      if (!latestIds.has(bb.id)) continue; // já explodiu
      seen.add(bb.id);
      const q = prev.get(bb.id) ?? bb;
      out.push({ ...bb, x: q.x + (bb.x - q.x) * k, y: q.y + (bb.y - q.y) * k, fly: bb.fly < 0 ? -1 : q.fly < 0 ? bb.fly : q.fly + (bb.fly - q.fly) * k });
    }
    for (const lb of latest) if (!seen.has(lb.id) && lb.owner === this.me) out.push(lb);
    return out;
  }

  takeEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}
