// Cenas do Phaser: o mundo (mapa, personagens, bombas, carro) e o painel por cima.
import Phaser from "phaser";
import {
  ALL_PICKUP_KINDS, BOOST_HELP, CAR_ENTER_DIST, EQUIP_HELP, GAME_TITLE, MAP_H, MAP_W, MOUNT_HELP, MOUNT_KINDS, PICKUP_LABEL,
  SHOUT_RADIUS, TICK_RATE, TILE_PX, Tile, isBoostKind, isEquipKind, isMountKind,
  type GameEvent, type Look, type MountKind, type PlayerSnap,
} from "@estopim/shared";
import {
  CHAR_FOOT_Y, CHAR_H, bombCanvas, carCanvas, characterCanvas, chestCanvas, drawTileset, droneCanvas, flameCanvas, lookKey,
  mountCanvas, netCanvas, pickupCanvas, tatuBallCanvas, tileIndex, type Facing,
} from "./art";
import type { Transport } from "./net";
import { GamepadInput } from "./gamepad";
import { getBindings, keyActionLabel, padActionLabel, type KeyAction } from "./bindings";
import { sfx, toggleMute } from "./sound";
import { ClientState, type ViewPlayer } from "./state";

const S = TILE_PX;
const MINI_W = 200;
const MINI_H = Math.round((MINI_W * MAP_H) / MAP_W);

interface PlayerView {
  root: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Image;
  mount: Phaser.GameObjects.Image;
  ball: Phaser.GameObjects.Image;
  drone: Phaser.GameObjects.Image;
  shield: Phaser.GameObjects.Graphics;
  shadow: Phaser.GameObjects.Ellipse;
  label: Phaser.GameObjects.Text;
  key: string;
  flip: boolean; // último lado (esquerda) para quando anda para cima ou para baixo
}

const MOUNT_SCALE = 0.62;
const CHAR_SCALE = 0.42;

/** Teclado lido direto do navegador (pelo KeyboardEvent.code), para respeitar a configuração de controles. */
class KeyTracker {
  readonly down = new Set<string>();
  readonly pressed = new Set<string>();
  private onDown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
    if (document.body.dataset.overlay) return; // menu de pausa aberto: o teclado é do menu
    const bound = Object.values(getBindings().keys).some((pair) => pair.includes(e.code));
    if (bound || e.code === "Escape") e.preventDefault();
    if (!e.repeat) this.pressed.add(e.code);
    this.down.add(e.code);
  };
  private onUp = (e: KeyboardEvent) => {
    this.down.delete(e.code);
  };
  private onBlur = () => this.down.clear();

  constructor() {
    window.addEventListener("keydown", this.onDown);
    window.addEventListener("keyup", this.onUp);
    window.addEventListener("blur", this.onBlur);
  }

  isDown(a: KeyAction) {
    return getBindings().keys[a].some((c) => !!c && this.down.has(c));
  }
  justPressed(a: KeyAction) {
    return getBindings().keys[a].some((c) => !!c && this.pressed.has(c));
  }
  endFrame() {
    this.pressed.clear();
  }
  destroy() {
    window.removeEventListener("keydown", this.onDown);
    window.removeEventListener("keyup", this.onUp);
    window.removeEventListener("blur", this.onBlur);
  }
}

export interface GameHooks {
  /** Esc ou Start: abre o menu de pausa (fica com quem chamou o jogo). */
  onPause: () => void;
}

export interface HudData {
  me: PlayerSnap | undefined;
  players: PlayerSnap[];
  timeLeft: number;
  phase: "play" | "end";
  hint: string;
  ping: number;
  online: boolean;
}

export class WorldScene extends Phaser.Scene {
  private transport!: Transport;
  private state = new ClientState();
  private ready = false;
  private layer!: Phaser.Tilemaps.TilemapLayer;
  private views = new Map<string, PlayerView>();
  private bombViews = new Map<number, Phaser.GameObjects.Image>();
  private pickupViews = new Map<number, Phaser.GameObjects.Image>();
  private chestViews = new Map<number, Phaser.GameObjects.Image>();
  private car!: Phaser.GameObjects.Image;
  private rope!: Phaser.GameObjects.Graphics;
  private mini!: Phaser.Cameras.Scene2D.Camera;
  private miniDots!: Phaser.GameObjects.Graphics;
  private camTarget!: Phaser.GameObjects.Zone;
  private pickupsVersion = -1;
  private chestsVersion = -1;
  private keys = new KeyTracker();
  private hooks!: GameHooks;
  paused = false;
  private latch = { bomb: false, use1: false, use2: false, act: false };
  private sendAcc = 0;
  private hookAnchors = new Map<string, { x: number; y: number }>();
  private hud!: HudScene;
  private pad = new GamepadInput();

  constructor() {
    super("world");
  }

  init(data: { transport: Transport; hooks: GameHooks }) {
    this.transport = data.transport;
    this.hooks = data.hooks;
  }

