// Lobby: quem está na sala, o personagem de cada um, quem está pronto e quem é o anfitrião.
// Roda no servidor (e é testado sozinho). O navegador só recebe o LobbyState.
import { MAX_PLAYERS } from "./constants.js";
import type { Look } from "./types.js";
import { sanitizeLook } from "./world.js";

export const COUNTDOWN_SECONDS = 3;

export type LobbyPhase = "lobby" | "countdown" | "game";

export interface LobbyMemberState {
  id: string;
  look: Look;
  ready: boolean;
}

export interface LobbyState {
  phase: LobbyPhase;
  host: string | null;
  bots: number;
  countdown: number; // segundos inteiros que faltam, no modo "countdown"
  members: LobbyMemberState[];
}

interface Member extends LobbyMemberState {
  order: number;
}

export class Lobby {
  phase: LobbyPhase = "lobby";
  countdown = 0;
  bots: number;
  private members = new Map<string, Member>();
  private seq = 0;

  constructor(bots = 3) {
    this.bots = clampBots(bots);
  }

  get size() {
    return this.members.size;
  }

  /** O anfitrião é quem entrou primeiro entre os que ainda estão na sala. */
  get host(): string | null {
    let best: Member | null = null;
    for (const m of this.members.values()) if (!best || m.order < best.order) best = m;
    return best?.id ?? null;
  }

  has(id: string) {
    return this.members.has(id);
  }

  join(id: string, look: unknown) {
    // quem entra com a partida rolando vai direto para o jogo, então já conta como pronto
    this.members.set(id, { id, look: sanitizeLook(look as Partial<Look>), ready: this.phase === "game", order: this.seq++ });
    this.recheck();
  }

  leave(id: string) {
    this.members.delete(id);
    if (this.members.size === 0 && this.phase !== "game") this.phase = "lobby";
    this.recheck();
  }

  setLook(id: string, look: unknown) {
    const m = this.members.get(id);
    if (m) m.look = sanitizeLook(look as Partial<Look>);
  }

  setReady(id: string, ready: boolean) {
    const m = this.members.get(id);
    if (!m || this.phase === "game") return;
    m.ready = !!ready;
    this.recheck();
  }

  /** Só o anfitrião escolhe quantos bots completam a sala. */
  setBots(id: string, n: unknown): boolean {
    if (id !== this.host || this.phase === "game") return false;
    this.bots = clampBots(n);
    return true;
  }

  /** O anfitrião pode começar sem esperar todo mundo ficar pronto. */
  startNow(id: string): boolean {
    if (id !== this.host || this.phase === "game" || this.members.size === 0) return false;
    this.phase = "game";
    this.countdown = 0;
    return true;
  }

  /** Avança o relógio. Devolve "start" no passo em que a partida deve começar. */
  tick(dt: number): "start" | null {
    if (this.phase !== "countdown") return null;
    this.countdown -= dt;
    if (this.countdown <= 0) {
      this.phase = "game";
      this.countdown = 0;
      return "start";
    }
    return null;
  }

  /** Fim da partida: todo mundo volta ao lobby e precisa marcar pronto de novo. */
  backToLobby() {
    this.phase = "lobby";
    this.countdown = 0;
    for (const m of this.members.values()) m.ready = false;
  }

  state(): LobbyState {
    return {
      phase: this.phase,
      host: this.host,
      bots: this.bots,
      countdown: this.phase === "countdown" ? Math.ceil(this.countdown) : 0,
      members: [...this.members.values()].sort((a, b) => a.order - b.order).map(({ id, look, ready }) => ({ id, look, ready })),
    };
  }

  private recheck() {
    if (this.phase === "game") return;
    const all = this.members.size > 0 && [...this.members.values()].every((m) => m.ready);
    if (all && this.phase === "lobby") {
      this.phase = "countdown";
      this.countdown = COUNTDOWN_SECONDS;
    } else if (!all && this.phase === "countdown") {
      this.phase = "lobby";
      this.countdown = 0;
    }
  }
}

function clampBots(n: unknown): number {
  return Math.max(0, Math.min(MAX_PLAYERS - 1, Math.floor(Number(n) || 0)));
}
