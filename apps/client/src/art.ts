// Toda a arte do protótipo é desenhada em código (Canvas 2D): personagens, blocos e itens.
// É arte provisória e própria do Estopim.
import { TILE_COUNT, TILE_PX, Tile, hash2, isEquipKind, isMountKind, type Look, type MountKind, type PickupKind } from "@estopim/shared";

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
// Visual próprio do Estopim: cabeça grande, alça de pavios no peito e um pavio aceso
// saindo do alto da cabeça (ou do chapéu). Três lados (frente, perfil, costas) e dois passos.
export const HAT_NAMES = ["Nenhum", "Boné", "Gorro", "Folhinha", "Cartola", "Fones", "Chapéu de palha", "Bandana"];
export const FACE_NAMES = ["Alegre", "Decidido", "Sonolento"];
export const BODY_COLORS = ["#f2c094", "#d9a074", "#a86c45", "#6e4630", "#ffd9b8", "#a3e3ff", "#c7f08a", "#e0c3ff"];
export const OUTFIT_COLORS = ["#e2483d", "#2f7de1", "#24a35a", "#f0a020", "#8a4fd8", "#1fb5b0", "#ff6fa8", "#34495e"];

/** 0 de frente, 1 de perfil (olhando para a direita), 2 de costas. */
export type Facing = 0 | 1 | 2;
const INK = "#1d2028";

function blob(ctx: CanvasRenderingContext2D, fill: string, line: string, draw: () => void, lw = 2) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = line;
  ctx.lineWidth = lw;
  ctx.beginPath();
  draw();
  ctx.fill();
  ctx.stroke();
}

