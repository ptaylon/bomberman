// Menu inicial do Estopim: tela inicial, personagem, controles e lobby. Depois, a partida.
// Tudo funciona com mouse ou toque, teclado (setas, Enter, Esc) e controle (direcional, A, B, Start).
import type Phaser from "phaser";
import { MAX_PLAYERS, type LobbyState, type Look } from "@estopim/shared";
import { previewCanvas } from "./art";
import { getLook, onLookChange, setupCharacterScreen } from "./character";
import { ControlsScreen } from "./controls";
import { startGame, type WorldScene } from "./game";
import { MenuNavigator } from "./gamepad";
import { activate, focusables, moveFocus } from "./menu";
import { LocalTransport, OnlineSession, type Transport } from "./net";
import { unlockAudio } from "./sound";

declare const __OFFLINE__: boolean;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type ScreenId = "home" | "character" | "controls" | "lobby";

// ---------- telas ----------
let screen: ScreenId = "home";
const backTo: Partial<Record<ScreenId, ScreenId>> = {};

function show(id: ScreenId, from?: ScreenId) {
  if (from) backTo[id] = from;
  screen = id;
  for (const s of ["home", "character", "controls", "lobby"] as ScreenId[]) $(`scr-${s}`).hidden = s !== id;
  $("app").hidden = false;
  const root = $(`scr-${id}`);
  root.scrollTop = 0;
  const first = root.querySelector<HTMLElement>("[data-default]:not([hidden]):not([disabled])") ?? focusables(root)[0];
  first?.focus({ preventScroll: true });
}

function back() {
  if (screen === "controls" && controls.isListening) return controls.stop("Troca cancelada.");
  if (screen === "lobby") return leaveLobby();
  const to = backTo[screen] ?? "home";
  if (screen === "character" && to === "lobby") session?.setLook(getLook());
  show(to);
  if (to === "lobby") renderLobby();
}

document.querySelectorAll<HTMLElement>("[data-back]").forEach((b) => b.addEventListener("click", back));

// ---------- tela inicial ----------
const homePreview = $<HTMLCanvasElement>("homePreview");
const renderHome = (look: Look) => {
  previewCanvas(look, homePreview.width, homePreview.height, homePreview);
  $("homeName").textContent = look.name;
};
setupCharacterScreen();
onLookChange(renderHome);
document.fonts?.ready.then(() => renderHome(getLook()));
renderHome(getLook());

const serverInput = $<HTMLInputElement>("server");
const defaultServer = (() => {
  const env = (import.meta as unknown as { env: Record<string, string> }).env;
  if (env.VITE_SERVER_URL) return env.VITE_SERVER_URL;
  if (location.port === "5173") return `${location.protocol}//${location.hostname}:2567`;
  return `${location.protocol}//${location.host}`;
})();
serverInput.value = defaultServer;

if (__OFFLINE__) {
  $("goOnline").hidden = true;
  $("serverBox").hidden = true;
  $("offlineNote").hidden = false;
  $("goLocal").classList.add("primary");
  $("goLocal").dataset.default = "";
}

$("goCharacter").addEventListener("click", () => show("character", "home"));
$("goControls").addEventListener("click", () => show("controls", "home"));
$("goLocal").addEventListener("click", () => openLocalLobby());
$("goOnline").addEventListener("click", () => openOnlineLobby(serverInput.value.trim() || defaultServer));

const controls = new ControlsScreen();

// ---------- lobby ----------
// No modo local o lobby é só você e os bots. Online, mostra quem está na sala do servidor.
let mode: "local" | "online" = "local";
let session: OnlineSession | null = null;
let localBots = 5;
let connecting = false;
let lobbyError = "";

const botSelect = $<HTMLSelectElement>("botCount");
botSelect.innerHTML = Array.from({ length: MAX_PLAYERS }, (_, i) => `<option value="${i}">${i}</option>`).join("");
botSelect.addEventListener("change", () => {
  const n = Number(botSelect.value);
  if (mode === "local") {
    localBots = n;
    renderLobby();
  } else session?.setBots(n);
});

