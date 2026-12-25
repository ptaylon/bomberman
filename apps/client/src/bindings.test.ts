// Teste da configuração de controles.
import { assignButton, assignKey, clearKey, defaultBindings, keyLabel, sanitizeBindings, unboundKeyActions } from "./bindings";

let failed = 0;
const check = (c: boolean, what: string) => {
  if (!c) {
    failed++;
    console.error("FALHOU:", what);
  }
};

let b = defaultBindings();
b = assignKey(b, "bomb", 1, "KeyW");
check(b.keys.bomb[1] === "KeyW" && b.keys.up[1] === null && b.keys.up[0] === "ArrowUp", "tecla nova sai da ação antiga");
b = assignKey(b, "bomb", 0, "Escape");
check(b.keys.bomb[0] === "Space", "Esc é reservado");
b = clearKey(b, "act", 0);
check(b.keys.act[0] === "KeyF", "ação não fica sem tecla ao limpar");
b = assignKey(b, "use1", 0, "KeyF");
check(unboundKeyActions(b).join() === "act", "roubar a única tecla deixa a ação sem tecla");

let p = assignButton(defaultBindings(), "act", 0);
check(p.pad.act.join() === "0" && p.pad.bomb.length === 0, "botão sai da ação antiga");
p = assignButton(p, "bomb", 9);
check(p.pad.bomb.length === 0, "Start é reservado");

const s = sanitizeBindings({ keys: { up: ["<x>", 5], bomb: ["KeyJ", null] }, pad: { bomb: [99, 3], act: "x" } });
check(s.keys.up[0] === "ArrowUp" && s.keys.bomb[0] === "KeyJ", "limpeza do armazenamento");
check(s.pad.bomb.join() === "3" && s.pad.act.join() === "3", "botões inválidos caem para o padrão");
check(sanitizeBindings("lixo").keys.left[0] === "ArrowLeft", "lixo vira padrão");
check(keyLabel("KeyQ") === "Q" && keyLabel("Space") === "Espaço", "nomes das teclas");

if (failed) process.exit(1);
console.log("controles OK");
