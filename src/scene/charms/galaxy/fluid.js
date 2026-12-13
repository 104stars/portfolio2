// Movimiento de las estrellas sueltas de la galaxia: un líquido incompresible dentro de la estrella
// que las arrastra, con flotación neutra (como una lámpara de lava).
//
// Todo va en el marco del charm (la carcasa está quieta en él):
// - Fluido (rejilla MAC de celdas de 0,3 mm, solo las que caen dentro de la estrella). Cada
//   fotograma: fuerzas de inercia del marco que gira (Euler por el cambio de giro, Coriolis),
//   advección semi-lagrangiana, viscosidad con paredes que no deslizan y proyección de presión
//   (Gauss-Seidel rojo-negro con sobrerrelajación). Una aceleración uniforme no mueve un líquido
//   que llena su recipiente (la presión la compensa); lo mueve el giro: al girar la estrella el
//   líquido se queda atrás y la viscosidad lo va arrastrando con la carcasa.
// - Partículas de control (las sigue el polvo de estrellas, stardust.js): van con el líquido, más
//   unas corrientes lentas que nunca paran (en reposo vagan por toda la estrella) y, solo con
//   sacudidas fuertes, su inercia (el relleno es un gel con umbral). Se repelen entre sí para
//   seguir repartidas (si no, las corrientes las acumulan contra las paredes).
import * as THREE from "three/webgpu";
import { mm } from "../geometry.js";

const LIQUID = {
  /** Lado de la celda de la rejilla (unidades): ~700 celdas de líquido. */
  cell: mm(0.4),
  /**
   * Viscosidad cinemática (unidades²/s). El líquido se pone a girar con la carcasa en ~0,4 s en
   * el centro (h² / (π² ν), con h el grosor) y antes en las puntas, más finas.
   */
  viscosity: 1.5e-4,
  /** Iteraciones de presión por paso (parten de la presión del anterior). */
  pressureIterations: 12,
  sor: 1.7,
  /** Tope de 2·ω·dt en Coriolis (explícito): estable con giros bruscos. */
  maxCoriolis: 0.5,
  /** Tope de la aceleración que se mide del charm (unidades/s²): los choques duran un paso. */
  maxAccel: 400,
};

/**
 * El relleno es un gel (como los charms "shaker" de gel): por debajo de un umbral de aceleración
 * (unidades/s², respecto a la gravedad que se siente en reposo) no deja moverse a las partículas
 * respecto a él; por encima, se desplazan hacia donde las lleva su inercia a `mobility` (s) por
 * cada unidad/s² que pase del umbral, ±`spread` según la partícula: una sacudida las revuelve en
 * vez de moverlas en bloque. Balancearse con calma no llega; sacudir sí. (Gravedad: 14,7.)
 * Como mucho `maxStep` (unidades) por paso (a 30 Hz, index.js): un choque (aceleración de un
 * solo paso) no las lanza fuera.
 */
const YIELD = { threshold: 25, mobility: 0.006, spread: 0.6, maxStep: mm(0.3) };

/**
 * Corrientes de convección lentas: un campo de velocidad sin divergencia (curl de un potencial
 * vectorial de unos pocos modos senoidales que derivan en el tiempo), casi plano.
 */
const DRIFT = { speed: mm(0.5), scale: mm(3.5), modes: 3, depth: 0.35 };

/** Separación entre partículas: radio de choque (unidades) e iteraciones. */
const SPACING = { radius: mm(0.18), iterations: 1 };

/** Tiempo (s) con el que se sigue la gravedad "de reposo" (las sacudidas son lo que se aparta). */
const REST_GRAVITY = 0.5;

