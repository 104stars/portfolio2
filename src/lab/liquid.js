// Relleno líquido de la estrella (variante "liquid" del laboratorio): un fluido incompresible en
// una rejilla y, dentro, purpurina y una burbuja de aire que se mueven con él.
//
// Todo se simula en el marco del charm (la carcasa está quieta en él):
// - Fluido (rejilla MAC de celdas de 0,3 mm, solo las que caen dentro de la estrella). Cada
//   fotograma: fuerzas de inercia del marco que gira (Euler por el cambio de giro, Coriolis),
//   advección semi-lagrangiana, viscosidad con paredes que no deslizan y proyección de presión
//   (Gauss-Seidel rojo-negro con sobrerrelajación). Una aceleración uniforme (gravedad, sacudir
//   el charm) no mueve un líquido que llena su recipiente: la presión la compensa entera, como en
//   la realidad. Lo que lo mueve es el giro: al girar la estrella el líquido se queda atrás, da
//   vueltas y la viscosidad lo va arrastrando con la carcasa.
// - Purpurina: escamas más densas que el líquido (PET en aceite), tan pequeñas que van siempre a
//   su velocidad límite: la del líquido más una caída proporcional a la gravedad efectiva que
//   sienten (gravedad menos la aceleración de su punto del charm: lineal, de Euler y centrífuga).
//   Al sacudir salen hacia el lado contrario y en reposo se posan. Chocan entre sí (se apilan),
//   giran con la vorticidad del líquido, se mecen al caer y se tumban contra las paredes.
// - Burbuja: lo mismo con flotación en vez de peso (sube).
import * as THREE from "three/webgpu";
import { mm } from "../scene/charms/geometry.js";
import { GRAVITY } from "../scene/charms/physics.js";

export const LIQUID = {
  /** Lado de la celda de la rejilla (unidades). */
  cell: mm(0.3),
  /**
   * Viscosidad cinemática (unidades²/s). El líquido se pone a girar con la carcasa en ~0,4 s en
   * el centro (h² / (π² ν), con h el grosor) y antes en las puntas, más finas.
   */
  viscosity: 1.5e-4,
  /** Iteraciones de presión por fotograma (parten de la presión del anterior). */
  pressureIterations: 16,
  sor: 1.7,
  /** Tope de 2·ω·dt en Coriolis (explícito): estable con giros bruscos. */
  maxCoriolis: 0.5,
  /** Tope de la aceleración que se mide del charm (unidades/s²): los choques duran un paso. */
  maxAccel: 400,
};

export const GLITTER = {
  /**
   * Caída por unidad de gravedad efectiva (s). 0: densidad igual a la del líquido (flotación
   * neutra, como en una lámpara de lava): ni se posan ni suben, las lleva el líquido.
   */
  settle: 0,
  spread: 0.4,
  /** Radio de choque entre escamas, en radios de escama (son planas y se apilan solapadas). */
  contact: 0.45,
  /** Cuánto se mecen al caer (rad por radio recorrido respecto al líquido). */
  flutter: 0.25,
  /** Rapidez con la que se tumban contra una pared (1/s). */
  lieFlat: 5,
  collisionIterations: 2,
  /**
   * Apoyo en la pila (rozamiento estático): una escama que en `restFrames` fotogramas seguidos no
   * ha podido bajar ni un `blocked` de lo que debía deja de caer y en los choques pesa
   * 1/`restWeight` veces más (las que llegan no la mueven). Se despierta si la gravedad efectiva
   * gira más de `wakeAngle` (rad) o crece un `wakeLoad`, si el líquido la arrastra o si la empujan.
   */
  blocked: 0.3,
  restFrames: 4,
  restWeight: 0.08,
  wakeAngle: 0.06,
  wakeLoad: 0.25,
};

/**
 * El relleno es un gel (como los charms "shaker" de gel): por debajo de un umbral de aceleración
 * no deja moverse a las partículas respecto a él; por encima, se desplazan hacia donde las lleva su
 * inercia (contra la aceleración) a `mobility` (s) por cada u/s² que pase del umbral, ±`spread`
 * según la partícula (tamaño y forma): así una sacudida las revuelve en vez de moverlas en bloque. Balancearse o
 * arrastrar la estrella con calma no llega; sacudir sí.
 * (Gravedad del portafolio: 14,7 u/s². "Sacudir" llega a ~100.)
 */