  create() {
    const tex = this.textures;
    tex.addCanvas("tiles", drawTileset());
    tex.addCanvas("bomb", bombCanvas(false));
    tex.addCanvas("bomb-remote", bombCanvas(true));
    tex.addCanvas("flame", flameCanvas());
    tex.addCanvas("chest", chestCanvas(false));
    tex.addCanvas("chest-rare", chestCanvas(true));
    tex.addCanvas("car", carCanvas());
    for (const k of ALL_PICKUP_KINDS) {
      tex.addCanvas(`pk-${k}`, pickupCanvas(k));
      tex.addCanvas(`icon-${k}`, pickupCanvas(k, 44));
    }
    for (const k of MOUNT_KINDS) for (let f = 0; f < 3; f++) tex.addCanvas(`mount-${k}-${f}`, mountCanvas(k, f));
    tex.addCanvas("tatu-ball", tatuBallCanvas());
    tex.addCanvas("drone", droneCanvas());
    tex.addCanvas("net", netCanvas());

    this.cameras.main.setBackgroundColor("#2f6b3a");
    this.cameras.main.setBounds(0, 0, MAP_W * S, MAP_H * S);
    this.camTarget = this.add.zone(0, 0, 1, 1);
    this.rope = this.add.graphics().setDepth(60);
    this.car = this.add.image(0, 0, "car").setDepth(10).setVisible(false);
    this.miniDots = this.add.graphics().setDepth(100);

    this.scene.launch("hud");
    this.scene.bringToTop("hud");
    this.hud = this.scene.get("hud") as HudScene;
    this.pad.onConnect = (name) => {
      const ps = this.pad.poll().playstation;
      this.hud.setGamepad(true, ps);
      this.hud.toast(`${name} conectado. ${padHelp(ps, false)}`, 3500);
    };
    this.pad.onDisconnect = () => {
      this.hud.setGamepad(false);
      this.hud.toast("Controle desconectado");
    };

    this.transport.onInit = (p) => {
      this.state.init(p);
      this.buildMap();
      this.ready = true;
    };
    this.transport.onSnap = (s) => {
      if (this.ready) this.state.applySnap(s);
    };
    this.transport.onError = (msg) => this.hud.showError(msg);
    (this.transport as unknown as { start(): void }).start();

    this.scale.on("resize", () => this.layoutCameras());
    this.events.on("shutdown", () => this.transport.close());
    this.events.on("destroy", () => this.keys.destroy());
  }

  private buildMap() {
    const data: number[][] = [];
    for (let y = 0; y < MAP_H; y++) {
      const row: number[] = [];
      for (let x = 0; x < MAP_W; x++) row.push(tileIndex(this.state.tiles[y * MAP_W + x], x, y));
      data.push(row);
    }
    const map = this.make.tilemap({ data, tileWidth: S, tileHeight: S });
    const ts = map.addTilesetImage("tiles", "tiles", S, S, 0, 0)!;
    this.layer = map.createLayer(0, ts, 0, 0) as Phaser.Tilemaps.TilemapLayer;
    this.layer.setDepth(0);

    this.cameras.main.startFollow(this.camTarget, true, 0.18, 0.18);
    this.mini = this.cameras.add(0, 0, MINI_W, MINI_H).setName("mini");
    this.mini.setZoom(MINI_W / (MAP_W * S));
    this.mini.centerOn((MAP_W * S) / 2, (MAP_H * S) / 2);
    this.mini.setBackgroundColor("rgba(10,20,30,0.6)");
    this.cameras.main.ignore(this.miniDots);
    this.layoutCameras();
  }

  private layoutCameras() {
    const w = this.scale.width, h = this.scale.height;
    const zoom = Math.max(0.55, Math.min(1.25, Math.min(w / (S * 22), h / (S * 14))));
    this.cameras.main.setZoom(zoom);
    if (this.mini) {
      const small = w < 700;
      this.mini.setVisible(!small);
      this.mini.setPosition(w - MINI_W - 12, h - MINI_H - 12);
    }
  }

  private ensureCharTexture(look: Look, facing: Facing = 0, step = 0): string {
    const key = lookKey(look, facing, step);
    if (!this.textures.exists(key)) this.textures.addCanvas(key, characterCanvas(look, facing, step));
    return key;
  }

  update(_t: number, deltaMs: number) {
    if (!this.ready) return;
    const dt = deltaMs / 1000;
    this.handleInput(deltaMs);

    // blocos que mudaram (caixa quebrada, caixa que voltou)
    for (const [i, t] of this.state.tileQueue) {
      const x = i % MAP_W, y = (i / MAP_W) | 0;
      this.layer.putTileAt(tileIndex(t, x, y), x, y);
    }
    this.state.tileQueue = [];

    this.syncPickups();
    this.syncChests();
    const players = this.state.players(dt);
    this.drawPlayers(players);
    this.drawCar();
    this.drawBombs();
    this.drawRopes(players);
    for (const e of this.state.takeEvents()) this.onEvent(e);

    const me = players.find((p) => p.id === this.state.me);
    if (me) this.camTarget.setPosition(me.rx * S, me.ry * S);
    this.drawMinimap(players);
    this.updateHud(me);
  }

