// Regras e números do jogo, compartilhados entre navegador e servidor.

export const GAME_TITLE = "Estopim";

export const TICK_RATE = 20; // passos de simulação por segundo
export const DT = 1 / TICK_RATE;

export const MAP_W = 80;
export const MAP_H = 56;
export const TILE_PX = 36; // tamanho de um bloco na tela

export const MAX_PLAYERS = 8;
export const ROUND_SECONDS = 300; // caça ao tesouro de 5 minutos
export const END_SECONDS = 10; // placar no fim antes da próxima rodada

export const FUSE = 2.5;
export const REMOTE_FUSE_MAX = 15;
export const FLAME_TIME = 0.45;
export const RESPAWN_TIME = 3;
export const INVULN_TIME = 2;

export const BASE_SPEED = 4.2; // blocos por segundo
export const SPEED_STEP = 0.55;
export const MAX_SPEED_LVL = 5;
export const MAX_RANGE = 8;
export const MAX_BOMBS = 8;

export const CAR_SPEED = 9.5;
export const CAR_ACCEL = 14;
export const CAR_RESPAWN = 12;
export const CAR_ENTER_DIST = 1.6;

export const KICK_SPEED = 9;
export const THROW_TIME = 0.4;
export const THROW_DIST = 3;
export const HOOK_RANGE = 10;
export const HOOK_SPEED = 15;
export const HOOK_COOLDOWN = 1.2;

export const CHEST_RESPAWN_EVERY = 18;
export const RARE_RESPAWN = 40;
export const CRATE_REGROW_EVERY = 6;
export const PICKUP_LIFETIME = 45;

export enum Tile {
  Grass = 0,
  Rock = 1, // sólido (pedra ou árvore)
  Crate = 2, // frágil
  Water = 3,
  Road = 4,
  Floor = 5, // chão de ruína
  RuinWall = 6, // sólido
  Bridge = 7,
  Sand = 8,
}
export const TILE_COUNT = 9;

export function isWalkableTile(t: number): boolean {
  return t === Tile.Grass || t === Tile.Road || t === Tile.Floor || t === Tile.Bridge || t === Tile.Sand;
}
export function isSolidTile(t: number): boolean {
  return t === Tile.Rock || t === Tile.RuinWall;
}

export type PowerKind = "range" | "bombs" | "speed" | "kick";
/** Itens de efeito imediato ou por tempo (não ocupam espaço de equipamento). */
export type BoostKind = "shield" | "pepper" | "drone";
export type EquipKind = "glove" | "hook" | "detonator" | "brick" | "net";
/** Bichos para montar. Cada um aguenta uma explosão e tem uma habilidade. */
export type MountKind = "tatu" | "capivara" | "tucano";
export type PickupKind = PowerKind | BoostKind | EquipKind | MountKind | "coin";

export const POWER_KINDS: PowerKind[] = ["range", "bombs", "speed", "kick"];
export const BOOST_KINDS: BoostKind[] = ["shield", "pepper", "drone"];
export const EQUIP_KINDS: EquipKind[] = ["glove", "hook", "detonator", "brick", "net"];
export const MOUNT_KINDS: MountKind[] = ["tatu", "capivara", "tucano"];
export const ALL_PICKUP_KINDS: PickupKind[] = [...POWER_KINDS, ...BOOST_KINDS, ...EQUIP_KINDS, ...MOUNT_KINDS, "coin"];

export function isEquipKind(k: string): k is EquipKind {
  return (EQUIP_KINDS as string[]).includes(k);
}
export function isMountKind(k: string): k is MountKind {
  return (MOUNT_KINDS as string[]).includes(k);
}
export function isBoostKind(k: string): k is BoostKind {
  return (BOOST_KINDS as string[]).includes(k);
}

export const PICKUP_LABEL: Record<PickupKind, string> = {
  range: "Mais alcance",
  bombs: "Mais bombas",
  speed: "Mais velocidade",
  kick: "Chutar bomba",
  shield: "Casca de coco",
  pepper: "Pimenta",
  drone: "Drone Colibri",
  glove: "Luva",
  hook: "Gancho",
  detonator: "Detonador",
  brick: "Tijolo",
  net: "Rede",
  tatu: "Tatu Rolão",
  capivara: "Capivara Dona Capi",
  tucano: "Tucano Bicudo",
  coin: "Moeda",
};

export const EQUIP_HELP: Record<EquipKind, string> = {
  glove: "arremessa a bomba por cima das paredes",
  hook: "puxa você até a parede à frente, por cima da água",
  detonator: "suas bombas só explodem quando você mandar",
  brick: "levanta uma caixa no bloco à sua frente",
  net: "joga uma rede que prende o primeiro rival à frente",
};

export const BOOST_HELP: Record<BoostKind, string> = {
  shield: "aguenta uma explosão",
  pepper: "corre muito por alguns segundos",
  drone: "um drone que busca as moedas por perto",
};

export const MOUNT_HELP: Record<MountKind, string> = {
  tatu: "rola para a frente e empurra bombas",
  capivara: "nada na água",
  tucano: "dá um grito que atordoa quem estiver perto",
};

// Montarias, drone e itens novos
export const MOUNT_INVULN = 1.5; // proteção depois de perder a montaria
export const ROLL_SPEED = 13;
export const ROLL_DIST = 6;
export const ROLL_COOLDOWN = 2.2;
export const SHOUT_RADIUS = 3.5;
export const SHOUT_STUN = 1.1;
export const SHOUT_COOLDOWN = 4;
export const CAPIVARA_SPEED_MUL = 0.9;
export const PEPPER_TIME = 7;
export const PEPPER_BONUS = 2.2; // blocos por segundo a mais
export const DRONE_TIME = 30;
export const DRONE_RADIUS = 3;
export const DRONE_EVERY = 0.35;
export const BRICK_COOLDOWN = 1.2;
export const NET_RANGE = 7;
export const NET_STUN = 1.6;
export const NET_COOLDOWN = 3;

// Direções: 0 baixo, 1 esquerda, 2 cima, 3 direita
export const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
];
export function dirFromDelta(dx: number, dy: number): number {
  if (dy > 0) return 0;
  if (dx < 0) return 1;
  if (dy < 0) return 2;
  return 3;
}
