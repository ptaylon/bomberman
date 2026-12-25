// Sala do Colyseus: roda a simulação compartilhada e manda o resultado para todos.
import { Room, type Client } from "colyseus";
import { BotManager, DT, MAX_PLAYERS, TICK_RATE, World, sanitizeLook, type PlayerInput } from "@estopim/shared";

export interface JoinOptions {
  look?: unknown;
}

export class WorldRoom extends Room {
  maxClients = MAX_PLAYERS;
  private world!: World;
  private bots!: BotManager;
  private botTarget = 0;

  onCreate(options: { bots?: number }) {
    this.world = new World(Number(process.env.MAP_SEED) || 20261225);
    this.bots = new BotManager(this.world, Date.now() & 0xffff);
    // bots completam a sala até BOTS jogadores (0 = sem bots)
    this.botTarget = Math.max(0, Math.min(MAX_PLAYERS - 1, Number(options?.bots ?? process.env.BOTS ?? 3)));
    this.setPatchRate(null); // mandamos o estado por mensagem, não por schema

    this.onMessage("input", (client: Client, msg: PlayerInput) => {
      if (msg && typeof msg === "object") this.world.queueInput(client.sessionId, msg);
    });
    this.onMessage("ping", (client: Client, t: number) => client.send("pong", t));

    this.setSimulationInterval(() => this.tickWorld(), 1000 / TICK_RATE);
  }

  onJoin(client: Client, options?: JoinOptions) {
    // abre espaço tirando um bot, se a sala estiver cheia
    if (this.world.players.size >= MAX_PLAYERS) this.bots.removeOne();
    const look = sanitizeLook((options?.look ?? {}) as never);
    this.world.addPlayer(client.sessionId, look);
    client.send("init", this.world.initPayload(client.sessionId));
    this.balanceBots();
  }

  onLeave(client: Client) {
    this.world.removePlayer(client.sessionId);
    this.balanceBots();
  }

  private balanceBots() {
    const humans = this.clients.length;
    const want = humans === 0 ? 0 : Math.max(0, Math.min(this.botTarget, MAX_PLAYERS - humans));
    while (this.bots.count < want) if (!this.bots.add(1).length) break;
    while (this.bots.count > want) this.bots.removeOne();
  }

  private tickWorld() {
    this.bots.update();
    this.world.step();
    const snap = this.world.snapshot();
    this.world.clearDirty();
    this.broadcast("snap", snap);
  }
}

export const SIM_DT = DT;