  private handleInput(deltaMs: number) {
    const k = this.keys;
    const pad = this.pad.poll();
    if (!this.paused) {
      if (k.pressed.has("Escape") || pad.pressed.has("start")) this.hooks.onPause();
      if (k.justPressed("bomb")) this.latch.bomb = true;
      if (k.justPressed("use1")) this.latch.use1 = true;
      if (k.justPressed("use2")) this.latch.use2 = true;
      if (k.justPressed("act")) this.latch.act = true;
      if (k.pressed.has("KeyM")) this.hud.toast(toggleMute() ? "Som desligado (M)" : "Som ligado (M)");
      if (pad.pressed.has("bomb")) this.latch.bomb = true;
      if (pad.pressed.has("use1")) this.latch.use1 = true;
      if (pad.pressed.has("use2")) this.latch.use2 = true;
      if (pad.pressed.has("act")) this.latch.act = true;
    }
    k.endFrame();
    this.sendAcc += deltaMs;
    const step = 1000 / TICK_RATE;
    if (this.sendAcc > step * 4) this.sendAcc = step;
    while (this.sendAcc >= step) {
      this.sendAcc -= step;
      let dx = (k.isDown("right") ? 1 : 0) - (k.isDown("left") ? 1 : 0);
      let dy = (k.isDown("down") ? 1 : 0) - (k.isDown("up") ? 1 : 0);
      if (this.paused) dx = dy = 0;
      else if (dx === 0 && dy === 0) {
        dx = pad.dx;
        dy = pad.dy;
      }
      const input = this.state.makeInput(dx, dy, { ...this.latch });
      if (this.latch.bomb) sfx.drop();
      this.latch = { bomb: false, use1: false, use2: false, act: false };
      this.transport.send(input);
    }
  }

  private syncPickups() {
    if (this.pickupsVersion === this.state.pickupsVersion) {
      const t = this.time.now / 300;
      for (const [id, img] of this.pickupViews) img.y = img.getData("baseY") + Math.sin(t + id) * 2;
      return;
    }
    this.pickupsVersion = this.state.pickupsVersion;
    for (const [id, img] of this.pickupViews) {
      if (!this.state.pickups.has(id)) {
        img.destroy();
        this.pickupViews.delete(id);
      }
    }
    for (const p of this.state.pickups.values()) {
      if (this.pickupViews.has(p.id)) continue;
      const img = this.add.image(p.x * S + S / 2, p.y * S + S / 2, `pk-${p.kind}`).setDepth(2);
      img.setData("baseY", img.y);
      if (p.kind !== "coin") img.setScale(0.95);
      this.pickupViews.set(p.id, img);
      this.mini?.ignore(img);
    }
  }

  private syncChests() {
    if (this.chestsVersion === this.state.chestsVersion) return;
    this.chestsVersion = this.state.chestsVersion;
    for (const [id, img] of this.chestViews) {
      if (!this.state.chests.has(id)) {
        img.destroy();
        this.chestViews.delete(id);
      }
    }
    for (const c of this.state.chests.values()) {
      if (this.chestViews.has(c.id)) continue;
      const img = this.add.image(c.x * S + S / 2, c.y * S + S / 2, c.rare ? "chest-rare" : "chest").setDepth(3);
      this.chestViews.set(c.id, img);
      if (c.rare) this.tweens.add({ targets: img, scale: 1.08, yoyo: true, repeat: -1, duration: 700 });
    }
  }