function openLocalLobby() {
  mode = "local";
  lobbyError = "";
  show("lobby", "home");
  renderLobby();
}

async function openOnlineLobby(url: string) {
  mode = "online";
  lobbyError = "";
  session?.close();
  const s = new OnlineSession(url);
  session = s;
  connecting = true;
  show("lobby", "home");
  renderLobby();
  s.onLobby = (state) => onLobbyState(s, state);
  s.onMatchStart = () => {
    if (session === s && s.transport) enterGame(s.transport);
  };
  s.onError = (msg) => {
    if (session !== s) return;
    lobbyError = msg;
    renderLobby();
  };
  try {
    await s.connect(getLook());
  } catch (e) {
    console.error(e);
    if (session === s) lobbyError = `Não consegui conectar em ${url}. Confira se o servidor está no ar.`;
  }
  if (session === s) {
    connecting = false;
    renderLobby();
  }
}

function onLobbyState(s: OnlineSession, state: LobbyState) {
  if (session !== s) return;
  // a partida acabou no servidor: volta todo mundo para o lobby
  if (game && state.phase !== "game") {
    s.endMatch();
    leaveGame();
    show("lobby");
  }
  renderLobby();
}

function leaveLobby() {
  session?.close();
  session = null;
  show("home");
}

$("readyBtn").addEventListener("click", () => {
  if (mode === "local") return startLocal();
  const me = session?.lobby?.members.find((m) => m.id === session!.myId);
  if (me) session!.setReady(!me.ready);
});
$("startNow").addEventListener("click", () => session?.startNow());
$("lobbyChar").addEventListener("click", () => show("character", "lobby"));

const BOT_LOOK: Look = { name: "Bot", body: "#b8c2cc", outfit: "#5b6672", hat: 0, face: 0 };
const slotCanvases: HTMLCanvasElement[] = [];

function slotHtml(i: number) {
  return `<div class="slot" data-i="${i}"><canvas width="84" height="96" aria-hidden="true"></canvas><div><b></b><small></small></div></div>`;
}

