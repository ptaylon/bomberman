// Navegação dos menus por setas (teclado) e direcional (controle): vai para o item mais perto na direção.

const FOCUSABLE = "button:not([disabled]), input:not([disabled]), select:not([disabled]), summary";

export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    if (el.closest("[hidden]")) return false;
    // itens dentro de um <details> fechado não contam (o summary conta)
    const det = el.closest("details");
    if (det && !det.open && el.tagName !== "SUMMARY") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

/** Move o foco na direção (dx, dy). Devolve o elemento focado. */
export function moveFocus(root: HTMLElement, dx: number, dy: number): HTMLElement | null {
  const items = focusables(root);
  if (!items.length) return null;
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !root.contains(cur) || !items.includes(cur)) {
    items[0].focus();
    return items[0];
  }
  const a = cur.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === cur) continue;
    const r = el.getBoundingClientRect();
    const bx = r.left + r.width / 2, by = r.top + r.height / 2;
    const ddx = bx - ax, ddy = by - ay;
    const along = dx ? ddx * dx : ddy * dy; // quanto anda na direção pedida
    if (along <= 4) continue;
    const across = dx ? Math.abs(ddy) : Math.abs(ddx);
    // na vertical, itens na mesma linha visual (sobrepostos) valem mais
    const overlap = dx ? Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) : Math.min(a.right, r.right) - Math.max(a.left, r.left);
    const score = along + across * (overlap > 0 ? 0.5 : 2.5);
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (best) {
    best.focus();
    best.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  return best;
}

/** "Clica" no item focado com o controle. Num <select>, passa para a próxima opção. */
export function activate(el: HTMLElement | null, step = 1) {
  if (!el) return;
  if (el instanceof HTMLSelectElement) {
    const n = el.options.length;
    el.selectedIndex = (el.selectedIndex + step + n) % n;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (el instanceof HTMLInputElement) {
    el.focus();
  } else el.click();
}
