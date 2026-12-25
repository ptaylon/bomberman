// Movimento em grade com "corredores": o boneco anda livre num eixo e se alinha
// sozinho ao centro da faixa no outro eixo, com ajuda para virar nas esquinas.
// Roda igual no servidor (simulação) e no navegador (previsão do próprio boneco).

export interface Mover {
  x: number;
  y: number;
  dir: number;
}

export interface MoveCtx {
  blocked(cx: number, cy: number, m: Mover): boolean;
}

export interface MoveResult {
  moved: number;
  blocked: [number, number] | null;
}

function moveAxis(ctx: MoveCtx, m: Mover, axis: 0 | 1, s: number, dist: number): MoveResult {
  const posA0 = axis === 0 ? m.x : m.y;
  let posA = posA0;
  let posB = axis === 0 ? m.y : m.x;
  const cellA = Math.floor(posA);
  const lane = Math.floor(posB);
  const off = posB - (lane + 0.5);
  const cell = (a: number, b: number): [number, number] => (axis === 0 ? [a, b] : [b, a]);
  const free = (a: number, b: number) => {
    const [cx, cy] = cell(a, b);
    return !ctx.blocked(cx, cy, m);
  };
  const freeNext = (l: number) => free(cellA + s, l);

  let target = lane;
  if (!freeNext(lane)) {
    if (off > 0.08 && freeNext(lane + 1) && free(cellA, lane + 1)) target = lane + 1;
    else if (off < -0.08 && freeNext(lane - 1) && free(cellA, lane - 1)) target = lane - 1;
  }
  const T = target + 0.5;
  let remaining = dist;
  const diff = T - posB;
  const step = Math.min(Math.abs(diff), remaining);
  posB += Math.sign(diff) * step;
  remaining -= step;
  let blocked: [number, number] | null = null;
  if (Math.abs(T - posB) < 1e-6) {
    posB = T;
    let allowed = remaining;
    if (!freeNext(target)) {
      const limit = cellA + 0.5;
      allowed = Math.max(0, Math.min(remaining, s > 0 ? limit - posA : posA - limit));
      if (allowed < remaining) blocked = cell(cellA + s, target);
    }
    posA += s * allowed;
    remaining -= allowed;
  }
  if (axis === 0) {
    m.x = posA;
    m.y = posB;
  } else {
    m.y = posA;
    m.x = posB;
  }
  return { moved: dist - remaining, blocked };
}

/** Move um corpo pela grade. dx e dy valem -1, 0 ou 1. */
export function moveOnGrid(ctx: MoveCtx, m: Mover, dx: number, dy: number, dist: number): MoveResult {
  if (dx === 0 && dy === 0) return { moved: 0, blocked: null };
  // Com duas teclas, tenta primeiro virar (eixo perpendicular ao atual), depois seguir.
  const axes: Array<[0 | 1, number]> = [];
  const horizFirst = dx !== 0 && (dy === 0 || m.dir === 0 || m.dir === 2);
  if (horizFirst) {
    axes.push([0, dx]);
    if (dy !== 0) axes.push([1, dy]);
  } else {
    if (dy !== 0) axes.push([1, dy]);
    if (dx !== 0) axes.push([0, dx]);
  }
  let total = 0;
  let lastBlocked: [number, number] | null = null;
  for (const [axis, s] of axes) {
    let left = dist;
    let any = 0;
    while (left > 1e-6) {
      const d = Math.min(left, 0.4);
      const r = moveAxis(ctx, m, axis, s, d);
      any += r.moved;
      left -= d;
      if (r.blocked) lastBlocked = r.blocked;
      if (r.moved < 1e-6) break;
    }
    if (any > 1e-6) {
      m.dir = axis === 0 ? (s < 0 ? 1 : 3) : s < 0 ? 2 : 0;
      total += any;
      break;
    }
  }
  if (total < 1e-6) {
    // vira o rosto mesmo parado, para usar gancho/luva na direção certa
    if (axes.length) {
      const [axis, s] = axes[0];
      m.dir = axis === 0 ? (s < 0 ? 1 : 3) : s < 0 ? 2 : 0;
    }
  }
  return { moved: total, blocked: lastBlocked };
}
