// Suporte a controle (Xbox, PlayStation e outros no layout padrão) pela Gamepad API do navegador.
// Os botões de cada ação vêm da configuração de controles (bindings.ts). Fixos:
//   analógico esquerdo ou direcional: andar      Start: pausa
// Nos menus: direcional ou analógico navega, A confirma, B volta.
import { PAD_ACTIONS, getBindings, type PadAction } from "./bindings";

export type { PadAction } from "./bindings";
export type GameAction = PadAction | "start";

const DEADZONE = 0.4;
const START = 9;

export interface PadState {
  connected: boolean;
  name: string;
  playstation: boolean;
  dx: number;
  dy: number;
  pressed: Set<GameAction>; // apertados neste quadro (borda de subida)
  buttons: number[]; // índices apertados neste quadro (borda de subida), para a tela de controles
}

export class GamepadInput {
  private prev = new Map<number, boolean[]>();
  private wasConnected = false;
  onConnect: (name: string) => void = () => {};
  onDisconnect: () => void = () => {};

  private list(): Gamepad[] {
    try {
      return (navigator.getGamepads?.() ?? []).filter((g): g is Gamepad => !!g && g.connected);
    } catch {
      // o navegador pode bloquear controles dentro de páginas embutidas
      return [];
    }
  }

  poll(): PadState {
    const pads = this.list();
    const id = pads[0]?.id ?? "";
    const state: PadState = {
      connected: pads.length > 0, name: id, playstation: isPlayStation(id), dx: 0, dy: 0, pressed: new Set(), buttons: [],
    };
    if (state.connected !== this.wasConnected) {
      this.wasConnected = state.connected;
      if (state.connected) this.onConnect(simplifyName(state.name));
      else this.onDisconnect();
    }
    const map = getBindings().pad;
    for (const g of pads) {
      const down = (i: number) => !!g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.5);
      const ax = g.axes[0] ?? 0, ay = g.axes[1] ?? 0;
      let dx = (down(15) ? 1 : 0) - (down(14) ? 1 : 0);
      let dy = (down(13) ? 1 : 0) - (down(12) ? 1 : 0);
      if (dx === 0 && dy === 0 && Math.hypot(ax, ay) > DEADZONE) {
        // o analógico escolhe o eixo mais forte, como no direcional
        if (Math.abs(ax) >= Math.abs(ay)) dx = Math.sign(ax);
        else dy = Math.sign(ay);
      }
      if (state.dx === 0 && state.dy === 0) {
        state.dx = dx;
        state.dy = dy;
      }
      const now = g.buttons.map((_, i) => down(i));
      // na primeira leitura, botões já apertados (ex.: o A que começou a partida) não contam
      const prev = this.prev.get(g.index) ?? now;
      const edge = (i: number) => now[i] && !prev[i];
      now.forEach((_, i) => edge(i) && state.buttons.push(i));
      for (const action of PAD_ACTIONS) if (map[action].some(edge)) state.pressed.add(action);
      if (edge(START)) state.pressed.add("start");
      this.prev.set(g.index, now);
    }
    return state;
  }

  rumble(ms: number, strength: number) {
    for (const g of this.list()) {
      const act = (g as Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } }).vibrationActuator;
      act?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
    }
  }
}

/** Navegação de menu com o controle: direção com repetição, A confirma, B volta, Start. */
export interface MenuPad {
  dx: number;
  dy: number;
  confirm: boolean;
  back: boolean;
  start: boolean;
  state: PadState;
}

export class MenuNavigator {
  readonly pad = new GamepadInput();
  private held = "";
  private nextAt = 0;

  poll(now = performance.now()): MenuPad {
    const st = this.pad.poll();
    const dir = `${st.dx},${st.dy}`;
    let dx = 0, dy = 0;
    if (dir === "0,0") this.held = "";
    else if (dir !== this.held || now >= this.nextAt) {
      // primeira vez anda na hora; segurando, repete depois de uma pausa
      this.nextAt = now + (dir !== this.held ? 380 : 140);
      this.held = dir;
      dx = st.dx;
      dy = st.dy;
    }
    return { dx, dy, confirm: st.buttons.includes(0), back: st.buttons.includes(1), start: st.pressed.has("start"), state: st };
  }
}

export function isPlayStation(id: string): boolean {
  const l = id.toLowerCase();
  return l.includes("dualsense") || l.includes("dualshock") || l.includes("054c") || l.includes("playstation");
}

function simplifyName(id: string): string {
  const l = id.toLowerCase();
  if (l.includes("xbox") || l.includes("xinput") || l.includes("045e")) return "Controle de Xbox";
  if (isPlayStation(id)) return "Controle de PlayStation";
  if (l.includes("pro controller") || l.includes("057e")) return "Controle Pro";
  return "Controle";
}