export const YIELD = { threshold: 25, mobility: 0.006, spread: 0.6 };

/**
 * Corrientes de convección lentas (lámpara de lava): un campo de velocidad sin divergencia (curl
 * de un potencial vectorial de unos pocos modos senoidales que derivan en el tiempo). En reposo
 * hace flotar y vagar las partículas por toda la estrella; casi plano (poco en el grosor).
 */
export const DRIFT = { speed: mm(0.5), scale: mm(3.5), modes: 3, depth: 0.35 };

/** Subida de la burbuja por unidad de gravedad efectiva (s): ~3 mm/s en reposo. */
const BUBBLE_RISE = 0.002;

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
 * @param {object} field campo de alturas del hueco interior (resins.js)
 * @param {object} o
 * @param {THREE.InstancedMesh} [o.mesh] escamas; sin malla las partículas son puntos (solo posición:
 *   ni giro ni se tumban), p. ej. las de control del polvo de estrellas (stardust.js)
 * @param {{ p: THREE.Vector3, q?: THREE.Quaternion, k: number, spin?: THREE.Vector3 }[]} o.flakes
 * @param {number} [o.collisions] iteraciones de choques entre partículas (0: no chocan)
 * @param {THREE.Object3D} [o.bubble] burbuja de aire (opcional)
 * @param {number} [o.bubbleR]
 * @returns {(dt: number, body: object) => void}
 */
