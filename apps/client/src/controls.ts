// Tela de controles: mostra e troca as teclas e os botões do controle de cada ação.
// Tudo fica salvo no navegador na hora.
import {
  ACTION_LABEL, KEY_ACTIONS, PAD_ACTIONS, RESERVED_BUTTONS, assignButton, assignKey, buttonLabel, clearKey, defaultBindings,
  getBindings, keyLabel, setBindings, unboundKeyActions, unboundPadActions, type KeyAction, type PadAction,
} from "./bindings";

type Listening = { kind: "key"; action: KeyAction; slot: 0 | 1 } | { kind: "pad"; action: PadAction } | null;

export class ControlsScreen {
  private listening: Listening = null;
  private playstation = false;
  private keysEl = document.getElementById("keyRows")!;
  private padEl = document.getElementById("padRows")!;
  private noteEl = document.getElementById("controlsNote")!;
  private warnEl = document.getElementById("controlsWarn")!;
  private timer: number | undefined;

  constructor() {
    this.keysEl.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-a]");
      if (b) this.listen({ kind: "key", action: b.dataset.a as KeyAction, slot: Number(b.dataset.s) as 0 | 1 });
    });
    this.padEl.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-a]");
      if (b) this.listen({ kind: "pad", action: b.dataset.a as PadAction });
    });
    document.getElementById("resetControls")!.addEventListener("click", () => {
      this.stop();
      setBindings(defaultBindings());
      this.flash("Controles voltaram ao padrão.");
      this.render();
    });
    // captura antes de tudo, para a tecla escolhida não fazer mais nada
    window.addEventListener(
      "keydown",
      (e) => {
        if (this.listening?.kind !== "key") {
          if (this.listening && e.code === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            this.stop("Troca cancelada.");
          }
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const { action, slot } = this.listening;
        if (e.code === "Escape") return this.stop("Troca cancelada.");
        if (e.code === "Backspace" || e.code === "Delete") {
          setBindings(clearKey(getBindings(), action, slot));
          return this.stop("Tecla apagada.");
        }
        if (e.code === "KeyM") return this.flash("M é a tecla do som. Escolha outra.");
        setBindings(assignKey(getBindings(), action, slot, e.code));
        this.stop(`${ACTION_LABEL[action]}: ${keyLabel(e.code)}.`);
      },
      true,
    );
    this.render();
  }

  get isListening() {
    return this.listening !== null;
  }

  setPlaystation(ps: boolean) {
    if (ps === this.playstation) return;
    this.playstation = ps;
    this.render();
  }

  /** Chamado a cada quadro com os botões apertados no controle. Devolve true se usou o aperto. */
  onPadButtons(buttons: number[]): boolean {
    if (!this.listening || !buttons.length) return false;
    if (this.listening.kind !== "pad") return true; // esperando tecla: o controle não navega
    const b = buttons[0];
    if (b === 9) {
      this.stop("Troca cancelada.");
      return true;
    }
    if (RESERVED_BUTTONS.has(b)) {
      this.flash("O direcional sempre anda. Escolha outro botão.");
      return true;
    }
    const action = this.listening.action;
    setBindings(assignButton(getBindings(), action, b));
    this.stop(`${ACTION_LABEL[action]}: ${buttonLabel(b, this.playstation)}.`);
    return true;
  }

  stop(msg?: string) {
    const was = this.listening;
    this.listening = null;
    window.clearTimeout(this.timer);
    this.render();
    if (msg) this.flash(msg);
    if (was) {
      const sel = was.kind === "key" ? `#keyRows button[data-a="${was.action}"][data-s="${was.slot}"]` : `#padRows button[data-a="${was.action}"]`;
      document.querySelector<HTMLButtonElement>(sel)?.focus();
    }
  }

  private listen(l: NonNullable<Listening>) {
    this.listening = l;
    this.render();
    this.flash(
      l.kind === "key"
        ? `Aperte a nova tecla para "${ACTION_LABEL[l.action]}". Esc cancela, Backspace apaga.`
        : `Aperte o novo botão no controle para "${ACTION_LABEL[l.action]}". Start cancela.`,
      true,
    );
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.stop("Troca cancelada: nada foi apertado."), 12000);
  }

  private flash(msg: string, sticky = false) {
    this.noteEl.textContent = msg;
    this.noteEl.classList.toggle("live", sticky);
  }

  render() {
    const b = getBindings();
    const l = this.listening;
    this.keysEl.innerHTML = KEY_ACTIONS.map((a) => {
      const cell = (slot: 0 | 1) => {
        const wait = l?.kind === "key" && l.action === a && l.slot === slot;
        return `<button type="button" class="keycap${wait ? " wait" : ""}" data-a="${a}" data-s="${slot}" aria-label="${ACTION_LABEL[a]}, tecla ${slot + 1}">${wait ? "…" : keyLabel(b.keys[a][slot])}</button>`;
      };
      return `<div class="crow"><span>${ACTION_LABEL[a]}</span>${cell(0)}${cell(1)}</div>`;
    }).join("");
    this.padEl.innerHTML = PAD_ACTIONS.map((a) => {
      const wait = l?.kind === "pad" && l.action === a;
      const label = b.pad[a].map((i) => buttonLabel(i, this.playstation)).join(" ou ") || "—";
      return `<div class="crow"><span>${ACTION_LABEL[a]}</span><button type="button" class="keycap wide${wait ? " wait" : ""}" data-a="${a}" aria-label="${ACTION_LABEL[a]}, botão do controle">${wait ? "…" : label}</button></div>`;
    }).join("");
    const missing = [...unboundKeyActions(b).map((a) => `${ACTION_LABEL[a]} (teclado)`), ...unboundPadActions(b).map((a) => `${ACTION_LABEL[a]} (controle)`)];
    this.warnEl.hidden = missing.length === 0;
    this.warnEl.textContent = missing.length ? `Sem tecla ou botão: ${missing.join(", ")}.` : "";
  }
}
