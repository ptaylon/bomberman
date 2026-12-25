// Sala do Colyseus: primeiro um lobby (personagem, pronto, anfitrião), depois a partida.
// No fim da partida todo mundo volta ao lobby.
import { Room, type Client } from "colyseus";
import { BotManager, DT, Lobby, MAX_PLAYERS, TICK_RATE, World, sanitizeLook, type PlayerInput } from "@estopim/shared";

export interface JoinOptions {
  look?: unknown;
}

export class WorldRoom extends Room {
  maxClients = MAX_PLAYERS;
  private lobby!: Lobby;
  private world: World | null = null;
  private bots: BotManager | null = null;
  private lastLobby = "";

  onCreate(options: { bots?: number }) {
    // bots completam a sala até BOTS jogadores (0 = sem bots); o anfitrião troca no lobby
    this.lobby = new Lobby(Number(options?.bots ?? process.env.BOTS ?? 3));
    this.setPatchRate(null); // mandamos o estado por mensagem, não por schema

    this.onMessage("input", (client: Client, msg: PlayerInput) => {
      if (this.world && msg && typeof msg === "object") this.world.queueInput(client.sessionId, msg);
    });
    this.onMessage("ping", (client: Client, t: number) => client.send("pong", t));
    this.onMessage("look", (client: Client, look: unknown) => {
      this.lobby.setLook(client.sessionId, look);
      this.sendLobby(true);
    });
    this.onMessage("ready", (client: Client, ready: unknown) => {
      this.lobby.setReady(client.sessionId, !!ready);
      this.sendLobby();
    });
    this.onMessage("bots", (client: Client, n: unknown) => {
      if (this.lobby.setBots(client.sessionId, n)) this.sendLobby();
    });
    this.onMessage("start", (client: Client) => {
      if (this.lobby.startNow(client.sessionId)) this.startMatch();
    });

    this.setSimulationInterval(() => this.tick(), 1000 / TICK_RATE);
  }

  onJoin(client: Client, options?: JoinOptions) {
    const look = sanitizeLook((options?.look ?? {}) as never);
    this.lobby.join(client.sessionId, look);
    if (this.world && this.bots) {
      // partida rolando: entra direto, abrindo espaço tirando um bot
      if (this.world.players.size >= MAX_PLAYERS) this.bots.removeOne();
      this.world.addPlayer(client.sessionId, look);
      this.balanceBots();
      client.send("init", this.world.initPayload(client.sessionId));
    }
    this.sendLobby(true);
  }

  onLeave(client: Client) {
    this.lobby.leave(client.sessionId);
    if (this.world) {
      this.world.removePlayer(client.sessionId);
      if (this.clients.length === 0) this.endMatch();
      else this.balanceBots();
    }
    this.sendLobby(true);
  }

  private startMatch() {
    const world = new World(Number(process.env.MAP_SEED) || 20261225);
    world.autoRestart = false;
    this.world = world;
    this.bots = new BotManager(world, Date.now() & 0xffff);
    for (const m of this.lobby.state().members) world.addPlayer(m.id, m.look);
    this.balanceBots();
    world.clearDirty();
    for (const c of this.clients) if (world.players.has(c.sessionId)) c.send("init", world.initPayload(c.sessionId));
    this.sendLobby(true);
  }

  private endMatch() {
    this.world = null;
    this.bots = null;
    this.lobby.backToLobby();
    this.sendLobby(true);
  }

  private balanceBots() {
    if (!this.world || !this.bots) return;
    const humans = this.clients.length;
    const want = humans === 0 ? 0 : Math.max(0, Math.min(this.lobby.bots, MAX_PLAYERS - humans));
    while (this.bots.count < want) if (!this.bots.add(1).length) break;
    while (this.bots.count > want) this.bots.removeOne();
  }

  /** Manda o estado do lobby só quando mudou (ou sempre, com force). */
  private sendLobby(force = false) {
    const state = this.lobby.state();
    const json = JSON.stringify(state);
    if (!force && json === this.lastLobby) return;
    this.lastLobby = json;
    this.broadcast("lobby", state);
  }

  private tick() {
    if (!this.world) {
      if (this.lobby.tick(DT) === "start") this.startMatch();
      else this.sendLobby();
      return;
    }
    const world = this.world;
    this.bots!.update();
    world.step();
    const snap = world.snapshot();
    world.clearDirty();
    this.broadcast("snap", snap);
    if (world.finished) this.endMatch();
  }
}

export const SIM_DT = DT;