/** Interpolación trilineal en una rejilla sx·sy·sz (coordenadas en celdas). */
function tri(a, sx, sy, sz, gx, gy, gz) {
  gx = gx < 0 ? 0 : gx > sx - 1.001 ? sx - 1.001 : gx;
  gy = gy < 0 ? 0 : gy > sy - 1.001 ? sy - 1.001 : gy;
  gz = gz < 0 ? 0 : gz > sz - 1.001 ? sz - 1.001 : gz;
  const i = gx | 0;
  const j = gy | 0;
  const k = gz | 0;
  const fx = gx - i;
  const fy = gy - j;
  const fz = gz - k;
  const sxy = sx * sy;
  const b = i + sx * (j + sy * k);
  const c00 = a[b] + (a[b + 1] - a[b]) * fx;
  const c10 = a[b + sx] + (a[b + sx + 1] - a[b + sx]) * fx;
  const c01 = a[b + sxy] + (a[b + sxy + 1] - a[b + sxy]) * fx;
  const c11 = a[b + sxy + sx] + (a[b + sxy + sx + 1] - a[b + sxy + sx]) * fx;
  const c0 = c00 + (c10 - c00) * fy;
  const c1 = c01 + (c11 - c01) * fy;
  return c0 + (c1 - c0) * fz;
}

/** Fluido incompresible en una rejilla MAC dentro de la estrella (marco del charm). */
class Fluid {
  constructor(field, dx, viscosity) {
    // rejilla centrada en el charm, con una capa de celdas sólidas alrededor
    const nx = Math.ceil(field.span / dx) + 2;
    const ny = nx;
    const nz = Math.ceil((2 * field.H) / dx) + 2;
    Object.assign(this, { dx, nx, ny, nz, viscosity });
    this.ox = (-nx * dx) / 2;
    this.oy = (-ny * dx) / 2;
    this.oz = (-nz * dx) / 2;
    const N = nx * ny * nz;
    const cell = (i, j, k) => i + nx * (j + ny * k);
    const fluid = new Uint8Array(N);
    for (let k = 1; k < nz - 1; k++) {
      for (let j = 1; j < ny - 1; j++) {
        for (let i = 1; i < nx - 1; i++) {
          const x = this.ox + (i + 0.5) * dx;
          const y = this.oy + (j + 0.5) * dx;
          const z = this.oz + (k + 0.5) * dx;
          if (field.sample(x, y) > Math.abs(z)) fluid[cell(i, j, k)] = 1;
        }
      }
    }
    this.fluid = fluid;

    // caras activas (entre dos celdas de líquido): índice, celda de su lado + y posición
    const faces = (axis) => {
      const idx = [];
      const right = [];
      const pos = [];
      const [ex, ey, ez] = [axis === 0, axis === 1, axis === 2].map(Number);
      const sx = nx + ex;
      const sy = ny + ey;
      for (let k = ez; k < nz; k++) {
        for (let j = ey; j < ny; j++) {
          for (let i = ex; i < nx; i++) {
            const c = cell(i, j, k);
            const b = cell(i - ex, j - ey, k - ez);
            if (i >= nx || j >= ny || k >= nz || !fluid[c] || !fluid[b]) continue;
            idx.push(i + sx * (j + sy * k));
            right.push(c);
            pos.push(
              this.ox + (i + (ex ? 0 : 0.5)) * dx,
              this.oy + (j + (ey ? 0 : 0.5)) * dx,
              this.oz + (k + (ez ? 0 : 0.5)) * dx,
            );
          }
        }
      }
      return { idx: Int32Array.from(idx), right: Int32Array.from(right), pos: Float32Array.from(pos) };
    };
    this.faces = [faces(0), faces(1), faces(2)];
    this.dims = [
      [nx + 1, ny, nz],
      [nx, ny + 1, nz],
      [nx, ny, nz + 1],
    ];
    this.sx = this.dims.map((d) => d[0]);
    this.sy = this.dims.map((d) => d[1]);
    this.sz = this.dims.map((d) => d[2]);
    this.inv = 1 / dx;
    this.vel = this.dims.map(([a, b, c]) => new Float32Array(a * b * c));
    this.old = this.dims.map(([a, b, c]) => new Float32Array(a * b * c));

    // celdas de líquido en dos colores (Gauss-Seidel rojo-negro) y sus vecinas de líquido
    const steps = [1, -1, nx, -nx, nx * ny, -nx * ny];
    const lists = [[], []];
    for (let k = 1; k < nz - 1; k++) {
      for (let j = 1; j < ny - 1; j++) {
        for (let i = 1; i < nx - 1; i++) {
          const c = cell(i, j, k);
          if (fluid[c]) lists[(i + j + k) & 1].push(c, j + ny * k, k);
        }
      }
    }
    this.colors = lists.map((l) => Int32Array.from(l));
    this.steps = steps;
    this.count = new Uint8Array(N);
    for (const l of this.colors) {
      for (let n = 0; n < l.length; n += 3) {
        const c = l[n];
        let m = 0;
        for (const s of steps) m += fluid[c + s];
        this.count[c] = m;
      }
    }
    this.cells = this.colors[0].length / 3 + this.colors[1].length / 3;
    // vecinas de cada celda de líquido para la presión: las sólidas apuntan a la celda N, que
    // vale siempre 0 (la pared no aporta presión) y no cuentan
    this.neighbors = this.colors.map((l) => {
      const out = new Int32Array((l.length / 3) * 6);
      for (let n = 0, m = 0; n < l.length; n += 3) {
        for (const st of steps) out[m++] = fluid[l[n] + st] ? l[n] + st : N;
      }
      return out;
    });
    this.invCount = new Float32Array(N);
    for (const l of this.colors) for (let n = 0; n < l.length; n += 3) this.invCount[l[n]] = 1 / this.count[l[n]];
    this.pressure = new Float32Array(N + 1);
    this.div = new Float32Array(N);
    this.curl = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
    this.center = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  }