  private drawPlayers(players: ViewPlayer[]) {
    const seen = new Set<string>();
    const now = this.time.now;
    for (const p of players) {
      seen.add(p.id);
      let v = this.views.get(p.id);
      if (!v) {
        const shadow = this.add.ellipse(0, 12, 26, 9, 0x000000, 0.22);
        const mount = this.add.image(0, 2, "mount-tatu-0").setScale(MOUNT_SCALE).setVisible(false);
        const ball = this.add.image(0, 4, "tatu-ball").setScale(0.75).setVisible(false);
        const body = this.add.image(0, 0, this.ensureCharTexture(p.look)).setScale(CHAR_SCALE).setOrigin(0.5, CHAR_FOOT_Y / CHAR_H);
        const shield = this.add.graphics().setVisible(false);
        shield.lineStyle(2.5, 0xfff1c9, 0.9);
        shield.strokeCircle(0, -10, 24);
        shield.fillStyle(0xffe7b0, 0.16);
        shield.fillCircle(0, -10, 24);
        const drone = this.add.image(0, -36, "drone").setScale(0.8).setVisible(false);
        const isMe = p.id === this.state.me;
        const label = this.add
          .text(0, -40, p.look.name, {
            fontFamily: "Nunito, sans-serif", fontSize: "12px", fontStyle: "bold", color: isMe ? "#fff27a" : "#ffffff",
            stroke: "#1a1d24", strokeThickness: 3,
          })
          .setOrigin(0.5, 1);
        const root = this.add.container(0, 0, [shadow, mount, ball, body, shield, drone, label]);
        this.mini?.ignore(root);
        v = { root, body, mount, ball, drone, shield, shadow, label, key: "", flip: false };
        this.views.set(p.id, v);
      }
      const visible = p.alive && p.seat < 0;
      v.root.setVisible(visible);
      if (!visible) continue;
      const moving = p.moving || !!p.hook || p.rolling;
      if (p.dir === 1) v.flip = true;
      else if (p.dir === 3) v.flip = false;
      const riding = !!p.mount;
      // montado, o personagem fica de perfil em cima do bicho
      const facing: Facing = riding ? 1 : p.dir === 0 ? 0 : p.dir === 2 ? 2 : 1;
      const step = moving && !riding ? (Math.floor(now / 140) % 2 ? 1 : 2) : 0;
      const key = this.ensureCharTexture(p.look, facing, step);
      if (v.key !== key) {
        v.body.setTexture(key);
        v.key = key;
      }
      const bob = moving ? Math.abs(Math.sin(now / 70)) * (riding ? 2 : 3) : 0;
      v.root.setPosition(p.rx * S, p.ry * S);
      v.root.setDepth(10 + p.ry);
      v.body.setFlipX(facing === 1 && v.flip);

      // montaria
      v.mount.setVisible(riding && !p.rolling);
      v.ball.setVisible(riding && p.rolling);
      if (riding) {
        const frame = moving ? (Math.floor(now / 120) % 2 ? 1 : 2) : 0;
        v.mount.setTexture(`mount-${p.mount}-${frame}`).setFlipX(v.flip);
        const ti = Math.floor(p.ry) * MAP_W + Math.floor(p.rx);
        const swimming = p.mount === "capivara" && this.state.tiles[ti] === Tile.Water;
        if (swimming) v.mount.setCrop(0, 0, 64, 30);
        else v.mount.setCrop();
        v.mount.y = 2 - bob * 0.5 + (swimming ? 4 : 0);
        if (p.rolling) v.ball.setAngle(v.ball.angle + (v.flip ? -24 : 24));
        v.body.y = (p.mount === "tucano" ? -15 : -11) - bob;
        v.label.y = p.mount === "tucano" ? -52 : -48;
      } else {
        v.body.y = 4 - bob;
        v.label.y = -40;
      }
      v.shadow.setSize(riding ? 38 : 26, riding ? 11 : 9);
      v.body.setAngle(p.stun ? Math.sin(now / 40) * 12 : moving && !riding ? Math.sin(now / 90) * 4 : 0);
      v.body.setTint(p.pepper && Math.floor(now / 120) % 2 ? 0xffb38a : 0xffffff);
      v.root.setAlpha(p.inv ? (Math.floor(now / 100) % 2 ? 0.45 : 1) : 1);

      // casca de coco (escudo) e drone
      v.shield.setVisible(p.shield);
      if (p.shield) v.shield.setAlpha(0.65 + Math.sin(now / 160) * 0.25);
      const hasDrone = p.drone > 0;
      v.drone.setVisible(hasDrone && (p.drone > 5 || Math.floor(now / 150) % 2 === 0));
      if (hasDrone) {
        const t = now / 420 + p.id.length;
        v.drone.setPosition(Math.cos(t) * 20, -38 + Math.sin(t * 2) * 4);
        v.drone.setFlipX(Math.sin(t) > 0);
      }
    }
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        v.root.destroy();
        this.views.delete(id);
      }
    }
  }

  private drawCar() {
    const c = this.state.car();
    if (!c || !c.alive) {
      this.car.setVisible(false);
      return;
    }
    this.car.setVisible(true);
    this.car.setPosition(c.x * S, c.y * S);
    this.car.setDepth(10 + c.y + 0.1);
    this.car.setAngle([90, 180, -90, 0][c.dir]);
  }

  private drawBombs() {
    const bombs = this.state.bombs();
    const seen = new Set<number>();
    const pulse = 1 + Math.sin(this.time.now / 90) * 0.06;
    for (const b of bombs) {
      seen.add(b.id);
      let img = this.bombViews.get(b.id);
      if (!img) {
        img = this.add.image(0, 0, b.remote ? "bomb-remote" : "bomb");
        this.bombViews.set(b.id, img);
        this.mini?.ignore(img);
      }
      let x = b.x, y = b.y, lift = 0;
      if (b.fly >= 0) {
        x = b.fx + (b.x - b.fx) * b.fly;
        y = b.fy + (b.y - b.fy) * b.fly;
        lift = Math.sin(b.fly * Math.PI) * S * 1.3;
      }
      img.setPosition(x * S, y * S - lift);
      img.setDepth(lift ? 55 : 4 + y * 0.001);
      const urgent = !b.remote && b.timer < 0.8;
      img.setScale(urgent ? pulse * 1.08 : pulse);
      img.setTint(urgent && Math.floor(this.time.now / 80) % 2 ? 0xff8a8a : 0xffffff);
    }
    for (const [id, img] of this.bombViews) {
      if (!seen.has(id)) {
        img.destroy();
        this.bombViews.delete(id);
      }
    }
  }

  private drawRopes(players: ViewPlayer[]) {
    this.rope.clear();
    for (const p of players) {
      const a = this.hookAnchors.get(p.id);
      if (!p.hook || !a) continue;
      this.rope.lineStyle(3, 0xe9eef6, 1);
      this.rope.lineBetween(p.rx * S, p.ry * S - 6, a.x * S, a.y * S);
      this.rope.fillStyle(0xc0c8d4, 1);
      this.rope.fillCircle(a.x * S, a.y * S, 4);
    }
  }

  private onEvent(e: GameEvent) {
    const me = this.state.mePlayer;
    switch (e.type) {
      case "boom": {
        for (const [x, y] of e.cells) {
          const f = this.add.image(x * S + S / 2, y * S + S / 2, "flame").setDepth(50).setScale(1.15);
          this.mini?.ignore(f);
          this.tweens.add({ targets: f, alpha: 0, scale: 0.7, duration: 480, ease: "Quad.easeIn", onComplete: () => f.destroy() });
        }
        const d = me ? Math.hypot(me.x - e.x, me.y - e.y) : 99;
        const near = Math.max(0, 1 - d / 18);
        if (near > 0) {
          sfx.boom(near);
          if (d < 7) {
            this.cameras.main.shake(140, 0.004 * near);
            this.pad.rumble(160, 0.6 * near);
          }
        }
        break;
      }
      case "carboom": {
        const f = this.add.image(e.x * S, e.y * S, "flame").setDepth(56).setScale(3);
        this.tweens.add({ targets: f, alpha: 0, scale: 4.5, duration: 700, onComplete: () => f.destroy() });
        sfx.carBoom();
        this.pad.rumble(400, 0.9);
        this.cameras.main.shake(260, 0.008);
        this.hud.toast("O carro explodiu! Volta daqui a pouco.");
        break;
      }
      case "get":
        if (e.id === this.state.me) {
          if (e.kind === "coin") sfx.coin();
          else if (isMountKind(e.kind)) {
            /* o aviso vem no evento "mount" */
          } else if (isEquipKind(e.kind)) {
            sfx.equip();
            this.hud.toast(`${PICKUP_LABEL[e.kind]}: ${EQUIP_HELP[e.kind]}`, 3200);
          } else if (isBoostKind(e.kind)) {
            sfx.equip();
            this.hud.toast(`${PICKUP_LABEL[e.kind]}: ${BOOST_HELP[e.kind]}`, 3000);
          } else {
            sfx.power();
            this.hud.toast(PICKUP_LABEL[e.kind]);
          }
        }
        break;
      case "down":
        if (e.id === this.state.me) {
          sfx.down();
          this.pad.rumble(350, 1);
          this.hud.toast("Você foi derrubado e perdeu metade das moedas.", 2600);
        } else if (e.by === this.state.me) {
          const v = this.state.latest?.players.find((p) => p.id === e.id);
          this.hud.toast(`Você derrubou ${v?.look.name ?? "alguém"}!`);
        }
        break;
      case "chest":
        if (me && Math.hypot(me.x - e.x, me.y - e.y) < 12) {
          const t = this.add
            .text(e.x * S + S / 2, e.y * S, e.rare ? "Baú raro!" : "Baú aberto", {
              fontFamily: "Nunito, sans-serif", fontSize: "13px", fontStyle: "bold", color: e.rare ? "#f0d2ff" : "#ffe58a",
              stroke: "#1a1d24", strokeThickness: 3,
            })
            .setOrigin(0.5)
            .setDepth(80);
          this.mini?.ignore(t);
          this.tweens.add({ targets: t, y: t.y - 30, alpha: 0, duration: 1200, onComplete: () => t.destroy() });
        }
        break;
      case "hook":
        this.hookAnchors.set(e.id, { x: e.x, y: e.y });
        if (e.id === this.state.me) sfx.hook();
        break;
      case "honk":
        if (me && Math.hypot(me.x - e.x, me.y - e.y) < 14) sfx.honk();
        break;
      case "round":
        if (e.phase === "play") this.hud.toast("Nova rodada! Junte o máximo de moedas.", 2600);
        break;
      case "car":
        break;
      case "mount": {
        const mine = e.id === this.state.me;
        const p = this.state.latest?.players.find((x) => x.id === e.id);
        if (e.on) {
          if (mine) {
            sfx.mount();
            this.hud.toast(`Você montou: ${PICKUP_LABEL[e.kind]}. ${this.mountAbilityText(e.kind)}`, 3400);
          }
        } else {
          if (p && me && Math.hypot(me.x - p.x, me.y - p.y) < 14) sfx.dismount();
          if (p) this.puff(p.x, p.y, 0xd8c2a0);
          if (mine) this.hud.toast(`Você perdeu ${mountName(e.kind)}, mas escapou da explosão!`, 2600);
        }
        break;
      }
      case "shield": {
        const p = this.state.latest?.players.find((x) => x.id === e.id);
        if (p) this.ring(p.x, p.y - 0.3, 0xfff1c9, 1.2, 380);
        if (e.id === this.state.me) {
          sfx.shield();
          this.hud.toast("A casca de coco aguentou a explosão!", 2200);
        }
        break;
      }
      case "shout": {
        this.ring(e.x, e.y, 0xffa52e, SHOUT_RADIUS, 420);
        if (me && Math.hypot(me.x - e.x, me.y - e.y) < 14) sfx.shout();
        if (me && e.id !== this.state.me && Math.hypot(me.x - e.x, me.y - e.y) <= SHOUT_RADIUS && me.stun) this.hud.toast("O grito do tucano deixou você tonto!");
        break;
      }
      case "roll":
        if (me && e.id === this.state.me) sfx.roll();
        break;
      case "net": {
        const img = this.add.image(e.x * S, e.y * S, "net").setDepth(58).setScale(0.5);
        this.mini?.ignore(img);
        this.tweens.add({
          targets: img, x: e.tx * S, y: e.ty * S, scale: 1, angle: 200, duration: 220,
          onComplete: () => this.tweens.add({ targets: img, alpha: 0, delay: e.hit ? 900 : 100, duration: 300, onComplete: () => img.destroy() }),
        });
        if (me && Math.hypot(me.x - e.x, me.y - e.y) < 14) sfx.net();
        if (e.hit === this.state.me) this.hud.toast("Você foi pego por uma rede!");
        else if (e.hit && e.id === this.state.me) this.hud.toast("Pegou na rede!");
        break;
      }
      case "drone": {
        const owner = this.views.get(e.id);
        const c = this.add.image(e.x * S + S / 2, e.y * S + S / 2, "pk-coin").setDepth(57);
        this.mini?.ignore(c);
        if (owner) this.tweens.add({ targets: c, x: owner.root.x, y: owner.root.y - 36, scale: 0.4, duration: 260, onComplete: () => c.destroy() });
        else c.destroy();
        if (e.id === this.state.me) sfx.coin();
        break;
      }
    }
  }

  private mountAbilityText(k: MountKind): string {
    const b = getBindings();
    const act = this.hud.usingGamepad ? padActionLabel(b, "act", this.hud.playstation) : keyActionLabel(b, "act");
    if (k === "capivara") return "Ela nada na água e aguenta uma explosão.";
    return `${act}: ${MOUNT_HELP[k]}. Aguenta uma explosão.`;
  }

  private ring(x: number, y: number, color: number, radiusTiles: number, ms: number) {
    const g = this.add.graphics().setDepth(57);
    this.mini?.ignore(g);
    const st = { r: 4 };
    this.tweens.add({
      targets: st, r: radiusTiles * S, duration: ms, ease: "Quad.easeOut",
      onUpdate: () => {
        g.clear();
        g.lineStyle(4, color, 1 - st.r / (radiusTiles * S + 1));
        g.strokeCircle(x * S, y * S, st.r);
      },
      onComplete: () => g.destroy(),
    });
  }

  private puff(x: number, y: number, color: number) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const d = this.add.circle(x * S, y * S, 5, color, 0.9).setDepth(57);
      this.mini?.ignore(d);
      this.tweens.add({ targets: d, x: x * S + Math.cos(a) * 22, y: y * S + Math.sin(a) * 16, alpha: 0, scale: 0.4, duration: 420, onComplete: () => d.destroy() });
    }
  }

  private drawMinimap(players: ViewPlayer[]) {
    const g = this.miniDots;
    g.clear();
    if (!this.mini || !this.mini.visible) return;
    const r = 34;
    for (const c of this.state.chests.values()) {
      g.fillStyle(c.rare ? 0xd08cff : 0xf4c542, 1);
      g.fillRect(c.x * S + S / 2 - r * 0.6, c.y * S + S / 2 - r * 0.6, r * 1.2, r * 1.2);
    }
    const car = this.state.car();
    if (car?.alive) {
      g.fillStyle(0xf2b630, 1);
      g.fillRect(car.x * S - r, car.y * S - r * 0.7, r * 2, r * 1.4);
    }
    for (const p of players) {
      if (!p.alive) continue;
      const isMe = p.id === this.state.me;
      g.fillStyle(isMe ? 0xffffff : 0xff4d5e, 1);
      g.fillCircle(p.rx * S, p.ry * S, isMe ? r * 1.4 : r);
    }
    const view = this.cameras.main.worldView;
    g.lineStyle(14, 0xffffff, 0.8);
    g.strokeRect(view.x, view.y, view.width, view.height);
  }

  private updateHud(me: ViewPlayer | undefined) {
    const s = this.state.latest;
    if (!s) return;
    let hint = "";
    const car = s.car;
    if (me && me.alive) {
      const pad = this.hud.usingGamepad;
      const b = getBindings(), ps = this.hud.playstation;
      const exit = pad ? padActionLabel(b, "act", ps) : keyActionLabel(b, "act");
      const fire = pad ? padActionLabel(b, "bomb", ps) : keyActionLabel(b, "bomb");
      if (me.seat < 0 && me.mount) {
        hint = me.mount === "capivara" ? "Montado na Dona Capi: ela nada na água." : `Montado ${me.mount === "tatu" ? "no Tatu Rolão" : "no Tucano Bicudo"}. ${exit} ${me.mount === "tatu" ? "rola" : "dá o grito"}.`;
      } else if (me.seat === 0) hint = `Você está dirigindo. ${exit} sai do carro. ${fire} buzina.`;
      else if (me.seat === 1) hint = `Você é o passageiro. ${fire} solta bomba pela janela. ${exit} sai.`;
      else if (car.alive && Math.hypot(car.x - me.x, car.y - me.y) <= CAR_ENTER_DIST && (!car.driver || !car.passenger))
        hint = car.driver ? `${exit} para entrar como passageiro` : `${exit} para dirigir o carro`;
    }
    this.hud.setData({
      me: s.players.find((p) => p.id === this.state.me),
      players: s.players,
      timeLeft: s.timeLeft,
      phase: s.phase,
      hint,
      ping: this.transport.ping,
      online: this.transport.online,
    });
  }
}

