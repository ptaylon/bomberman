// Gera a zona do protótipo a partir de uma semente.
// Mesmo resultado no cliente e no servidor, então só a semente e as mudanças trafegam.
import { MAP_W, MAP_H, Tile } from "./constants.js";
import { Rng, hash2 } from "./rng.js";

export interface GameMap {
  w: number;
  h: number;
  tiles: Uint8Array;
  spawns: Array<[number, number]>;
  carSpawn: [number, number, number]; // x, y, direção
  rareSpots: Array<[number, number]>;
  islandTiles: Set<number>;
}

export function idx(x: number, y: number): number {
  return y * MAP_W + x;
}

export function generateMap(seed: number): GameMap {
  const w = MAP_W;
  const h = MAP_H;
  const rng = new Rng(seed);
  const t = new Uint8Array(w * h).fill(Tile.Grass);
  const protect = new Uint8Array(w * h); // 1 = não colocar caixas nem árvores
  const set = (x: number, y: number, v: Tile) => {
    if (x >= 0 && y >= 0 && x < w && y < h) t[idx(x, y)] = v;
  };
  const get = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? t[idx(x, y)] : Tile.Rock);
  const prot = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < w && y < h) protect[idx(x, y)] = 1;
  };

  // Floresta por ruído simples (soma de "bolhas")
  const blobs: Array<[number, number, number]> = [];
  for (let i = 0; i < 16; i++) blobs.push([rng.int(4, w - 5), rng.int(4, h - 5), rng.int(2, 5)]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (const [bx, by, r] of blobs) {
        const d = Math.hypot(x - bx, y - by) / r;
        if (d < 1.4) v += 1.4 - d;
      }
      v += (hash2(x, y) - 0.5) * 0.6;
      if (v > 0.9) set(x, y, Tile.Rock);
    }

  // Lago com ilha (nordeste). A ilha só é alcançável com o gancho.
  const islandTiles = new Set<number>();
  const lx = 58, ly = 16, rx = 9.5, ry = 6.5;
  for (let y = ly - 9; y <= ly + 9; y++)
    for (let x = lx - 12; x <= lx + 12; x++) {
      const d = ((x - lx) / rx) ** 2 + ((y - ly) / ry) ** 2;
      const n = (hash2(x * 3, y * 7) - 0.5) * 0.25;
      if (d + n < 1) set(x, y, Tile.Water);
      else if (d + n < 1.45 && get(x, y) !== Tile.Water) {
        set(x, y, Tile.Sand);
        prot(x, y);
      }
    }
  for (let y = ly - 2; y <= ly + 2; y++)
    for (let x = lx - 2; x <= lx + 2; x++) {
      if (Math.abs(x - lx) + Math.abs(y - ly) <= 3) {
        set(x, y, Tile.Sand);
        prot(x, y);
        islandTiles.add(idx(x, y));
      }
    }
  set(lx, ly - 2, Tile.Rock); // âncora para o gancho
  set(lx - 2, ly, Tile.Rock);
  set(lx + 2, ly, Tile.Rock);
  set(lx, ly + 2, Tile.Rock);
  // postes de pedra na margem, para o gancho ir e voltar da ilha
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let x = lx + dx * 4, y = ly + dy * 4;
    while (get(x, y) === Tile.Water) {
      x += dx;
      y += dy;
    }
    set(x, y, Tile.Sand);
    prot(x, y);
    set(x + dx, y + dy, Tile.Rock);
    prot(x + dx, y + dy);
  }

  // Rio (sudoeste)
  for (let y = 30; y < h; y++) {
    const cx = 18 + Math.round(Math.sin(y * 0.35) * 1.5);
    for (let x = cx - 1; x <= cx + 1; x++) {
      set(x, y, Tile.Water);
      prot(x, y);
    }
    set(cx - 2, y, Tile.Sand);
    set(cx + 2, y, Tile.Sand);
  }

  // Estradas: cruz central (2 de largura) e um anel
  const road = (x: number, y: number) => {
    const cur = get(x, y);
    set(x, y, cur === Tile.Water ? Tile.Bridge : Tile.Road);
    prot(x, y);
  };
  for (let x = 2; x < w - 2; x++) {
    road(x, 27);
    road(x, 28);
  }
  for (let y = 2; y < h - 2; y++) {
    road(39, y);
    road(40, y);
  }
  for (let x = 6; x <= w - 7; x++) {
    road(x, 6);
    road(x, h - 7);
  }
  for (let y = 6; y <= h - 7; y++) {
    road(6, y);
    road(w - 7, y);
  }
  // margem livre ao lado das estradas
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = get(x, y);
      if (c === Tile.Road || c === Tile.Bridge) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (get(x + dx, y + dy) === Tile.Rock) set(x + dx, y + dy, Tile.Grass);
        }
      }
    }

  // Ruínas: muros com portas, pilares por dentro (corredores para as bombas)
  const rareSpots: Array<[number, number]> = [];
  const ruin = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const edge = x === x0 || x === x1 || y === y0 || y === y1;
        if (edge) set(x, y, Tile.RuinWall);
        else set(x, y, (x - x0) % 2 === 0 && (y - y0) % 2 === 0 ? Tile.RuinWall : Tile.Floor);
        prot(x, y);
      }
    const mx = Math.floor((x0 + x1) / 2) | 1;
    const my = Math.floor((y0 + y1) / 2) | 1;
    for (const [dx, dy] of [[mx, y0], [mx, y1], [x0, my], [x1, my]]) {
      set(dx, dy, Tile.Floor);
    }
    // caixas espalhadas dentro da ruína
    for (let y = y0 + 1; y < y1; y++)
      for (let x = x0 + 1; x < x1; x++) {
        if (get(x, y) === Tile.Floor && rng.chance(0.35) && Math.abs(x - mx) + Math.abs(y - my) > 1) set(x, y, Tile.Crate);
      }
    const cx = x0 + 1 + 2 * Math.floor((x1 - x0 - 2) / 4);
    const cy = y0 + 1 + 2 * Math.floor((y1 - y0 - 2) / 4);
    set(cx, cy, Tile.Floor);
    rareSpots.push([cx, cy]);
  };
  ruin(11, 11, 27, 21);
  ruin(51, 35, 67, 45);

  // Praça central com pilares
  for (let y = 22; y <= 33; y++)
    for (let x = 32; x <= 47; x++) {
      if (get(x, y) === Tile.Road) continue;
      set(x, y, (x % 3 === 0 && y % 3 === 0) ? Tile.RuinWall : Tile.Floor);
      prot(x, y);
    }

  rareSpots.push([lx, ly]);

  // Clareira escondida na floresta do sudoeste, com a entrada atrás de uma caixa
  const gx = 11, gy = 41;
  for (let y = gy - 5; y <= gy + 5; y++)
    for (let x = gx - 5; x <= gx + 5; x++) {
      const d = Math.abs(x - gx) + Math.abs(y - gy);
      const c = get(x, y);
      if (d === 4 || d === 5) {
        if (c !== Tile.Road && c !== Tile.Bridge && c !== Tile.Water) set(x, y, Tile.Rock);
      } else if (d < 4) {
        set(x, y, Tile.Grass);
        prot(x, y);
      }
    }
  set(gx, gy - 4, Tile.Crate);
  for (let y = gy - 5; y > 1 && (y === gy - 5 || get(gx, y) === Tile.Rock); y--) set(gx, y, Tile.Grass);
  prot(gx, gy - 4);
  rareSpots.push([gx, gy]);

  // Borda
  for (let x = 0; x < w; x++) {
    set(x, 0, Tile.Rock);
    set(x, h - 1, Tile.Rock);
  }
  for (let y = 0; y < h; y++) {
    set(0, y, Tile.Rock);
    set(w - 1, y, Tile.Rock);
  }

  // Pontos de retorno, sempre limpos
  const spawns: Array<[number, number]> = [
    [3, 3], [w - 4, 3], [3, h - 4], [w - 4, h - 4],
    [20, 28], [w - 20, 27], [39, 3], [40, h - 4],
  ];
  for (const [sx, sy] of spawns) {
    for (let y = sy - 1; y <= sy + 1; y++)
      for (let x = sx - 1; x <= sx + 1; x++) {
        const c = get(x, y);
        if (x > 0 && y > 0 && x < w - 1 && y < h - 1 && c !== Tile.Road && c !== Tile.Bridge) set(x, y, Tile.Grass);
        prot(x, y);
      }
  }

  // Caixas frágeis na grama livre
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      if (protect[idx(x, y)]) continue;
      if (get(x, y) === Tile.Grass && rng.chance(0.3)) set(x, y, Tile.Crate);
    }

  // Garante que tudo seja alcançável a pé (caixas contam, pois a bomba abre)
  const seen = new Uint8Array(w * h);
  const stack = [idx(39, 27)];
  seen[stack[0]] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = idx(nx, ny);
      if (seen[j]) continue;
      const c = t[j];
      if (c === Tile.Rock || c === Tile.RuinWall || c === Tile.Water) continue;
      seen[j] = 1;
      stack.push(j);
    }
  }
  for (let i = 0; i < w * h; i++) {
    const c = t[i];
    if (!seen[i] && !islandTiles.has(i) && c !== Tile.Rock && c !== Tile.RuinWall && c !== Tile.Water) t[i] = Tile.Rock;
  }

  return { w, h, tiles: t, spawns, carSpawn: [40, 27, 3], rareSpots, islandTiles };
}
