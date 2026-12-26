// Jogadores controlados pelo computador, para testar sozinho e completar salas.
// Eles mandam comandos pela mesma porta que um jogador de verdade.
import { DIRS, FLAME_TIME, FUSE, NET_RANGE, SHOUT_RADIUS, Tile, isEquipKind, isMountKind, isSolidTile } from "./constants.js";
import { idx } from "./map.js";
import { Rng } from "./rng.js";
import type { Look, PlayerInput } from "./types.js";
import type { Player, World } from "./world.js";

const NAMES = ["Faísca", "Brasa", "Cometa", "Pipoca", "Zuca", "Lume", "Trovão", "Graveto"];
const COLORS = ["#f2c094", "#c98d5e", "#8d5a3b", "#ffd9b8", "#a3e3ff", "#c7f08a", "#ffb3d1", "#e0c3ff"];
const OUTFITS = ["#e2483d", "#2f7de1", "#24a35a", "#f0a020", "#8a4fd8", "#1fb5b0", "#ff6fa8", "#34495e"];

export function randomLook(rng: Rng, i: number): Look {
  return {
    name: NAMES[i % NAMES.length],
    body: rng.pick(COLORS),
    outfit: OUTFITS[i % OUTFITS.length],
    hat: rng.int(0, 5),
    face: rng.int(0, 2),
  };
}

interface Brain {
  id: string;
  seq: number;
  path: Array<[number, number]>;
  think: number;
  wanderUntil: number;
  bombCooldown: number;
}

export class BotManager {
  private brains: Brain[] = [];
  private rng: Rng;
  private cur: Player | null = null; // bot que está pensando agora (para saber onde ele pisa)
  constructor(private world: World, seed = 7) {
    this.rng = new Rng(seed);
  }

