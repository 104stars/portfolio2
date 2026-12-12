// Polvo de estrellas del relleno líquido: el aspecto de la galaxia (miles de estrellas en nubes,
// casi sin hueco vacío visto de lejos) movido por la física del líquido (liquid.js).
//
// La física mueve unas pocas partículas de control (TRACERS); cada estrella va ligada a sus 3 más
// cercanas (pesos por distancia + un desfase fijo) y se recoloca cada fotograma por interpolación:
// el campo entero se deforma como el líquido sin simular miles de partículas. Cada fotograma se
// vuelve a ligar una tanda de estrellas a sus vecinas actuales (si el líquido separa a sus tres
// partículas de control, la estrella no queda a medio camino para siempre).
//
// Dibujo: un Sprite instanciado (posición de un buffer de almacenamiento por instanceIndex),
// suma de luz (aditivo) y al bloom. Tamaño propio con un mínimo de píxeles conservando la energía:
// de lejos las estrellas diminutas se funden en un resplandor continuo, como una galaxia.
import * as THREE from "three/webgpu";
import {
  cameraProjectionMatrix,
  exp,
  float,
  instanceIndex,
  instancedArray,
  max,
  modelViewMatrix,
  mrt,
  screenSize,
  sin,
  time,
  uv,
  vec4,
} from "three/tsl";
import { mm } from "../scene/charms/geometry.js";

export const STARDUST = {
  /** Partículas de control que mueve la física. */
  tracers: 1000,
  /** Estrellas (puntos de luz). */
  stars: 9000,
  /** Polvo nebular: manchas grandes y tenues que hacen el resplandor de fondo. */
  dust: 900,
  /** Fracción de estrellas de acento (otro color). */
  accents: 0.03,
  /** Estrellas que se vuelven a ligar por fotograma. */
  rebind: 300,
  /** Desfase máximo de una estrella respecto a la mezcla de sus vecinas (unidades). */
  maxOffset: mm(0.35),
  /** Radio del sprite (unidades): potencia, muchas pequeñas y pocas grandes. */
  size: [mm(0.02), mm(0.1)],
  dustSize: [mm(0.25), mm(0.6)],
  /** Tamaño mínimo en píxeles (se conserva la energía: más grande, más tenue). */
  minPixels: 1.5,
  /** Brillo general de estrellas y polvo. */
  intensity: 0.9,
  dustIntensity: 0.03,
  palette: ["#ff4fa8", "#ff7cc4", "#ff2f8f", "#ffb0dc", "#ffffff"],
  accentPalette: ["#8fdcff", "#ffd88a", "#b9a4ff"],
  dustPalette: ["#2a4bff", "#6a3cff", "#ff3d9a", "#3b6bff", "#a04dff"],
  /** Orden de dibujo (1,5: bajo una carcasa transparente, que va en 2). */
  renderOrder: 1.5,
  /** Fracción de la luz que va al bloom. */
  glow: 0.55,
};

// --- ruido de valor 3D (fBm) para repartir las estrellas en nubes -----------------------------
function hash3(i, j, k) {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x, y, z) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const fx = x - i;
  const fy = y - j;
  const fz = z - k;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(i, j, k), hash3(i + 1, j, k), u), l(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), u), v),
    l(l(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), u), l(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), u), v),
    w,
  );
}
function fbm(x, y, z) {
  let a = 0.5;
  let s = 0;
  for (let o = 0; o < 4; o++) {
    s += a * valueNoise(x, y, z);
    x *= 2.03;
    y *= 2.03;
    z *= 2.03;
    a *= 0.5;
  }
  return s / 0.9375;
}

/**
 * Puntos dentro de la estrella repartidos según una densidad de nubes (galaxia): cúmulos y bandas
 * oscuras, con un fondo mínimo para que no quede vacío.
 */
function scatterClouds(field, count, margin, { scale = mm(3.2), floor = 0.03, contrast = 5, from = 0.42 } = {}) {
  const out = [];
  const seed = Math.random() * 100;
  let guard = 0;
  while (out.length < count && guard++ < count * 400) {
    const x = field.min.x + Math.random() * field.span;
    const y = field.min.y + Math.random() * field.span;
    const h = field.sample(x, y) - margin;
    if (h <= 0) continue;
    const z = (Math.random() * 2 - 1) * h;
    const n = fbm(x / scale + seed, y / scale, z / scale + seed * 0.5);
    const density = floor + (1 - floor) * Math.min(1, Math.max(0, (n - from) * contrast));
    if (Math.random() > density) continue;
    out.push(new THREE.Vector3(x, y, z));
  }
  return out;
}

