import type { EquipKind, MountKind, PickupKind } from "./constants.js";

export interface Look {
  name: string;
  body: string; // cor do corpo (#rrggbb)
  outfit: string; // cor da roupa
  hat: number; // 0 nenhum, 1 boné, 2 gorro, 3 folha, 4 cartola, 5 fones, 6 chapéu de palha, 7 bandana
  face: number; // 0 alegre, 1 decidido, 2 sonolento
}

export const DEFAULT_LOOK: Look = { name: "Jogador", body: "#f2c094", outfit: "#2f7de1", hat: 1, face: 0 };

export interface PlayerInput {
  seq: number;
  dx: number;
  dy: number;
  bomb?: boolean;
  use1?: boolean;
  use2?: boolean;
  act?: boolean;
}

export interface PlayerSnap {
  id: string;
  look: Look;
  bot: boolean;
  x: number;
  y: number;
  dir: number;
  alive: boolean;
  inv: boolean;
  seat: number; // -1 a pé, 0 motorista, 1 passageiro
  hook: [number, number] | null;
  stun: boolean;
  coins: number;
  range: number;
  bombs: number;
  speed: number;
  kick: boolean;
  eq: [EquipKind | null, EquipKind | null];
  ack: number;
  moving: boolean;
  respawnIn: number;
  mount: MountKind | null;
  shield: boolean;
  pepper: boolean;
  drone: number; // segundos restantes do drone (0 = sem drone)
  rolling: boolean;
}

export interface BombSnap {
  id: number;
  owner: string;
  x: number;
  y: number;
  remote: boolean;
  fly: number; // 0..1 no arremesso, -1 parado
  fx: number;
  fy: number;
  timer: number;
}

export interface PickupSnap {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  value: number;
}

export interface ChestSnap {
  id: number;
  x: number;
  y: number;
  rare: boolean;
}

export interface CarSnap {
  x: number;
  y: number;
  dir: number;
  alive: boolean;
  driver: string | null;
  passenger: string | null;
  speed: number;
}

export type GameEvent =
  | { type: "boom"; x: number; y: number; cells: Array<[number, number]> }
  | { type: "get"; id: string; kind: PickupKind; value: number }
  | { type: "down"; id: string; by: string | null }
  | { type: "carboom"; x: number; y: number }
  | { type: "chest"; x: number; y: number; rare: boolean }
  | { type: "hook"; id: string; x: number; y: number }
  | { type: "honk"; x: number; y: number }
  | { type: "car"; id: string; enter: boolean }
  | { type: "round"; phase: "play" | "end" }
  | { type: "mount"; id: string; kind: MountKind; on: boolean }
  | { type: "shield"; id: string }
  | { type: "shout"; id: string; x: number; y: number }
  | { type: "roll"; id: string }
  | { type: "net"; id: string; x: number; y: number; tx: number; ty: number; hit: string | null }
  | { type: "drone"; id: string; x: number; y: number };

export interface Snapshot {
  tick: number;
  timeLeft: number;
  phase: "play" | "end";
  players: PlayerSnap[];
  bombs: BombSnap[];
  car: CarSnap;
  pickups?: PickupSnap[];
  chests?: ChestSnap[];
  tiles?: Array<[number, number]>; // [índice, tipo] que mudaram
  events: GameEvent[];
}

export interface InitPayload {
  you: string;
  seed: number;
  tiles: string; // um caractere por bloco
  snapshot: Snapshot;
}
