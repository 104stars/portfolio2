// Forma del interior de la estrella puffy para lo que se pinta y se mueve dentro: su semigrosor en
// una textura (para el shader de la nebulosa) y, para el hueco, la distancia al contorno.
import * as THREE from "three/webgpu";
import { mm, puffyStarGeometry } from "../geometry.js";

function insidePolygon(x, y, outline) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i];
    const b = outline[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Distancia de (x, y) al contorno (polilínea cerrada). */
function distanceToOutline(x, y, outline) {
  let best = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy)));
    best = Math.min(best, Math.hypot(a.x + vx * t - x, a.y + vy * t - y));
  }
  return best;
}

/**
 * Semigrosor de una estrella puffy muestreado en una rejilla (`size` x `size`) sobre su caja.
 * Con `distance`, también la distancia con signo al contorno (positiva dentro): su gradiente
 * apunta siempre hacia dentro, también fuera de la estrella, donde el semigrosor vale 0 y no
 * dice hacia dónde volver.
 * @returns {{ texture: THREE.DataTexture, sample: (x: number, y: number) => number, min: THREE.Vector2, span: number, H: number,
 *   distance?: (x: number, y: number) => number, inset?: (margin: number) => number }}
 */
export function starHeightField(params, size = 256, { distance = false } = {}) {
  const { outline, height } = puffyStarGeometry(params);
  const H = params.thickness / 2;
  const reach = outline.reduce((m, p) => Math.max(m, Math.abs(p.x), Math.abs(p.y)), 0) * 1.04;
  const min = new THREE.Vector2(-reach, -reach);
  const span = 2 * reach;
  const values = new Float32Array(size * size);
  const signed = distance ? new Float32Array(size * size) : null;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = min.x + ((i + 0.5) / size) * span;
      const y = min.y + ((j + 0.5) / size) * span;
      const inside = insidePolygon(x, y, outline);
      const h = inside ? height(x, y) : 0;
      values[j * size + i] = h;
      if (signed) signed[j * size + i] = (inside ? 1 : -1) * distanceToOutline(x, y, outline);
      data[(j * size + i) * 4] = Math.round((h / H) * 255);
      data[(j * size + i) * 4 + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  // muestreo bilineal en la CPU (fuera de la rejilla: el borde)
  const bilinear = (a, x, y) => {
    let u = ((x - min.x) / span) * size - 0.5;
    let v = ((y - min.y) / span) * size - 0.5;
    u = u < 0 ? 0 : u > size - 1.001 ? size - 1.001 : u;
    v = v < 0 ? 0 : v > size - 1.001 ? size - 1.001 : v;
    const i = u | 0;
    const j = v | 0;
    const fu = u - i;
    const fv = v - j;
    const b = j * size + i;
    return (a[b] * (1 - fu) + a[b + 1] * fu) * (1 - fv) + (a[b + size] * (1 - fu) + a[b + size + 1] * fu) * fv;
  };
  const field = { texture: tex, sample: (x, y) => bilinear(values, x, y), min, span, H };
  if (signed) {
    // el semigrosor sigue la distancia al borde (puffyStarGeometry): h = H·√(1 - (1 - d/c)²)
    const center = distanceToOutline(0, 0, outline);
    field.distance = (x, y) => bilinear(signed, x, y);
    /** Distancia al borde a la que el semigrosor vale `margin`. */
    field.inset = (margin) => center * (1 - Math.sqrt(Math.max(0, 1 - (Math.min(margin, H) / H) ** 2)));
  }
  return field;
}

/** Puntos al azar dentro de la estrella, a `margin` de su superficie. */
export function scatterInside(field, count, margin, rnd = Math.random) {
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 200) {
    const x = field.min.x + rnd() * field.span;
    const y = field.min.y + rnd() * field.span;
    const h = field.sample(x, y) - margin;
    if (h <= 0) continue;
    out.push(new THREE.Vector3(x, y, (rnd() * 2 - 1) * h));
  }
  return out;
}

/** Hueco interior (pared de 0,3 mm) con su campo de distancias, para lo que se mueve dentro. */
export function cavityField(params) {
  const wall = mm(0.3);
  const inner = {
    outer: params.outer - wall * 1.3,
    inner: params.inner - wall,
    thickness: params.thickness - 2 * wall,
    tipRadius: Math.max(params.tipRadius - wall, mm(0.3)),
    notchRadius: params.notchRadius + wall,
  };
  return starHeightField(inner, 192, { distance: true });
}
