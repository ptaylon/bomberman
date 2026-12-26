// Testes das montarias, do drone e dos itens novos (regras determinísticas da simulação).
import { BotManager, DIRS, Tile, World, idx, type Player, type PlayerInput } from "./index.js";

let failed = 0;
function check(name: string, ok: boolean, info = "") {
  console.log(`${ok ? "ok  " : "FALHOU"} ${name}${info ? ` (${info})` : ""}`);
  if (!ok) failed++;
}

const ROW = 27; // estrada horizontal: livre de caixas, árvores e baús

function fresh(): World {
  const w = new World(20261225);
  w.autoRestart = false;
  return w;
}
function put(w: World, id: string, x: number, y: number, dir = 3): Player {
  const p = w.addPlayer(id, { name: id, body: "#f2c094", outfit: "#2f7de1", hat: 0, face: 0 })!;
  p.x = x + 0.5;
  p.y = y + 0.5;
  p.dir = dir;
  p.invuln = 0;
  return p;
}
let seq = 1;
function send(w: World, id: string, inp: Partial<PlayerInput>) {
  w.queueInput(id, { seq: seq++, dx: 0, dy: 0, ...inp });
}
function run(w: World, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    w.step();
    w.clearDirty();
  }
}

// 1) montaria aguenta uma explosão; a segunda derruba
{
  const w = fresh();
  const p = put(w, "a", 10, ROW);
  p.mount = "tatu";
  send(w, "a", { bomb: true });
  run(w, 60);
  check("montaria aguenta a explosão", p.alive && p.mount === null && p.invuln > 0);
  p.invuln = 0;
  send(w, "a", { bomb: true });
  run(w, 60);
  check("sem montaria a explosão derruba", !p.alive);
}

// 2) casca de coco aguenta uma explosão e some
{
  const w = fresh();
  const p = put(w, "a", 10, ROW);
  w.spawnPickup("shield", 10, ROW);
  run(w, 1);
  check("pega a casca de coco", p.shield);
  send(w, "a", { bomb: true });
  run(w, 60);
  check("casca de coco aguenta a explosão", p.alive && !p.shield);
}

// 3) capivara nada; sem ela a água bloqueia
{
  let spot: [number, number] | null = null;
  const probe = fresh();
  for (let y = 1; y < probe.map.h - 1 && !spot; y++)
    for (let x = 1; x < probe.map.w - 3 && !spot; x++) {
      if (probe.tileAt(x, y) === Tile.Sand && probe.tileAt(x + 1, y) === Tile.Water && probe.tileAt(x + 2, y) === Tile.Water && !probe.chestAt(x, y)) spot = [x, y];
    }
  check("achou margem de rio para testar", !!spot);
  if (spot) {
    const [sx, sy] = spot;
    for (const mount of [null, "capivara"] as const) {
      const w = fresh();
      const p = put(w, "a", sx, sy);
      p.mount = mount;
      for (let i = 0; i < 20; i++) send(w, "a", { dx: 1 });
      run(w, 20);
      const inWater = w.tileAt(Math.floor(p.x), Math.floor(p.y)) === Tile.Water;
      check(mount ? "capivara entra na água" : "a pé não entra na água", mount ? inWater : !inWater, `x=${p.x.toFixed(2)}`);
      if (mount) {
        p.invuln = 0;
        send(w, "a", { bomb: true });
        run(w, 60);
        const t = w.tileAt(Math.floor(p.x), Math.floor(p.y));
        check("caiu da capivara na água e foi para a margem", p.alive && p.mount === null && t !== Tile.Water, `bloco ${t}`);
      }
    }
  }
}

// 4) tucano grita e atordoa quem está perto
{
  const w = fresh();
  const a = put(w, "a", 10, ROW);
  const b = put(w, "b", 12, ROW);
  const c = put(w, "c", 20, ROW);
  a.mount = "tucano";
  send(w, "a", { act: true });
  run(w, 1);
  check("grito do tucano atordoa quem está perto", b.stun > 0 && c.stun === 0 && a.stun === 0);
  send(w, "a", { act: true });
  b.stun = 0;
  run(w, 1);
  check("grito tem tempo de recarga", b.stun === 0);
}