function keysHelp(): string {
  const b = getBindings(), L = (a: KeyAction) => keyActionLabel(b, a);
  return `${L("up")} ${L("left")} ${L("down")} ${L("right")} andam  ·  ${L("bomb")} solta bomba  ·  ${L("use1")} e ${L("use2")} usam equipamento  ·  ${L("act")} carro ou bicho  ·  M som  ·  Esc menu`;
}
function padHelp(ps: boolean, full = true): string {
  const b = getBindings();
  const base = `${padActionLabel(b, "bomb", ps)} solta bomba, ${padActionLabel(b, "use1", ps)} e ${padActionLabel(b, "use2", ps)} usam equipamento, ${padActionLabel(b, "act", ps)} carro ou bicho`;
  return full ? `Analógico ou direcional anda  ·  ${base.replaceAll(", ", "  ·  ")}  ·  Start menu` : `${base}.`;
}

export class HudScene extends Phaser.Scene {
  private timer!: Phaser.GameObjects.Text;
  private stats!: Phaser.GameObjects.Text;
  private buffs!: Phaser.GameObjects.Text;
  private coins!: Phaser.GameObjects.Text;
  private board!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private help!: Phaser.GameObjects.Text;
  private toastText!: Phaser.GameObjects.Text;
  private center!: Phaser.GameObjects.Text;
  private shade!: Phaser.GameObjects.Rectangle;
  private slots: Array<{ bg: Phaser.GameObjects.Rectangle; icon: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; key: Phaser.GameObjects.Text }> = [];
  private panel!: Phaser.GameObjects.Rectangle;
  private coinIcon!: Phaser.GameObjects.Image;
  private toastTimer?: Phaser.Time.TimerEvent;
  private gamepad = false;
  private ps = false;
  private last = "";
  private error = "";

