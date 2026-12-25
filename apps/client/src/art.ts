// Toda a arte do protótipo é desenhada em código (Canvas 2D): personagens, blocos e itens.
// É arte provisória e própria do Estopim.
import { TILE_COUNT, TILE_PX, Tile, hash2, type Look, type PickupKind } from "@estopim/shared";

export const VARIANTS = 4;
const S = TILE_PX;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  r = f(r); g = f(g); b = f(b);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// ---------- blocos ----------
export function tileIndex(t: number, x: number, y: number): number {
  return t * VARIANTS + Math.floor(hash2(x, y) * VARIANTS);
}

export function drawTileset(): HTMLCanvasElement {
  const [c, ctx] = canvas(S * TILE_COUNT * VARIANTS, S);
  for (let t = 0; t < TILE_COUNT; t++)
    for (let v = 0; v < VARIANTS; v++) {
      ctx.save();
      ctx.translate((t * VARIANTS + v) * S, 0);
      drawTile(ctx, t, v);
      ctx.restore();
    }
  return c;
}

function grass(ctx: CanvasRenderingContext2D, v: number) {
  ctx.fillStyle = v % 2 ? "#79c95a" : "#73c355";
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = "#5fae45";
  for (let i = 0; i < 6; i++) {
    const x = hash2(v * 13 + i, 3) * S, y = hash2(v * 7 + i, 9) * S;
    ctx.fillRect(x, y, 2, 4);
  }
  if (v === 3) {
    ctx.fillStyle = "#fff3a8";
    ctx.beginPath();
    ctx.arc(S * 0.7, S * 0.3, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTile(ctx: CanvasRenderingContext2D, t: number, v: number) {
  switch (t) {
    case Tile.Grass:
      grass(ctx, v);
      break;
    case Tile.Rock:
      grass(ctx, v);
      if (v < 2) {
        // árvore redonda
        ctx.fillStyle = "rgba(0,0,0,.18)";
        ctx.beginPath();
        ctx.ellipse(S / 2, S * 0.82, S * 0.36, S * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#7a4e2c";
        ctx.fillRect(S * 0.44, S * 0.6, S * 0.12, S * 0.26);
        ctx.fillStyle = v ? "#2f8f3f" : "#358a3a";
        ctx.beginPath();
        ctx.arc(S / 2, S * 0.42, S * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#4cb252";
        ctx.beginPath();
        ctx.arc(S * 0.4, S * 0.32, S * 0.15, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(0,0,0,.2)";
        ctx.beginPath();
        ctx.ellipse(S / 2, S * 0.8, S * 0.4, S * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#8b8f99";
        rr(ctx, S * 0.1, S * 0.18, S * 0.8, S * 0.64, S * 0.22);
        ctx.fill();
        ctx.fillStyle = "#a9adb6";
        rr(ctx, S * 0.18, S * 0.22, S * 0.46, S * 0.24, S * 0.12);
        ctx.fill();
        ctx.strokeStyle = "#6c707a";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(S * 0.55, S * 0.5);
        ctx.lineTo(S * 0.7, S * 0.66);
        ctx.stroke();
      }
      break;
    case Tile.Crate: {
      ctx.fillStyle = "#b9793f";
      rr(ctx, 2, 2, S - 4, S - 4, 4);
      ctx.fill();
      ctx.strokeStyle = "#7d4b22";
      ctx.lineWidth = 2;
      rr(ctx, 3, 3, S - 6, S - 6, 3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(4, S / 3);
      ctx.lineTo(S - 4, S / 3);
      ctx.moveTo(4, (2 * S) / 3);
      ctx.lineTo(S - 4, (2 * S) / 3);
      ctx.stroke();
      ctx.strokeStyle = "#d9a066";
      ctx.beginPath();
      ctx.moveTo(6, 6);
      ctx.lineTo(S - 6, S - 6);
      ctx.stroke();
      break;
    }
    case Tile.Water: {
      ctx.fillStyle = "#3a9fd8";
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = "#7cc8f0";
      ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        const y = 10 + i * 14 + v * 2;
        const x = 6 + ((v * 9 + i * 11) % 14);
        ctx.beginPath();
        ctx.arc(x + 6, y, 6, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
      break;
    }
    case Tile.Road:
      ctx.fillStyle = "#6c707c";
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = "#757986";
      for (let i = 0; i < 5; i++) ctx.fillRect(hash2(i, v) * S, hash2(v, i) * S, 3, 2);
      break;
    case Tile.Floor:
      ctx.fillStyle = "#d8c39a";
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = "#c2aa7c";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, S / 2, S / 2);
      ctx.strokeRect(S / 2 + 0.5, S / 2 + 0.5, S / 2 - 1, S / 2 - 1);
      break;
    case Tile.RuinWall:
      ctx.fillStyle = "#8e8478";
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = "#a89d90";
      for (let r = 0; r < 3; r++) {
        const off = r % 2 ? S / 4 : 0;
        for (let k = -1; k < 2; k++) rr(ctx, off + k * (S / 2) + 1, r * (S / 3) + 1, S / 2 - 2, S / 3 - 2, 2), ctx.fill();
      }
      ctx.fillStyle = "rgba(0,0,0,.18)";
      ctx.fillRect(0, S - 4, S, 4);
      break;
    case Tile.Bridge:
      ctx.fillStyle = "#3a9fd8";
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = "#a8763f";
      for (let i = 0; i < 4; i++) ctx.fillRect(1, i * 9 + 1, S - 2, 7);
      ctx.fillStyle = "#7d5428";
      ctx.fillRect(0, 0, 3, S);
      ctx.fillRect(S - 3, 0, 3, S);
      break;
    case Tile.Sand:
      ctx.fillStyle = "#ead69c";
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = "#d8c283";
      for (let i = 0; i < 6; i++) ctx.fillRect(hash2(i * 3, v) * S, hash2(v, i * 5) * S, 2, 2);
      break;
  }
}

// ---------- personagem ----------
export const HAT_NAMES = ["Nenhum", "Boné", "Gorro", "Folhinha", "Cartola", "Fones"];
export const FACE_NAMES = ["Alegre", "Decidido", "Sonolento"];
export const BODY_COLORS = ["#f2c094", "#d9a074", "#a86c45", "#6e4630", "#ffd9b8", "#a3e3ff", "#c7f08a", "#e0c3ff"];
export const OUTFIT_COLORS = ["#e2483d", "#2f7de1", "#24a35a", "#f0a020", "#8a4fd8", "#1fb5b0", "#ff6fa8", "#34495e"];

/** Desenha o personagem em pé, de frente, centrado em (cx, cy) com altura h. */
export function drawCharacter(ctx: CanvasRenderingContext2D, look: Look, cx: number, cy: number, h: number) {
  const u = h / 56;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(u, u);
  ctx.lineJoin = "round";
  // pés
  ctx.fillStyle = shade(look.outfit, -0.45);
  rr(ctx, -13, 20, 11, 7, 3.5); ctx.fill();
  rr(ctx, 2, 20, 11, 7, 3.5); ctx.fill();
  // corpo (gota arredondada)
  ctx.fillStyle = look.body;
  ctx.strokeStyle = shade(look.body, -0.45);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 2, 17, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // roupa (macacão na metade de baixo)
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 2, 16, 19, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = look.outfit;
  ctx.fillRect(-20, 8, 40, 20);
  ctx.fillStyle = shade(look.outfit, 0.35);
  ctx.fillRect(-20, 8, 40, 2.5);
  ctx.fillStyle = shade(look.outfit, -0.3);
  ctx.beginPath(); ctx.arc(-6, 14, 1.6, 0, Math.PI * 2); ctx.arc(6, 14, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // bochechas
  ctx.fillStyle = "rgba(255,120,120,.35)";
  ctx.beginPath(); ctx.ellipse(-10, 2, 3.2, 2, 0, 0, Math.PI * 2); ctx.ellipse(10, 2, 3.2, 2, 0, 0, Math.PI * 2); ctx.fill();
  // rosto
  ctx.fillStyle = "#22252b";
  ctx.strokeStyle = "#22252b";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  if (look.face === 0) {
    ctx.beginPath(); ctx.ellipse(-6, -4, 2.3, 3.2, 0, 0, Math.PI * 2); ctx.ellipse(6, -4, 2.3, 3.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 1, 5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  } else if (look.face === 1) {
    ctx.beginPath(); ctx.ellipse(-6, -3, 2.2, 2.6, 0, 0, Math.PI * 2); ctx.ellipse(6, -3, 2.2, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-10, -9); ctx.lineTo(-3, -7); ctx.moveTo(10, -9); ctx.lineTo(3, -7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-4, 4); ctx.lineTo(4, 4); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.moveTo(-9, -3); ctx.quadraticCurveTo(-6, -1, -3, -3); ctx.moveTo(3, -3); ctx.quadraticCurveTo(6, -1, 9, -3); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 4, 2, 2.4, 0, 0, Math.PI * 2); ctx.fill();
  }
  // chapéu ou acessório
  const hatC = shade(look.outfit, -0.15);
  switch (look.hat) {
    case 1: // boné
      ctx.fillStyle = hatC;
      ctx.beginPath(); ctx.arc(0, -12, 13, Math.PI, 0); ctx.fill();
      ctx.fillStyle = shade(hatC, -0.3);
      rr(ctx, -2, -14, 20, 4, 2); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(0, -24, 2, 0, Math.PI * 2); ctx.fill();
      break;
    case 2: // gorro
      ctx.fillStyle = hatC;
      ctx.beginPath(); ctx.ellipse(0, -13, 15, 11, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = shade(hatC, 0.3);
      rr(ctx, -16, -15, 32, 6, 3); ctx.fill();
      ctx.fillStyle = shade(hatC, 0.5);
      for (let i = -12; i <= 12; i += 6) ctx.fillRect(i, -14, 2, 4);
      break;
    case 3: // folhinha
      ctx.strokeStyle = "#3d8b2f";
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(0, -17); ctx.quadraticCurveTo(1, -24, 0, -28); ctx.stroke();
      ctx.fillStyle = "#5cc243";
      ctx.beginPath(); ctx.ellipse(-6, -28, 7, 3.5, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(6, -30, 7, 3.5, 0.5, 0, Math.PI * 2); ctx.fill();
      break;
    case 4: // cartola
      ctx.fillStyle = "#26222e";
      rr(ctx, -16, -17, 32, 5, 2.5); ctx.fill();
      rr(ctx, -10, -36, 20, 21, 3); ctx.fill();
      ctx.fillStyle = look.outfit;
      ctx.fillRect(-10, -21, 20, 4);
      break;
    case 5: // fones
      ctx.strokeStyle = "#2b2f38";
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.arc(0, -4, 18, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      ctx.fillStyle = hatC;
      rr(ctx, -21, -9, 7, 12, 3); ctx.fill();
      rr(ctx, 14, -9, 7, 12, 3); ctx.fill();
      break;
  }
  ctx.restore();
}

export function characterCanvas(look: Look): HTMLCanvasElement {
  const [c, ctx] = canvas(96, 112);
  drawCharacter(ctx, look, 48, 64, 92);
  return c;
}

export function lookKey(look: Look): string {
  return `char-${look.body}-${look.outfit}-${look.hat}-${look.face}`;
}

// ---------- objetos ----------
export function bombCanvas(remote: boolean): HTMLCanvasElement {
  const [c, ctx] = canvas(S, S);
  ctx.fillStyle = "rgba(0,0,0,.25)";
  ctx.beginPath(); ctx.ellipse(S / 2, S * 0.84, S * 0.3, S * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createRadialGradient(S * 0.4, S * 0.42, 2, S / 2, S * 0.55, S * 0.36);
  g.addColorStop(0, remote ? "#4c6a9a" : "#4a5468");
  g.addColorStop(1, remote ? "#16264a" : "#1b2130");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(S / 2, S * 0.56, S * 0.32, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = remote ? "#5ad1ff" : "#ff9a3c";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(S / 2, S * 0.58, S * 0.31, S * 0.09, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#8a8f9c";
  ctx.fillRect(S * 0.44, S * 0.16, S * 0.12, S * 0.1);
  ctx.strokeStyle = "#c9a26b";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(S / 2, S * 0.17); ctx.quadraticCurveTo(S * 0.62, S * 0.04, S * 0.72, S * 0.1); ctx.stroke();
  ctx.fillStyle = remote ? "#9ef0ff" : "#ffe25a";
  ctx.beginPath(); ctx.arc(S * 0.74, S * 0.1, 3, 0, Math.PI * 2); ctx.fill();
  return c;
}

export function flameCanvas(): HTMLCanvasElement {
  const [c, ctx] = canvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S * 0.62);
  g.addColorStop(0, "#fffbe0");
  g.addColorStop(0.35, "#ffd23f");
  g.addColorStop(0.7, "#ff7a1a");
  g.addColorStop(1, "rgba(230,60,20,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return c;
}

export function chestCanvas(rare: boolean): HTMLCanvasElement {
  const [c, ctx] = canvas(S, S);
  if (rare) {
    const g = ctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
    g.addColorStop(0, "rgba(220,170,255,.7)");
    g.addColorStop(1, "rgba(220,170,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  const body = rare ? "#7b3fc4" : "#a0602c";
  ctx.fillStyle = "rgba(0,0,0,.22)";
  ctx.beginPath(); ctx.ellipse(S / 2, S * 0.86, S * 0.38, S * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = body;
  rr(ctx, 5, 14, S - 10, S - 20, 3); ctx.fill();
  ctx.fillStyle = shade(body, 0.2);
  rr(ctx, 5, 7, S - 10, 10, 5); ctx.fill();
  ctx.fillStyle = "#f4c542";
  ctx.fillRect(5, 15, S - 10, 3);
  ctx.fillRect(S / 2 - 2, 7, 4, S - 13);
  ctx.fillStyle = "#3a2a10";
  ctx.fillRect(S / 2 - 1.5, 19, 3, 4);
  return c;
}

export function carCanvas(): HTMLCanvasElement {
  // desenhado virado para a direita
  const [c, ctx] = canvas(S * 1.4, S * 1.4);
  const W = S * 1.4;
  ctx.translate(W / 2, W / 2);
  ctx.fillStyle = "rgba(0,0,0,.25)";
  rr(ctx, -21, -12, 44, 28, 8); ctx.fill();
  ctx.fillStyle = "#23262d";
  for (const [x, y] of [[-14, -15], [8, -15], [-14, 10], [8, 10]]) rr(ctx, x, y, 10, 5, 2), ctx.fill();
  ctx.fillStyle = "#f2b630";
  rr(ctx, -22, -13, 44, 26, 9); ctx.fill();
  ctx.fillStyle = "#d4921a";
  rr(ctx, -22, 7, 44, 6, 3); ctx.fill();
  ctx.fillStyle = "#bfe8ff";
  rr(ctx, 2, -10, 10, 20, 4); ctx.fill();
  ctx.fillStyle = "#9fd3f0";
  rr(ctx, -16, -9, 8, 18, 3); ctx.fill();
  ctx.fillStyle = "#fff6c8";
  ctx.fillRect(19, -10, 3, 5);
  ctx.fillRect(19, 5, 3, 5);
  ctx.fillStyle = "#2a2d35";
  ctx.beginPath(); ctx.arc(-3, 0, 3, 0, Math.PI * 2); ctx.fill();
  return c;
}

/** Ícone de item (power-up, equipamento ou moeda) num selo redondo. */
export function pickupCanvas(kind: PickupKind, size = S): HTMLCanvasElement {
  const [c, ctx] = canvas(size, size);
  const k = size / S;
  ctx.scale(k, k);
  const cx = S / 2, cy = S / 2;
  if (kind === "coin") {
    ctx.fillStyle = "rgba(0,0,0,.2)";
    ctx.beginPath(); ctx.ellipse(cx, S * 0.84, 9, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e5a91a";
    ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffd84a";
    ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e5a91a";
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("E", cx, cy + 1);
    return c;
  }
  const equip = kind === "glove" || kind === "hook" || kind === "detonator";
  ctx.fillStyle = equip ? "#3b2a63" : "#203a5c";
  ctx.beginPath(); ctx.arc(cx, cy, 15, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = equip ? "#d8b4ff" : "#8fd3ff";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (kind) {
    case "range":
      ctx.strokeStyle = "#ffb43a";
      ctx.beginPath();
      ctx.moveTo(cx - 9, cy); ctx.lineTo(cx + 9, cy); ctx.moveTo(cx, cy - 9); ctx.lineTo(cx, cy + 9);
      ctx.stroke();
      ctx.fillStyle = "#ffe07a";
      ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, Math.PI * 2); ctx.fill();
      break;
    case "bombs":
      ctx.fillStyle = "#e8edf5";
      ctx.beginPath(); ctx.arc(cx - 2, cy + 2, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#ffb43a";
      ctx.beginPath(); ctx.moveTo(cx + 7, cy - 9); ctx.lineTo(cx + 7, cy - 3); ctx.moveTo(cx + 4, cy - 6); ctx.lineTo(cx + 10, cy - 6); ctx.stroke();
      break;
    case "speed":
      ctx.fillStyle = "#7dff9a";
      ctx.beginPath();
      ctx.moveTo(cx + 2, cy - 10); ctx.lineTo(cx - 6, cy + 2); ctx.lineTo(cx, cy + 2); ctx.lineTo(cx - 2, cy + 10); ctx.lineTo(cx + 6, cy - 2); ctx.lineTo(cx, cy - 2);
      ctx.closePath(); ctx.fill();
      break;
    case "kick":
      ctx.fillStyle = "#ff8a65";
      rr(ctx, cx - 8, cy - 8, 7, 12, 2); ctx.fill();
      rr(ctx, cx - 8, cy + 1, 16, 6, 3); ctx.fill();
      ctx.fillStyle = "#e8edf5";
      ctx.beginPath(); ctx.arc(cx + 8, cy - 4, 3, 0, Math.PI * 2); ctx.fill();
      break;
    case "glove":
      ctx.fillStyle = "#ffe3c2";
      rr(ctx, cx - 7, cy - 4, 13, 12, 4); ctx.fill();
      for (let i = 0; i < 3; i++) rr(ctx, cx - 7 + i * 4.5, cy - 10, 4, 8, 2), ctx.fill();
      rr(ctx, cx + 4, cy - 3, 6, 4, 2); ctx.fill();
      break;
    case "hook":
      ctx.strokeStyle = "#e0e6ef";
      ctx.beginPath(); ctx.moveTo(cx, cy - 10); ctx.lineTo(cx, cy + 2); ctx.arc(cx - 5, cy + 2, 5, 0, Math.PI * 0.9); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy + 2); ctx.arc(cx + 5, cy + 2, 5, Math.PI, Math.PI * 0.1, true); ctx.stroke();
      break;
    case "detonator":
      ctx.fillStyle = "#c9ced8";
      rr(ctx, cx - 8, cy - 2, 16, 10, 2); ctx.fill();
      ctx.fillStyle = "#ff3b4a";
      ctx.beginPath(); ctx.arc(cx, cy - 3, 5, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - 5, cy - 3, 10, 2);
      break;
  }
  return c;
}

export function previewCanvas(look: Look, w: number, h: number, target?: HTMLCanvasElement): HTMLCanvasElement {
  const c = target ?? canvas(w, h)[0];
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = "rgba(0,0,0,.18)";
  ctx.beginPath(); ctx.ellipse(c.width / 2, c.height * 0.86, c.width * 0.22, c.height * 0.05, 0, 0, Math.PI * 2); ctx.fill();
  drawCharacter(ctx, look, c.width / 2, c.height * 0.56, c.height * 0.7);
  return c;
}
