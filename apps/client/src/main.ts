// Tela de criação de personagem e início do jogo.
import { DEFAULT_LOOK, sanitizeLook, type Look } from "@estopim/shared";
import { BODY_COLORS, FACE_NAMES, HAT_NAMES, OUTFIT_COLORS, previewCanvas } from "./art";
import { startGame } from "./game";
import { GamepadInput } from "./gamepad";
import { LocalTransport, OnlineTransport, type Transport } from "./net";
import { unlockAudio } from "./sound";

declare const __OFFLINE__: boolean;
const STORE = "estopim.look.v1";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let look: Look = (() => {
  try {
    return sanitizeLook(JSON.parse(localStorage.getItem(STORE) || "null") ?? DEFAULT_LOOK);
  } catch {
    return { ...DEFAULT_LOOK };
  }
})();

const preview = $("preview") as HTMLCanvasElement;
const render = () => {
  previewCanvas(look, preview.width, preview.height, preview);
  try {
    localStorage.setItem(STORE, JSON.stringify(look));
  } catch {
    /* sem armazenamento */
  }
};

function swatches(el: HTMLElement, colors: string[], key: "body" | "outfit") {
  el.innerHTML = colors.map((c) => `<button type="button" style="background:${c}" aria-label="Cor ${c}" data-c="${c}"></button>`).join("");
  const sync = () => el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.c === look[key])));
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    look = { ...look, [key]: b.dataset.c! };
    sync();
    render();
  });
  sync();
}

function chips(el: HTMLElement, names: string[], key: "hat" | "face") {
  el.innerHTML = names.map((n, i) => `<button type="button" data-i="${i}">${n}</button>`).join("");
  const sync = () => el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.i) === look[key])));
  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    look = { ...look, [key]: Number(b.dataset.i) };
    sync();
    render();
  });
  sync();
}

swatches($("body"), BODY_COLORS, "body");
swatches($("outfit"), OUTFIT_COLORS, "outfit");
chips($("hat"), HAT_NAMES, "hat");
chips($("face"), FACE_NAMES, "face");
const nameInput = $("name") as HTMLInputElement;
nameInput.value = look.name === DEFAULT_LOOK.name ? "" : look.name;
nameInput.addEventListener("input", () => {
  look = sanitizeLook({ ...look, name: nameInput.value || DEFAULT_LOOK.name });
  render();
});
document.fonts?.ready.then(render);
render();

const serverInput = $("server") as HTMLInputElement;
const defaultServer = (() => {
  const env = (import.meta as unknown as { env: Record<string, string> }).env;
  if (env.VITE_SERVER_URL) return env.VITE_SERVER_URL;
  if (location.port === "5173") return `${location.protocol}//${location.hostname}:2567`;
  return `${location.protocol}//${location.host}`;
})();
serverInput.value = defaultServer;

if (__OFFLINE__) {
  $("onlineBox").hidden = true;
  $("offlineNote").hidden = false;
}

let started = false;
const menuPad = new GamepadInput();
const padNote = $("padNote");
menuPad.onConnect = (name) => {
  padNote.textContent = `${name} conectado. Aperte A ou Start para jogar com bots.`;
  padNote.hidden = false;
};
menuPad.onDisconnect = () => {
  padNote.hidden = true;
};
const menuLoop = () => {
  if (started) return;
  const st = menuPad.poll();
  if (st.pressed.has("bomb") || st.pressed.has("start")) $("playLocal").click();
  else requestAnimationFrame(menuLoop);
};
requestAnimationFrame(menuLoop);

function begin(transport: Transport) {
  started = true;
  unlockAudio();
  $("creator").hidden = true;
  (document.activeElement as HTMLElement | null)?.blur();
  startGame($("game"), transport);
}

$("playLocal").addEventListener("click", () => {
  const bots = Number(($("botCount") as HTMLSelectElement).value) || 5;
  begin(new LocalTransport(sanitizeLook(look), bots));
});
$("playOnline").addEventListener("click", () => {
  begin(new OnlineTransport(serverInput.value.trim() || defaultServer, sanitizeLook(look)));
});
