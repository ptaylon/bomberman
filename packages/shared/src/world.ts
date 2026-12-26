// A simulação do jogo. O servidor roda esta classe e manda o resultado para todos.
// No modo offline (versão de teste com bots) o navegador roda a mesma classe.
import {
  BASE_SPEED, CAR_ACCEL, CAR_ENTER_DIST, CAR_RESPAWN, CAR_SPEED, CHEST_RESPAWN_EVERY, CRATE_REGROW_EVERY,
  DIRS, DT, END_SECONDS, EQUIP_KINDS, FLAME_TIME, FUSE, HOOK_COOLDOWN, HOOK_RANGE, HOOK_SPEED, INVULN_TIME,
  KICK_SPEED, MAX_BOMBS, MAX_PLAYERS, MAX_RANGE, MAX_SPEED_LVL, PICKUP_LIFETIME, POWER_KINDS, RARE_RESPAWN,
  REMOTE_FUSE_MAX, RESPAWN_TIME, ROUND_SECONDS, SPEED_STEP, THROW_DIST, THROW_TIME, Tile, isSolidTile,
  isWalkableTile, type EquipKind, type PickupKind, type PowerKind, type MountKind, type BoostKind,
  BOOST_KINDS, BRICK_COOLDOWN, CAPIVARA_SPEED_MUL, DRONE_EVERY, DRONE_RADIUS, DRONE_TIME, MOUNT_INVULN, MOUNT_KINDS,
  NET_COOLDOWN, NET_RANGE, NET_STUN, PEPPER_BONUS, PEPPER_TIME, ROLL_COOLDOWN, ROLL_DIST, ROLL_SPEED, SHOUT_COOLDOWN,
  SHOUT_RADIUS, SHOUT_STUN, isBoostKind, isMountKind,
} from "./constants.js";
import { generateMap, idx, type GameMap } from "./map.js";
import { moveOnGrid, type MoveCtx, type Mover } from "./movement.js";
import { Rng } from "./rng.js";
import type { GameEvent, InitPayload, Look, PlayerInput, PlayerSnap, Snapshot } from "./types.js";

export interface Player extends Mover {
  id: string;
  look: Look;
  bot: boolean;
  alive: boolean;
  respawn: number;
  invuln: number;
  stun: number;
  coins: number;
  range: number;
  maxBombs: number;
  speedLvl: number;
  kick: boolean;
  equip: [EquipKind | null, EquipKind | null];
  equipAge: [number, number];
  seat: -1 | 0 | 1;
  hook: { tx: number; ty: number } | null;
  hookCd: number;
  pass: Set<number>;
  queue: PlayerInput[];
  last: PlayerInput;
  ack: number;
  moving: boolean;
  mount: MountKind | null;
  mountCd: number;
  roll: { dx: number; dy: number; left: number } | null;
  shield: boolean;
  pepper: number;
  drone: number;
  droneAcc: number;
  toolCd: number;
}

/** Velocidade a pé (blocos por segundo), igual no servidor e na previsão do navegador. */
export function speedFor(speedLvl: number, pepper: boolean, mount: MountKind | null): number {
  const v = BASE_SPEED + speedLvl * SPEED_STEP + (pepper ? PEPPER_BONUS : 0);
  return mount === "capivara" ? v * CAPIVARA_SPEED_MUL : v;
}

/** Bloco onde um jogador consegue pisar: a capivara também entra na água. */
export function walkableForMount(t: number, mount: MountKind | null): boolean {
  return isWalkableTile(t) || (mount === "capivara" && t === Tile.Water);
}

export interface Bomb {
  id: number;
  owner: string;
  x: number;
  y: number;
  timer: number;
  range: number;
  remote: boolean;
  vx: number;
  vy: number;
  fly: { fx: number; fy: number; tx: number; ty: number; t: number } | null;
}

export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  value: number;
  age: number;
  blockFor: string | null;
  blockUntil: number;
}

export interface Chest {
  id: number;
  x: number;
  y: number;
  rare: boolean;
}

export interface Car extends Mover {
  speed: number;
  alive: boolean;
  respawn: number;
  driver: string | null;
  passenger: string | null;
}

const CHEST_TARGET = 16;

export class World {
  readonly seed: number;
  readonly map: GameMap;
  readonly tiles: Uint8Array;
  readonly ground: Uint8Array;
  private rng: Rng;
  tick = 0;
  time = 0;
  phase: "play" | "end" = "play";
  phaseTimer = 0;
  /** true: nova rodada sozinha depois do placar. false: a partida termina e `finished` fica true. */
  autoRestart = true;
  finished = false;
  players = new Map<string, Player>();
  bombs: Bomb[] = [];
  flames = new Map<number, number>(); // índice do bloco -> tempo restante
  flameOwner = new Map<number, string>();
  pickups = new Map<number, Pickup>();
  chests = new Map<number, Chest>(); // por índice do bloco
  car: Car;
  private nextId = 1;
  private crateSpots: number[] = [];
  private crateTarget = 0;
  private rareTimers = new Map<number, number>();
  private chestTimer = 0;
  private crateTimer = 0;
  events: GameEvent[] = [];
  private tileChanges: Array<[number, number]> = [];
  private pickupsDirty = true;
  private chestsDirty = true;
  private builtCrates = new Set<number>(); // caixas levantadas com o tijolo (não dão prêmio)

  constructor(seed = 20261225) {
    this.seed = seed;
    this.map = generateMap(seed);
    this.tiles = this.map.tiles;
    this.ground = new Uint8Array(this.tiles.length);
    this.rng = new Rng(seed ^ 0x9e3779b9);
    const [cx, cy, cd] = this.map.carSpawn;
    this.car = { x: cx + 0.5, y: cy + 0.5, dir: cd, speed: 0, alive: true, respawn: 0, driver: null, passenger: null };
    this.setupWorld();
  }

