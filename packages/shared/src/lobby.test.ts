// Teste do lobby: anfitrião, pronto, contagem e volta ao lobby.
import { COUNTDOWN_SECONDS, Lobby, World } from "./index.js";

let failed = 0;
function check(cond: boolean, what: string) {
  if (!cond) {
    failed++;
    console.error("FALHOU:", what);
  }
}

const lobby = new Lobby(3);
lobby.join("a", { name: "Ana" });
lobby.join("b", { name: "Bia<script>" });
check(lobby.host === "a", "quem entra primeiro é o anfitrião");
check(lobby.state().members[1].look.name === "Biascript", "nome passa pela limpeza");
check(!lobby.setBots("b", 5), "só o anfitrião troca os bots");
check(lobby.setBots("a", 99) && lobby.bots === 7, "bots ficam entre 0 e 7");

lobby.setReady("a", true);
check(lobby.phase === "lobby", "sem contagem enquanto falta alguém");
lobby.setReady("b", true);
check(lobby.phase === "countdown" && lobby.state().countdown === COUNTDOWN_SECONDS, "todos prontos começa a contagem");
lobby.tick(1);
lobby.setReady("b", false);
check(lobby.phase === "lobby", "alguém desmarcar cancela a contagem");
lobby.setReady("b", true);
let started = false;
for (let i = 0; i < 20 * (COUNTDOWN_SECONDS + 1) && !started; i++) started = lobby.tick(1 / 20) === "start";
check(started && lobby.phase === "game", "contagem termina e a partida começa");

lobby.join("c", { name: "Caio" });
check(lobby.state().members.find((m) => m.id === "c")!.ready, "quem entra no meio da partida já está pronto");
lobby.leave("a");
check(lobby.host === "b", "anfitrião passa para o próximo quando sai");
lobby.backToLobby();
check(lobby.phase === "lobby" && lobby.state().members.every((m) => !m.ready), "volta ao lobby desmarca todos");
check(!lobby.startNow("c") && lobby.startNow("b") && lobby.phase === "game", "anfitrião começa sem esperar");

// partida que termina e não recomeça sozinha
const w = new World(1);
w.autoRestart = false;
w.addPlayer("x", { name: "X", body: "#ffffff", outfit: "#000000", hat: 0, face: 0 });
let steps = 0;
while (!w.finished && steps < 20 * 400) {
  w.step();
  steps++;
}
check(w.finished && w.phase === "end", "partida sem recomeço termina com finished");

if (failed) process.exit(1);
console.log("lobby OK");