  /** Componente `axis` de la velocidad en un punto (marco del charm). */
  component(arrays, axis, x, y, z) {
    const inv = this.inv;
    const gx = (x - this.ox) * inv - (axis === 0 ? 0 : 0.5);
    const gy = (y - this.oy) * inv - (axis === 1 ? 0 : 0.5);
    const gz = (z - this.oz) * inv - (axis === 2 ? 0 : 0.5);
    return tri(arrays[axis], this.sx[axis], this.sy[axis], this.sz[axis], gx, gy, gz);
  }

  velocityAt(x, y, z, out) {
    return out.set(this.component(this.vel, 0, x, y, z), this.component(this.vel, 1, x, y, z), this.component(this.vel, 2, x, y, z));
  }

  /** Vorticidad (rotacional) en un punto, de la que calcula `updateCurl`. */
  curlAt(x, y, z, out) {
    const { nx, ny, nz, dx } = this;
    const gx = (x - this.ox) / dx - 0.5;
    const gy = (y - this.oy) / dx - 0.5;
    const gz = (z - this.oz) / dx - 0.5;
    const [a, b, c] = this.curl;
    return out.set(tri(a, nx, ny, nz, gx, gy, gz), tri(b, nx, ny, nz, gx, gy, gz), tri(c, nx, ny, nz, gx, gy, gz));
  }