function renderLobby() {
  if (screen !== "lobby") return;
  const slotsEl = $("slots");
  if (!slotsEl.children.length) {
    slotsEl.innerHTML = Array.from({ length: MAX_PLAYERS }, (_, i) => slotHtml(i)).join("");
    slotsEl.querySelectorAll("canvas").forEach((c) => slotCanvases.push(c));
  }
  type Row = { look: Look; tags: string[]; state: "ready" | "wait" | "bot" | "empty"; me?: boolean };
  const rows: Row[] = [];
  const status = $("lobbyStatus");
  const readyBtn = $<HTMLButtonElement>("readyBtn");
  const startNow = $<HTMLButtonElement>("startNow");
  const botsBox = $("botsBox");
  const hint = $("lobbyHint");

  if (mode === "local") {
    $("lobbyTitle").textContent = "Partida com bots";
    $("lobbyBack").textContent = "← Voltar";
    rows.push({ look: getLook(), tags: ["você"], state: "ready", me: true });
    for (let i = 0; i < localBots; i++) rows.push({ look: BOT_LOOK, tags: ["bot"], state: "bot" });
    status.textContent = `Você e ${localBots} ${localBots === 1 ? "bot" : "bots"} numa caça ao tesouro de 5 minutos.`;
    readyBtn.textContent = "Começar";
    readyBtn.hidden = false;
    readyBtn.disabled = false;
    startNow.hidden = true;
    botsBox.hidden = false;
    botSelect.disabled = false;
    botSelect.value = String(localBots);
    hint.textContent = "Rodando só no seu navegador. Esc ou Start abre o menu durante a partida.";
  } else {
    $("lobbyTitle").textContent = "Sala online";
    $("lobbyBack").textContent = "← Sair da sala";
    const st = session?.lobby;
    const myId = session?.myId ?? "";
    const host = !!st && st.host === myId;
    const me = st?.members.find((m) => m.id === myId);
    if (st) {
      for (const m of st.members) {
        const tags: string[] = [];
        if (m.id === myId) tags.push("você");
        if (m.id === st.host) tags.push("anfitrião");
        rows.push({ look: m.look, tags, state: m.ready ? "ready" : "wait", me: m.id === myId });
      }
      const free = Math.max(0, Math.min(st.bots, MAX_PLAYERS - st.members.length));
      for (let i = 0; i < free; i++) rows.push({ look: BOT_LOOK, tags: ["bot"], state: "bot" });
    }
    if (lobbyError) status.textContent = lobbyError;
    else if (connecting || !st) status.textContent = `Conectando em ${session?.url ?? ""}…`;
    else if (st.phase === "countdown") status.textContent = `Todo mundo pronto. Começando em ${st.countdown}…`;
    else if (st.phase === "game") status.textContent = "A partida está rolando. Entrando…";
    else {
      const waiting = st.members.filter((m) => !m.ready).length;
      status.textContent = waiting
        ? `Esperando ${waiting === 1 ? "1 jogador ficar pronto" : `${waiting} jogadores ficarem prontos`}.${host ? " Você é o anfitrião e pode começar agora." : ""}`
        : "Todo mundo pronto.";
    }
    status.classList.toggle("error", !!lobbyError);
    readyBtn.hidden = !st || !!lobbyError;
    readyBtn.disabled = !me || st?.phase === "game";
    readyBtn.textContent = me?.ready ? "Não estou pronto" : "Estou pronto";
    readyBtn.classList.toggle("on", !!me?.ready);
    startNow.hidden = !host || !!lobbyError;
    startNow.disabled = st?.phase === "game";
    botsBox.hidden = !st || !!lobbyError;
    botSelect.disabled = !host;
    botSelect.title = host ? "" : "Só o anfitrião escolhe os bots";
    if (st) botSelect.value = String(st.bots);
    const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(location.hostname);
    hint.textContent = lobbyError
      ? "Para jogar em rede, rode o servidor com npm run dev:server no computador que vai ser o anfitrião."
      : local
        ? "Para amigos na mesma rede entrarem, abra o jogo pelo endereço Network que o terminal mostra (algo como http://192.168.0.10:5173) e mande esse endereço para eles."
        : `Amigos na mesma rede entram abrindo ${location.origin} e clicando em Jogar online.`;
  }

  slotsEl.querySelectorAll<HTMLElement>(".slot").forEach((el, i) => {
    const r = rows[i];
    el.dataset.state = r?.state ?? "empty";
    el.classList.toggle("me", !!r?.me);
    const name = el.querySelector("b")!, small = el.querySelector("small")!;
    const c = slotCanvases[i];
    const ctx = c.getContext("2d")!;
    if (!r) {
      ctx.clearRect(0, 0, c.width, c.height);
      name.textContent = "Vaga livre";
      small.textContent = "";
      return;
    }
    previewCanvas(r.look, c.width, c.height, c);
    name.textContent = r.state === "bot" ? "Bot" : r.look.name;
    const stateText = r.state === "ready" ? (mode === "local" ? "" : "pronto") : r.state === "wait" ? "escolhendo" : "";
    small.textContent = [...r.tags.filter((t) => t !== "bot"), stateText].filter(Boolean).join(" · ");
  });
}
onLookChange(() => renderLobby());

// ---------- partida ----------
let game: Phaser.Game | null = null;
let local: LocalTransport | null = null;
let paused = false;
let pauseOpenedAt = 0;

function startLocal() {
  const t = new LocalTransport(getLook(), localBots);
  local = t;
  t.onMatchEnd = () => {
    // placar já apareceu; volta para o lobby local
    leaveGame();
    show("lobby");
    renderLobby();
  };
  enterGame(t);
}

function enterGame(transport: Transport) {
  leaveGame();
  unlockAudio();
  $("app").hidden = true;
  (document.activeElement as HTMLElement | null)?.blur();
  game = startGame($("game"), transport, { onPause: openPause });
}

function worldScene(): WorldScene | null {
  return (game?.scene.getScene("world") as WorldScene | null) ?? null;
}

