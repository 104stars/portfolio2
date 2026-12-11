// Geometría procedural de los charms, en unidades de escena (1 = 10 cm; `mm(1)` = 1 mm).
// Convención de cada pieza: cuelga a lo largo de -Y, su cara frontal mira a +Z y su argolla (o
// el eslabón) queda arriba. Importa "three" (en la app es un alias de three/webgpu) para que las
// mismas funciones sirvan en las pruebas de física con Node.
import { BufferAttribute, BufferGeometry, IcosahedronGeometry, SphereGeometry, Vector3, CylinderGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

export const mm = (v) => v / 100;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------------------------
// Barrido de una sección a lo largo de una curva
// ---------------------------------------------------------------------------------------------

/**
 * Tubo a lo largo de una curva. `frame(t)` (t en [0, 1]) da el punto `p`, la normal `n` y la
 * binormal `b` de la sección; `size(t)` sus semiejes [a lo largo de n, a lo largo de b].
 * `power` > 2 hace la sección más cuadrada (superelipse); 2 es una elipse.
 */
function sweep({ samples, sides, frame, size, closed = true, power = 2, caps = false }) {
  const rows = closed ? samples : samples + 1;
  const pos = [];
  const idx = [];
  const e = 2 / power;
  for (let i = 0; i < rows; i++) {
    const t = i / samples;
    const { p, n, b } = frame(t);
    const [hn, hb] = size(t);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const u = Math.sign(c) * Math.abs(c) ** e * hn;
      const v = Math.sign(s) * Math.abs(s) ** e * hb;
      pos.push(p.x + n.x * u + b.x * v, p.y + n.y * u + b.y * v, p.z + n.z * u + b.z * v);
    }
  }
  const segs = closed ? samples : samples;
  for (let i = 0; i < segs; i++) {
    const i2 = closed ? (i + 1) % rows : i + 1;
    for (let j = 0; j < sides; j++) {
      const j2 = (j + 1) % sides;
      const a = i * sides + j;
      const b = i2 * sides + j;
      const c = i2 * sides + j2;
      const d = i * sides + j2;
      idx.push(a, b, d, b, c, d);
    }
  }
  if (caps && !closed) {
    for (const [row, flip] of [
      [0, true],
      [rows - 1, false],
    ]) {
      const { p } = frame(row / samples);
      const center = pos.length / 3;
      pos.push(p.x, p.y, p.z);
      for (let j = 0; j < sides; j++) {
        const a = row * sides + j;
        const b = row * sides + ((j + 1) % sides);
        if (flip) idx.push(center, b, a);
        else idx.push(center, a, b);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Eslabón u argolla en el plano XY: estadio (dos semicírculos unidos por rectas) con hueco
 * interior `innerW` (X) x `innerL` (Y) y alambre de diámetro `wire`. Si innerW == innerL es un aro.
 */
export function loopGeometry({ innerW, innerL = innerW, wire, samples = 40, sides = 10 }) {
  const rc = (innerW + wire) / 2;
  const a = Math.max(0, (innerL - innerW) / 2);
  const per = 4 * a + TAU * rc;
  const frame = (t) => {
    let s = t * per;
    const p = new Vector3();
    const n = new Vector3();
    // derecha (sube), arco superior, izquierda (baja), arco inferior
    if (s < 2 * a) {
      p.set(rc, -a + s, 0);
      n.set(1, 0, 0);
    } else if ((s -= 2 * a) < Math.PI * rc) {
      const ang = s / rc;
      n.set(Math.cos(ang), Math.sin(ang), 0);
      p.set(n.x * rc, a + n.y * rc, 0);
    } else if ((s -= Math.PI * rc) < 2 * a) {
      p.set(-rc, a - s, 0);
      n.set(-1, 0, 0);
    } else {
      s -= 2 * a;
      const ang = Math.PI + s / rc;
      n.set(Math.cos(ang), Math.sin(ang), 0);
      p.set(n.x * rc, -a + n.y * rc, 0);
    }
    return { p, n, b: new Vector3(0, 0, 1) };
  };
  return sweep({ samples, sides, frame, size: () => [wire / 2, wire / 2] });
}

/**
 * Anilla partida (llavero) de dos vueltas alrededor del eje X, en el plano YZ: radio de la línea
 * media `R`, alambre plano de `radial` (en el plano) x `axial` (a lo largo de X). Los extremos se
 * afinan como en una anilla real.
 */
export function splitRingGeometry({ R, radial, axial, turns = 2, phase = 0, samples = 180, sides = 16 }) {
  const span = turns * TAU;
  const taper = 0.55; // radianes que tarda en afinarse cada punta
  const frame = (t) => {
    const u = t * span;
    const ang = u + phase;
    const n = new Vector3(0, Math.cos(ang), Math.sin(ang));
    const p = new Vector3(axial * (u / TAU) - (axial * turns) / 2 + axial / 2, n.y * R, n.z * R);
    return { p, n, b: new Vector3(1, 0, 0) };
  };
  const size = (t) => {
    const u = t * span;
    const k = Math.min(1, u / taper, (span - u) / taper);
    const f = 0.35 + 0.65 * (k * k * (3 - 2 * k));
    return [(radial / 2) * f, (axial / 2) * (0.75 + 0.25 * f)];
  };
  return sweep({ samples, sides, frame, size, closed: false, power: 3.2, caps: true });
}

/** Cilindro de eje Y entre y0 e y1. */
function cylinder(r, y0, y1, segments = 16) {
  const g = new CylinderGeometry(r, r, y1 - y0, segments, 1);
  g.translate(0, (y0 + y1) / 2, 0);
  return g;
}

/** Une geometrías (todas indexadas o todas sin índice) sin grupos. */
function merge(list) {
  const indexed = list.every((g) => g.index);
  const parts = indexed ? list : list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of parts) for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
  return mergeGeometries(parts, false);
}

// ---------------------------------------------------------------------------------------------
// Herrajes: armella (argolla con base), eslabón de cadena, anilla de salto
// ---------------------------------------------------------------------------------------------

/**
 * Armella de rosca clavada en una superficie a la altura `top` (local): una argolla en el plano
 * YZ sobre un casquillo. Devuelve la geometría y el punto de enganche (interior superior del aro).
 */
export function screwEye({ top, inner = mm(1.4), wire = mm(0.55), collarR = mm(0.78), collarH = mm(0.7) }) {
  const base = top + collarH * 0.45;
  const rc = inner / 2 + wire / 2;
  const cy = base + rc - wire * 0.2;
  const ring = loopGeometry({ innerW: inner, wire, samples: 32, sides: 10 });
  ring.rotateY(Math.PI / 2);
  ring.translate(0, cy, 0);
  const collar = cylinder(collarR, top - collarH * 0.55, base, 20);
  const dome = new SphereGeometry(collarR * 0.62, 16, 8, 0, TAU, 0, Math.PI / 2);
  dome.translate(0, base - collarR * 0.12, 0);
  return { geometry: merge([ring, collar, dome]), anchorY: cy + inner / 2, eyeTop: cy + rc + wire / 2 };
}

// ---------------------------------------------------------------------------------------------
// Charms
// ---------------------------------------------------------------------------------------------

/** Bola 8: esfera (la calcomanía la pinta el material). */
export function eightBallGeometry(radius) {
  return new SphereGeometry(radius, 72, 48);
}

/** Posiciones de los puntos de cada cara de un dado (en unidades de la rejilla -1..1). */
const PIPS = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

/**
 * Dado de seis caras con aristas redondeadas y la cara del 1 arriba (ahí va la armella).
 * `pips` es una geometría aparte con los puntos pintados (discos con la normal hundida hacia el
 * centro, que imitan el hoyuelo), para darles su propio material.
 */
export function d6Geometry(edge, radius) {
  const body = new RoundedBoxGeometry(edge, edge, edge, 6, radius);
  const h = edge / 2;
  const grid = edge * 0.265;
  const pr = edge * 0.088;
  // cara: [valor, normal, eje u, eje v]
  const faces = [
    [6, [0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [2, [0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [5, [0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    [3, [1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [4, [-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  ];
  const pos = [];
  const nor = [];
  const ring = 18;
  const lift = mm(0.015);
  for (const [value, nn, uu, vv] of faces) {
    const n = new Vector3(...nn);
    const u = new Vector3(...uu);
    const v = new Vector3(...vv);
    for (const [gu, gv] of PIPS[value]) {
      const c = n.clone().multiplyScalar(h + lift).addScaledVector(u, gu * grid).addScaledVector(v, gv * grid);
      for (let i = 0; i < ring; i++) {
        const a0 = (i / ring) * TAU;
        const a1 = ((i + 1) / ring) * TAU;
        for (const [x, y, rim] of [
          [0, 0, 0],
          [Math.cos(a0), Math.sin(a0), 1],
          [Math.cos(a1), Math.sin(a1), 1],
        ]) {
          const p = c.clone().addScaledVector(u, x * pr).addScaledVector(v, y * pr);
          pos.push(p.x, p.y, p.z);
          // hoyuelo: en el borde la normal se inclina hacia el centro
          const tilt = 0.55 * rim;
          const nv = n.clone().addScaledVector(u, -x * tilt).addScaledVector(v, -y * tilt).normalize();
          nor.push(nv.x, nv.y, nv.z);
        }
      }
    }
  }
  const pips = new BufferGeometry();
  pips.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  pips.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  return { body, pips };
}

/**
 * Icosaedro (dado de 20) con aristas biseladas, colgado de un vértice (+Y) y con una cara
 * mirando al frente. Las caras principales llevan UV hacia la celda de su número en un atlas de
 * 5x5 celdas (números 1..20 en las 20 primeras; la última fila vacía para los biseles). Caras
 * opuestas suman 21, como en un dado real. Devuelve también los números por cara.
 */
export function d20Geometry(circumradius, bevel = 0.11) {
  const ico = mergeVertices(new IcosahedronGeometry(1, 0).deleteAttribute("normal").deleteAttribute("uv"));
  const P = ico.attributes.position;
  const verts = [];
  for (let i = 0; i < P.count; i++) verts.push(new Vector3().fromBufferAttribute(P, i));
  const faces = [];
  const I = ico.index.array;
  for (let i = 0; i < I.length; i += 3) {
    let [a, b, c] = [I[i], I[i + 1], I[i + 2]];
    const n = new Vector3().subVectors(verts[b], verts[a]).cross(new Vector3().subVectors(verts[c], verts[a]));
    const centroid = verts[a].clone().add(verts[b]).add(verts[c]).divideScalar(3);
    if (n.dot(centroid) < 0) [b, c] = [c, b];
    faces.push({ v: [a, b, c], centroid, normal: centroid.clone().normalize() });
  }

  // Orientación: el vértice 0 arriba y la cara más frontal mirando a +Z.
  const top = verts[0].clone().normalize();
  const qUp = new Vector3(0, 1, 0);
  const align = (() => {
    // rotación que lleva `top` a +Y (Rodrigues)
    const axis = new Vector3().crossVectors(top, qUp);
    const s = axis.length();
    const c = top.dot(qUp);
    if (s < 1e-6) return (v) => v.clone();
    axis.divideScalar(s);
    const ang = Math.atan2(s, c);
    return (v) => v.clone().applyAxisAngle(axis, ang);
  })();
  let rv = verts.map(align);
  let rf = faces.map((f) => ({ ...f, centroid: align(f.centroid), normal: align(f.normal) }));
  // giro sobre Y para que una cara del ecuador superior mire al frente
  const best = rf.reduce((m, f) => (f.normal.z > m.normal.z ? f : m), rf[0]);
  const yaw = -Math.atan2(best.normal.x, best.normal.z);
  rv = rv.map((v) => v.clone().applyAxisAngle(qUp, yaw));
  rf = rf.map((f) => ({ ...f, centroid: f.centroid.clone().applyAxisAngle(qUp, yaw), normal: f.normal.clone().applyAxisAngle(qUp, yaw) }));

  // Números: caras opuestas suman 21. Se reparten por altura para que se lean variados.
  const order = rf.map((f, i) => i).sort((i, j) => rf[j].normal.y - rf[i].normal.y || rf[j].normal.z - rf[i].normal.z);
  const numbers = new Array(20).fill(0);
  const seq = [20, 8, 14, 2, 17, 11, 5, 19, 13, 7];
  let k = 0;
  for (const i of order) {
    if (numbers[i]) continue;
    const opp = rf.findIndex((f) => f.normal.dot(rf[i].normal) < -0.999);
    numbers[i] = seq[k];
    numbers[opp] = 21 - seq[k];
    k++;
  }

  // Bisel: cada cara se encoge hacia su centro; las aristas se vuelven tiras y los vértices,
  // pentágonos.
  const inset = rf.map((f) => f.v.map((vi) => rv[vi].clone().lerp(f.centroid, bevel)));
  const pos = [];
  const uvs = [];
  const nor = [];
  const BLANK = [0.9, 0.1]; // fila vacía del atlas
  const tri = (a, b, c, n, ua, ub, uc) => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < 3; i++) nor.push(n.x, n.y, n.z);
    uvs.push(...ua, ...ub, ...uc);
  };
  const flatNormal = (a, b, c) => new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();

  rf.forEach((f, fi) => {
    const [a, b, c] = inset[fi];
    const n = f.normal;
    // "arriba" del número: hacia el vértice más alto de la cara (se lee derecho al colgar)
    const hi = [a, b, c].reduce((m, p) => (p.y > m.y ? p : m), a);
    const up = hi.clone().sub(f.centroid).normalize();
    const right = new Vector3().crossVectors(up, n).normalize();
    const rho = a.distanceTo(f.centroid);
    const half = rho * 0.78;
    const cell = numbers[fi] - 1;
    const col = cell % 5;
    const row = Math.floor(cell / 5);
    const toUv = (p) => {
      const d = p.clone().sub(f.centroid);
      const x = d.dot(right) / (2 * half) + 0.5;
      const y = d.dot(up) / (2 * half) + 0.5;
      return [(col + x) / 5, 1 - (row + 1) / 5 + y / 5];
    };
    tri(a, b, c, n, toUv(a), toUv(b), toUv(c));
  });
  // tiras de las aristas
  const edgeDone = new Set();
  rf.forEach((f, fi) => {
    for (let e = 0; e < 3; e++) {
      const va = f.v[e];
      const vb = f.v[(e + 1) % 3];
      const key = va < vb ? `${va}-${vb}` : `${vb}-${va}`;
      if (edgeDone.has(key)) continue;
      edgeDone.add(key);
      const gi = rf.findIndex((g, j) => j !== fi && g.v.includes(va) && g.v.includes(vb));
      const g = rf[gi];
      const fa = inset[fi][e];
      const fb = inset[fi][(e + 1) % 3];
      const ga = inset[gi][g.v.indexOf(va)];
      const gb = inset[gi][g.v.indexOf(vb)];
      const n = flatNormal(fa, ga, fb);
      const out = fa.clone().add(fb).normalize();
      if (n.dot(out) < 0) {
        tri(fa, fb, ga, flatNormal(fa, fb, ga), BLANK, BLANK, BLANK);
        tri(fb, gb, ga, flatNormal(fb, gb, ga), BLANK, BLANK, BLANK);
      } else {
        tri(fa, ga, fb, n, BLANK, BLANK, BLANK);
        tri(fb, ga, gb, flatNormal(fb, ga, gb), BLANK, BLANK, BLANK);
      }
    }
  });
  // pentágonos de los vértices
  rv.forEach((v, vi) => {
    const ring = [];
    rf.forEach((f, fi) => {
      const k2 = f.v.indexOf(vi);
      if (k2 >= 0) ring.push(inset[fi][k2]);
    });
    const c = ring.reduce((s, p) => s.add(p), new Vector3()).divideScalar(ring.length);
    const n = v.clone().normalize();
    const t1 = new Vector3().subVectors(ring[0], c).normalize();
    const t2 = new Vector3().crossVectors(n, t1);
    ring.sort((p, q) => {
      const ap = Math.atan2(p.clone().sub(c).dot(t2), p.clone().sub(c).dot(t1));
      const aq = Math.atan2(q.clone().sub(c).dot(t2), q.clone().sub(c).dot(t1));
      return ap - aq;
    });
    for (let i = 0; i < ring.length; i++) tri(c, ring[i], ring[(i + 1) % ring.length], n, BLANK, BLANK, BLANK);
  });

  const g = new BufferGeometry();
  const arr = new Float32Array(pos);
  // escala al radio pedido (el bisel recorta los vértices)
  let maxR = 0;
  for (let i = 0; i < arr.length; i += 3) maxR = Math.max(maxR, Math.hypot(arr[i], arr[i + 1], arr[i + 2]));
  const s = circumradius / maxR;
  for (let i = 0; i < arr.length; i++) arr[i] *= s;
  g.setAttribute("position", new BufferAttribute(arr, 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  return { geometry: g, numbers, topY: circumradius };
}

/**
 * Destello de cuatro puntas (✦) de metal pulido: contorno muy cóncavo tipo astroide (`p` < 1, más
 * cerrado cuanto menor) con puntas largas y finas, abombado hacia el centro como una almohadilla
 * (`h` es la altura del centro por cada lado, `edge` la del canto) y con una arista viva de la
 * punta al centro en cada brazo y un valle en cada cintura. Brazos de `ax` (X) y `ay` (Y) de
 * largo desde el centro.
 *
 * La superficie son `rings` anillos concéntricos del contorno escalado, con el perfil
 * z = edge + (h - edge)·(1 - s^dome) según la fracción radial `s`; las normales se suavizan
 * dentro de cada medio brazo y se cortan en las puntas y en las cinturas.
 */
export function sparkleGeometry({ ax, ay, h, edge, p = 0.55, perQuarter = 28, rings = 7, dome = 1.7 }) {
  const e = 2 / p;
  const outline = [];
  const N = perQuarter * 4;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU;
    const c = Math.cos(t);
    const s = Math.sin(t);
    outline.push(new Vector3(Math.sign(c) * Math.abs(c) ** e * ax, Math.sign(s) * Math.abs(s) ** e * ay, 0));
  }
  const pos = [];
  const nor = [];
  const push = (v, n) => {
    pos.push(v.x, v.y, v.z);
    nor.push(n.x, n.y, n.z);
  };
  const half = perQuarter / 2;
  const sectionOf = (i) => Math.floor(i / half);
  // radio y altura de cada anillo (0 = centro, rings = contorno)
  const frac = (k) => k / rings;
  const zAt = (side, k) => side * (edge + (h - edge) * (1 - frac(k) ** dome));
  const vert = (side, k, i) => {
    const o = outline[i % N];
    const s = frac(k);
    return new Vector3(o.x * s, o.y * s, zAt(side, k));
  };
  for (const side of [1, -1]) {
    // normal de cada celda (k, i) de la malla, acumulada por vértice y sección
    const acc = new Map();
    const key = (k, i, sec) => (k === 0 ? `0_${sec}` : `${k}_${i % N}_${sec}`);
    const cells = [];
    for (let k = 0; k < rings; k++) {
      for (let i = 0; i < N; i++) {
        const sec = sectionOf(i);
        const a = vert(side, k, i);
        const b = vert(side, k, i + 1);
        const c = vert(side, k + 1, i + 1);
        const d = vert(side, k + 1, i);
        // triángulos hacia fuera: (a, d, c) y (a, c, b) si k > 0; en el centro solo (a, d, c)
        const tris = k === 0 ? [[a, d, c, [0, i], [1, i], [1, i + 1]]] : [
          [a, d, c, [k, i], [k + 1, i], [k + 1, i + 1]],
          [a, c, b, [k, i], [k + 1, i + 1], [k, i + 1]],
        ];
        for (const [v0, v1, v2, i0, i1, i2] of tris) {
          const n = new Vector3().subVectors(v1, v0).cross(new Vector3().subVectors(v2, v0));
          if (side < 0) n.negate();
          cells.push({ v: [v0, v1, v2], idx: [i0, i1, i2], sec });
          for (const [kk, ii] of [i0, i1, i2]) {
            const kk2 = key(kk, ii, sec);
            acc.set(kk2, (acc.get(kk2) ?? new Vector3()).add(n));
          }
        }
      }
    }
    for (const { v, idx, sec } of cells) {
      const order = side > 0 ? [0, 1, 2] : [0, 2, 1];
      for (const o of order) {
        const [kk, ii] = idx[o];
        push(v[o], acc.get(key(kk, ii, sec)).clone().normalize());
      }
    }
  }
  // canto
  const out = (k) => {
    const prev = outline[(k - 1 + N) % N];
    const next = outline[(k + 1) % N];
    return new Vector3(next.y - prev.y, -(next.x - prev.x), 0).normalize();
  };
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const a = outline[i];
    const b = outline[j];
    const na = out(i);
    const nb = out(j);
    const a0 = new Vector3(a.x, a.y, -edge);
    const a1 = new Vector3(a.x, a.y, edge);
    const b0 = new Vector3(b.x, b.y, -edge);
    const b1 = new Vector3(b.x, b.y, edge);
    push(a0, na);
    push(b0, nb);
    push(b1, nb);
    push(a0, na);
    push(b1, nb);
    push(a1, na);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  return { geometry: g, outline };
}

/** Contorno de una estrella de `points` puntas con las esquinas redondeadas (polilínea cerrada). */
function roundedStarOutline({ points, outer, inner, tipRadius, notchRadius, perArc = 10 }) {
  const corners = [];
  for (let i = 0; i < points * 2; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? outer : inner;
    corners.push(new Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
  }
  const out = [];
  const n = corners.length;
  for (let i = 0; i < n; i++) {
    const prev = corners[(i - 1 + n) % n];
    const cur = corners[i];
    const next = corners[(i + 1) % n];
    const r = i % 2 === 0 ? tipRadius : notchRadius;
    const d1 = new Vector3().subVectors(prev, cur).normalize();
    const d2 = new Vector3().subVectors(next, cur).normalize();
    const half = Math.acos(Math.min(1, Math.max(-1, d1.dot(d2)))) / 2;
    const dist = r / Math.tan(half); // de la esquina al punto de tangencia
    const t1 = cur.clone().addScaledVector(d1, dist);
    const t2 = cur.clone().addScaledVector(d2, dist);
    const bis = d1.clone().add(d2).normalize();
    const center = cur.clone().addScaledVector(bis, r / Math.sin(half));
    let a1 = Math.atan2(t1.y - center.y, t1.x - center.x);
    let a2 = Math.atan2(t2.y - center.y, t2.x - center.x);
    // recorrer el arco corto
    let da = a2 - a1;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    for (let k = 0; k <= perArc; k++) {
      const a = a1 + (da * k) / perArc;
      out.push(new Vector3(center.x + Math.cos(a) * r, center.y + Math.sin(a) * r, 0));
    }
  }
  return out;
}

/** Distancia de un punto 2D a una polilínea cerrada. */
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
 * Estrella "puffy" de cinco puntas: contorno redondeado e inflada como una almohadilla (la
 * altura sigue la distancia al borde, con tangente vertical en el canto). Una punta arriba.
 */
export function puffyStarGeometry({ outer, inner, thickness, tipRadius, notchRadius }) {
  const outline = roundedStarOutline({ points: 5, outer, inner, tipRadius, notchRadius, perArc: 9 });
  const M = outline.length;
  const rings = 16;
  const center = distanceToOutline(0, 0, outline);
  const H = thickness / 2;
  const pos = [];
  // anillo 0 = centro (un vértice por cara); los anillos se apiñan cerca del borde
  const ringS = (j) => 1 - (1 - j / rings) ** 1.8;
  const height = (x, y) => {
    const t = Math.min(1, distanceToOutline(x, y, outline) / center);
    return H * Math.sqrt(1 - (1 - t) ** 2);
  };
  // vértices: frente (centro + anillos 1..rings-1), borde compartido, dorso
  const front = [];
  const back = [];
  const edge = [];
  const add = (x, y, z) => (pos.push(x, y, z), pos.length / 3 - 1);
  front.push([add(0, 0, H)]);
  back.push([add(0, 0, -H)]);
  for (let j = 1; j < rings; j++) {
    const s = ringS(j);
    const fr = [];
    const bk = [];
    for (let k = 0; k < M; k++) {
      const x = outline[k].x * s;
      const y = outline[k].y * s;
      const z = height(x, y);
      fr.push(add(x, y, z));
      bk.push(add(x, y, -z));
    }
    front.push(fr);
    back.push(bk);
  }
  for (let k = 0; k < M; k++) edge.push(add(outline[k].x, outline[k].y, 0));
  front.push(edge);
  back.push(edge);
  const idx = [];
  const stitch = (rows, flip) => {
    for (let k = 0; k < M; k++) {
      const k2 = (k + 1) % M;
      const c = rows[0][0];
      flip ? idx.push(c, rows[1][k2], rows[1][k]) : idx.push(c, rows[1][k], rows[1][k2]);
    }
    for (let j = 1; j < rows.length - 1; j++) {
      for (let k = 0; k < M; k++) {
        const k2 = (k + 1) % M;
        const a = rows[j][k];
        const b = rows[j + 1][k];
        const c = rows[j + 1][k2];
        const d = rows[j][k2];
        flip ? idx.push(a, d, b, b, d, c) : idx.push(a, b, d, b, c, d);
      }
    }
  };
  stitch(front, false);
  stitch(back, true);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const topY = outline.reduce((m, p) => Math.max(m, p.y), 0);
  return { geometry: g, outline, topY };
}

/** Distancia con signo a un cono redondeado de a (radio r1) a b (radio r2) (Í. Quílez). */
function roundCone(a, b, r1, r2) {
  const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l2 = ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  return (x, y, z) => {
    const pa = [x - a[0], y - a[1], z - a[2]];
    const t = pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2];
    const u = t - l2;
    const x2 = (pa[0] * l2 - ba[0] * t) ** 2 + (pa[1] * l2 - ba[1] * t) ** 2 + (pa[2] * l2 - ba[2] * t) ** 2;
    const y2 = t * t * l2;
    const z2 = u * u * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(u) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(t) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt((x2 * a2) * il2) + t * rr) * il2 - r1;
  };
}

/** Unión suave con curvatura continua (mínimo suave cúbico): `k` es cuánto rellena como mucho. */
function smoothUnion(d1, d2, k) {
  const h = Math.max(6 * k - Math.abs(d1 - d2), 0) / (6 * k);
  return Math.min(d1, d2) - h * h * h * k;
}

/** Distancia (aproximada) a un elipsoide centrado en c con semiejes rx, ry, rz (Í. Quílez). */
function ellipsoid(c, rx, ry, rz) {
  return (x, y, z) => {
    const qx = (x - c[0]) / rx;
    const qy = (y - c[1]) / ry;
    const qz = (z - c[2]) / rz;
    const k0 = Math.hypot(qx, qy, qz);
    const k1 = Math.hypot(qx / rx, qy / ry, qz / rz);
    return (k0 * (k0 - 1)) / Math.max(k1, 1e-12);
  };
}

/**
 * Corazón "puffy" de metal pulido, sin canto ni aristas, con la hendidura arriba. `width` es el
 * ancho total y `h` la mitad del grosor; el origen está en su centro de masas aproximado.
 *
 * Es una superficie implícita, como se modela un corazón inflado: dos conos redondeados, cada uno
 * de un lóbulo (esfera de radio r) a la punta (esfera pequeña, así la punta es redonda y no un
 * filo), unidos con un mínimo suave que redondea la hendidura, más un "vientre" elipsoidal
 * fundido con ellos que abomba los costados (con conos solos los lados bajan rectos y el corazón
 * queda en V). Todo aplastado en z. La malla es una esfera-cubo cuyos vértices se proyectan desde
 * el centro sobre la superficie (el corazón es estrellado respecto a él), y las normales salen del
 * gradiente del campo: el cromo refleja una superficie lisa sin las costuras de la triangulación.
 *
 * Los valores por defecto se ajustaron a la silueta de la foto de referencia del usuario (97 % de
 * coincidencia de área), con los costados convexos: alto/ancho ~0,94, lo más ancho al 30 % de la
 * altura y la hendidura a ~12 %. Un vientre poco fundido dejaba una onda en cada costado.
 * `belly`: centro (fracción de la altura sobre el origen), semiejes (fracción del ancho, de la
 * altura y del radio de los lóbulos en z) y cuánto se funde.
 */
export function heartGeometry({
  width,
  h,
  res = 44,
  lobeGap = 0.984,
  tall = 0.911,
  tip = 0.241,
  blend = 0.03,
  belly = { y: 0, rx: 0.306, ry: 0.3045, rz: 0.75, blend: 0.325 },
}) {
  const r = width / (2 * (1 + lobeGap));
  const a = lobeGap * r;
  const rt = tip * r;
  const H = tall * width;
  const b = 0.58 * H - r;
  const tipY = -0.42 * H + rt;
  const left = roundCone([-a, b, 0], [0, tipY, 0], r, rt);
  const right = roundCone([a, b, 0], [0, tipY, 0], r, rt);
  // el vientre es algo más plano que los lóbulos: al fundirse con ellos también engorda en z
  const body = ellipsoid([0, belly.y * H, 0], belly.rx * width, belly.ry * H, (belly.rz ?? 1) * r);
  const squash = r / h;
  const field = (x, y, z) => {
    const zs = z * squash;
    return smoothUnion(smoothUnion(left(x, y, zs), right(x, y, zs), blend * r), body(x, y, zs), belly.blend * r);
  };

  // Corte de un rayo desde el origen con la superficie (bisección: dentro el campo es negativo).
  const reach = width * 2;
  const hit = (dx, dy, dz) => {
    let lo = 0;
    let hi = reach;
    for (let i = 0; i < 48; i++) {
      const m = (lo + hi) / 2;
      if (field(dx * m, dy * m, dz * m) < 0) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  };
  const e = width * 1e-5;
  const normal = (x, y, z) => {
    const n = new Vector3(
      field(x + e, y, z) - field(x - e, y, z),
      field(x, y + e, z) - field(x, y - e, z),
      field(x, y, z + e) - field(x, y, z - e),
    );
    return n.normalize();
  };

  // Esfera-cubo: seis caras de res x res con reparto angular uniforme (tan), sin polos.
  const faces = [
    [new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0)],
    [new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0)],
    [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1)],
    [new Vector3(0, -1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, 1)],
    [new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0)],
    [new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 1, 0)],
  ];
  const pos = [];
  const nor = [];
  const idx = [];
  const d = new Vector3();
  for (const [n, u, v] of faces) {
    const base = pos.length / 3;
    for (let j = 0; j <= res; j++) {
      for (let i = 0; i <= res; i++) {
        const s = Math.tan((i / res - 0.5) * (Math.PI / 2));
        const t = Math.tan((j / res - 0.5) * (Math.PI / 2));
        d.copy(n).addScaledVector(u, s).addScaledVector(v, t).normalize();
        const l = hit(d.x, d.y, d.z);
        const x = d.x * l;
        const y = d.y * l;
        const z = d.z * l;
        const g = normal(x, y, z);
        pos.push(x, y, z);
        nor.push(g.x, g.y, g.z);
      }
    }
    for (let j = 0; j < res; j++) {
      for (let i = 0; i < res; i++) {
        const p00 = base + j * (res + 1) + i;
        const p10 = p00 + 1;
        const p01 = p00 + res + 1;
        const p11 = p01 + 1;
        idx.push(p00, p10, p11, p00, p11, p01);
      }
    }
  }
  let geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  geometry.setIndex(idx);
  geometry = mergeVertices(geometry);

  let volume = 0;
  const P = geometry.attributes.position;
  const I = geometry.index;
  const A = new Vector3();
  const B = new Vector3();
  const C = new Vector3();
  for (let i = 0; i < I.count; i += 3) {
    A.fromBufferAttribute(P, I.getX(i));
    B.fromBufferAttribute(P, I.getX(i + 1));
    C.fromBufferAttribute(P, I.getX(i + 2));
    volume += A.dot(B.cross(C)) / 6;
  }

  // Bordes sobre el eje: hendidura (arriba) y punta (abajo).
  const cleftY = hit(0, 1, 0);
  const bottomY = -hit(0, -1, 0);
  /** Altura y bajo la hendidura a la que la mitad del grosor llega a `half`. */
  const depthFor = (half) => {
    let lo = 0;
    let hi = cleftY;
    for (let i = 0; i < 48; i++) {
      const m = (lo + hi) / 2;
      if (field(0, m, half) < 0) lo = m;
      else hi = m;
    }
    return lo;
  };
  return { geometry, cleftY, bottomY, volume: Math.abs(volume), depthFor };
}