export function liquidFill(field, { mesh = null, flakes, bubble = null, bubbleR = 0, collisions = GLITTER.collisionIterations }) {
  const fluid = new Fluid(field, LIQUID.cell, LIQUID.viscosity);
  const G = new THREE.Vector3(0, -GRAVITY, 0);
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
  const com = new THREE.Vector3();
  const r = new THREE.Vector3();
  const geff = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const vf = new THREE.Vector3();
  const om = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const dq = new THREE.Quaternion();
  const ident = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  let first = true;
  const stats = { cells: fluid.cells, ms: 0, fluidMs: 0 };

  // modos del potencial de las corrientes: por componente, [kx, ky, kz, fase, ω, amplitud]
  const modes = [0, 1, 2].map(() =>
    Array.from({ length: DRIFT.modes }, () => {
      const k = new THREE.Vector3().randomDirection().multiplyScalar((2 * Math.PI) / (DRIFT.scale * (0.7 + Math.random() * 0.6)));
      return [k.x, k.y, k.z, Math.random() * 6.28, 0.15 + Math.random() * 0.25, DRIFT.speed / k.length() / Math.sqrt(DRIFT.modes)];
    }),
  );
  let clock = 0;
  /** Velocidad de las corrientes en p (curl del potencial). */
  const drift = (p, out) => {
    // derivadas parciales de cada componente del potencial: d[c][axis]
    let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, cx = 0, cy = 0, cz = 0;
    for (let c = 0; c < 3; c++) {
      for (const [kx, ky, kz, ph, w, amp] of modes[c]) {
        const g = amp * Math.cos(kx * p.x + ky * p.y + kz * p.z + ph + w * clock);
        if (c === 0) (ax += g * kx), (ay += g * ky), (az += g * kz);
        else if (c === 1) (bx += g * kx), (by += g * ky), (bz += g * kz);
        else (cx += g * kx), (cy += g * ky), (cz += g * kz);
      }
    }
    // curl A = (∂Az/∂y - ∂Ay/∂z, ∂Ax/∂z - ∂Az/∂x, ∂Ay/∂x - ∂Ax/∂y)
    return out.set(cy - bz, az - cx, (bx - ay) * DRIFT.depth);
  };
  const gStatic = new THREE.Vector3();
  const inertial = new THREE.Vector3();
  const dv = new THREE.Vector3();
  let asleep = false;
  const gSleep = new THREE.Vector3();
  const bubPrev = new THREE.Vector3();
  for (const f of flakes) {
    f.prev = new THREE.Vector3();
    f.flow = new THREE.Vector3();
    f.slip = 0;
    f.contact = false;
    f.normal = new THREE.Vector3();
    f.fall = new THREE.Vector3();
    f.restG = new THREE.Vector3();
    f.mobility = YIELD.mobility * (1 + (Math.random() * 2 - 1) * YIELD.spread);
    f.rest = 0;
    f.settle = GLITTER.settle * (1 + (Math.random() * 2 - 1) * GLITTER.spread);
    f.rc = f.k * GLITTER.contact;
  }

  /** Gradiente (x, y) de una función del plano, por diferencias centradas. */
  const eps = LIQUID.cell * 0.5;
  const grad = (fn, x, y, out) => out.set((fn(x + eps, y) - fn(x - eps, y)) / (2 * eps), (fn(x, y + eps) - fn(x, y - eps)) / (2 * eps), 0);

  /**
   * Devuelve el punto al hueco, a `margin` de la pared: primero en el plano (con la distancia al
   * contorno, hasta donde el semigrosor vale `margin`) y luego en grosor. Si toca pared deja su
   * normal (hacia fuera) en `out`.
   */
  const contain = (p, margin, out) => {
    let hit = false;
    const need = Math.max(field.inset(margin), margin) + mm(0.002);
    const d = field.distance(p.x, p.y);
    if (d < need) {
      grad(field.distance, p.x, p.y, tmp);
      const g = Math.hypot(tmp.x, tmp.y) || 1;
      p.x += (tmp.x / g) * (need - d);
      p.y += (tmp.y / g) * (need - d);
      out.set(-tmp.x / g, -tmp.y / g, 0);
      hit = true;
    }
    const h = Math.max(field.sample(p.x, p.y) - margin, 0);
    if (Math.abs(p.z) > h) {
      const s = Math.sign(p.z) || 1;
      p.z = s * h;
      grad(field.sample, p.x, p.y, tmp);
      out.set(-tmp.x, -tmp.y, s).normalize();
      hit = true;
    }
    return hit;
  };

  // Choques entre escamas: rejilla de celdas del tamaño del choque con una lista enlazada por
  // celda (sin recorrer ni limpiar la rejilla entera) y posiciones en un array plano.
  const N = flakes.length;
  const cs = Math.max(...flakes.map((f) => 2 * f.rc));
  const gnx = Math.ceil((fluid.nx * fluid.dx) / cs) + 1;
  const gnz = Math.ceil((fluid.nz * fluid.dx) / cs) + 1;
  const head = new Int32Array(gnx * gnx * gnz).fill(-1);
  const next = new Int32Array(N);
  const cellOf = new Int32Array(N);
  const P = new Float64Array(3 * N);
  const RC = Float64Array.from(flakes, (f) => f.rc);
  const W = new Float64Array(N);
  const gx0 = fluid.ox;
  const gy0 = fluid.oy;
  const gz0 = fluid.oz;
  const clampCell = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  const collide = () => {
    for (let n = 0; n < N; n++) {
      const p = flakes[n].p;
      W[n] = flakes[n].rest >= GLITTER.restFrames ? GLITTER.restWeight : 1;
      P[3 * n] = p.x;
      P[3 * n + 1] = p.y;
      P[3 * n + 2] = p.z;
      const i = clampCell(Math.floor((p.x - gx0) / cs), gnx);
      const j = clampCell(Math.floor((p.y - gy0) / cs), gnx);
      const k = clampCell(Math.floor((p.z - gz0) / cs), gnz);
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
      const ra = RC[n];
      const wa = W[n];
      for (let k = Math.max(0, k0 - 1); k <= Math.min(gnz - 1, k0 + 1); k++) {
        for (let j = Math.max(0, j0 - 1); j <= Math.min(gnx - 1, j0 + 1); j++) {
          for (let i = Math.max(0, i0 - 1); i <= Math.min(gnx - 1, i0 + 1); i++) {
            for (let o = head[i + gnx * (j + gnx * k)]; o !== -1; o = next[o]) {
              if (o <= n) continue;
              const dx = P[3 * o] - P[3 * n];
              const dy = P[3 * o + 1] - P[3 * n + 1];
              const dz = P[3 * o + 2] - P[3 * n + 2];
              const min = ra + RC[o];
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 >= min * min) continue;
              if (d2 < 1e-18) {
                P[3 * o] += min * 0.5;
                continue;
              }
              const d = Math.sqrt(d2);
              const push = (min - d) / d / (wa + W[o]);
              const pa = push * wa;
              const pb = push * W[o];
              P[3 * n] -= dx * pa;
              P[3 * n + 1] -= dy * pa;
              P[3 * n + 2] -= dz * pa;
              P[3 * o] += dx * pb;
              P[3 * o + 1] += dy * pb;
              P[3 * o + 2] += dz * pb;
            }
          }
        }
      }
    }
    for (let n = 0; n < N; n++) {
      head[cellOf[n]] = -1;
      flakes[n].p.set(P[3 * n], P[3 * n + 1], P[3 * n + 2]);
    }
  };

  const bub = bubble ? bubble.position : null;

  const update = (dt, body) => {
    if (!(dt > 0)) return;
    const t0 = performance.now();
    dt = Math.min(dt, 1 / 30);
    const rot = body.rotation();
    qInv.set(rot.x, rot.y, rot.z, rot.w).invert();
    const lv = body.linvel();
    const av = body.angvel();
    lin.set(lv.x, lv.y, lv.z);
    ang.set(av.x, av.y, av.z);
    if (first) {
      prevLin.copy(lin);
      prevAng.copy(ang);
      first = false;
    }
    accel.copy(lin).sub(prevLin).divideScalar(dt).clampLength(0, LIQUID.maxAccel);
    dw.copy(ang).sub(prevAng).applyQuaternion(qInv);
    alpha.copy(dw).divideScalar(dt);
    prevLin.copy(lin);
    prevAng.copy(ang);
    wl.copy(ang).applyQuaternion(qInv);
    gLocal.copy(G).sub(accel).applyQuaternion(qInv);
    gStatic.copy(G).applyQuaternion(qInv);
    clock += dt;
    const c = body.localCom();
    com.set(c.x, c.y, c.z);

    const flowing = fluid.step(dt, wl, dw);
    if (flowing) fluid.updateCurl();
    const t1 = performance.now();
    stats.fluidMs += (t1 - t0 - stats.fluidMs) * 0.05;

    // En reposo (líquido quieto, nada se ha movido el último fotograma y la gravedad que sienten
    // no cambia) no hay nada que calcular.
    if (asleep) {
      if (!flowing && wl.lengthSq() < 1e-6 && gLocal.distanceToSquared(gSleep) < 1e-4) {
        stats.ms += (performance.now() - t0 - stats.ms) * 0.05;
        return;
      }
      asleep = false;
    }

    /** Gravedad efectiva en un punto: menos su aceleración (Euler y centrífuga). */
    const effective = (p, out) => {
      r.copy(p).sub(com);
      out.copy(gLocal).sub(tmp.copy(alpha).cross(r));
      tmp.copy(wl).cross(r);
      return out.sub(tmp.crossVectors(wl, tmp));
    };

    for (const f of flakes) {
      f.prev.copy(f.p);
      effective(f.p, geff);
      fluid.velocityAt(f.p.x, f.p.y, f.p.z, vf);
      f.flow.copy(vf);
      // velocidad límite: la del líquido más la caída
      // apoyada en la pila: no cae mientras la gravedad que siente no cambie
      if (f.rest >= GLITTER.restFrames) {
        const load = geff.length();
        if (
          geff.dot(f.restG) < Math.cos(GLITTER.wakeAngle) * load * f.restG.length() ||
          load > f.restG.length() * (1 + GLITTER.wakeLoad) ||
          vf.length() * dt > mm(0.002)
        ) {
          f.rest = 0;
        }
      }
      f.fall.copy(geff).multiplyScalar(f.rest >= GLITTER.restFrames ? 0 : f.settle * dt);
      if (f.rest < GLITTER.restFrames) f.restG.copy(geff);
      f.p.addScaledVector(vf, dt).add(f.fall);
      // corrientes lentas
      f.p.addScaledVector(drift(f.p, dv), dt);
      // gel: solo pasado el umbral se mueven por su inercia (contra la aceleración del punto)
      inertial.copy(geff).sub(gStatic);
      const load = inertial.length();
      if (load > YIELD.threshold) f.p.addScaledVector(inertial, (f.mobility * (load - YIELD.threshold) * dt) / load);
      // giro: la mitad de la vorticidad del líquido (si no está apoyada en una pared) más el
      // balanceo al moverse respecto al líquido (el del fotograma anterior: lo que de verdad se
      // movió tras los choques; apoyada en el fondo no se mece)
      if (!mesh) continue;
      if (f.contact || !flowing) om.set(0, 0, 0);
      else fluid.curlAt(f.p.x, f.p.y, f.p.z, om).multiplyScalar(0.5);
      om.addScaledVector(f.spin, (GLITTER.flutter * f.slip) / f.k);
      const angle = om.length() * dt;
      if (angle > 1e-6) {
        dq.setFromAxisAngle(om.divideScalar(om.length()), angle);
        f.q.premultiply(dq);
      }
    }
    // burbuja: sube (contra la gravedad efectiva)
    let moved = 0;
    if (bub) {
      bubPrev.copy(bub);
      effective(bub, geff);
      fluid.velocityAt(bub.x, bub.y, bub.z, vf);
      bub.addScaledVector(vf, dt).addScaledVector(geff, -BUBBLE_RISE * dt);
      contain(bub, bubbleR, normal);
      moved = bub.distanceToSquared(bubPrev);
    }

    // Restricciones de posición, intercaladas en cada iteración (si no, los choques empujan
    // contra la pared, la pared devuelve y la pila tiembla): choques entre escamas, burbuja y
    // paredes.
    for (let it = 0; it < Math.max(collisions, 1); it++) {
      if (collisions > 0) collide();
      for (let n = 0; n < flakes.length; n++) {
        const f = flakes[n];
        if (!bub) {
          f.contact = contain(f.p, f.k * 0.5, f.normal);
          continue;
        }
        const dx = f.p.x - bub.x;
        const dy = f.p.y - bub.y;
        const dz = f.p.z - bub.z;
        const min = bubbleR + f.rc;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < min * min && d2 > 1e-12) f.p.addScaledVector(tmp.set(dx, dy, dz), min / Math.sqrt(d2) - 1);
        f.contact = contain(f.p, f.k * 0.5, f.normal);
      }
    }

    for (let n = 0; n < flakes.length; n++) {
      const f = flakes[n];
      // contra las paredes se tumban (su normal va hacia la de la pared)
      if (mesh && f.contact) {
        normal.copy(f.normal);
        n0.copy(Z).applyQuaternion(f.q);
        if (n0.dot(normal) < 0) normal.negate();
        dq.setFromUnitVectors(n0, normal);
        f.q.premultiply(ident.identity().slerp(dq, Math.min(1, GLITTER.lieFlat * dt)));
      }
      // ¿pudo bajar lo que debía? (si no, está apoyada)
      tmp.copy(f.p).sub(f.prev).addScaledVector(f.flow, -dt);
      const want = f.fall.lengthSq();
      if (want > 0) f.rest = tmp.dot(f.fall) < GLITTER.blocked * want ? f.rest + 1 : 0;
      else if (tmp.lengthSq() > mm(0.004) ** 2) f.rest = 0;
      // velocidad respecto al líquido (para el balanceo del fotograma siguiente)
      tmp.copy(f.p).sub(f.prev);
      if (tmp.lengthSq() > moved) {
        moved = tmp.lengthSq();
        stats.worst = n;
      }
      f.slip = tmp.divideScalar(dt).sub(f.flow).length();
      if (!mesh) continue;
      scale.setScalar(f.k);
      m.compose(f.p, f.q, scale);
      mesh.setMatrixAt(n, m);
    }
    if (mesh) mesh.instanceMatrix.needsUpdate = true;
    // Se duerme con el líquido quieto y todas las escamas apoyadas (salvo alguna atrapada entre la
    // burbuja y la pared, que oscila 5 µm) si nada se movió más de 8 µm: invisible aun de cerca.
    let loose = 0;
    for (const f of flakes) if (f.rest < GLITTER.restFrames) loose++;
    stats.loose = loose;
    if (!flowing && loose <= 3 && moved < mm(0.008) ** 2) {
      asleep = true;
      gSleep.copy(gLocal);
    }
    stats.maxMove = Math.sqrt(moved) / mm(1);
    stats.asleep = asleep;
    stats.flowing = flowing;
    stats.ms += (performance.now() - t0 - stats.ms) * 0.05;
  };
  update.stats = stats;
  update.fluid = fluid;
  update.contain = contain;
  update.field = field;
  update.params = { LIQUID, GLITTER, YIELD, DRIFT };
  update.flakes = flakes;
  return update;
}