  private setupWorld() {
    const w = this.map.w;
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      if (t === Tile.Crate) {
        const x = i % w, y = (i / w) | 0;
        let floor = 0;
        for (const [dx, dy] of DIRS) {
          const n = this.tileAt(x + dx, y + dy);
          if (n === Tile.Floor || n === Tile.RuinWall) floor++;
        }
        this.ground[i] = floor >= 2 ? Tile.Floor : Tile.Grass;
        this.crateSpots.push(i);
      } else this.ground[i] = t;
    }
    this.crateTarget = this.crateSpots.length;
    for (const [x, y] of this.map.rareSpots) this.addChest(x, y, true);
    for (let i = 0; i < CHEST_TARGET; i++) this.spawnRandomChest();
  }

  // ---------- helpers de mapa ----------
  inBounds(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.map.w && y < this.map.h;
  }
  tileAt(x: number, y: number): number {
    return this.inBounds(x, y) ? this.tiles[idx(x, y)] : Tile.Rock;
  }
  private setTile(x: number, y: number, t: number) {
    const i = idx(x, y);
    if (this.tiles[i] === t) return;
    this.tiles[i] = t;
    this.tileChanges.push([i, t]);
  }
  bombAt(x: number, y: number): Bomb | undefined {
    return this.bombs.find((b) => !b.fly && Math.floor(b.x) === x && Math.floor(b.y) === y);
  }
  chestAt(x: number, y: number): Chest | undefined {
    return this.inBounds(x, y) ? this.chests.get(idx(x, y)) : undefined;
  }
  pickupAt(x: number, y: number): Pickup | undefined {
    for (const p of this.pickups.values()) if (p.x === x && p.y === y) return p;
    return undefined;
  }
  /** Bloco onde dá para pisar, sem baú nem bomba. */
  isOpen(x: number, y: number): boolean {
    return isWalkableTile(this.tileAt(x, y)) && !this.chestAt(x, y) && !this.bombAt(x, y);
  }

  readonly playerCtx: MoveCtx = {
    blocked: (cx, cy, m) => {
      if (!walkableForMount(this.tileAt(cx, cy), (m as Player).mount ?? null)) return true;
      if (this.chestAt(cx, cy)) return true;
      const b = this.bombAt(cx, cy);
      if (b && !(m as Player).pass?.has(b.id)) return true;
      return false;
    },
  };
  private carCtx: MoveCtx = {
    blocked: (cx, cy) => !this.isOpen(cx, cy),
  };

  // ---------- jogadores ----------
  addPlayer(id: string, look: Look, bot = false): Player | null {
    if (this.players.size >= MAX_PLAYERS) return null;
    const p: Player = {
      id, look: sanitizeLook(look), bot, x: 0, y: 0, dir: 0, alive: true, respawn: 0, invuln: INVULN_TIME, stun: 0,
      coins: 0, range: 2, maxBombs: 1, speedLvl: 0, kick: false, equip: [null, null], equipAge: [0, 0], seat: -1,
      hook: null, hookCd: 0, pass: new Set(), queue: [], last: { seq: 0, dx: 0, dy: 0 }, ack: 0, moving: false,
      mount: null, mountCd: 0, roll: null, shield: false, pepper: 0, drone: 0, droneAcc: 0, toolCd: 0,
    };
    this.placeAtSpawn(p);
    this.players.set(id, p);
    return p;
  }

  removePlayer(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.seat >= 0) this.exitCar(p);
    this.players.delete(id);
  }

  queueInput(id: string, input: PlayerInput) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.queue.length > 12) p.queue.shift();
    p.queue.push({
      seq: input.seq | 0,
      dx: clampDir(input.dx),
      dy: clampDir(input.dy),
      bomb: !!input.bomb,
      use1: !!input.use1,
      use2: !!input.use2,
      act: !!input.act,
    });
  }

  private placeAtSpawn(p: Player) {
    const spawns = this.map.spawns;
    let best = spawns[0];
    let bestScore = -1;
    for (const s of spawns) {
      let near = 99;
      for (const o of this.players.values()) {
        if (o === p || !o.alive) continue;
        near = Math.min(near, Math.abs(o.x - s[0] - 0.5) + Math.abs(o.y - s[1] - 0.5));
      }
      const score = near + this.rng.next() * 6;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    p.x = best[0] + 0.5;
    p.y = best[1] + 0.5;
  }

  speedOf(p: Player) {
    return speedFor(p.speedLvl, p.pepper > 0, p.mount);
  }

  /** O jogador consegue pisar neste bloco (sem contar bombas)? */
  walkableFor(p: Player, x: number, y: number): boolean {
    return walkableForMount(this.tileAt(x, y), p.mount) && !this.chestAt(x, y);
  }

  /** Coloca um item no chão (usado em testes e ferramentas de depuração). */
  spawnPickup(kind: PickupKind, x: number, y: number, value = 1) {
    this.addPickup(kind, x, y, value);
  }

  activeBombs(owner: string) {
    let n = 0;
    for (const b of this.bombs) if (b.owner === owner) n++;
    return n;
  }

  hasEquip(p: Player, k: EquipKind) {
    return p.equip[0] === k || p.equip[1] === k;
  }

  // ---------- passo de simulação ----------
  step() {
    this.tick++;
    this.events = [];
    if (this.phase === "end") {
      this.phaseTimer -= DT;
      for (const p of this.players.values()) this.consumeInput(p);
      if (this.phaseTimer <= 0) {
        if (this.autoRestart) this.resetRound();
        else this.finished = true;
      }
      return;
    }
    this.time += DT;
    if (this.time >= ROUND_SECONDS) {
      this.phase = "end";
      this.phaseTimer = END_SECONDS;
      this.events.push({ type: "round", phase: "end" });
      return;
    }

    for (const p of this.players.values()) this.stepPlayer(p);
    this.stepCar();
    this.stepBombs();
    this.stepFlames();
    this.stepRespawns();
  }

  private consumeInput(p: Player): PlayerInput {
    const inp = p.queue.shift();
    if (inp) {
      p.ack = inp.seq;
      p.last = inp;
      return inp;
    }
    // sem comando novo: mantém a direção, sem ações
    return { seq: p.ack, dx: p.last.dx, dy: p.last.dy };
  }

  private stepPlayer(p: Player) {
    const inp = this.consumeInput(p);
    p.invuln = Math.max(0, p.invuln - DT);
    p.hookCd = Math.max(0, p.hookCd - DT);
    p.mountCd = Math.max(0, p.mountCd - DT);
    p.toolCd = Math.max(0, p.toolCd - DT);
    p.pepper = Math.max(0, p.pepper - DT);
    p.moving = false;

    if (!p.alive) {
      p.respawn -= DT;
      if (p.respawn <= 0) {
        p.alive = true;
        p.invuln = INVULN_TIME;
        p.pass.clear();
        this.placeAtSpawn(p);
      }
      return;
    }

    if (p.seat >= 0) {
      if (inp.act) {
        this.exitCar(p);
        return;
      }
      if (p.seat === 1 && inp.bomb) this.placeBomb(p, Math.floor(this.car.x), Math.floor(this.car.y));
      if (p.seat === 0 && inp.bomb) this.events.push({ type: "honk", x: this.car.x, y: this.car.y });
      p.x = this.car.x;
      p.y = this.car.y;
      p.dir = this.car.dir;
      this.collect(p);
      return;
    }

    this.stepDrone(p);

    if (p.stun > 0) {
      p.stun -= DT;
      return;
    }

    if (p.roll) {
      this.stepRoll(p);
      return;
    }

    if (p.hook) {
      const dx = p.hook.tx + 0.5 - p.x;
      const dy = p.hook.ty + 0.5 - p.y;
      const d = Math.hypot(dx, dy);
      const s = HOOK_SPEED * DT;
      if (d <= s) {
        p.x = p.hook.tx + 0.5;
        p.y = p.hook.ty + 0.5;
        p.hook = null;
      } else {
        p.x += (dx / d) * s;
        p.y += (dy / d) * s;
      }
      p.moving = true;
      this.updatePass(p);
      this.collect(p);
      return;
    }

    const r = moveOnGrid(this.playerCtx, p, inp.dx, inp.dy, this.speedOf(p) * DT);
    p.moving = r.moved > 1e-4;
    if (r.blocked && p.kick) {
      const [bx, by] = r.blocked;
      const fx = Math.floor(p.x) + DIRS[p.dir][0];
      const fy = Math.floor(p.y) + DIRS[p.dir][1];
      const b = this.bombAt(bx, by);
      if (b && bx === fx && by === fy && b.vx === 0 && b.vy === 0) {
        b.vx = DIRS[p.dir][0] * KICK_SPEED;
        b.vy = DIRS[p.dir][1] * KICK_SPEED;
      }
    }
    this.updatePass(p);

    if (inp.bomb) this.placeBomb(p, Math.floor(p.x), Math.floor(p.y));
    if (inp.use1) this.useEquip(p, 0);
    if (inp.use2) this.useEquip(p, 1);
    if (inp.act) {
      if (p.mount) this.useMount(p);
      else this.tryEnterCar(p);
    }
    this.collect(p);
  }

  // ---------- montarias ----------
  private useMount(p: Player) {
    if (p.mountCd > 0 || !p.mount) return;
    if (p.mount === "tatu") {
      const [dx, dy] = DIRS[p.dir];
      p.roll = { dx, dy, left: ROLL_DIST };
      p.mountCd = ROLL_COOLDOWN;
      p.hook = null;
      this.events.push({ type: "roll", id: p.id });
    } else if (p.mount === "tucano") {
      p.mountCd = SHOUT_COOLDOWN;
      for (const o of this.players.values()) {
        if (o === p || !o.alive || o.seat >= 0 || o.invuln > 0) continue;
        if (Math.hypot(o.x - p.x, o.y - p.y) > SHOUT_RADIUS) continue;
        o.stun = Math.max(o.stun, SHOUT_STUN);
        o.roll = null;
      }
      this.events.push({ type: "shout", id: p.id, x: p.x, y: p.y });
    }
    // a capivara não tem botão: ela nada sozinha
  }

  private stepRoll(p: Player) {
    const r = p.roll!;
    const dist = Math.min(r.left, ROLL_SPEED * DT);
    const res = moveOnGrid(this.playerCtx, p, r.dx, r.dy, dist);
    r.left -= res.moved;
    p.moving = res.moved > 1e-4;
    if (res.blocked) {
      // o tatu empurra a bomba que estiver no caminho
      const [bx, by] = res.blocked;
      const b = this.bombAt(bx, by);
      if (b && b.vx === 0 && b.vy === 0 && !p.pass.has(b.id)) {
        b.vx = r.dx * KICK_SPEED;
        b.vy = r.dy * KICK_SPEED;
      }
    }
    if (res.moved < dist - 1e-4 || r.left <= 1e-4) p.roll = null;
    this.updatePass(p);
    this.collect(p);
  }

  /** Perde a montaria (ou o escudo) no lugar de ser derrubado. */
  private hitPlayer(p: Player, by: string | null) {
    if (p.shield) {
      p.shield = false;
      p.invuln = MOUNT_INVULN;
      this.events.push({ type: "shield", id: p.id });
      return;
    }
    if (p.mount) {
      const kind = p.mount;
      p.mount = null;
      p.roll = null;
      p.invuln = MOUNT_INVULN;
      this.events.push({ type: "mount", id: p.id, kind, on: false });
      // caiu da capivara no meio da água: nada até a margem mais próxima
      if (!isWalkableTile(this.tileAt(Math.floor(p.x), Math.floor(p.y)))) this.moveToLand(p);
      return;
    }
    this.downPlayer(p, by);
  }

  private moveToLand(p: Player) {
    const sx = Math.floor(p.x), sy = Math.floor(p.y);
    const seen = new Set<number>([idx(sx, sy)]);
    let frontier: Array<[number, number]> = [[sx, sy]];
    for (let r = 0; r < 20 && frontier.length; r++) {
      const next: Array<[number, number]> = [];
      for (const [fx, fy] of frontier)
        for (const [dx, dy] of DIRS) {
          const nx = fx + dx, ny = fy + dy;
          if (!this.inBounds(nx, ny) || seen.has(idx(nx, ny))) continue;
          seen.add(idx(nx, ny));
          const t = this.tileAt(nx, ny);
          if (isWalkableTile(t) && !this.chestAt(nx, ny) && !this.bombAt(nx, ny)) {
            p.x = nx + 0.5;
            p.y = ny + 0.5;
            p.pass.clear();
            return;
          }
          if (!isSolidTile(t)) next.push([nx, ny]);
        }
      frontier = next;
    }
    const [x, y] = this.map.spawns[0];
    p.x = x + 0.5;
    p.y = y + 0.5;
  }

  // ---------- drone ----------
  private stepDrone(p: Player) {
    if (p.drone <= 0) return;
    p.drone = Math.max(0, p.drone - DT);
    p.droneAcc += DT;
    if (p.droneAcc < DRONE_EVERY) return;
    p.droneAcc = 0;
    let best: Pickup | null = null;
    let bestD = DRONE_RADIUS + 0.01;
    for (const pk of this.pickups.values()) {
      if (pk.kind !== "coin") continue;
      if (pk.blockFor === p.id && this.time < pk.blockUntil) continue;
      const d = Math.hypot(pk.x + 0.5 - p.x, pk.y + 0.5 - p.y);
      if (d < bestD) {
        bestD = d;
        best = pk;
      }
    }
    if (!best) return;
    p.coins += best.value;
    this.pickups.delete(best.id);
    this.pickupsDirty = true;
    this.events.push({ type: "drone", id: p.id, x: best.x, y: best.y });
  }

  private updatePass(p: Player) {
    for (const id of p.pass) {
      const b = this.bombs.find((x) => x.id === id);
      if (!b || Math.abs(b.x - p.x) >= 0.85 || Math.abs(b.y - p.y) >= 0.85) p.pass.delete(id);
    }
  }

  private placeBomb(p: Player, cx: number, cy: number) {
    if (this.activeBombs(p.id) >= p.maxBombs) return;
    if (this.bombAt(cx, cy) || this.chestAt(cx, cy)) return;
    const remote = this.hasEquip(p, "detonator");
    const b: Bomb = {
      id: this.nextId++, owner: p.id, x: cx + 0.5, y: cy + 0.5, timer: remote ? REMOTE_FUSE_MAX : FUSE,
      range: p.range, remote, vx: 0, vy: 0, fly: null,
    };
    this.bombs.push(b);
    // quem está em cima da bomba pode sair dela
    for (const o of this.players.values()) {
      if (o.alive && Math.abs(o.x - b.x) < 0.85 && Math.abs(o.y - b.y) < 0.85) o.pass.add(b.id);
    }
  }

  private useEquip(p: Player, slot: 0 | 1) {
    const k = p.equip[slot];
    if (!k) return;
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    const [dx, dy] = DIRS[p.dir];
    if (k === "detonator") {
      for (const b of this.bombs) if (b.owner === p.id && b.remote) b.timer = 0;
    } else if (k === "glove") {
      if (this.activeBombs(p.id) >= p.maxBombs) return;
      for (let d = THROW_DIST; d <= THROW_DIST + 4; d++) {
        const tx = cx + dx * d, ty = cy + dy * d;
        if (!this.inBounds(tx, ty)) return;
        if (this.isOpen(tx, ty)) {
          const remote = this.hasEquip(p, "detonator");
          this.bombs.push({
            id: this.nextId++, owner: p.id, x: tx + 0.5, y: ty + 0.5, timer: remote ? REMOTE_FUSE_MAX : FUSE + THROW_TIME,
            range: p.range, remote, vx: 0, vy: 0, fly: { fx: p.x, fy: p.y, tx: tx + 0.5, ty: ty + 0.5, t: 0 },
          });
          return;
        }
      }
    } else if (k === "hook") {
      if (p.hookCd > 0) return;
      for (let d = 1; d <= HOOK_RANGE; d++) {
        const tx = cx + dx * d, ty = cy + dy * d;
        if (!this.inBounds(tx, ty)) return;
        const t = this.tileAt(tx, ty);
        if (isSolidTile(t) || t === Tile.Crate || this.chestAt(tx, ty)) {
          if (d < 2) return;
          const gx = tx - dx, gy = ty - dy;
          if (!this.isOpen(gx, gy)) return;
          p.hook = { tx: gx, ty: gy };
          p.hookCd = HOOK_COOLDOWN;
          this.events.push({ type: "hook", id: p.id, x: tx + 0.5, y: ty + 0.5 });
          return;
        }
      }
      p.hookCd = 0.4; // errou: nada à frente
    } else if (k === "brick") {
      if (p.toolCd > 0) return;
      const tx = cx + dx, ty = cy + dy;
      if (!this.canBuild(tx, ty)) return;
      this.setTile(tx, ty, Tile.Crate);
      this.builtCrates.add(idx(tx, ty));
      p.toolCd = BRICK_COOLDOWN;
    } else if (k === "net") {
      if (p.toolCd > 0) return;
      p.toolCd = NET_COOLDOWN;
      let ex = cx, ey = cy;
      let hit: Player | null = null;
      for (let d = 1; d <= NET_RANGE && !hit; d++) {
        const tx = cx + dx * d, ty = cy + dy * d;
        const t = this.tileAt(tx, ty);
        if (isSolidTile(t) || t === Tile.Crate || this.chestAt(tx, ty) || !this.inBounds(tx, ty)) break;
        ex = tx;
        ey = ty;
        for (const o of this.players.values()) {
          if (o === p || !o.alive || o.seat >= 0) continue;
          if (Math.floor(o.x) === tx && Math.floor(o.y) === ty) {
            hit = o;
            break;
          }
        }
      }
      if (hit && hit.invuln <= 0) {
        hit.stun = Math.max(hit.stun, NET_STUN);
        hit.roll = null;
        hit.hook = null;
      }
      this.events.push({ type: "net", id: p.id, x: p.x, y: p.y, tx: ex + 0.5, ty: ey + 0.5, hit: hit && hit.invuln <= 0 ? hit.id : null });
    }
  }

  private canBuild(x: number, y: number): boolean {
    const t = this.tileAt(x, y);
    if (t !== Tile.Grass && t !== Tile.Floor && t !== Tile.Sand && t !== Tile.Road) return false;
    if (this.chestAt(x, y) || this.bombAt(x, y) || this.pickupAt(x, y) || this.flames.has(idx(x, y))) return false;
    if (this.bombs.some((b) => b.fly && Math.floor(b.fly.tx) === x && Math.floor(b.fly.ty) === y)) return false;
    for (const o of this.players.values()) {
      if (!o.alive) continue;
      if (Math.abs(o.x - x - 0.5) < 0.95 && Math.abs(o.y - y - 0.5) < 0.95) return false;
    }
    const c = this.car;
    if (c.alive && Math.abs(c.x - x - 0.5) < 1.2 && Math.abs(c.y - y - 0.5) < 1.2) return false;
    return true;
  }

  private collect(p: Player) {
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    const pk = this.pickupAt(cx, cy);
    if (!pk) return;
    if (pk.blockFor === p.id && this.time < pk.blockUntil) return;
    const k = pk.kind;
    if (k === "coin") p.coins += pk.value;
    else if (k === "range") p.range = Math.min(MAX_RANGE, p.range + 1);
    else if (k === "bombs") p.maxBombs = Math.min(MAX_BOMBS, p.maxBombs + 1);
    else if (k === "speed") p.speedLvl = Math.min(MAX_SPEED_LVL, p.speedLvl + 1);
    else if (k === "kick") p.kick = true;
    else if (k === "shield") p.shield = true;
    else if (k === "pepper") p.pepper = PEPPER_TIME;
    else if (k === "drone") {
      p.drone = DRONE_TIME;
      p.droneAcc = 0;
    } else if (isMountKind(k)) {
      if (p.seat >= 0 || p.mount === k) return; // dentro do carro não dá para montar
      const old = p.mount;
      p.mount = k;
      p.mountCd = 0.4;
      p.roll = null;
      this.pickups.delete(pk.id);
      this.pickupsDirty = true;
      if (old) this.addPickup(old, cx, cy, 1, p.id);
      // montou em cima da água? só a capivara fica; os outros vão para a margem
      if (!walkableForMount(this.tileAt(cx, cy), k)) this.moveToLand(p);
      this.events.push({ type: "get", id: p.id, kind: k, value: 1 });
      this.events.push({ type: "mount", id: p.id, kind: k, on: true });
      return;
    } else {
      if (this.hasEquip(p, k)) return; // já tem esse equipamento
      let slot: 0 | 1 = p.equip[0] === null ? 0 : p.equip[1] === null ? 1 : p.equipAge[0] <= p.equipAge[1] ? 0 : 1;
      const old = p.equip[slot];
      p.equip[slot] = k;
      p.equipAge[slot] = this.tick;
      if (old) {
        this.pickups.delete(pk.id);
        this.addPickup(old, cx, cy, 1, p.id);
        this.events.push({ type: "get", id: p.id, kind: k, value: 1 });
        return;
      }
    }
    this.pickups.delete(pk.id);
    this.pickupsDirty = true;
    this.events.push({ type: "get", id: p.id, kind: k, value: pk.value });
  }

  private addPickup(kind: PickupKind, x: number, y: number, value = 1, blockFor: string | null = null) {
    const id = this.nextId++;
    this.pickups.set(id, { id, kind, x, y, value, age: 0, blockFor, blockUntil: this.time + 2 });
    this.pickupsDirty = true;
  }

  /** Espalha moedas em blocos livres perto de (x, y). */
  private scatterCoins(x: number, y: number, n: number) {
    const cells = this.freeCellsNear(x, y, 3, true);
    let i = 0;
    while (n > 0 && cells.length) {
      const [cx, cy] = cells[i % cells.length];
      const v = Math.min(n, i < cells.length ? 1 : 2);
      const existing = this.pickupAt(cx, cy);
      if (existing && existing.kind === "coin") {
        existing.value += v;
        this.pickupsDirty = true;
      } else if (!existing) this.addPickup("coin", cx, cy, v);
      n -= v;
      i++;
      if (i > 40) break;
    }
  }

  freeCellsNear(x: number, y: number, radius: number, includeSelf: boolean): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    const seen = new Set<number>([idx(x, y)]);
    let frontier: Array<[number, number]> = [[x, y]];
    if (includeSelf && isWalkableTile(this.tileAt(x, y)) && !this.chestAt(x, y)) out.push([x, y]);
    for (let r = 0; r < radius; r++) {
      const next: Array<[number, number]> = [];
      for (const [fx, fy] of frontier)
        for (const [dx, dy] of DIRS) {
          const nx = fx + dx, ny = fy + dy;
          if (!this.inBounds(nx, ny) || seen.has(idx(nx, ny))) continue;
          seen.add(idx(nx, ny));
          if (!isWalkableTile(this.tileAt(nx, ny)) || this.chestAt(nx, ny)) continue;
          out.push([nx, ny]);
          next.push([nx, ny]);
        }
      frontier = next;
    }
    return out;
  }

  // ---------- carro ----------
  private tryEnterCar(p: Player) {
    const c = this.car;
    if (p.mount) return; // montado não entra no carro
    if (!c.alive || Math.hypot(c.x - p.x, c.y - p.y) > CAR_ENTER_DIST) return;
    if (!c.driver) {
      c.driver = p.id;
      p.seat = 0;
    } else if (!c.passenger) {
      c.passenger = p.id;
      p.seat = 1;
    } else return;
    p.hook = null;
    p.x = c.x;
    p.y = c.y;
    this.events.push({ type: "car", id: p.id, enter: true });
  }

  private exitCar(p: Player, ejected = false) {
    const c = this.car;
    if (c.driver === p.id) {
      c.driver = c.passenger;
      c.passenger = null;
      if (c.driver) {
        const d = this.players.get(c.driver);
        if (d) d.seat = 0;
      }
    } else if (c.passenger === p.id) c.passenger = null;
    p.seat = -1;
    const cx = Math.floor(c.x), cy = Math.floor(c.y);
    const spots = this.freeCellsNear(cx, cy, 2, false).filter(([x, y]) => !this.bombAt(x, y));
    const [sx, sy] = spots.length ? spots[0] : [cx, cy];
    p.x = sx + 0.5;
    p.y = sy + 0.5;
    p.pass.clear();
    const b = this.bombAt(sx, sy);
    if (b) p.pass.add(b.id);
    if (ejected) {
      p.stun = 0.6;
      p.invuln = Math.max(p.invuln, 1.2);
    }
    if (!ejected) this.events.push({ type: "car", id: p.id, enter: false });
  }

  private stepCar() {
    const c = this.car;
    if (!c.alive) {
      c.respawn -= DT;
      if (c.respawn <= 0) {
        const [x, y, d] = this.map.carSpawn;
        // só volta se o ponto estiver livre
        if (this.isOpen(x, y)) {
          c.alive = true;
          c.x = x + 0.5;
          c.y = y + 0.5;
          c.dir = d;
          c.speed = 0;
        } else c.respawn = 1;
      }
      return;
    }
    const driver = c.driver ? this.players.get(c.driver) : undefined;
    const inp = driver ? driver.last : { dx: 0, dy: 0 };
    let dx = inp.dx, dy = inp.dy;
    if (dx !== 0 || dy !== 0) {
      c.speed = Math.min(CAR_SPEED, c.speed + CAR_ACCEL * DT);
    } else {
      c.speed = Math.max(0, c.speed - CAR_ACCEL * 1.6 * DT);
      dx = DIRS[c.dir][0];
      dy = DIRS[c.dir][1];
    }
    if (c.speed > 0) {
      const prevDir = c.dir;
      const r = moveOnGrid(this.carCtx, c, dx, dy, c.speed * DT);
      if (r.moved < 1e-4) c.speed = 0;
      else if ((prevDir % 2) !== (c.dir % 2)) c.speed *= 0.75; // curva perde velocidade
    }
    for (const id of [c.driver, c.passenger]) {
      const p = id ? this.players.get(id) : undefined;
      if (p) {
        p.x = c.x;
        p.y = c.y;
      }
    }
  }

  // ---------- bombas e explosões ----------
  private stepBombs() {
    for (const b of this.bombs) {
      if (b.fly) {
        b.fly.t += DT / THROW_TIME;
        if (b.fly.t >= 1) {
          b.fly = null;
          // se o bloco foi ocupado no meio do voo, a bomba explode ao cair
          const cx = Math.floor(b.x), cy = Math.floor(b.y);
          if (!isWalkableTile(this.tileAt(cx, cy)) || this.chestAt(cx, cy) || this.bombs.some((o) => o !== b && !o.fly && Math.floor(o.x) === cx && Math.floor(o.y) === cy)) b.timer = 0;
        }
      } else if (b.vx !== 0 || b.vy !== 0) {
        const sx = Math.sign(b.vx), sy = Math.sign(b.vy);
        const cx = Math.floor(b.x), cy = Math.floor(b.y);
        const step = Math.hypot(b.vx, b.vy) * DT;
        const nx = cx + sx, ny = cy + sy;
        const occupied = (x: number, y: number) =>
          !isWalkableTile(this.tileAt(x, y)) || !!this.chestAt(x, y) ||
          this.bombs.some((o) => o !== b && !o.fly && Math.floor(o.x) === x && Math.floor(o.y) === y) ||
          [...this.players.values()].some((p) => p.alive && p.seat < 0 && Math.floor(p.x) === x && Math.floor(p.y) === y) ||
          (this.car.alive && Math.floor(this.car.x) === x && Math.floor(this.car.y) === y);
        if (occupied(nx, ny)) {
          const s = sx !== 0 ? sx : sy;
          const tgt = (sx !== 0 ? cx : cy) + 0.5;
          const pos = sx !== 0 ? b.x : b.y;
          const left = (tgt - pos) * s;
          const np = left <= step ? tgt : pos + s * step;
          if (sx !== 0) b.x = np;
          else b.y = np;
          if (np === tgt) {
            b.vx = 0;
            b.vy = 0;
          }
        } else {
          b.x += sx * Math.min(step, 0.45);
          b.y += sy * Math.min(step, 0.45);
        }
      }
      b.timer -= DT;
    }
    // explode em cadeia
    let guard = 0;
    while (guard++ < 64) {
      const ready = this.bombs.find((b) => b.timer <= 0 && !b.fly);
      if (!ready) break;
      this.explode(ready);
    }
  }

  private explode(b: Bomb) {
    this.bombs = this.bombs.filter((x) => x !== b);
    const cx = Math.floor(b.x), cy = Math.floor(b.y);
    const cells: Array<[number, number]> = [[cx, cy]];
    for (const [dx, dy] of DIRS) {
      for (let r = 1; r <= b.range; r++) {
        const x = cx + dx * r, y = cy + dy * r;
        if (!this.inBounds(x, y)) break;
        const t = this.tileAt(x, y);
        if (isSolidTile(t)) break;
        cells.push([x, y]);
        if (t === Tile.Crate) {
          this.breakCrate(x, y);
          break;
        }
        const ch = this.chestAt(x, y);
        if (ch) {
          this.openChest(ch);
          break;
        }
        const other = this.bombAt(x, y);
        if (other) {
          other.timer = 0;
          break;
        }
      }
    }
    for (const [x, y] of cells) {
      this.flames.set(idx(x, y), FLAME_TIME);
      this.flameOwner.set(idx(x, y), b.owner);
    }
    this.events.push({ type: "boom", x: cx, y: cy, cells });
    this.applyFlames();
  }

  private breakCrate(x: number, y: number) {
    const i = idx(x, y);
    this.setTile(x, y, this.ground[i] || Tile.Grass);
    if (this.builtCrates.delete(i)) return; // caixa de tijolo: sem prêmio
    const roll = this.rng.next();
    if (roll < 0.2) {
      const w = this.rng.next();
      const kind: PowerKind = w < 0.32 ? "range" : w < 0.64 ? "bombs" : w < 0.88 ? "speed" : "kick";
      this.addPickup(kind, x, y);
    } else if (roll < 0.27) {
      const w = this.rng.next();
      const kind: BoostKind = w < 0.28 ? "shield" : w < 0.7 ? "pepper" : "drone";
      this.addPickup(kind, x, y);
    } else if (roll < 0.285) {
      this.addPickup(this.rng.pick(MOUNT_KINDS), x, y);
    } else if (roll < 0.43) this.addPickup("coin", x, y, 1);
  }

  private addChest(x: number, y: number, rare: boolean) {
    const id = this.nextId++;
    this.chests.set(idx(x, y), { id, x, y, rare });
    this.chestsDirty = true;
  }

  private openChest(ch: Chest) {
    this.chests.delete(idx(ch.x, ch.y));
    this.chestsDirty = true;
    this.events.push({ type: "chest", x: ch.x, y: ch.y, rare: ch.rare });
    if (ch.rare) {
      this.addPickup(this.rng.pick(EQUIP_KINDS), ch.x, ch.y);
      const near = this.freeCellsNear(ch.x, ch.y, 2, false);
      let n = 4;
      for (const [x, y] of near) {
        if (n <= 0) break;
        if (this.pickupAt(x, y)) continue;
        this.addPickup("coin", x, y, 1);
        n--;
      }
      this.rareTimers.set(idx(ch.x, ch.y), RARE_RESPAWN);
    } else {
      this.scatterCoins(ch.x, ch.y, this.rng.int(3, 5));
      if (this.rng.chance(0.3)) {
        const near = this.freeCellsNear(ch.x, ch.y, 2, false).filter(([x, y]) => !this.pickupAt(x, y));
        if (near.length) {
          const [x, y] = this.rng.pick(near);
          this.addPickup(this.rng.chance(0.3) ? this.rng.pick(BOOST_KINDS) : this.rng.pick(POWER_KINDS), x, y);
        }
      }
      if (this.rng.chance(0.08)) {
        const near = this.freeCellsNear(ch.x, ch.y, 2, false).filter(([x, y]) => !this.pickupAt(x, y));
        if (near.length) {
          const [x, y] = this.rng.pick(near);
          this.addPickup(this.rng.pick(MOUNT_KINDS), x, y);
        }
      }
    }
  }

  private applyFlames() {
    for (const p of this.players.values()) {
      if (!p.alive || p.seat >= 0 || p.invuln > 0) continue;
      const i = idx(Math.floor(p.x), Math.floor(p.y));
      if (this.flames.has(i)) this.hitPlayer(p, this.flameOwner.get(i) ?? null);
    }
    const c = this.car;
    if (c.alive && this.flames.has(idx(Math.floor(c.x), Math.floor(c.y)))) this.destroyCar();
  }

  private stepFlames() {
    this.applyFlames();
    for (const [i, t] of this.flames) {
      const nt = t - DT;
      if (nt <= 0) {
        this.flames.delete(i);
        this.flameOwner.delete(i);
      } else this.flames.set(i, nt);
    }
  }

  private destroyCar() {
    const c = this.car;
    c.alive = false;
    c.respawn = CAR_RESPAWN;
    c.speed = 0;
    this.events.push({ type: "carboom", x: c.x, y: c.y });
    for (const id of [c.passenger, c.driver]) {
      const p = id ? this.players.get(id) : undefined;
      if (p) this.exitCar(p, true);
    }
    c.driver = null;
    c.passenger = null;
  }

  private downPlayer(p: Player, by: string | null) {
    p.alive = false;
    p.respawn = RESPAWN_TIME;
    p.hook = null;
    p.stun = 0;
    p.roll = null;
    p.mount = null;
    p.shield = false;
    p.pepper = 0;
    p.drone = 0;
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    const lost = Math.floor(p.coins / 2);
    p.coins -= lost;
    if (lost > 0) this.scatterCoins(cx, cy, lost);
    const owned: PowerKind[] = [];
    if (p.range > 2) owned.push("range");
    if (p.maxBombs > 1) owned.push("bombs");
    if (p.speedLvl > 0) owned.push("speed");
    if (p.kick) owned.push("kick");
    if (owned.length) {
      const k = this.rng.pick(owned);
      if (k === "range") p.range--;
      else if (k === "bombs") p.maxBombs--;
      else if (k === "speed") p.speedLvl--;
      else p.kick = false;
      const near = this.freeCellsNear(cx, cy, 2, true).filter(([x, y]) => !this.pickupAt(x, y));
      if (near.length) {
        const [x, y] = this.rng.pick(near);
        this.addPickup(k, x, y);
      }
    }
    this.events.push({ type: "down", id: p.id, by: by === p.id ? null : by });
  }

  // ---------- o mundo se renova ----------
  private nearPlayer(x: number, y: number, dist: number) {
    for (const p of this.players.values()) {
      if (Math.abs(p.x - x - 0.5) + Math.abs(p.y - y - 0.5) < dist) return true;
    }
    return false;
  }

  private spawnRandomChest(): boolean {
    for (let tries = 0; tries < 60; tries++) {
      const x = this.rng.int(1, this.map.w - 2), y = this.rng.int(1, this.map.h - 2);
      const t = this.tileAt(x, y);
      if (t !== Tile.Grass && t !== Tile.Floor && t !== Tile.Sand) continue;
      if (this.map.islandTiles.has(idx(x, y))) continue;
      if (this.chestAt(x, y) || this.bombAt(x, y) || this.pickupAt(x, y) || this.nearPlayer(x, y, 6)) continue;
      if (this.map.spawns.some(([sx, sy]) => Math.abs(sx - x) + Math.abs(sy - y) < 3)) continue;
      // precisa de pelo menos um vizinho livre para dar acesso
      let open = 0;
      for (const [dx, dy] of DIRS) {
        const n = this.tileAt(x + dx, y + dy);
        if (isWalkableTile(n) || n === Tile.Crate) open++;
      }
      if (open < 2) continue;
      this.addChest(x, y, false);
      return true;
    }
    return false;
  }

  private stepRespawns() {
    let regular = 0;
    for (const c of this.chests.values()) if (!c.rare) regular++;
    this.chestTimer += DT;
    if (this.chestTimer >= CHEST_RESPAWN_EVERY) {
      this.chestTimer = 0;
      for (let i = 0; i < 2 && regular < CHEST_TARGET; i++) if (this.spawnRandomChest()) regular++;
    }
    for (const [i, t] of this.rareTimers) {
      const nt = t - DT;
      if (nt > 0) {
        this.rareTimers.set(i, nt);
        continue;
      }
      const x = i % this.map.w, y = (i / this.map.w) | 0;
      if (!this.chestAt(x, y) && !this.bombAt(x, y) && !this.pickupAt(x, y) && !this.nearPlayer(x, y, 2)) {
        this.addChest(x, y, true);
        this.rareTimers.delete(i);
      } else this.rareTimers.set(i, 2);
    }
    this.crateTimer += DT;
    if (this.crateTimer >= CRATE_REGROW_EVERY) {
      this.crateTimer = 0;
      let crates = 0;
      for (const i of this.crateSpots) if (this.tiles[i] === Tile.Crate) crates++;
      for (let k = 0; k < 8 && crates < this.crateTarget; k++) {
        const i = this.rng.pick(this.crateSpots);
        if (this.tiles[i] === Tile.Crate) continue;
        const x = i % this.map.w, y = (i / this.map.w) | 0;
        if (this.nearPlayer(x, y, 4) || this.bombAt(x, y) || this.pickupAt(x, y) || this.chestAt(x, y) || this.flames.has(i)) continue;
        if (this.car.alive && Math.abs(this.car.x - x - 0.5) + Math.abs(this.car.y - y - 0.5) < 3) continue;
        this.setTile(x, y, Tile.Crate);
        crates++;
      }
    }
    for (const p of [...this.pickups.values()]) {
      p.age += DT;
      if (p.age > PICKUP_LIFETIME * (p.kind === "coin" ? 2 : 1) && !EQUIP_KINDS.includes(p.kind as EquipKind)) {
        this.pickups.delete(p.id);
        this.pickupsDirty = true;
      }
    }
  }

  private resetRound() {
    // nova rodada no mesmo mapa
    const fresh = new World(this.seed);
    this.tiles.set(fresh.tiles);
    for (let i = 0; i < this.tiles.length; i++) this.tileChanges.push([i, this.tiles[i]]);
    this.bombs = [];
    this.flames.clear();
    this.flameOwner.clear();
    this.pickups = fresh.pickups;
    this.chests = fresh.chests;
    this.nextId = Math.max(this.nextId, 100000) + 1;
    for (const c of this.chests.values()) c.id += this.nextId;
    this.nextId += 100000;
    this.rareTimers.clear();
    this.builtCrates.clear();
    this.car = fresh.car;
    this.time = 0;
    this.phase = "play";
    this.pickupsDirty = true;
    this.chestsDirty = true;
    for (const p of this.players.values()) {
      Object.assign(p, {
        alive: true, respawn: 0, invuln: INVULN_TIME, stun: 0, coins: 0, range: 2, maxBombs: 1, speedLvl: 0, kick: false,
        equip: [null, null], equipAge: [0, 0], seat: -1, hook: null, hookCd: 0,
        mount: null, mountCd: 0, roll: null, shield: false, pepper: 0, drone: 0, droneAcc: 0, toolCd: 0,
      });
      p.pass.clear();
      this.placeAtSpawn(p);
    }
    this.events.push({ type: "round", phase: "play" });
  }

  // ---------- rede ----------
  snapshot(full = false): Snapshot {
    const players: PlayerSnap[] = [];
    for (const p of this.players.values()) {
      players.push({
        id: p.id, look: p.look, bot: p.bot, x: round3(p.x), y: round3(p.y), dir: p.dir, alive: p.alive,
        inv: p.invuln > 0, seat: p.seat, hook: p.hook ? [p.hook.tx, p.hook.ty] : null, stun: p.stun > 0, coins: p.coins,
        range: p.range, bombs: p.maxBombs, speed: p.speedLvl, kick: p.kick, eq: [p.equip[0], p.equip[1]], ack: p.ack,
        moving: p.moving, respawnIn: Math.max(0, Math.ceil(p.respawn)),
        mount: p.mount, shield: p.shield, pepper: p.pepper > 0, drone: Math.ceil(p.drone), rolling: !!p.roll,
      });
    }
    const c = this.car;
    const snap: Snapshot = {
      tick: this.tick,
      timeLeft: this.phase === "play" ? Math.max(0, ROUND_SECONDS - this.time) : Math.max(0, this.phaseTimer),
      phase: this.phase,
      players,
      bombs: this.bombs.map((b) => ({
        id: b.id, owner: b.owner, x: round3(b.x), y: round3(b.y), remote: b.remote, fly: b.fly ? round3(b.fly.t) : -1,
        fx: b.fly ? round3(b.fly.fx) : 0, fy: b.fly ? round3(b.fly.fy) : 0, timer: round3(b.timer),
      })),
      car: { x: round3(c.x), y: round3(c.y), dir: c.dir, alive: c.alive, driver: c.driver, passenger: c.passenger, speed: round3(c.speed) },
      events: this.events,
    };
    if (full || this.pickupsDirty) snap.pickups = [...this.pickups.values()].map((p) => ({ id: p.id, kind: p.kind, x: p.x, y: p.y, value: p.value }));
    if (full || this.chestsDirty) snap.chests = [...this.chests.values()].map((c) => ({ id: c.id, x: c.x, y: c.y, rare: c.rare }));
    if (this.tileChanges.length) snap.tiles = this.tileChanges;
    return snap;
  }

  /** Chame depois de mandar o snapshot do passo para todos. */
  clearDirty() {
    this.pickupsDirty = false;
    this.chestsDirty = false;
    this.tileChanges = [];
  }

  initPayload(you: string): InitPayload {
    return { you, seed: this.seed, tiles: encodeTiles(this.tiles), snapshot: { ...this.snapshot(true), events: [] } };
  }
}

export function encodeTiles(t: Uint8Array): string {
  let s = "";
  for (let i = 0; i < t.length; i++) s += String.fromCharCode(48 + t[i]);
  return s;
}
export function decodeTiles(s: string): Uint8Array {
  const t = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) t[i] = s.charCodeAt(i) - 48;
  return t;
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}
function clampDir(n: unknown): number {
  const v = Number(n) || 0;
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
export function sanitizeLook(l: Partial<Look> | undefined): Look {
  const name = String(l?.name ?? "Jogador").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 14) || "Jogador";
  return {
    name,
    body: HEX.test(String(l?.body)) ? String(l!.body) : "#f2c094",
    outfit: HEX.test(String(l?.outfit)) ? String(l!.outfit) : "#2f7de1",
    hat: Math.max(0, Math.min(7, Math.floor(Number(l?.hat) || 0))),
    face: Math.max(0, Math.min(2, Math.floor(Number(l?.face) || 0))),
  };
}