  /**
   * @param {number} h paso (s)
   * @param {THREE.Vector3} w giro de la carcasa (rad/s, marco del charm)
   * @param {THREE.Vector3} dw cambio de giro desde el paso anterior (rad/s)
   */
  step(h, w, dw) {
    const { vel, old, faces } = this;
    // quieto y sin cambio de giro: nada que hacer (el giro constante no lo mueve)
    let still = dw.lengthSq() < 1e-10;
    for (let a = 0; still && a < 3; a++) {
      const v = vel[a];
      for (let i = 0; i < v.length; i++) {
        if (Math.abs(v[i]) > 1e-6) {
          still = false;
          break;
        }
      }
    }
    if (still) return false;
    // 1. Inercia del marco: Euler (-dω × r, de una vez) y Coriolis (-2 ω × u).
    for (let a = 0; a < 3; a++) old[a].set(vel[a]);
    const k = Math.min(1, LIQUID.maxCoriolis / Math.max(2 * w.length() * h, 1e-9));
    const wx = w.x * k;
    const wy = w.y * k;
    const wz = w.z * k;
    for (let a = 0; a < 3; a++) {
      const { idx, pos } = faces[a];
      const v = vel[a];
      for (let n = 0; n < idx.length; n++) {
        const x = pos[3 * n];
        const y = pos[3 * n + 1];
        const z = pos[3 * n + 2];
        let euler;
        let coriolis;
        if (a === 0) {
          euler = dw.y * z - dw.z * y;
          coriolis = wy * this.component(old, 2, x, y, z) - wz * this.component(old, 1, x, y, z);
        } else if (a === 1) {
          euler = dw.z * x - dw.x * z;
          coriolis = wz * this.component(old, 0, x, y, z) - wx * this.component(old, 2, x, y, z);
        } else {
          euler = dw.x * y - dw.y * x;
          coriolis = wx * this.component(old, 1, x, y, z) - wy * this.component(old, 0, x, y, z);
        }
        v[idx[n]] -= euler + 2 * h * coriolis;
      }
    }
    // 2. Advección semi-lagrangiana: cada cara toma la velocidad del punto del que viene.
    for (let a = 0; a < 3; a++) old[a].set(vel[a]);
    for (let a = 0; a < 3; a++) {
      const { idx, pos } = faces[a];
      const v = vel[a];
      for (let n = 0; n < idx.length; n++) {
        const x = pos[3 * n];
        const y = pos[3 * n + 1];
        const z = pos[3 * n + 2];
        const bx = x - h * this.component(old, 0, x, y, z);
        const by = y - h * this.component(old, 1, x, y, z);
        const bz = z - h * this.component(old, 2, x, y, z);
        v[idx[n]] = this.component(old, a, bx, by, bz);
      }
    }
    // 3. Viscosidad (explícita, en subpasos estables). Las caras fuera del líquido valen 0: las
    //    paredes no deslizan.
    const subs = Math.ceil((6 * this.viscosity * h) / (this.dx * this.dx) + 1e-6);
    const alpha = (this.viscosity * h) / subs / (this.dx * this.dx);
    for (let s = 0; s < subs; s++) {
      for (let a = 0; a < 3; a++) {
        const [sx, sy] = this.dims[a];
        const sxy = sx * sy;
        const v = vel[a];
        const o = old[a];
        o.set(v);
        const { idx } = faces[a];
        for (let n = 0; n < idx.length; n++) {
          const i = idx[n];
          const lap = o[i - 1] + o[i + 1] + o[i - sx] + o[i + sx] + o[i - sxy] + o[i + sxy] - 6 * o[i];
          v[i] = o[i] + alpha * lap;
        }
      }
    }
    this.project();
    return true;
  }

  /** Quita la divergencia: resuelve la presión y resta su gradiente en las caras de líquido. */
  project() {
    const { nx, ny, vel, div, pressure: p, colors } = this;
    const [u, v, w] = vel;
    const nxy = nx * ny;
    for (const l of colors) {
      for (let n = 0; n < l.length; n += 3) {
        const c = l[n];
        const iu = c + l[n + 1]; // U(i,j,k) = c + j + ny·k
        const iv = c + nx * l[n + 2]; // V(i,j,k) = c + nx·k
        div[c] = u[iu + 1] - u[iu] + v[iv + nx] - v[iv] + w[c + nxy] - w[c];
      }
    }
    const sor = LIQUID.sor;
    const inv = this.invCount;
    for (let it = 0; it < LIQUID.pressureIterations; it++) {
      for (let color = 0; color < 2; color++) {
        const l = colors[color];
        const nb = this.neighbors[color];
        for (let n = 0, m = 0; n < l.length; n += 3, m += 6) {
          const c = l[n];
          const sum = p[nb[m]] + p[nb[m + 1]] + p[nb[m + 2]] + p[nb[m + 3]] + p[nb[m + 4]] + p[nb[m + 5]];
          p[c] += sor * ((sum - div[c]) * inv[c] - p[c]);
        }
      }
    }
    const strides = [1, nx, nxy];
    for (let a = 0; a < 3; a++) {
      const { idx, right } = this.faces[a];
      const arr = vel[a];
      const s = strides[a];
      for (let n = 0; n < idx.length; n++) arr[idx[n]] -= p[right[n]] - p[right[n] - s];
    }
  }