  add(count: number): string[] {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const n = this.brains.length;
      const id = `bot-${n + 1}-${Math.floor(this.rng.next() * 1e6)}`;
      if (!this.world.addPlayer(id, randomLook(this.rng, n), true)) break;
      this.brains.push({ id, seq: 0, path: [], think: 0, wanderUntil: 0, bombCooldown: 0 });
      ids.push(id);
    }
    return ids;
  }

  removeOne(): boolean {
    const b = this.brains.pop();
    if (!b) return false;
    this.world.removePlayer(b.id);
    return true;
  }

  get count() {
    return this.brains.length;
  }

  /** Chame uma vez por passo, antes de world.step(). */
  update() {
    const danger = computeDanger(this.world);
    for (const b of this.brains) {
      const p = this.world.players.get(b.id);
      if (!p) continue;
      this.world.queueInput(b.id, this.decide(b, p, danger));
    }
  }

  private decide(b: Brain, p: Player, danger: Float32Array): PlayerInput {
    const w = this.world;
    const input: PlayerInput = { seq: ++b.seq, dx: 0, dy: 0 };
    if (!p.alive || w.phase !== "play") {
      b.path = [];
      return input;
    }
    if (p.seat >= 0) {
      input.act = true;
      return input;
    }
    this.cur = p;
    if (p.roll || p.stun > 0) return input; // rolando ou atordoado: espera
    b.bombCooldown -= 1 / 20;
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    const cur = idx(cx, cy);
    const speed = w.speedOf(p);

    // 1) em perigo: corre para um lugar seguro
    if (danger[cur] < Infinity) {
      if (!b.path.length || !this.pathSafe(b.path, danger, speed)) {
        b.path = this.bfs(cx, cy, danger, speed, (i) => danger[i] === Infinity, 30) ?? [];
      }
      return this.follow(b, p, input, danger);
    }

    // 2) detonador: explode as bombas remotas quando estiver seguro
    const slotDet = p.equip[0] === "detonator" ? 0 : p.equip[1] === "detonator" ? 1 : -1;
    if (slotDet >= 0 && w.bombs.some((x) => x.owner === p.id && x.remote)) {
      if (slotDet === 0) input.use1 = true;
      else input.use2 = true;
    }

    // 2b) montaria e rede
    this.useAbilities(p, cx, cy, input, danger);

    // 3) soltar bomba perto de caixa, baú ou rival, se houver rota de fuga
    if (b.bombCooldown <= 0 && w.activeBombs(p.id) < p.maxBombs && this.worthBombing(p, cx, cy)) {
      const hyp = new Float32Array(danger);
      markBomb(w, hyp, cx, cy, p.range, FUSE);
      const escape = this.bfs(cx, cy, hyp, speed, (i) => hyp[i] === Infinity, 9, true);
      if (escape) {
        input.bomb = true;
        b.path = escape;
        b.bombCooldown = 0.6;
        return this.follow(b, p, input, hyp);
      }
    }

    // 4) escolhe um objetivo
    b.think -= 1 / 20;
    if (!b.path.length || b.think <= 0) {
      b.think = 0.5 + this.rng.next() * 0.5;
      b.path = this.chooseGoal(p, cx, cy, danger, speed);
    }
    return this.follow(b, p, input, danger);
  }

  private useAbilities(p: Player, cx: number, cy: number, input: PlayerInput, danger: Float32Array) {
    const w = this.world;
    const rivals = [...w.players.values()].filter((o) => o !== p && o.alive && o.seat < 0 && o.invuln <= 0);
    if (p.mount === "tucano" && p.mountCd <= 0) {
      if (rivals.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < SHOUT_RADIUS - 0.4) && this.rng.chance(0.4)) input.act = true;
    } else if (p.mount === "tatu" && p.mountCd <= 0 && this.rng.chance(0.015)) {
      // só rola se a pista à frente estiver livre e segura
      const [dx, dy] = DIRS[p.dir];
      let ok = true;
      for (let k = 1; k <= 4 && ok; k++) {
        const x = cx + dx * k, y = cy + dy * k;
        if (!w.walkableFor(p, x, y) || w.bombAt(x, y) || danger[idx(x, y)] < Infinity) ok = false;
      }
      if (ok) input.act = true;
    }
    const slotNet = p.equip[0] === "net" ? 0 : p.equip[1] === "net" ? 1 : -1;
    if (slotNet >= 0 && p.toolCd <= 0) {
      const [dx, dy] = DIRS[p.dir];
      for (let k = 1; k <= NET_RANGE; k++) {
        const x = cx + dx * k, y = cy + dy * k;
        const t = w.tileAt(x, y);
        if (isSolidTile(t) || t === Tile.Crate || w.chestAt(x, y)) break;
        if (rivals.some((o) => Math.floor(o.x) === x && Math.floor(o.y) === y)) {
          if (slotNet === 0) input.use1 = true;
          else input.use2 = true;
          break;
        }
      }
    }
  }

  private worthBombing(p: Player, cx: number, cy: number): boolean {
    const w = this.world;
    for (const [dx, dy] of DIRS) {
      const t = w.tileAt(cx + dx, cy + dy);
      if (t === Tile.Crate || w.chestAt(cx + dx, cy + dy)) return true;
    }
    for (const o of w.players.values()) {
      if (o === p || !o.alive || o.seat >= 0 || o.invuln > 0) continue;
      const ox = Math.floor(o.x), oy = Math.floor(o.y);
      if (ox !== cx && oy !== cy) continue;
      const d = Math.abs(ox - cx) + Math.abs(oy - cy);
      if (d === 0 || d > p.range) continue;
      const sx = Math.sign(ox - cx), sy = Math.sign(oy - cy);
      let clear = true;
      for (let k = 1; k < d; k++) {
        const t = w.tileAt(cx + sx * k, cy + sy * k);
        if (isSolidTile(t) || t === Tile.Crate || w.chestAt(cx + sx * k, cy + sy * k)) clear = false;
      }
      if (clear && this.rng.chance(0.5)) return true;
    }
    return false;
  }

  private chooseGoal(p: Player, cx: number, cy: number, danger: Float32Array, speed: number): Array<[number, number]> {
    const w = this.world;
    const pickupCells = new Set<number>();
    for (const pk of w.pickups.values()) {
      if (isEquipKind(pk.kind) && w.hasEquip(p, pk.kind)) continue;
      if (isMountKind(pk.kind) && p.mount) continue; // já montado: não fica trocando de bicho
      pickupCells.add(idx(pk.x, pk.y));
    }
    const nearPickup = this.bfs(cx, cy, danger, speed, (i) => pickupCells.has(i), 14);
    if (nearPickup && nearPickup.length) return nearPickup;
    const adjTo = (i: number, test: (x: number, y: number) => boolean) => {
      const x = i % w.map.w, y = (i / w.map.w) | 0;
      return DIRS.some(([dx, dy]) => test(x + dx, y + dy));
    };
    const chest = this.bfs(cx, cy, danger, speed, (i) => adjTo(i, (x, y) => !!w.chestAt(x, y)), 26);
    if (chest && chest.length) return chest;
    if (this.rng.chance(0.25)) {
      // às vezes vai atrás de um rival
      const rivals = [...w.players.values()].filter((o) => o !== p && o.alive && o.seat < 0);
      if (rivals.length) {
        const r = this.rng.pick(rivals);
        const target = idx(Math.floor(r.x), Math.floor(r.y));
        const path = this.bfs(cx, cy, danger, speed, (i) => i === target, 40);
        if (path && path.length) return path.slice(0, 8);
      }
    }
    const crate = this.bfs(cx, cy, danger, speed, (i) => adjTo(i, (x, y) => w.tileAt(x, y) === Tile.Crate), 20);
    if (crate && crate.length) return crate;
    // passeia
    const tx = this.rng.int(2, w.map.w - 3), ty = this.rng.int(2, w.map.h - 3);
    const far = this.bfs(cx, cy, danger, speed, (i) => Math.abs((i % w.map.w) - tx) + Math.abs(((i / w.map.w) | 0) - ty) < 4, 60);
    return far ?? [];
  }

  private pathSafe(path: Array<[number, number]>, danger: Float32Array, speed: number): boolean {
    let t = 0;
    for (const [x, y] of path) {
      t += 1 / speed;
      const d = danger[idx(x, y)];
      if (d < Infinity && d > t - FLAME_TIME && d < t + 0.3) return false;
    }
    const last = path[path.length - 1];
    return danger[idx(last[0], last[1])] === Infinity;
  }

  /** Busca em largura até um bloco que satisfaça goal. Devolve o caminho (sem o bloco atual). */
  private bfs(
    sx: number, sy: number, danger: Float32Array, speed: number, goal: (i: number) => boolean, maxDepth: number, ignoreStartBomb = false,
  ): Array<[number, number]> | null {
    const w = this.world;
    const W = w.map.w;
    const start = idx(sx, sy);
    if (goal(start) && !ignoreStartBomb) return [];
    const prev = new Map<number, number>([[start, -1]]);
    let frontier = [start];
    for (let depth = 1; depth <= maxDepth && frontier.length; depth++) {
      const next: number[] = [];
      const tArrive = depth / speed;
      for (const i of frontier) {
        const x = i % W, y = (i / W) | 0;
        for (const [dx, dy] of DIRS) {
          const nx = x + dx, ny = y + dy;
          const j = idx(nx, ny);
          if (prev.has(j) || !w.inBounds(nx, ny)) continue;
          const walk = this.cur ? w.walkableFor(this.cur, nx, ny) : w.isOpen(nx, ny);
          if (!walk || w.bombAt(nx, ny)) continue;
          const d = danger[j];
          if (d < Infinity && d > tArrive - FLAME_TIME - 0.1 && d < tArrive + 0.35) continue;
          prev.set(j, i);
          if (goal(j)) {
            const path: Array<[number, number]> = [];
            let k = j;
            while (k !== start) {
              path.unshift([k % W, (k / W) | 0]);
              k = prev.get(k)!;
            }
            return path;
          }
          next.push(j);
        }
      }
      frontier = next;
    }
    return null;
  }

  private follow(b: Brain, p: Player, input: PlayerInput, danger: Float32Array): PlayerInput {
    while (b.path.length) {
      const [nx, ny] = b.path[0];
      if (Math.abs(p.x - nx - 0.5) < 0.12 && Math.abs(p.y - ny - 0.5) < 0.12) b.path.shift();
      else break;
    }
    if (!b.path.length) return input;
    const [nx, ny] = b.path[0];
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    // não entra num bloco que vai explodir já
    const d = danger[idx(nx, ny)];
    if ((nx !== cx || ny !== cy) && d < 0.5 && danger[idx(cx, cy)] === Infinity) {
      b.path = [];
      return input;
    }
    if (nx === cx && ny === cy) {
      // centraliza no bloco
      input.dx = Math.sign(nx + 0.5 - p.x);
      input.dy = Math.abs(p.x - nx - 0.5) > 0.1 ? 0 : Math.sign(ny + 0.5 - p.y);
      if (input.dx !== 0) input.dy = 0;
    } else {
      input.dx = Math.sign(nx - cx);
      input.dy = Math.sign(ny - cy);
      if (input.dx !== 0 && input.dy !== 0) input.dy = 0;
    }
    if (Math.abs(nx - cx) + Math.abs(ny - cy) > 1) b.path = [];
    return input;
  }
}

/** Tempo até cada bloco pegar fogo (Infinity = seguro). */
export function computeDanger(w: World): Float32Array {
  const danger = new Float32Array(w.map.w * w.map.h).fill(Infinity);
  for (const [i] of w.flames) danger[i] = 0;
  for (const b of w.bombs) {
    const t = b.remote ? 1 : Math.max(0, b.timer);
    markBomb(w, danger, Math.floor(b.x), Math.floor(b.y), b.range, t);
  }
  return danger;
}

export function markBomb(w: World, danger: Float32Array, cx: number, cy: number, range: number, t: number) {
  const mark = (x: number, y: number) => {
    const i = idx(x, y);
    if (danger[i] > t) danger[i] = t;
  };
  mark(cx, cy);
  for (const [dx, dy] of DIRS) {
    for (let r = 1; r <= range; r++) {
      const x = cx + dx * r, y = cy + dy * r;
      if (!w.inBounds(x, y)) break;
      const tile = w.tileAt(x, y);
      if (isSolidTile(tile)) break;
      mark(x, y);
      if (tile === Tile.Crate || w.chestAt(x, y)) break;
    }
  }
}