// 5) tatu rola mais longe que andando e empurra bomba
{
  const w = fresh();
  const a = put(w, "a", 8, ROW);
  a.mount = "tatu";
  send(w, "a", { act: true });
  run(w, 12);
  const rolled = a.x - 8.5;
  const w2 = fresh();
  const b = put(w2, "b", 8, ROW);
  for (let i = 0; i < 12; i++) send(w2, "b", { dx: 1 });
  run(w2, 12);
  const walked = b.x - 8.5;
  check("tatu rola mais longe que andando", rolled > 5 && rolled > walked * 2, `rolou ${rolled.toFixed(2)}, andou ${walked.toFixed(2)}`);

  const w3 = fresh();
  const o = put(w3, "o", 12, ROW);
  send(w3, "o", { bomb: true });
  run(w3, 1);
  o.x = 30.5; // sai de perto da bomba
  const t = put(w3, "t", 9, ROW);
  t.mount = "tatu";
  send(w3, "t", { act: true });
  run(w3, 8);
  const bomb = w3.bombs[0];
  check("rolando o tatu empurra a bomba", !!bomb && (bomb.vx > 0 || bomb.x > 13), bomb ? `bomba em ${bomb.x.toFixed(2)}` : "sem bomba");
}

// 6) drone pega moedas por perto, não as longe
{
  const w = fresh();
  const p = put(w, "a", 10, ROW);
  w.spawnPickup("drone", 10, ROW);
  run(w, 1);
  w.spawnPickup("coin", 12, ROW, 3);
  w.spawnPickup("coin", 22, ROW, 5);
  run(w, 20);
  check("drone busca a moeda perto", p.coins === 3 && p.drone > 0, `moedas ${p.coins}`);
  check("drone não busca a moeda longe", !!w.pickupAt(22, ROW));
  run(w, 20 * 31);
  check("drone acaba depois do tempo", p.drone === 0);
}

// 7) tijolo levanta caixa sem prêmio
{
  const w = fresh();
  const p = put(w, "a", 10, ROW);
  p.equip[0] = "brick";
  send(w, "a", { use1: true });
  run(w, 1);
  check("tijolo levanta uma caixa à frente", w.tileAt(11, ROW) === Tile.Crate);
  send(w, "a", { use1: true });
  run(w, 1);
  check("tijolo não levanta caixa em cima de outra", w.tileAt(11, ROW) === Tile.Crate);
  p.invuln = 999;
  p.dir = 1;
  send(w, "a", { bomb: true });
  run(w, 60);
  check("caixa de tijolo quebra sem deixar item", w.tileAt(11, ROW) !== Tile.Crate && !w.pickupAt(11, ROW));
}

// 8) rede prende o primeiro rival à frente
{
  const w = fresh();
  const a = put(w, "a", 8, ROW);
  const b = put(w, "b", 12, ROW);
  a.equip[1] = "net";
  send(w, "a", { use2: true });
  run(w, 1);
  check("rede prende o rival à frente", b.stun > 0);
  b.stun = 0;
  send(w, "a", { use2: true });
  run(w, 1);
  check("rede tem tempo de recarga", b.stun === 0);
}

// 9) montado não entra no carro; pegar outra montaria troca
{
  const w = fresh();
  const [cx, cy] = w.map.carSpawn;
  const p = put(w, "a", cx, cy);
  p.mount = "capivara";
  send(w, "a", { act: true });
  run(w, 1);
  check("montado não entra no carro", p.seat === -1);
  const w2 = fresh();
  const q = put(w2, "q", 10, ROW);
  q.mount = "tatu";
  w2.spawnPickup("tucano", 10, ROW);
  run(w2, 1);
  check("pegar outra montaria troca e larga a antiga", (q.mount as string) === "tucano" && w2.pickupAt(10, ROW)?.kind === "tatu");
}

// 10) mesma semente, mesmo jogo (a partida online depende disso)
{
  const hashRun = () => {
    const w = new World(20261225);
    const bots = new BotManager(w, 11);
    bots.add(8);
    let h = 0;
    let mounts = 0, drones = 0;
    for (let i = 0; i < 20 * 120; i++) {
      bots.update();
      w.step();
      const s = JSON.stringify(w.snapshot());
      w.clearDirty();
      for (let k = 0; k < s.length; k += 7) h = (h * 31 + s.charCodeAt(k)) | 0;
      for (const p of w.players.values()) {
        if (p.mount) mounts++;
        if (p.drone > 0) drones++;
      }
    }
    return { h, mounts, drones };
  };
  const r1 = hashRun(), r2 = hashRun();
  check("simulação com bots é determinística", r1.h === r2.h);
  check("bots usam montarias e drones numa partida", r1.mounts > 0 && r1.drones > 0, `ticks montados ${r1.mounts}, com drone ${r1.drones}`);
}

void DIRS;
void idx;
if (failed) {
  console.error(`${failed} teste(s) falharam`);
  process.exit(1);
}
console.log("itens OK");
