// Duas formas de jogar com o mesmo código de tela:
// - LocalTransport: roda a simulação no próprio navegador, com bots (versão de teste).
// - OnlineSession: conecta no servidor Colyseus. Primeiro o lobby, depois a partida (OnlineTransport).
import {
  BotManager, TICK_RATE, World, type InitPayload, type LobbyState, type Look, type PlayerInput, type Snapshot,
} from "@estopim/shared";

declare const __OFFLINE__: boolean;

export interface Transport {
  onInit: (p: InitPayload) => void;
  onSnap: (s: Snapshot) => void;
  onError: (msg: string) => void;
  start(): void;
  send(input: PlayerInput): void;
  close(): void;
  setPaused(paused: boolean): void;
  readonly online: boolean;
  ping: number;
}

export class LocalTransport implements Transport {
  onInit: (p: InitPayload) => void = () => {};
  onSnap: (s: Snapshot) => void = () => {};
  onError: (msg: string) => void = () => {};
  /** A partida acabou (depois do placar). */
  onMatchEnd: () => void = () => {};
  readonly online = false;
  ping = 0;
  private world: World;
  private bots: BotManager;
  private timer: number | undefined;
  private paused = false;
  private me = "voce";

  constructor(look: Look, botCount: number) {
    this.world = new World(20261225);
    this.world.autoRestart = false;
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
      if (this.paused) {
        acc = 0;
        return;
      }
      while (acc >= 1000 / TICK_RATE) {
        acc -= 1000 / TICK_RATE;
        this.bots.update();
        this.world.step();
        const snap = this.world.snapshot();
        this.world.clearDirty();
        this.onSnap(JSON.parse(JSON.stringify(snap)));
        if (this.world.finished) {
          this.close();
          this.onMatchEnd();
          return;
        }
      }
    };
    this.timer = window.setInterval(tick, 1000 / TICK_RATE / 2);
  }

  /** Jogando sozinho, o menu de pausa para o tempo de verdade. */
  setPaused(paused: boolean) {
    this.paused = paused;
  }

  send(input: PlayerInput) {
    if (!this.paused) this.world.queueInput(this.me, input);
  }

  close() {
    window.clearInterval(this.timer);
    this.timer = undefined;
  }
}

type RoomLike = {
  sessionId: string;
  send(t: string, m?: unknown): void;
  leave(consented?: boolean): Promise<number>;
  onMessage(t: string, cb: (m: any) => void): unknown;
  onLeave: (cb: (code: number) => void) => unknown;
};

/** Conexão com a sala do servidor: lobby e partida usam a mesma sala. */
export class OnlineSession {
  onLobby: (s: LobbyState) => void = () => {};
  /** O servidor mandou o mapa: a partida começou (ou você entrou no meio dela). */
  onMatchStart: () => void = () => {};
  onError: (msg: string) => void = () => {};
  ping = 0;
  lobby: LobbyState | null = null;
  private room: RoomLike | null = null;
  private pingTimer: number | undefined;
  private game: OnlineTransport | null = null;
  private closed = false;

  constructor(readonly url: string) {}

  get myId() {
    return this.room?.sessionId ?? "";
  }

  async connect(look: Look): Promise<void> {
    if (__OFFLINE__) throw new Error("offline");
    const { Client } = await import("@colyseus/sdk");
    const client = new Client(this.url);
    const room = (await client.joinOrCreate("world", { look })) as unknown as RoomLike;
    if (this.closed) {
      room.leave(true).catch(() => {});
      return;
    }
    this.room = room;
    room.onMessage("lobby", (s: LobbyState) => {
      this.lobby = s;
      this.onLobby(s);
    });
    room.onMessage("init", (p: InitPayload) => {
      // cada "init" é uma partida nova
      this.game = new OnlineTransport(this);
      this.game.receiveInit(p);
      this.onMatchStart();
    });
    room.onMessage("snap", (s: Snapshot) => this.game?.receiveSnap(s));
    room.onMessage("pong", (t: number) => {
      this.ping = Math.round(performance.now() - t);
    });
    room.onLeave((code: number) => {
      if (!this.closed && code > 1000) {
        const msg = "A conexão com o servidor caiu.";
        this.game?.onError(msg);
        this.onError(msg);
      }
    });
    this.pingTimer = window.setInterval(() => room.send("ping", performance.now()), 2000);
  }

  /** Transporte da partida atual, para entregar ao jogo. */
  get transport(): OnlineTransport | null {
    return this.game;
  }

  /** A partida acabou: o próximo "init" cria outro transporte. */
  endMatch() {
    this.game = null;
  }

  send(type: string, msg?: unknown) {
    this.room?.send(type, msg);
  }

  setLook(look: Look) {
    this.send("look", look);
  }
  setReady(ready: boolean) {
    this.send("ready", ready);
  }
  setBots(n: number) {
    this.send("bots", n);
  }
  startNow() {
    this.send("start");
  }

  close() {
    this.closed = true;
    window.clearInterval(this.pingTimer);
    this.room?.leave(true).catch(() => {});
    this.room = null;
  }
}

/** A partida online. Guarda o que chega antes do jogo terminar de carregar. */
export class OnlineTransport implements Transport {
  onInit: (p: InitPayload) => void = () => {};
  onSnap: (s: Snapshot) => void = () => {};
  onError: (msg: string) => void = () => {};
  readonly online = true;
  private started = false;
  private init: InitPayload | null = null;
  private queue: Snapshot[] = [];

  constructor(private session: OnlineSession) {}

  get ping() {
    return this.session.ping;
  }

  receiveInit(p: InitPayload) {
    this.init = p;
  }

  receiveSnap(s: Snapshot) {
    if (this.started) this.onSnap(s);
    else if (this.init) this.queue.push(s);
  }

  start() {
    this.started = true;
    if (this.init) this.onInit(this.init);
    for (const s of this.queue) this.onSnap(s);
    this.queue = [];
  }

  // online o jogo continua para todo mundo; o menu só para os comandos deste jogador
  setPaused() {}

  send(input: PlayerInput) {
    this.session.send("input", input);
  }

  // fechar a partida não sai da sala: o lobby continua
  close() {}
}
