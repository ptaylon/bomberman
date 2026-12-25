// Duas formas de jogar com o mesmo código de tela:
// - LocalTransport: roda a simulação no próprio navegador, com bots (versão de teste).
// - OnlineTransport: conecta no servidor Colyseus (multiplayer de verdade).
import { BotManager, TICK_RATE, World, type InitPayload, type Look, type PlayerInput, type Snapshot } from "@estopim/shared";

declare const __OFFLINE__: boolean;

export interface Transport {
  onInit: (p: InitPayload) => void;
  onSnap: (s: Snapshot) => void;
  onError: (msg: string) => void;
  send(input: PlayerInput): void;
  close(): void;
  readonly online: boolean;
  ping: number;
}

export class LocalTransport implements Transport {
  onInit: (p: InitPayload) => void = () => {};
  onSnap: (s: Snapshot) => void = () => {};
  onError: (msg: string) => void = () => {};
  readonly online = false;
  ping = 0;
  private world: World;
  private bots: BotManager;
  private timer: number | undefined;
  private me = "voce";

  constructor(look: Look, botCount: number) {
    this.world = new World(20261225);
    this.bots = new BotManager(this.world, (Math.random() * 1e9) | 0);
    this.world.addPlayer(this.me, look);
    this.bots.add(botCount);
  }

  start() {
    this.onInit(this.world.initPayload(this.me));
    this.world.clearDirty();
    let acc = 0;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      acc += Math.min(250, now - last);
      last = now;
      while (acc >= 1000 / TICK_RATE) {
        acc -= 1000 / TICK_RATE;
        this.bots.update();
        this.world.step();
        const snap = this.world.snapshot();
        this.world.clearDirty();
        this.onSnap(JSON.parse(JSON.stringify(snap)));
      }
    };
    this.timer = window.setInterval(tick, 1000 / TICK_RATE / 2);
  }

  send(input: PlayerInput) {
    this.world.queueInput(this.me, input);
  }

  close() {
    window.clearInterval(this.timer);
  }
}

export class OnlineTransport implements Transport {
  onInit: (p: InitPayload) => void = () => {};
  onSnap: (s: Snapshot) => void = () => {};
  onError: (msg: string) => void = () => {};
  readonly online = true;
  ping = 0;
  private room: { send(t: string, m: unknown): void; leave(c?: boolean): Promise<number>; onMessage(t: string, cb: (m: any) => void): unknown; onLeave: any } | null = null;
  private pingTimer: number | undefined;

  constructor(private url: string, private look: Look) {}

  async start() {
    if (__OFFLINE__) return;
    const { Client } = await import("@colyseus/sdk");
    try {
      const client = new Client(this.url);
      const room = (await client.joinOrCreate("world", { look: this.look })) as any;
      this.room = room;
      room.onMessage("init", (p: InitPayload) => this.onInit(p));
      room.onMessage("snap", (s: Snapshot) => this.onSnap(s));
      room.onMessage("pong", (t: number) => {
        this.ping = Math.round(performance.now() - t);
      });
      room.onLeave((code: number) => {
        if (code > 1000) this.onError("A conexão com o servidor caiu.");
      });
      this.pingTimer = window.setInterval(() => room.send("ping", performance.now()), 2000);
    } catch (e) {
      this.onError(`Não consegui conectar em ${this.url}. Confira se o servidor está no ar.`);
      console.error(e);
    }
  }

  send(input: PlayerInput) {
    this.room?.send("input", input);
  }

  close() {
    window.clearInterval(this.pingTimer);
    this.room?.leave(true).catch(() => {});
  }
}