  constructor() {
    super("hud");
  }

  create() {
    const font = { fontFamily: "Nunito, sans-serif", color: "#ffffff", stroke: "#10131a", strokeThickness: 4 };
    this.panel = this.add.rectangle(10, 10, 236, 84, 0x10131a, 0.55).setOrigin(0, 0);
    this.coinIcon = this.add.image(34, 34, "icon-coin").setScale(0.9);
    this.coins = this.add.text(56, 18, "0", { ...font, fontSize: "26px", fontStyle: "bold", color: "#ffd84a" });
    this.stats = this.add.text(20, 58, "", { ...font, fontSize: "13px", strokeThickness: 3 });
    this.buffs = this.add.text(14, 100, "", { ...font, fontSize: "14px", fontStyle: "bold", strokeThickness: 3, color: "#ffe2a8" });
    this.timer = this.add.text(0, 12, "5:00", { ...font, fontSize: "30px", fontStyle: "bold" }).setOrigin(0.5, 0);
    this.board = this.add.text(0, 14, "", { ...font, fontSize: "13px", strokeThickness: 3, align: "right", lineSpacing: 2 }).setOrigin(1, 0);
    this.hint = this.add.text(0, 0, "", { ...font, fontSize: "16px", fontStyle: "bold", color: "#fff27a" }).setOrigin(0.5, 1);
    this.help = this.add
      .text(0, 0, keysHelp(), {
        ...font, fontSize: "12px", strokeThickness: 3, color: "#d7dde8",
      })
      .setOrigin(0.5, 1);
    this.toastText = this.add.text(0, 60, "", { ...font, fontSize: "17px", fontStyle: "bold", align: "center" }).setOrigin(0.5, 0).setAlpha(0);
    this.shade = this.add.rectangle(0, 0, 10, 10, 0x0b0e14, 0.72).setOrigin(0, 0).setVisible(false);
    this.center = this.add.text(0, 0, "", { ...font, fontSize: "20px", align: "center", lineSpacing: 6 }).setOrigin(0.5).setVisible(false);
    for (let i = 0; i < 2; i++) {
      const bg = this.add.rectangle(0, 0, 150, 52, 0x10131a, 0.6).setOrigin(0, 0).setStrokeStyle(2, 0x6b5aa8, 0.8);
      const icon = this.add.image(0, 0, "icon-glove").setVisible(false);
      const label = this.add.text(0, 0, "vazio", { ...font, fontSize: "13px", strokeThickness: 3, color: "#c9cfdb" });
      const key = this.add.text(0, 0, keyActionLabel(getBindings(), i === 0 ? "use1" : "use2"), { ...font, fontSize: "15px", fontStyle: "bold", color: "#d8b4ff" });
      this.slots.push({ bg, icon, label, key });
    }
    this.scale.on("resize", () => this.layout());
    this.layout();
  }

