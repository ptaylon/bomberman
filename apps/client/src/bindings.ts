// Configuração de controles: quais teclas e botões fazem cada ação. Fica salva no navegador.
// Sem Phaser aqui, para dar para testar sozinho.

export type KeyAction = "up" | "down" | "left" | "right" | "bomb" | "use1" | "use2" | "act";
export type PadAction = "bomb" | "use1" | "use2" | "act";

export const KEY_ACTIONS: KeyAction[] = ["up", "down", "left", "right", "bomb", "use1", "use2", "act"];
export const PAD_ACTIONS: PadAction[] = ["bomb", "use1", "use2", "act"];

export const ACTION_LABEL: Record<KeyAction, string> = {
  up: "Andar para cima",
  down: "Andar para baixo",
  left: "Andar para a esquerda",
  right: "Andar para a direita",
  bomb: "Soltar bomba",
  use1: "Equipamento 1",
  use2: "Equipamento 2",
  act: "Carro e habilidade do bicho",
};

export interface Bindings {
  /** Até duas teclas por ação, pelo KeyboardEvent.code (ex.: "KeyW", "ArrowUp"). */
  keys: Record<KeyAction, [string | null, string | null]>;
  /** Até dois botões do controle por ação (índice do layout padrão da Gamepad API). */
  pad: Record<PadAction, number[]>;
}

/** Teclas que não dá para usar em ações: Esc abre a pausa, M liga o som. */
export const RESERVED_KEYS = new Set(["Escape", "KeyM"]);
/** Botões fixos do controle: Start pausa, direcional anda. */
export const RESERVED_BUTTONS = new Set([9, 12, 13, 14, 15]);

export function defaultBindings(): Bindings {
  return {
    keys: {
      up: ["ArrowUp", "KeyW"],
      down: ["ArrowDown", "KeyS"],
      left: ["ArrowLeft", "KeyA"],
      right: ["ArrowRight", "KeyD"],
      bomb: ["Space", null],
      use1: ["KeyQ", null],
      use2: ["KeyE", null],
      act: ["KeyF", null],
    },
    pad: { bomb: [0], use1: [2, 4], use2: [1, 5], act: [3] },
  };
}

const CODE = /^[A-Za-z0-9]{1,24}$/;

/** Confere o que veio do armazenamento: qualquer coisa estranha volta para o padrão. */
export function sanitizeBindings(raw: unknown): Bindings {
  const def = defaultBindings();
  const r = (raw ?? {}) as Partial<Bindings>;
  const out = defaultBindings();
  for (const a of KEY_ACTIONS) {
    const v = r.keys?.[a];
    if (!Array.isArray(v)) continue;
    const pair = [0, 1].map((i) => (typeof v[i] === "string" && CODE.test(v[i]!) && !RESERVED_KEYS.has(v[i]!) ? v[i] : null)) as [string | null, string | null];
    out.keys[a] = pair[0] || pair[1] ? pair : def.keys[a];
  }
  for (const a of PAD_ACTIONS) {
    const v = r.pad?.[a];
    if (!Array.isArray(v)) continue;
    const btns = v.filter((b) => Number.isInteger(b) && b >= 0 && b < 20 && !RESERVED_BUTTONS.has(b)).slice(0, 2);
    out.pad[a] = btns.length ? btns : def.pad[a];
  }
  return out;
}

/** Põe uma tecla numa ação (espaço 0 ou 1) e tira ela de qualquer outra ação. */
export function assignKey(b: Bindings, action: KeyAction, slot: 0 | 1, code: string): Bindings {
  if (RESERVED_KEYS.has(code)) return b;
  const next: Bindings = { keys: { ...b.keys }, pad: b.pad };
  for (const a of KEY_ACTIONS) next.keys[a] = next.keys[a].map((c) => (c === code ? null : c)) as [string | null, string | null];
  const pair = [...next.keys[action]] as [string | null, string | null];
  pair[slot] = code;
  next.keys[action] = pair;
  return next;
}

/** Põe um botão do controle numa ação (substitui os dele) e tira o botão das outras. */
export function assignButton(b: Bindings, action: PadAction, button: number): Bindings {
  if (RESERVED_BUTTONS.has(button)) return b;
  const pad = { ...b.pad };
  for (const a of PAD_ACTIONS) pad[a] = pad[a].filter((x) => x !== button);
  pad[action] = [button];
  return { keys: b.keys, pad };
}

/** Tira uma tecla de um espaço. Uma ação nunca fica sem nenhuma tecla. */
export function clearKey(b: Bindings, action: KeyAction, slot: 0 | 1): Bindings {
  const pair = [...b.keys[action]] as [string | null, string | null];
  pair[slot] = null;
  if (!pair[0] && !pair[1]) return b;
  return { keys: { ...b.keys, [action]: pair }, pad: b.pad };
}

/** Ações do teclado que ficaram sem nenhuma tecla (depois de uma troca roubar a tecla). */
export function unboundKeyActions(b: Bindings): KeyAction[] {
  return KEY_ACTIONS.filter((a) => !b.keys[a][0] && !b.keys[a][1]);
}
export function unboundPadActions(b: Bindings): PadAction[] {
  return PAD_ACTIONS.filter((a) => b.pad[a].length === 0);
}

const KEY_NAMES: Record<string, string> = {
  Space: "Espaço", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Enter: "Enter", Tab: "Tab",
  ShiftLeft: "Shift esq.", ShiftRight: "Shift dir.", ControlLeft: "Ctrl esq.", ControlRight: "Ctrl dir.",
  AltLeft: "Alt esq.", AltRight: "Alt dir.", Backspace: "Apagar", Slash: "/", Period: ".", Comma: ",",
  Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Minus: "-", Equal: "=", Backquote: "`",
  IntlBackslash: "\\", Backslash: "\\",
};

export function keyLabel(code: string | null): string {
  if (!code) return "—";
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Num ${code.slice(6)}`;
  return code;
}

// Layout padrão (Xbox). O PlayStation usa os símbolos no lugar.
const PAD_NAMES = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Select", "Start", "L3", "R3", "↑", "↓", "←", "→", "Guia"];
const PS_NAMES = ["Cruz", "Círculo", "Quadrado", "Triângulo", "L1", "R1", "L2", "R2", "Share", "Options", "L3", "R3", "↑", "↓", "←", "→", "PS"];

export function buttonLabel(i: number, playstation = false): string {
  return (playstation ? PS_NAMES : PAD_NAMES)[i] ?? `Botão ${i}`;
}

export function padActionLabel(b: Bindings, a: PadAction, playstation = false): string {
  return b.pad[a].length ? b.pad[a].map((i) => buttonLabel(i, playstation)).join(" ou ") : "—";
}

export function keyActionLabel(b: Bindings, a: KeyAction): string {
  return b.keys[a].filter(Boolean).map(keyLabel).join(" ou ") || "—";
}

// ---------- armazenamento ----------
const STORE = "estopim.bindings.v1";
let current: Bindings | null = null;
const listeners = new Set<(b: Bindings) => void>();

export function getBindings(): Bindings {
  if (current) return current;
  try {
    current = sanitizeBindings(JSON.parse(globalThis.localStorage?.getItem(STORE) || "null"));
  } catch {
    current = defaultBindings();
  }
  return current;
}

export function setBindings(b: Bindings) {
  current = sanitizeBindings(b);
  try {
    globalThis.localStorage?.setItem(STORE, JSON.stringify(current));
  } catch {
    /* sem armazenamento */
  }
  for (const l of listeners) l(current);
}

export function onBindingsChange(fn: (b: Bindings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