const pick = (list) => new THREE.Color(list[Math.floor(Math.random() * list.length)]);
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * @param {object} field campo del hueco interior (con `distance`, resins.js)
 * @param {{ p: THREE.Vector3 }[]} tracers partículas de control (las mueve liquid.js)
 * @param {Partial<typeof STARDUST>} [options] cambios sobre STARDUST para esta variante
 * @returns {{ object: THREE.Object3D, update: () => void, stats: object }}
 */
export function createStardust(field, tracers, options = {}) {
  const STARDUST_ = { ...STARDUST, ...options };
  const margin = mm(0.06);
  const starPts = scatterClouds(field, STARDUST_.stars, margin);
  const dustPts = scatterClouds(field, STARDUST_.dust, mm(0.15), { floor: 0.1, contrast: 4, from: 0.4 });
  const points = [...starPts, ...dustPts];
  const N = points.length;
  const nStars = starPts.length;

  // datos por sprite: posición (la escribe update), color·brillo y [radio, fase, ritmo, polvo]
  const pos = instancedArray(N, "vec4");
  const look = new Float32Array(N * 4);
  const shape = new Float32Array(N * 4);
  const c = new THREE.Color();
  for (let n = 0; n < N; n++) {
    const dust = n >= nStars;
    const u = Math.random();
    let size;
    let bright;
    if (dust) {
      c.copy(pick(STARDUST_.dustPalette));
      size = lerp(STARDUST_.dustSize[0], STARDUST_.dustSize[1], u);
      bright = STARDUST_.dustIntensity;
    } else {
      const accent = Math.random() < STARDUST_.accents;
      c.copy(pick(accent ? STARDUST_.accentPalette : STARDUST_.palette));
      size = lerp(STARDUST_.size[0], STARDUST_.size[1], u ** 3);
      bright = STARDUST_.intensity * (0.5 + 2.5 * u ** 4) * (accent ? 1.4 : 1);
    }
    look.set([c.r * bright, c.g * bright, c.b * bright, 0], n * 4);
    // fase y ritmo del centelleo (las grandes centellean más)
    shape.set([size, Math.random() * 6.283, dust ? 0 : 1 + Math.random() * 3.5, dust ? 1 : 0], n * 4);
  }
  const lookNode = instancedArray(look, "vec4");
  const shapeNode = instancedArray(shape, "vec4");

  const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const center = pos.element(instanceIndex).xyz;
  const S = shapeNode.element(instanceIndex);
  const L = lookNode.element(instanceIndex);
  material.positionNode = center;
  // radio en pantalla: el propio o un mínimo de píxeles
  const depth = modelViewMatrix.mul(vec4(center, 1)).z.negate();
  const pixel = depth.mul(2).div(cameraProjectionMatrix[1][1].mul(screenSize.y));
  const radius = max(S.x, pixel.mul(STARDUST_.minPixels));
  material.scaleNode = radius.mul(2);
  // energía constante: si el sprite crece por el mínimo de píxeles, se apaga en proporción
  const energy = S.x.div(radius).pow(2);
  const d = uv().sub(0.5).mul(2);
  const r2 = d.dot(d);
  const star = exp(r2.mul(-9)).add(exp(r2.mul(-2.5)).mul(0.18));
  const soft = exp(r2.mul(-3)).mul(r2.oneMinus().max(0));
  const profile = S.w.greaterThan(0.5).select(soft, star);
  const twinkle = sin(time.mul(S.z).add(S.y)).mul(0.35).add(0.65);
  const light = L.xyz.mul(profile).mul(energy).mul(S.w.greaterThan(0.5).select(float(1), twinkle));
  material.colorNode = vec4(light, 1);
  material.mrtNode = mrt({ emissive: vec4(light.mul(STARDUST_.glow), 1) });

  const sprite = new THREE.Sprite(material);
  sprite.count = N;
  sprite.frustumCulled = false;
  sprite.renderOrder = STARDUST_.renderOrder;

  // --- ligadura a las partículas de control ----------------------------------------------------
  const T = tracers.length;
  const cell = mm(0.8);
  const gn = Math.ceil(field.span / cell) + 2;
  const gz = Math.ceil((2 * field.H) / cell) + 2;
  const head = new Int32Array(gn * gn * gz).fill(-1);
  const next = new Int32Array(T);
  const cellOf = new Int32Array(T);
  const gx0 = field.min.x - cell;
  const gz0 = -field.H - cell;
  const clampI = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  const keyOf = (x, y, z) =>
    clampI(Math.floor((x - gx0) / cell), gn) + gn * (clampI(Math.floor((y - gx0) / cell), gn) + gn * clampI(Math.floor((z - gz0) / cell), gz));
  const buildGrid = () => {
    for (let t = 0; t < T; t++) {
      const p = tracers[t].p;
      const k = keyOf(p.x, p.y, p.z);
      cellOf[t] = k;
      next[t] = head[k];
      head[k] = t;
    }
  };
  const clearGrid = () => {
    for (let t = 0; t < T; t++) head[cellOf[t]] = -1;
  };

  const idx = new Int32Array(N * 3);
  const wgt = new Float32Array(N * 3);
  const off = new Float32Array(N * 3);
  const best = [0, 0, 0];
  const bestD = [0, 0, 0];
  /** Liga la estrella n (en x, y, z) a sus 3 partículas de control más cercanas. */
  const bind = (n, x, y, z) => {
    bestD[0] = bestD[1] = bestD[2] = Infinity;
    const scan = (t) => {
      const p = tracers[t].p;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2;
      if (d >= bestD[2]) return;
      let s = 2;
      while (s > 0 && d < bestD[s - 1]) {
        bestD[s] = bestD[s - 1];
        best[s] = best[s - 1];
        s--;
      }
      bestD[s] = d;
      best[s] = t;
    };
    const i0 = clampI(Math.floor((x - gx0) / cell), gn);
    const j0 = clampI(Math.floor((y - gx0) / cell), gn);
    const k0 = clampI(Math.floor((z - gz0) / cell), gz);
    for (let k = Math.max(0, k0 - 1); k <= Math.min(gz - 1, k0 + 1); k++)
      for (let j = Math.max(0, j0 - 1); j <= Math.min(gn - 1, j0 + 1); j++)
        for (let i = Math.max(0, i0 - 1); i <= Math.min(gn - 1, i0 + 1); i++)
          for (let t = head[i + gn * (j + gn * k)]; t !== -1; t = next[t]) scan(t);
    if (bestD[2] === Infinity) for (let t = 0; t < T; t++) scan(t);
    let sum = 0;
    for (let a = 0; a < 3; a++) {
      const w = 1 / (Math.sqrt(bestD[a]) + mm(0.05));
      wgt[n * 3 + a] = w;
      idx[n * 3 + a] = best[a];
      sum += w;
    }
    let bx = 0;
    let by = 0;
    let bz = 0;
    for (let a = 0; a < 3; a++) {
      wgt[n * 3 + a] /= sum;
      const p = tracers[idx[n * 3 + a]].p;
      bx += p.x * wgt[n * 3 + a];
      by += p.y * wgt[n * 3 + a];
      bz += p.z * wgt[n * 3 + a];
    }
    let ox = x - bx;
    let oy = y - by;
    let oz = z - bz;
    const len = Math.hypot(ox, oy, oz);
    if (len > STARDUST_.maxOffset) {
      const k = STARDUST_.maxOffset / len;
      ox *= k;
      oy *= k;
      oz *= k;
    }
    off[n * 3] = ox;
    off[n * 3 + 1] = oy;
    off[n * 3 + 2] = oz;
  };

  buildGrid();
  for (let n = 0; n < N; n++) bind(n, points[n].x, points[n].y, points[n].z);
  clearGrid();

  const out = pos.value.array;
  let cursor = 0;
  const stats = { ms: 0, sprites: N };
  const update = () => {
    const t0 = performance.now();
    for (let n = 0; n < N; n++) {
      let x = off[n * 3];
      let y = off[n * 3 + 1];
      let z = off[n * 3 + 2];
      for (let a = 0; a < 3; a++) {
        const p = tracers[idx[n * 3 + a]].p;
        const w = wgt[n * 3 + a];
        x += p.x * w;
        y += p.y * w;
        z += p.z * w;
      }
      // dentro del hueco: el grosor con una consulta; fuera del contorno, se encoge el desfase
      const h = field.sample(x, y) - margin;
      if (h <= 0) {
        off[n * 3] *= 0.8;
        off[n * 3 + 1] *= 0.8;
        off[n * 3 + 2] *= 0.8;
        z = 0;
      } else if (z > h) z = h;
      else if (z < -h) z = -h;
      out[n * 4] = x;
      out[n * 4 + 1] = y;
      out[n * 4 + 2] = z;
    }
    // vuelve a ligar una tanda en su posición actual (sin salto)
    buildGrid();
    for (let r = 0; r < STARDUST_.rebind; r++) {
      const n = cursor;
      cursor = (cursor + 1) % N;
      bind(n, out[n * 4], out[n * 4 + 1], out[n * 4 + 2]);
    }
    clearGrid();
    pos.value.needsUpdate = true;
    stats.ms += (performance.now() - t0 - stats.ms) * 0.05;
  };
  update();
  return { object: sprite, update, stats, positions: out, count: nStars };
}