  private layout() {
    const w = this.scale.width, h = this.scale.height;
    this.timer.setX(w / 2);
    this.board.setX(w - 14);
    this.hint.setPosition(w / 2, h - 78);
    this.help.setPosition(w / 2, h - 8);
    this.toastText.setX(w / 2);
    this.shade.setSize(w, h);
    this.center.setPosition(w / 2, h / 2);
    this.slots.forEach((s, i) => {
      const x = 12 + i * 160, y = h - 82;
      s.bg.setPosition(x, y);
      s.icon.setPosition(x + 34, y + 27);
      s.key.setPosition(x + 6, y + 2);
      s.label.setPosition(x + 62, y + 17);
    });
    this.help.setVisible(w > 760);
  }

  get usingGamepad() {
    return this.gamepad;
  }

  get playstation() {
    return this.ps;
  }

  /** Atualiza os textos de ajuda com os botões configurados (teclado ou controle). */
  setGamepad(on: boolean, playstation = this.ps) {
    this.gamepad = on;
    this.ps = playstation;
    this.help?.setText(on ? padHelp(playstation) : keysHelp());
    const b = getBindings();
    this.slots.forEach((s, i) => {
      const a = i === 0 ? "use1" : "use2";
      s.key.setText(on ? padActionLabel(b, a, playstation) : keyActionLabel(b, a));
    });
  }