  /** Vorticidad en el centro de cada celda (diferencias centradas). */
  updateCurl() {
    const { nx, ny, nz, dx, vel, center, curl, colors } = this;
    const [u, v, w] = vel;
    const [cu, cv, cw] = center;
    const nxy = nx * ny;
    for (const l of colors) {
      for (let n = 0; n < l.length; n += 3) {
        const c = l[n];
        const iu = c + l[n + 1];
        const iv = c + nx * l[n + 2];
        cu[c] = 0.5 * (u[iu] + u[iu + 1]);
        cv[c] = 0.5 * (v[iv] + v[iv + nx]);
        cw[c] = 0.5 * (w[c] + w[c + nxy]);
      }
    }
    const inv = 0.5 / dx;
    const [ox, oy, oz] = curl;
    for (const l of colors) {
      for (let n = 0; n < l.length; n += 3) {
        const c = l[n];
        ox[c] = (cw[c + nx] - cw[c - nx] - (cv[c + nxy] - cv[c - nxy])) * inv;
        oy[c] = (cu[c + nxy] - cu[c - nxy] - (cw[c + 1] - cw[c - 1])) * inv;
        oz[c] = (cv[c + 1] - cv[c - 1] - (cu[c + nx] - cu[c - nx])) * inv;
      }
    }
    void nz;
  }
}

/**
 * @param {object} field campo del hueco interior, con `distance` (field.js)
 * @param {{ p: THREE.Vector3 }[]} tracers partículas de control: se mueven en su sitio
 * @returns {(dt: number, body: object, gravity: {x: number, y: number, z: number}) => void}
 *   un paso de `dt` (hasta 1/15 s), con el cuerpo de Rapier del charm y la gravedad de su mundo
 */
