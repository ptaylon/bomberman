// Seleção de personagem: personagens prontos (todos próprios do Estopim) e ajuste fino de cores, chapéu e rosto.
import { DEFAULT_LOOK, sanitizeLook, type Look } from "@estopim/shared";
import { BODY_COLORS, FACE_NAMES, HAT_NAMES, OUTFIT_COLORS, previewCanvas } from "./art";

const STORE = "estopim.look.v1";

export interface Preset {
  nick: string;
  about: string;
  look: Omit<Look, "name">;
}

export const PRESETS: Preset[] = [
  { nick: "Fagulha", about: "boné e sorriso", look: { body: "#f2c094", outfit: "#f0a020", hat: 1, face: 0 } },
  { nick: "Tição", about: "gorro e cara séria", look: { body: "#a86c45", outfit: "#e2483d", hat: 2, face: 1 } },
  { nick: "Broto", about: "folhinha na cabeça", look: { body: "#c7f08a", outfit: "#24a35a", hat: 3, face: 0 } },
  { nick: "Doutor Pavio", about: "cartola e sono", look: { body: "#ffd9b8", outfit: "#34495e", hat: 4, face: 2 } },
  { nick: "Onda", about: "fones de ouvido", look: { body: "#a3e3ff", outfit: "#1fb5b0", hat: 5, face: 0 } },
  { nick: "Lavanda", about: "cabeça livre", look: { body: "#e0c3ff", outfit: "#8a4fd8", hat: 0, face: 1 } },
  { nick: "Chiclete", about: "chapéu de palha e preguiça", look: { body: "#d9a074", outfit: "#ff6fa8", hat: 6, face: 2 } },
  { nick: "Carvão", about: "bandana azul", look: { body: "#6e4630", outfit: "#2f7de1", hat: 7, face: 0 } },
];

let look: Look = (() => {
  try {
    return sanitizeLook(JSON.parse(localStorage.getItem(STORE) || "null") ?? DEFAULT_LOOK);
  } catch {
    return { ...DEFAULT_LOOK };
  }
})();

const listeners = new Set<(l: Look) => void>();

export function getLook(): Look {
  return sanitizeLook(look);
}

function setLook(next: Look) {
  look = sanitizeLook(next);
  try {
    localStorage.setItem(STORE, JSON.stringify(look));
  } catch {
    /* sem armazenamento */
  }
  for (const l of listeners) l(look);
}

export function onLookChange(fn: (l: Look) => void) {
  listeners.add(fn);
}

const sameVisual = (a: Omit<Look, "name">, b: Omit<Look, "name">) =>
  a.body === b.body && a.outfit === b.outfit && a.hat === b.hat && a.face === b.face;

/** Liga a tela de personagem (elementos do index.html). */
export function setupCharacterScreen() {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const preview = $<HTMLCanvasElement>("charPreview");
  const presetsEl = $("presets");

  presetsEl.innerHTML = PRESETS.map(
    (p, i) =>
      `<button type="button" class="preset" data-i="${i}"><canvas width="96" height="112" aria-hidden="true"></canvas><b>${p.nick}</b><small>${p.about}</small></button>`,
  ).join("");
  presetsEl.querySelectorAll<HTMLButtonElement>(".preset").forEach((b) => {
    const p = PRESETS[Number(b.dataset.i)];
    previewCanvas({ ...p.look, name: p.nick }, 96, 112, b.querySelector("canvas")!);
  });
  presetsEl.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>(".preset");
    if (!b) return;
    setLook({ ...look, ...PRESETS[Number(b.dataset.i)].look });
  });

  function swatches(el: HTMLElement, colors: string[], key: "body" | "outfit", label: string) {
    el.innerHTML = colors
      .map((c, i) => `<button type="button" style="background:${c}" aria-label="${label} ${i + 1}" data-c="${c}"></button>`)
      .join("");
    el.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (b) setLook({ ...look, [key]: b.dataset.c! });
    });
  }
  function chips(el: HTMLElement, names: string[], key: "hat" | "face") {
    el.innerHTML = names.map((n, i) => `<button type="button" data-i="${i}">${n}</button>`).join("");
    el.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (b) setLook({ ...look, [key]: Number(b.dataset.i) });
    });
  }
  swatches($("body"), BODY_COLORS, "body", "Cor do corpo");
  swatches($("outfit"), OUTFIT_COLORS, "outfit", "Cor da roupa");
  chips($("hat"), HAT_NAMES, "hat");
  chips($("face"), FACE_NAMES, "face");

  const nameInput = $<HTMLInputElement>("name");
  nameInput.value = look.name === DEFAULT_LOOK.name ? "" : look.name;
  nameInput.addEventListener("input", () => setLook({ ...look, name: nameInput.value || DEFAULT_LOOK.name }));

  const sync = () => {
    previewCanvas(look, preview.width, preview.height, preview);
    presetsEl.querySelectorAll<HTMLButtonElement>(".preset").forEach((b) =>
      b.setAttribute("aria-pressed", String(sameVisual(PRESETS[Number(b.dataset.i)].look, look))),
    );
    $("body").querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.c === look.body)));
    $("outfit").querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.c === look.outfit)));
    $("hat").querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.i) === look.hat)));
    $("face").querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.i) === look.face)));
  };
  onLookChange(sync);
  document.fonts?.ready.then(sync);
  sync();
}