/** Desenha o personagem em pé, centrado em (cx, cy) com altura h. step: 0 parado, 1 ou 2 passos. */
export function drawCharacter(ctx: CanvasRenderingContext2D, look: Look, cx: number, cy: number, h: number, facing: Facing = 0, step = 0) {
  const u = h / 56;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(u, u);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const skin = look.body, skinLine = shade(look.body, -0.5);
  const cloth = look.outfit, clothLine = shade(look.outfit, -0.5);
  const swing = step === 0 ? 0 : step === 1 ? 1 : -1;
  const side = facing === 1;

  // pernas e sapatos
  const shoe = shade(look.outfit, -0.55);
  if (side) {
    blob(ctx, shoe, INK, () => ctx.roundRect(-7 + swing * 4, 20, 13, 7, 3.5), 1.6);
    blob(ctx, shade(shoe, 0.15), INK, () => ctx.roundRect(-5 - swing * 4, 20, 13, 7, 3.5), 1.6);
  } else {
    blob(ctx, shoe, INK, () => ctx.roundRect(-12, 20 - Math.max(0, swing) * 2, 10, 7, 3.5), 1.6);
    blob(ctx, shoe, INK, () => ctx.roundRect(2, 20 - Math.max(0, -swing) * 2, 10, 7, 3.5), 1.6);
  }

  // braço de trás (perfil)
  if (side) blob(ctx, shade(skin, -0.12), skinLine, () => ctx.ellipse(-2 - swing * 3, 12, 3.6, 6, 0.3 * swing, 0, Math.PI * 2), 1.6);

  // tronco com roupa
  blob(ctx, cloth, clothLine, () => ctx.roundRect(side ? -9 : -11, 3, side ? 18 : 22, 19, 8));
  // cinto
  ctx.fillStyle = shade(cloth, -0.4);
  ctx.fillRect(side ? -9 : -11, 15, side ? 18 : 22, 3.2);
  // alça de pavios atravessada no peito (marca do Estopim)
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(side ? -9 : -11, 3, side ? 18 : 22, 19, 8);
  ctx.clip();
  ctx.strokeStyle = "#7a4a22";
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  if (facing === 0) { ctx.moveTo(-11, 4); ctx.lineTo(11, 17); }
  else if (facing === 2) { ctx.moveTo(11, 4); ctx.lineTo(-11, 17); }
  else { ctx.moveTo(-2, 3); ctx.lineTo(4, 18); }
  ctx.stroke();
  ctx.fillStyle = "#f0b23a";
  const beads = facing === 0 ? [[-6, 7], [0, 10.5], [6, 14]] : facing === 2 ? [[6, 7], [0, 10.5], [-6, 14]] : [[-0.5, 7], [1.5, 12.5]];
  for (const [bx, by] of beads) ctx.fillRect(bx - 1.6, by - 1.6, 3.2, 3.2);
  ctx.restore();
  if (facing !== 2) {
    // fivela redonda (uma bombinha)
    ctx.fillStyle = "#2c3140";
    ctx.beginPath(); ctx.arc(side ? 4 : 0, 16.6, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffd45a";
    ctx.beginPath(); ctx.arc(side ? 5 : 1, 14.6, 0.9, 0, Math.PI * 2); ctx.fill();
  }

  // braços da frente
  if (side) blob(ctx, skin, skinLine, () => ctx.ellipse(3 + swing * 3, 12, 3.8, 6.2, -0.3 * swing, 0, Math.PI * 2), 1.6);
  else {
    blob(ctx, skin, skinLine, () => ctx.ellipse(-13, 11 + swing * 1.5, 3.6, 6, 0.25, 0, Math.PI * 2), 1.6);
    blob(ctx, skin, skinLine, () => ctx.ellipse(13, 11 - swing * 1.5, 3.6, 6, -0.25, 0, Math.PI * 2), 1.6);
  }

  // cabeça
  const hy = -10;
  blob(ctx, skin, skinLine, () => ctx.ellipse(side ? 1 : 0, hy, 15, 14, 0, 0, Math.PI * 2));
  if (side) blob(ctx, skin, skinLine, () => ctx.ellipse(14.5, hy + 2, 3, 3.4, 0, 0, Math.PI * 2), 1.6); // nariz
  // brilho na cabeça
  ctx.fillStyle = "rgba(255,255,255,.22)";
  ctx.beginPath(); ctx.ellipse(side ? -3 : -5, hy - 7, 5, 3, -0.4, 0, Math.PI * 2); ctx.fill();

  if (facing !== 2) drawFace(ctx, look.face, side, hy);
  else {
    // nuca: um tufinho de cabelo
    ctx.fillStyle = shade(skin, -0.35);
    ctx.beginPath(); ctx.ellipse(0, hy + 7, 8, 3.5, 0, 0, Math.PI); ctx.fill();
  }

  const top = drawHat(ctx, look, facing, hy);
  drawFuse(ctx, side ? 2 : 0, top, facing);
  ctx.restore();
}

function drawFace(ctx: CanvasRenderingContext2D, face: number, side: boolean, hy: number) {
  // bochechas
  ctx.fillStyle = "rgba(255,110,110,.38)";
  ctx.beginPath();
  if (side) ctx.ellipse(8, hy + 5, 3.4, 2.2, 0, 0, Math.PI * 2);
  else { ctx.ellipse(-9, hy + 5, 3.4, 2.2, 0, 0, Math.PI * 2); ctx.ellipse(9, hy + 5, 3.4, 2.2, 0, 0, Math.PI * 2); }
  ctx.fill();
  const eyes = side ? [7.5] : [-5.5, 5.5];
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 2;
  if (face === 2) {
    // sonolento: olhos fechados em arco e boquinha redonda
    ctx.beginPath();
    for (const ex of eyes) { ctx.moveTo(ex - 3, hy - 1); ctx.quadraticCurveTo(ex, hy + 1.5, ex + 3, hy - 1); }
    ctx.stroke();
    ctx.beginPath(); ctx.ellipse(side ? 10 : 0, hy + 7, 1.8, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    return;
  }
  for (const ex of eyes) {
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.ellipse(ex, hy - 1, 3.4, face === 1 ? 3.2 : 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.ellipse(ex + (side ? 1 : 0.4), hy - 0.4, 2.1, face === 1 ? 2.4 : 2.9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(ex + (side ? 1.8 : 1.2), hy - 2, 0.9, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  if (face === 1) {
    for (const ex of eyes) { ctx.moveTo(ex - 3.5, hy - 6.5 + (ex < 0 ? -1 : 1) * 0); ctx.lineTo(ex + 3, hy - 5 - (ex < 0 ? -1.4 : 1.4)); }
    if (side) { ctx.moveTo(7, hy + 7); ctx.lineTo(12, hy + 7); }
    else { ctx.moveTo(-3.5, hy + 7); ctx.lineTo(3.5, hy + 7); }
  } else if (side) {
    ctx.arc(9, hy + 5, 3.4, 0.2 * Math.PI, 0.75 * Math.PI);
  } else {
    ctx.arc(0, hy + 4, 4.6, 0.15 * Math.PI, 0.85 * Math.PI);
  }
  ctx.stroke();
}

/** Desenha o chapéu e devolve a altura do topo (onde nasce o pavio). */
function drawHat(ctx: CanvasRenderingContext2D, look: Look, facing: Facing, hy: number): number {
  const c = shade(look.outfit, -0.12), line = shade(look.outfit, -0.55);
  const side = facing === 1;
  const ox = side ? 1 : 0;
  switch (look.hat) {
    case 1: { // boné
      blob(ctx, c, line, () => ctx.ellipse(ox, hy - 7, 14.5, 10, 0, Math.PI, 0));
      if (facing === 0) blob(ctx, shade(c, -0.25), line, () => ctx.ellipse(0, hy - 6.5, 15, 4, 0, 0, Math.PI), 1.6);
      else if (side) blob(ctx, shade(c, -0.25), line, () => ctx.roundRect(6, hy - 9, 15, 4.5, 2.2), 1.6);
      else { ctx.fillStyle = shade(c, -0.35); ctx.fillRect(-4, hy - 9, 8, 3); }
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(ox, hy - 17, 1.8, 0, Math.PI * 2); ctx.fill();
      return hy - 17;
    }
    case 2: { // gorro de tricô com pompom
      blob(ctx, c, line, () => ctx.ellipse(ox, hy - 6, 15, 12, 0, Math.PI, 0));
      blob(ctx, shade(c, 0.3), line, () => ctx.roundRect(ox - 15.5, hy - 9, 31, 6, 3), 1.6);
      ctx.fillStyle = shade(c, 0.5);
      for (let i = -11; i <= 11; i += 5.5) ctx.fillRect(ox + i - 0.8, hy - 8, 1.8, 4);
      blob(ctx, shade(c, 0.45), line, () => ctx.arc(ox, hy - 19, 4, 0, Math.PI * 2), 1.6);
      return hy - 22;
    }
    case 3: { // folhinha
      ctx.strokeStyle = "#3d8b2f";
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(ox, hy - 13); ctx.quadraticCurveTo(ox + 1, hy - 18, ox, hy - 21); ctx.stroke();
      blob(ctx, "#5cc243", "#2f7a22", () => ctx.ellipse(ox - 6, hy - 21, 6.5, 3.2, -0.5, 0, Math.PI * 2), 1.4);
      blob(ctx, "#6fd654", "#2f7a22", () => ctx.ellipse(ox + 6, hy - 23, 6.5, 3.2, 0.5, 0, Math.PI * 2), 1.4);
      return hy - 13;
    }
    case 4: { // cartola
      blob(ctx, "#26222e", "#0c0b10", () => ctx.ellipse(ox, hy - 9, side ? 13 : 16, 3.4, 0, 0, Math.PI * 2), 1.6);
      blob(ctx, "#26222e", "#0c0b10", () => ctx.roundRect(ox - 9.5, hy - 28, 19, 19, 3), 1.6);
      ctx.fillStyle = look.outfit;
      ctx.fillRect(ox - 9.5, hy - 14.5, 19, 3.6);
      return hy - 28;
    }
    case 5: { // fones
      ctx.strokeStyle = "#2b2f38";
      ctx.lineWidth = 3.2;
      if (side) {
        ctx.beginPath(); ctx.arc(0, hy - 1, 15.5, Math.PI * 1.15, Math.PI * 1.75); ctx.stroke();
        blob(ctx, c, line, () => ctx.ellipse(-1, hy + 1, 5, 6, 0, 0, Math.PI * 2), 1.6);
      } else {
        ctx.beginPath(); ctx.arc(0, hy, 16.5, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
        blob(ctx, c, line, () => ctx.roundRect(-20, hy - 5, 7, 12, 3), 1.6);
        blob(ctx, c, line, () => ctx.roundRect(13, hy - 5, 7, 12, 3), 1.6);
      }
      return hy - 14;
    }
    case 6: { // chapéu de palha
      blob(ctx, "#e8c25a", "#9a7420", () => ctx.ellipse(ox, hy - 7, side ? 19 : 22, 5, 0, 0, Math.PI * 2), 1.6);
      blob(ctx, "#efcd6a", "#9a7420", () => ctx.ellipse(ox, hy - 10, 10, 8, 0, Math.PI, 0), 1.6);
      ctx.fillStyle = look.outfit;
      ctx.fillRect(ox - 10, hy - 11, 20, 3);
      ctx.strokeStyle = "rgba(154,116,32,.6)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = -16; i <= 16; i += 4) { ctx.moveTo(ox + i, hy - 9); ctx.lineTo(ox + i * 1.15, hy - 4.5); }
      ctx.stroke();
      return hy - 18;
    }
    case 7: { // bandana com nó
      blob(ctx, c, line, () => ctx.ellipse(ox, hy - 5, 15.2, 10, 0, Math.PI, 0));
      ctx.fillStyle = "#fff";
      for (const [dx, dy] of [[-7, -9], [0, -12], [7, -9], [-3, -6], [4, -6]]) {
        ctx.beginPath(); ctx.arc(ox + dx, hy + dy, 1.1, 0, Math.PI * 2); ctx.fill();
      }
      if (facing !== 0) {
        const kx = side ? -14 : 0;
        blob(ctx, c, line, () => { ctx.moveTo(kx, hy - 5); ctx.lineTo(kx - 6, hy + 2); ctx.lineTo(kx - 1, hy + 1); ctx.closePath(); }, 1.4);
        blob(ctx, c, line, () => { ctx.moveTo(kx, hy - 5); ctx.lineTo(kx + 2, hy + 4); ctx.lineTo(kx + 5, hy); ctx.closePath(); }, 1.4);
      }
      return hy - 15;
    }
    default:
      return hy - 13;
  }
}

function drawFuse(ctx: CanvasRenderingContext2D, x: number, top: number, facing: Facing) {
  const dir = facing === 2 ? -1 : 1;
  ctx.strokeStyle = "#5a3a1c";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(x, top + 1);
  ctx.bezierCurveTo(x + 1 * dir, top - 4, x + 6 * dir, top - 4, x + 5 * dir, top - 9);
  ctx.stroke();
  const sx = x + 5 * dir, sy = top - 10;
  const g = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, 6);
  g.addColorStop(0, "rgba(255,250,200,1)");
  g.addColorStop(0.4, "rgba(255,190,60,.9)");
  g.addColorStop(1, "rgba(255,120,30,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#ffe27a";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i - 1.5) * 0.7;
    ctx.moveTo(sx + Math.cos(a) * 3, sy + Math.sin(a) * 3);
    ctx.lineTo(sx + Math.cos(a) * 6.5, sy + Math.sin(a) * 6.5);
  }
  ctx.stroke();
}

/** Tamanho da textura do personagem e onde fica o "chão" dele (ponto de apoio). */
export const CHAR_W = 96, CHAR_H = 128, CHAR_FOOT_Y = 84;

export function characterCanvas(look: Look, facing: Facing = 0, step = 0): HTMLCanvasElement {
  const [c, ctx] = canvas(CHAR_W, CHAR_H);
  drawCharacter(ctx, look, CHAR_W / 2, CHAR_FOOT_Y, 84, facing, step);
  return c;
}

export function lookKey(look: Look, facing: Facing = 0, step = 0): string {
  return `char-${look.body}-${look.outfit}-${look.hat}-${look.face}-${facing}-${step}`;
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
  const equip = isEquipKind(kind);
  const boost = kind === "shield" || kind === "pepper" || kind === "drone";
  if (isMountKind(kind)) {
    // bicho para montar: selo verde com o bicho dentro
    ctx.fillStyle = "#1f4d2c";
    ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#9df0a8";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    ctx.translate(cx - 1, cy + 1);
    ctx.scale(0.42, 0.42);
    drawMount(ctx, kind, 0);
    ctx.restore();
    return c;
  }
  ctx.fillStyle = equip ? "#3b2a63" : boost ? "#5c2a20" : "#203a5c";
  ctx.beginPath(); ctx.arc(cx, cy, 15, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = equip ? "#d8b4ff" : boost ? "#ffb48f" : "#8fd3ff";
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
    case "brick":
      ctx.fillStyle = "#c8553d";
      rr(ctx, cx - 10, cy - 6, 20, 12, 2); ctx.fill();
      ctx.strokeStyle = "#f2c3a8";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy); ctx.lineTo(cx + 10, cy);
      ctx.moveTo(cx - 3, cy - 6); ctx.lineTo(cx - 3, cy); ctx.moveTo(cx + 4, cy); ctx.lineTo(cx + 4, cy + 6);
      ctx.stroke();
      break;
    case "net":
      ctx.save();
      ctx.translate(cx - S / 2, cy - S / 2);
      ctx.drawImage(netCanvas(), 3, 3, S - 6, S - 6);
      ctx.restore();
      break;
    case "shield":
      ctx.fillStyle = "#7a4b25";
      ctx.beginPath(); ctx.arc(cx, cy + 1, 10, Math.PI * 1.05, Math.PI * 1.95, true); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff6e6";
      ctx.beginPath(); ctx.ellipse(cx, cy - 1, 9, 3.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#4b2c12";
      for (const dx of [-4, 0, 4]) { ctx.beginPath(); ctx.arc(cx + dx, cy + 5, 1, 0, Math.PI * 2); ctx.fill(); }
      break;
    case "pepper":
      ctx.fillStyle = "#e8312f";
      ctx.beginPath(); ctx.moveTo(cx - 6, cy - 5); ctx.quadraticCurveTo(cx + 12, cy - 6, cx + 4, cy + 11); ctx.quadraticCurveTo(cx + 2, cy + 1, cx - 7, cy - 1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ff8a7a";
      ctx.beginPath(); ctx.ellipse(cx - 1, cy - 3, 3.5, 1.3, 0.1, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#3fae49";
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(cx - 6, cy - 3); ctx.quadraticCurveTo(cx - 9, cy - 8, cx - 5, cy - 10); ctx.stroke();
      break;
    case "drone":
      ctx.drawImage(droneCanvas(), cx - 14, cy - 12, 28, 25);
      break;
  }
  return c;
}

// ---------- montarias e drone ----------
// Bichos próprios do Estopim, desenhados de perfil olhando para a direita.
export const MOUNT_W = 64, MOUNT_H = 52;

export function mountCanvas(kind: MountKind, frame = 0): HTMLCanvasElement {
  const [c, ctx] = canvas(MOUNT_W, MOUNT_H);
  ctx.translate(MOUNT_W / 2, MOUNT_H / 2 + 4);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  drawMount(ctx, kind, frame);
  return c;
}

function legs(ctx: CanvasRenderingContext2D, xs: number[], y: number, len: number, color: string, frame: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  xs.forEach((x, i) => {
    const k = frame === 0 ? 0 : (i % 2 === 0 ? 1 : -1) * (frame === 1 ? 2.5 : -2.5);
    ctx.moveTo(x, y);
    ctx.lineTo(x + k, y + len);
  });
  ctx.stroke();
}

export function drawMount(ctx: CanvasRenderingContext2D, kind: MountKind, frame = 0) {
  if (kind === "tatu") {
    // Tatu Rolão: casco de cinta larga, focinho comprido e orelhas em pé
    legs(ctx, [-12, -4, 6, 13], 6, 7, "#6d5a49", frame);
    blob(ctx, "#b79b7c", "#4e3d2e", () => { ctx.moveTo(-22, 6); ctx.quadraticCurveTo(-26, 0, -18, -2); ctx.lineTo(-22, 4); }, 1.4); // rabo
    blob(ctx, "#a68b6d", "#4e3d2e", () => ctx.ellipse(0, 0, 19, 12, 0, Math.PI, 0), 2);
    ctx.fillStyle = "#a68b6d";
    ctx.fillRect(-19, -0.5, 38, 7);
    ctx.strokeStyle = "#4e3d2e";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-19, 0); ctx.lineTo(-19, 6.5); ctx.lineTo(19, 6.5); ctx.lineTo(19, 0); ctx.stroke();
    ctx.strokeStyle = "#7d654d";
    ctx.lineWidth = 2.4;
    for (const x of [-11, -4, 3, 10]) { ctx.beginPath(); ctx.moveTo(x, -11 + Math.abs(x) * 0.15); ctx.lineTo(x + 0.5, 6); ctx.stroke(); }
    ctx.fillStyle = "#d8c2a0";
    for (const x of [-15, -7.5, 0, 7, 14]) { ctx.beginPath(); ctx.arc(x, 3.5, 1.1, 0, Math.PI * 2); ctx.fill(); }
    // cabeça
    blob(ctx, "#c4a684", "#4e3d2e", () => { ctx.moveTo(15, -4); ctx.quadraticCurveTo(24, -8, 30, 1); ctx.quadraticCurveTo(24, 6, 15, 5); ctx.closePath(); }, 1.8);
    blob(ctx, "#c4a684", "#4e3d2e", () => ctx.ellipse(17, -8, 2.6, 5, -0.3, 0, Math.PI * 2), 1.4);
    ctx.fillStyle = "#1d2028";
    ctx.beginPath(); ctx.arc(22, -1.5, 1.5, 0, Math.PI * 2); ctx.arc(30, 1, 1.2, 0, Math.PI * 2); ctx.fill();
  } else if (kind === "capivara") {
    // Dona Capi: corpo de tijolo fofo, focinho quadrado e uma florzinha amarela na cabeça
    legs(ctx, [-13, -5, 7, 14], 7, 7, "#6a4228", frame);
    blob(ctx, "#a7703f", "#5a3519", () => ctx.roundRect(-21, -9, 36, 18, 9), 2);
    ctx.fillStyle = "#b98451";
    ctx.beginPath(); ctx.roundRect(-17, -7, 26, 5, 3); ctx.fill();
    blob(ctx, "#a7703f", "#5a3519", () => ctx.roundRect(9, -15, 19, 16, 6), 2);
    blob(ctx, "#8d5a30", "#5a3519", () => ctx.roundRect(21, -10, 9, 11, 4), 1.6);
    blob(ctx, "#8d5a30", "#5a3519", () => ctx.ellipse(12, -16, 3, 2.4, 0, 0, Math.PI * 2), 1.4);
    ctx.fillStyle = "#1d2028";
    ctx.beginPath(); ctx.arc(19, -9, 1.6, 0, Math.PI * 2); ctx.arc(28, -7, 1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#1d2028"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(17, -11.5); ctx.lineTo(21, -11); ctx.stroke();
    // flor
    ctx.fillStyle = "#ffd23f";
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; ctx.beginPath(); ctx.arc(16 + Math.cos(a) * 2.6, -18 + Math.sin(a) * 2.6, 1.9, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#e0782a";
    ctx.beginPath(); ctx.arc(16, -18, 1.5, 0, Math.PI * 2); ctx.fill();
  } else {
    // Tucano Bicudo: corpo preto, peito creme, bico enorme laranja com ponta escura e olho azul
    legs(ctx, [-3, 5], 10, 6, "#e9902a", frame);
    blob(ctx, "#22252e", "#0b0c10", () => { ctx.moveTo(-14, 2); ctx.lineTo(-27, 12); ctx.lineTo(-24, 3); ctx.closePath(); }, 1.6); // cauda
    blob(ctx, "#2a2e38", "#0b0c10", () => ctx.ellipse(-1, 2, 16, 11, -0.1, 0, Math.PI * 2), 2);
    blob(ctx, "#3a404d", "#0b0c10", () => ctx.ellipse(-4, 1, 9, 6.5, -0.2, 0, Math.PI * 2), 1.4); // asa
    blob(ctx, "#fff1c9", "#0b0c10", () => ctx.ellipse(10, 0, 6, 8, 0.2, 0, Math.PI * 2), 1.4);
    blob(ctx, "#2a2e38", "#0b0c10", () => ctx.ellipse(11, -10, 7, 7, 0, 0, Math.PI * 2), 1.8);
    blob(ctx, "#ffa52e", "#7a3d00", () => { ctx.moveTo(15, -14); ctx.quadraticCurveTo(30, -16, 33, -8); ctx.quadraticCurveTo(26, -4, 15, -6); ctx.closePath(); }, 1.6);
    ctx.fillStyle = "#ffd84a";
    ctx.beginPath(); ctx.moveTo(15, -13); ctx.quadraticCurveTo(24, -15, 27, -12.5); ctx.lineTo(16, -10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#1d2028";
    ctx.beginPath(); ctx.moveTo(30, -12); ctx.quadraticCurveTo(34, -10, 33, -8); ctx.lineTo(29.5, -7.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#4fb3ff";
    ctx.beginPath(); ctx.arc(12, -11, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#1d2028";
    ctx.beginPath(); ctx.arc(12.5, -11, 1.3, 0, Math.PI * 2); ctx.fill();
  }
}

/** O Tatu enrolado como bola, para quando ele rola. */
export function tatuBallCanvas(): HTMLCanvasElement {
  const [c, ctx] = canvas(40, 40);
  ctx.translate(20, 20);
  blob(ctx, "#a68b6d", "#4e3d2e", () => ctx.arc(0, 0, 15, 0, Math.PI * 2), 2);
  ctx.strokeStyle = "#7d654d";
  ctx.lineWidth = 2.4;
  for (const a of [-0.9, -0.3, 0.3, 0.9]) {
    ctx.beginPath(); ctx.ellipse(0, 0, Math.abs(Math.sin(a)) * 15 + 1, 15, 0, -Math.PI / 2, Math.PI / 2, a < 0); ctx.stroke();
  }
  ctx.fillStyle = "#c4a684";
  ctx.beginPath(); ctx.arc(9, 8, 3.5, 0, Math.PI * 2); ctx.fill();
  return c;
}

/** Drone Colibri: um beija-flor mecânico com hélices. */
export function droneCanvas(): HTMLCanvasElement {
  const [c, ctx] = canvas(34, 30);
  ctx.translate(17, 16);
  ctx.lineJoin = "round";
  ctx.fillStyle = "rgba(200,240,255,.55)";
  ctx.beginPath(); ctx.ellipse(-5, -8, 8, 3, -0.3, 0, Math.PI * 2); ctx.ellipse(5, -8, 8, 3, 0.3, 0, Math.PI * 2); ctx.fill();
  blob(ctx, "#20b5a8", "#0d5a54", () => ctx.ellipse(0, 0, 8, 6, 0, 0, Math.PI * 2), 1.6);
  blob(ctx, "#d1d8e2", "#4a5260", () => ctx.ellipse(-8, 3, 4, 2.4, 0.4, 0, Math.PI * 2), 1.2);
  ctx.fillStyle = "#ffe14d";
  ctx.beginPath(); ctx.arc(-1, 2, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1d2028";
  ctx.beginPath(); ctx.arc(4, -1.5, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#4a5260";
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(7, 1); ctx.lineTo(15, 3); ctx.stroke();
  ctx.fillStyle = "#ff4d5e";
  ctx.beginPath(); ctx.arc(0, -6, 1.4, 0, Math.PI * 2); ctx.fill();
  return c;
}

export function netCanvas(): HTMLCanvasElement {
  const [c, ctx] = canvas(S, S);
  ctx.strokeStyle = "#e8dcc0";
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.38, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.38, 0, Math.PI * 2); ctx.clip();
  ctx.beginPath();
  for (let i = -S; i < S * 2; i += 6) { ctx.moveTo(i, 0); ctx.lineTo(i + S, S); ctx.moveTo(i + S, 0); ctx.lineTo(i, S); }
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "#ff6a3d";
  for (const [x, y] of [[S * 0.5, S * 0.12], [S * 0.12, S * 0.5], [S * 0.88, S * 0.5], [S * 0.5, S * 0.88]]) {
    ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  return c;
}

export function previewCanvas(look: Look, w: number, h: number, target?: HTMLCanvasElement): HTMLCanvasElement {
  const c = target ?? canvas(w, h)[0];
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = "rgba(0,0,0,.18)";
  ctx.beginPath(); ctx.ellipse(c.width / 2, c.height * 0.9, c.width * 0.22, c.height * 0.045, 0, 0, Math.PI * 2); ctx.fill();
  drawCharacter(ctx, look, c.width / 2, c.height * 0.62, c.height * 0.62);
  return c;
}