export function tracerFlow(field, tracers) {
  const fluid = new Fluid(field, LIQUID.cell, LIQUID.viscosity);
  const G = new THREE.Vector3();
  const gRest = new THREE.Vector3();
  const qInv = new THREE.Quaternion();
  const lin = new THREE.Vector3();
  const prevLin = new THREE.Vector3();
  const ang = new THREE.Vector3();
  const prevAng = new THREE.Vector3();
  const wl = new THREE.Vector3();
  const dw = new THREE.Vector3();
  const alpha = new THREE.Vector3();
  const accel = new THREE.Vector3();
  const gLocal = new THREE.Vector3();
  const gStatic = new THREE.Vector3();
  const com = new THREE.Vector3();
  const r = new THREE.Vector3();
  const geff = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const vf = new THREE.Vector3();
  const dv = new THREE.Vector3();
  let first = true;

  const N = tracers.length;
  const mobility = Float64Array.from(tracers, () => YIELD.mobility * (1 + (Math.random() * 2 - 1) * YIELD.spread));

  // modos del potencial de las corrientes, en un array plano: por componente del potencial (3) y
  // modo, [kx, ky, kz, fase, ω, amplitud]
  const M = DRIFT.modes;
  const modes = new Float64Array(3 * M * 6);
  const kv = new THREE.Vector3();
  for (let m = 0; m < 3 * M; m++) {
    kv.randomDirection().multiplyScalar((2 * Math.PI) / (DRIFT.scale * (0.7 + Math.random() * 0.6)));
    modes.set([kv.x, kv.y, kv.z, Math.random() * 6.28, 0.15 + Math.random() * 0.25, DRIFT.speed / kv.length() / Math.sqrt(M)], m * 6);
  }
  let clock = 0;
  /** Velocidad de las corrientes en p (curl del potencial). */
  const drift = (p, out) => {
    // gradiente de cada componente del potencial: g[3c .. 3c+2]
    const g = gradA.fill(0);
    for (let m = 0; m < 3 * M; m++) {
      const o = m * 6;
      const kx = modes[o];
      const ky = modes[o + 1];
      const kz = modes[o + 2];
      const s = modes[o + 5] * Math.cos(kx * p.x + ky * p.y + kz * p.z + modes[o + 3] + modes[o + 4] * clock);
      const c = 3 * ((m / M) | 0);
      g[c] += s * kx;
      g[c + 1] += s * ky;
      g[c + 2] += s * kz;
    }
    // curl A = (∂Az/∂y - ∂Ay/∂z, ∂Ax/∂z - ∂Az/∂x, ∂Ay/∂x - ∂Ax/∂y)
    return out.set(g[7] - g[5], g[2] - g[6], (g[3] - g[1]) * DRIFT.depth);
  };
  const gradA = new Float64Array(9);

  /** Gradiente (x, y) de una función del plano, por diferencias centradas. */
  const eps = LIQUID.cell * 0.5;
  const grad = (fn, x, y, out) => out.set((fn(x + eps, y) - fn(x - eps, y)) / (2 * eps), (fn(x, y + eps) - fn(x, y - eps)) / (2 * eps), 0);
  /**
   * Devuelve el punto al hueco, a `margin` de la pared: primero en el plano (con la distancia al
   * contorno, hasta donde el semigrosor vale `margin`) y luego en grosor.
   */
  const need = Math.max(field.inset(SPACING.radius), SPACING.radius) + mm(0.002);
  const edge = -field.min.x * 0.95;
  const contain = (p) => {
    // fuera de la rejilla la distancia no tiene gradiente (no sabría volver): primero a su borde
    if (Math.abs(p.x) > edge || Math.abs(p.y) > edge) {
      const k = edge / Math.max(Math.abs(p.x), Math.abs(p.y));
      p.x *= k;
      p.y *= k;
    }
    const d = field.distance(p.x, p.y);
    if (d < need) {
      grad(field.distance, p.x, p.y, tmp);
      const g = Math.hypot(tmp.x, tmp.y) || 1;
      p.x += (tmp.x / g) * (need - d);
      p.y += (tmp.y / g) * (need - d);
    }
    const h = Math.max(field.sample(p.x, p.y) - SPACING.radius, 0);
    if (p.z > h) p.z = h;
    else if (p.z < -h) p.z = -h;
  };

  // Separación: rejilla de celdas del doble del radio con una lista enlazada por celda (sin
  // recorrer ni limpiar la rejilla entera) y posiciones en un array plano.
  const rc = SPACING.radius;
  const cs = 2 * rc;
  const gnx = Math.ceil((fluid.nx * fluid.dx) / cs) + 1;
  const gnz = Math.ceil((fluid.nz * fluid.dx) / cs) + 1;
  const head = new Int32Array(gnx * gnx * gnz).fill(-1);
  const next = new Int32Array(N);
  const cellOf = new Int32Array(N);
  const P = new Float64Array(3 * N);
  const clampCell = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  const separate = () => {
    for (let n = 0; n < N; n++) {
      const p = tracers[n].p;
      P[3 * n] = p.x;
      P[3 * n + 1] = p.y;
      P[3 * n + 2] = p.z;
      const i = clampCell(Math.floor((p.x - fluid.ox) / cs), gnx);
      const j = clampCell(Math.floor((p.y - fluid.oy) / cs), gnx);
      const k = clampCell(Math.floor((p.z - fluid.oz) / cs), gnz);
      const c = i + gnx * (j + gnx * k);
      cellOf[n] = c;
      next[n] = head[c];
      head[c] = n;
    }
    for (let n = 0; n < N; n++) {
      const c0 = cellOf[n];
      const i0 = c0 % gnx;
      const j0 = ((c0 / gnx) | 0) % gnx;
      const k0 = (c0 / (gnx * gnx)) | 0;
      for (let k = Math.max(0, k0 - 1); k <= Math.min(gnz - 1, k0 + 1); k++) {
        for (let j = Math.max(0, j0 - 1); j <= Math.min(gnx - 1, j0 + 1); j++) {
          for (let i = Math.max(0, i0 - 1); i <= Math.min(gnx - 1, i0 + 1); i++) {
            for (let o = head[i + gnx * (j + gnx * k)]; o !== -1; o = next[o]) {
              if (o <= n) continue;
              const dx = P[3 * o] - P[3 * n];
              const dy = P[3 * o + 1] - P[3 * n + 1];
              const dz = P[3 * o + 2] - P[3 * n + 2];
              const min = 2 * rc;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 >= min * min) continue;
              if (d2 < 1e-18) {
                P[3 * o] += rc;
                continue;
              }
              const d = Math.sqrt(d2);
              const push = (min - d) / d / 2;
              P[3 * n] -= dx * push;
              P[3 * n + 1] -= dy * push;
              P[3 * n + 2] -= dz * push;
              P[3 * o] += dx * push;
              P[3 * o + 1] += dy * push;
              P[3 * o + 2] += dz * push;
            }
          }
        }
      }
    }
    for (let n = 0; n < N; n++) {
      head[cellOf[n]] = -1;
      tracers[n].p.set(P[3 * n], P[3 * n + 1], P[3 * n + 2]);
    }
  };

  return (dt, body, gravity) => {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 1 / 15);
    G.set(gravity.x, gravity.y, gravity.z);
    const rot = body.rotation();
    qInv.set(rot.x, rot.y, rot.z, rot.w).invert();
    const lv = body.linvel();
    const av = body.angvel();
    lin.set(lv.x, lv.y, lv.z);
    ang.set(av.x, av.y, av.z);
    if (first) {
      prevLin.copy(lin);
      prevAng.copy(ang);
      gRest.copy(G);
      first = false;
    }
    accel.copy(lin).sub(prevLin).divideScalar(dt).clampLength(0, LIQUID.maxAccel);
    dw.copy(ang).sub(prevAng).applyQuaternion(qInv);
    alpha.copy(dw).divideScalar(dt);
    prevLin.copy(lin);
    prevAng.copy(ang);
    wl.copy(ang).applyQuaternion(qInv);
    // la gravedad del mundo de los charms ya lleva la aceleración de la consola; la de reposo la
    // sigue despacio: lo que se aparte de golpe es una sacudida
    gRest.lerp(G, 1 - Math.exp(-dt / REST_GRAVITY));
    gLocal.copy(G).sub(accel).applyQuaternion(qInv);
    gStatic.copy(gRest).applyQuaternion(qInv);
    clock += dt;
    const c = body.localCom();
    com.set(c.x, c.y, c.z);

    if (fluid.step(dt, wl, dw)) fluid.updateCurl();

    for (let n = 0; n < N; n++) {
      const p = tracers[n].p;
      // con el líquido y las corrientes
      fluid.velocityAt(p.x, p.y, p.z, vf);
      p.addScaledVector(vf, dt).addScaledVector(drift(p, dv), dt);
      // gravedad efectiva en el punto (menos su aceleración: lineal, de Euler y centrífuga); lo
      // que pase del umbral respecto a la de reposo las mueve por su inercia
      r.copy(p).sub(com);
      geff.copy(gLocal).sub(tmp.copy(alpha).cross(r));
      tmp.copy(wl).cross(r);
      geff.sub(tmp.crossVectors(wl, tmp)).sub(gStatic);
      const load = geff.length();
      if (load > YIELD.threshold) p.addScaledVector(geff, Math.min(mobility[n] * (load - YIELD.threshold) * dt, YIELD.maxStep) / load);
    }
    for (let it = 0; it < SPACING.iterations; it++) {
      separate();
      for (const t of tracers) contain(t.p);
    }
  };
}