  toast(msg: string, ms = 1800) {
    this.toastText.setText(msg).setAlpha(1);
    this.toastTimer?.remove();
    this.toastTimer = this.time.delayedCall(ms, () => this.tweens.add({ targets: this.toastText, alpha: 0, duration: 300 }));
  }

  showError(msg: string) {
    this.error = msg;
    this.shade.setVisible(true);
    this.center.setVisible(true).setText(`${msg}\n\nRecarregue a página para tentar de novo.`);
  }

  setData(d: HudData) {
    if (!this.timer || this.error) return;
    const m = Math.floor(d.timeLeft / 60), s = Math.floor(d.timeLeft % 60);
    this.timer.setText(d.phase === "play" ? `${m}:${String(s).padStart(2, "0")}` : "Fim da rodada");
    this.timer.setColor(d.phase === "play" && d.timeLeft < 30 ? "#ff8a8a" : "#ffffff");
    const me = d.me;
    if (me) {
      this.coins.setText(String(me.coins));
      this.stats.setText(`Alcance ${me.range}  ·  Bombas ${me.bombs}  ·  Vel. ${me.speed}${me.kick ? "  ·  Chute" : ""}${d.online ? `  ·  ${d.ping} ms` : ""}`);
      this.panel.width = Math.max(236, this.stats.width + 22);
      const parts: string[] = [];
      if (me.mount) parts.push(mountName(me.mount, true));
      if (me.shield) parts.push("Casca de coco");
      if (me.pepper) parts.push("Pimenta");
      if (me.drone > 0) parts.push(`Drone ${me.drone} s`);
      this.buffs.setText(parts.join("  ·  ")).setVisible(me.alive && parts.length > 0);
      me.eq.forEach((k, i) => {
        const slot = this.slots[i];
        if (k) {
          slot.icon.setTexture(`icon-${k}`).setVisible(true);
          slot.label.setText(PICKUP_LABEL[k]).setColor("#ffffff");
        } else {
          slot.icon.setVisible(false);
          slot.label.setText("vazio").setColor("#8a93a6");
        }
      });
    }
    const ranked = [...d.players].sort((a, b) => b.coins - a.coins);
    const boardText = ranked.map((p, i) => `${i + 1}. ${p.look.name}${p.bot ? " (bot)" : ""}   ${p.coins}`).join("\n");
    if (boardText !== this.last) {
      this.board.setText(boardText);
      this.last = boardText;
    }
    this.hint.setText(d.hint);

    if (d.phase === "end") {
      const lines = ranked.slice(0, 8).map((p, i) => `${i + 1}º  ${p.look.name}  ·  ${p.coins} moedas${p.id === me?.id ? "  ← você" : ""}`);
      this.shade.setVisible(true);
      this.center
        .setVisible(true)
        .setText(`${GAME_TITLE}: caça ao tesouro\n${ranked[0]?.look.name ?? ""} venceu!\n\n${lines.join("\n")}\n\nVoltando ao lobby em ${Math.ceil(d.timeLeft)} s`);
    } else if (me && !me.alive) {
      this.shade.setVisible(false);
      this.center.setVisible(true).setText(`Você foi derrubado\nVolta em ${me.respawnIn} s`);
    } else {
      this.shade.setVisible(false);
      this.center.setVisible(false);
    }
  }
}

export function startGame(parent: HTMLElement, transport: Transport, hooks: GameHooks): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: "#1b3a24",
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth, height: parent.clientHeight },
    render: { antialias: true, roundPixels: true },
    scene: [],
    callbacks: {
      postBoot: (game) => {
        (window as unknown as { __game: Phaser.Game }).__game = game;
        game.scene.add("hud", HudScene, false);
        game.scene.add("world", WorldScene, true, { transport, hooks });
      },
    },
  });
}

function mountName(k: MountKind, title = false): string {
  const n = k === "tatu" ? "o Tatu Rolão" : k === "capivara" ? "a Dona Capi" : "o Tucano Bicudo";
  return title ? n.slice(2) : n;
}
