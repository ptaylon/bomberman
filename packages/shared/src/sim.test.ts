// Teste rápido: roda uma rodada inteira só com bots e confere se o mundo se comporta.
import { BotManager, MAP_W, MAP_H, Tile, World, generateMap, idx, TICK_RATE, ROUND_SECONDS } from "./index.js";

const map = generateMap(20261225);
const count = (t: number) => map.tiles.filter((x) => x === t).length;
console.log(`mapa ${MAP_W}x${MAP_H}: grama ${count(Tile.Grass)}, pedra ${count(Tile.Rock)}, caixas ${count(Tile.Crate)}, água ${count(Tile.Water)}, estrada ${count(Tile.Road)}`);
for (const [x, y] of map.rareSpots) console.log(`baú raro em ${x},${y}: bloco ${map.tiles[idx(x, y)]}`);

const world = new World(20261225);
const bots = new BotManager(world, 3);
bots.add(8);
const stats = { boom: 0, down: 0, get: 0, chest: 0, carboom: 0, mount: 0, shield: 0, shout: 0, roll: 0, net: 0, drone: 0 } as Record<string, number>;
const t0 = Date.now();
let maxStep = 0;
for (let i = 0; i < TICK_RATE * (ROUND_SECONDS + 2); i++) {
  const s = performance.now();
  bots.update();
  world.step();
  const snap = world.snapshot();
  world.clearDirty();
  maxStep = Math.max(maxStep, performance.now() - s);
  for (const e of snap.events) if (e.type in stats) stats[e.type]++;
  if (i === 100) console.log("tamanho do snapshot (bytes):", JSON.stringify(snap).length);
}
console.log("eventos:", stats);
console.log("placar:", [...world.players.values()].map((p) => `${p.look.name}:${p.coins}`).join("  "));
console.log(`fase ${world.phase}; ${Date.now() - t0} ms para ${ROUND_SECONDS}s de jogo; passo mais lento ${maxStep.toFixed(2)} ms`);
if (stats.boom < 50 || stats.chest < 3) {
  console.error("FALHOU: pouca ação na rodada");
  process.exit(1);
}
console.log("OK");