function leaveGame() {
  closePause();
  if (local) {
    local.close();
    local = null;
  }
  if (game) {
    game.destroy(true);
    game = null;
  }
}

function openPause() {
  if (paused || !game) return;
  paused = true;
  pauseOpenedAt = performance.now();
  document.body.dataset.overlay = "pause";
  $("pause").hidden = false;
  $("pauseNote").textContent = mode === "online" ? "A partida continua para os outros enquanto o menu está aberto." : "O tempo está parado.";
  $("quit").textContent = mode === "online" ? "Sair da sala" : "Sair para o menu inicial";
  const w = worldScene();
  if (w) w.paused = true;
  local?.setPaused(true);
  $("resume").focus();
}

function closePause() {
  if (!paused) return;
  paused = false;
  delete document.body.dataset.overlay;
  $("pause").hidden = true;
  local?.setPaused(false);
  (document.activeElement as HTMLElement | null)?.blur();
  // espera um instante para o botão que fechou o menu não virar bomba no jogo
  window.setTimeout(() => {
    const w = worldScene();
    if (w && !paused) w.paused = false;
  }, 150);
}

$("resume").addEventListener("click", closePause);
$("quit").addEventListener("click", () => {
  leaveGame();
  if (mode === "online") {
    session?.close();
    session = null;
  }
  show("home");
});

// ---------- teclado nos menus ----------
window.addEventListener("keydown", (e) => {
  if (controls.isListening) return; // a tela de controles pegou a tecla
  if (paused) {
    if (e.code === "Escape") {
      e.preventDefault();
      closePause();
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      moveFocus($("pause"), e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
    }
    return;
  }
  if (game) return;
  const t = e.target as HTMLElement;
  const typing = t instanceof HTMLInputElement;
  if (e.code === "Escape") {
    e.preventDefault();
    if (typing) t.blur();
    else back();
    return;
  }
  // setas navegam entre botões (num campo de texto, só para cima e para baixo; no select, o navegador cuida)
  if (!e.key.startsWith("Arrow") || t instanceof HTMLSelectElement) return;
  if (typing && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
  e.preventDefault();
  moveFocus($(`scr-${screen}`), e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
});

// ---------- controle nos menus ----------
const nav = new MenuNavigator();
const padNote = $("padNote");
const padStatus = $("padStatus");
nav.pad.onConnect = (name) => {
  padNote.textContent = `${name} conectado. Direcional navega, A escolhe, B volta.`;
  padNote.hidden = false;
  padStatus.textContent = `${name} conectado. Escolha uma ação e aperte o botão novo.`;
};
nav.pad.onDisconnect = () => {
  padNote.hidden = true;
  padStatus.textContent = "Nenhum controle conectado. Conecte por cabo ou Bluetooth e aperte um botão.";
};

function menuLoop(now: number) {
  requestAnimationFrame(menuLoop);
  const m = nav.poll(now);
  controls.setPlaystation(m.state.playstation);
  if (game && !paused) return; // durante a partida, quem lê o controle é o jogo
  const root = paused ? $("pause") : $(`scr-${screen}`);
  if (!paused && screen === "controls" && controls.onPadButtons(m.state.buttons)) return;
  const fresh = now - pauseOpenedAt < 250; // o Start que abriu o menu não fecha ele
  const el = document.activeElement as HTMLElement | null;
  if (m.dx || m.dy) {
    // no select, esquerda e direita trocam o valor
    if (el instanceof HTMLSelectElement && m.dx && root.contains(el)) activate(el, m.dx);
    else moveFocus(root, m.dx, m.dy);
  }
  if (m.confirm) activate(el && root.contains(el) ? el : focusables(root)[0] ?? null);
  if (m.back && !fresh) {
    if (paused) closePause();
    else back();
  }
  if (m.start && !fresh) {
    if (paused) closePause();
    else activate(root.querySelector<HTMLElement>("[data-default]:not([hidden]):not([disabled])") ?? null);
  }
}
requestAnimationFrame(menuLoop);

show("home");
