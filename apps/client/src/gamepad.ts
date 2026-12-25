// Suporte a controle (Xbox, PlayStation e outros no layout padrão) pela Gamepad API do navegador.
// Mapeamento:
//   analógico esquerdo ou direcional: andar
//   A (Cruz): bomba
//   X (Quadrado) ou LB: equipamento 1      B (Círculo) ou RB: equipamento 2
//   Y (Triângulo): entrar e sair do carro   Start: começar a partida na tela inicial

export type PadAction = "bomb" | "use1" | "use2" | "act" | "start";

const BUTTONS: Record<PadAction, number[]> = {
  bomb: [0],
  use1: [2, 4],
  use2: [1, 5],
  act: [3],
  start: [9],
};

const DEADZONE = 0.4;

export interface PadState {
  connected: boolean;
  name: string;
  dx: number;
  dy: number;
  pressed: Set<PadAction>; // apertados neste quadro (borda de subida)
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
    const state: PadState = { connected: pads.length > 0, name: pads[0]?.id ?? "", dx: 0, dy: 0, pressed: new Set() };
    if (state.connected !== this.wasConnected) {
      this.wasConnected = state.connected;
      if (state.connected) this.onConnect(simplifyName(state.name));
      else this.onDisconnect();
    }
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
      for (const [action, idxs] of Object.entries(BUTTONS) as Array<[PadAction, number[]]>) {
        if (idxs.some((i) => now[i] && !prev[i])) state.pressed.add(action);
      }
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

function simplifyName(id: string): string {
  const l = id.toLowerCase();
  if (l.includes("xbox") || l.includes("xinput") || l.includes("045e")) return "Controle de Xbox";
  if (l.includes("dualsense") || l.includes("dualshock") || l.includes("054c") || l.includes("playstation")) return "Controle de PlayStation";
  if (l.includes("pro controller") || l.includes("057e")) return "Controle Pro";
  return "Controle";
}
