// Resinas de prueba para la estrella puffy (laboratorio, no se usa en el portafolio):
//   glitter  resina transparente con purpurina holográfica suspendida a distintas profundidades
//   galaxy   resina azul noche con nubes violetas y estrellas dentro (volumen trazado en el shader)
//   liquid   carcasa transparente llena de líquido con purpurina y una burbuja (física en liquid.js)
//   nebula   como galaxy pero con nubes que emiten luz (magenta, cian, naranja) y estrellas vivas
//
// El interior de la estrella se describe con un campo de alturas: para cada (x, y) del plano, el
// semigrosor h de la estrella (0 fuera del contorno). Lo comparten el shader de volumen (como
// textura) y la simulación de la purpurina (en la CPU).
import * as THREE from "three/webgpu";
import {
  Fn,
  Loop,
  cameraPosition,
  dot,
  normalView,
  positionViewDirection,
  color,
  exp,
  float,
  max,
  mix,
  modelWorldMatrixInverse,
  mx_cell_noise_float,
  mx_fractal_noise_float,
  mx_noise_float,
  mx_worley_noise_float,
  positionLocal,
  smoothstep,
  texture,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { mm, puffyStarGeometry } from "../scene/charms/geometry.js";
import { liquidFill } from "./liquid.js";
import { STARDUST, createStardust } from "./stardust.js";
import { orionVolume } from "./orion.js";

const tint = (hex) => color(new THREE.Color(hex));

// ---------------------------------------------------------------------------------------------
// Campo de alturas
// ---------------------------------------------------------------------------------------------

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
function scatterInside(field, count, margin, rnd = Math.random) {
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

// ---------------------------------------------------------------------------------------------
// Volumen trazado en el shader (galaxia y nebulosa)
// ---------------------------------------------------------------------------------------------

/**
 * Recorre el interior de la estrella a lo largo del rayo de la cámara, desde el punto de la
 * superficie que se está pintando, y acumula nubes de ruido (absorción + color) y estrellas.
 * Trabaja en milímetros. Devuelve { clouds, stars, through } (through = transmitancia final).
 */
function starVolume(field, { steps = 36, scale = 0.55, density = 1.4, cover = 0.42, colors, starScale = 2.6, starSize = 0.07 }) {
  const toMm = 100;
  const H = field.H * toMm;
  const minMm = vec2(field.min.x * toMm, field.min.y * toMm);
  const spanMm = float(field.span * toMm);
  const ds = (2.6 * H) / steps;
  const [c0, c1, c2] = colors.map(tint);
  return Fn(() => {
    const cam = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.mul(toMm);
    const start = positionLocal.mul(toMm).toVar();
    const dir = start.sub(cam).normalize().toVar();
    const T = float(1).toVar();
    const clouds = vec3(0).toVar();
    const stars = float(0).toVar();
    Loop(steps, ({ i }) => {
      const p = start.add(dir.mul(float(i).add(0.5).mul(ds))).toVar();
      const uv = p.xy.sub(minMm).div(spanMm);
      const h = texture(field.texture, uv).r.mul(H);
      const inside = smoothstep(0, 0.12, h.sub(p.z.abs()));
      const q = p.mul(scale);
      // nubes: ruido fractal estirado como polvo interestelar, con hilos más densos
      const n = mx_fractal_noise_float(q.add(vec3(0, 0, 7.3)), 4, 2.1, 0.55).mul(0.5).add(0.5);
      const fil = mx_noise_float(q.mul(2.3).add(n.mul(1.7))).abs().oneMinus().pow(6);
      const d = smoothstep(cover, cover + 0.3, n).add(fil.mul(0.35)).mul(inside).mul(density);
      const hue = mx_noise_float(q.mul(0.8).add(vec3(3.1, 0, 0))).mul(0.9).add(0.5);
      const col = mix(mix(c0, c1, smoothstep(0.38, 0.55, hue)), c2, smoothstep(0.62, 0.78, hue));
      clouds.addAssign(col.mul(d.mul(ds)).mul(T));
      T.mulAssign(exp(d.mul(ds).mul(0.8).negate()));
      // estrellas: un punto por celda de Worley, de brillo y tamaño al azar
      const sp = p.mul(starScale);
      const w = mx_worley_noise_float(sp, 1);
      const r = mx_cell_noise_float(sp.floor());
      const size = float(starSize).mul(r.mul(1.4).add(0.3));
      stars.addAssign(smoothstep(size, 0, w).mul(r.pow(3).mul(3).add(0.15)).mul(inside).mul(T));
    });
    return vec4(clouds, stars);
  })();
}

// ---------------------------------------------------------------------------------------------
// Purpurina
// ---------------------------------------------------------------------------------------------

/** Escamas hexagonales holográficas (InstancedMesh) en posiciones dadas, con giros al azar. */
function glitterMesh(points, { size = [mm(0.16), mm(0.3)], hues = ["#ffffff"], glow = null, rnd = Math.random } = {}) {
  const geometry = new THREE.CircleGeometry(1, 6);
  const material = new THREE.MeshPhysicalNodeMaterial({
    name: "Lab_Glitter",
    metalness: 1,
    roughness: 0.14,
    iridescence: 1,
    iridescenceIOR: 1.8,
    iridescenceThicknessRange: [180, 620],
    side: THREE.DoubleSide,
  });
  // brillo propio (va al bloom): [color, intensidad]
  if (glow) {
    material.emissive = new THREE.Color(glow[0]);
    material.emissiveIntensity = glow[1];
  }
  const mesh = new THREE.InstancedMesh(geometry, material, points.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  const flakes = points.map((p, i) => {
    q.setFromEuler(e.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28));
    const k = size[0] + rnd() * (size[1] - size[0]);
    s.set(k, k, k);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(hues[Math.floor(rnd() * hues.length)]));
    return { p: p.clone(), q: q.clone(), k, v: new THREE.Vector3(), spin: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5) };
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  return { mesh, flakes };
}

// ---------------------------------------------------------------------------------------------
// Variantes
// ---------------------------------------------------------------------------------------------

/** Resina transparente (acrílico/epoxi pulido): la carcasa de glitter. */
const clearResin = (o = {}) =>
  new THREE.MeshPhysicalNodeMaterial({
    name: "Lab_ClearResin",
    color: new THREE.Color("#ffffff"),
    roughness: 0.03,
    transmission: 1,
    thickness: 0.02,
    ior: 1.52,
    attenuationColor: new THREE.Color("#f4f0ff"),
    attenuationDistance: 0.2,
    specularIntensity: 1,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    ...o,
  });

/** Hueco interior (pared de 0,3 mm) con su campo de distancias, para lo que se mueve dentro. */
function cavity(params) {
  const wall = mm(0.3);
  const inner = {
    outer: params.outer - wall * 1.3,
    inner: params.inner - wall,
    thickness: params.thickness - 2 * wall,
    tipRadius: Math.max(params.tipRadius - wall, mm(0.3)),
    notchRadius: params.notchRadius + wall,
  };
  return { inner, innerField: starHeightField(inner, 192, { distance: true }) };
}

/**
 * Polvo de estrellas con la física del líquido (lámpara de lava): partículas de control que mueve
 * liquidFill y miles de estrellas que las siguen (stardust.js).
 */
function stardustFill(innerField, options) {
  // k: tamaño de choque ≈ su separación media; se repelen y se mantienen repartidas (sin choques,
  // las corrientes las acumulan contra las paredes y el campo de estrellas se apelotona)
  const flakes = scatterInside(innerField, STARDUST.tracers, mm(0.2)).map((p) => ({ p, k: mm(0.4) }));
  const dust = createStardust(innerField, flakes, options);
  const fill = liquidFill(innerField, { flakes, collisions: 1 });
  const update = Object.assign(
    (dt, body) => {
      fill(dt, body);
      dust.update();
    },
    fill,
    { dust },
  );
  return { object: dust.object, update };
}

/** Líquido azul profundo del relleno (ver la variante "liquid"). */
function liquidMaterial() {
  const m = new THREE.MeshPhysicalNodeMaterial({
    name: "Lab_Liquid",
    color: new THREE.Color("#04105a"),
    roughness: 0.05,
    transparent: true,
    depthWrite: false,
    specularIntensity: 0.5,
  });
  const facing = dot(normalView, positionViewDirection).abs();
  m.opacityNode = mix(float(0.95), float(0.45), facing.pow(0.7));
  m.emissiveNode = tint("#0b25c8").mul(mix(float(0.5), float(0.24), facing));
  return m;
}

/**
 * Crea una variante: el material de la estrella y lo que va dentro de ella (en el marco del charm).
 * `update(dt, body)` anima lo que se mueve (la purpurina del líquido).
 */
export function createResin(kind, params) {
  const field = starHeightField(params);
  const extras = new THREE.Group();
  let update = () => {};
  let material;

  if (kind === "glitter") {
    material = clearResin();
    const points = scatterInside(field, 2200, mm(0.16));
    const { mesh } = glitterMesh(points, { size: [mm(0.05), mm(0.1)], hues: ["#ffffff", "#ffffff", "#ffd6f2", "#cfe8ff"] });
    extras.add(mesh);
  } else if (kind === "galaxy") {
    // nebulosa de Orión animada (orion.js)
    const volume = orionVolume(field);
    material = new THREE.MeshPhysicalNodeMaterial({
      name: "Lab_Galaxy",
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      ior: 1.52,
      specularIntensity: 1,
    });
    // fondo de resina casi negro (espacio) donde no hay gas; la luz de la nebulosa es emisiva
    material.colorNode = tint("#04030a").mul(volume.a).add(volume.xyz.mul(0.12));
    material.emissiveNode = volume.xyz.mul(0.6);
    // Estrellas sueltas con la física del líquido (como la 3.ª), más finas. La carcasa no escribe
    // profundidad (va con las transparentes, en 2) para que se vean las estrellas de dentro, que
    // se dibujan encima (3) sumando luz.
    material.transparent = true;
    material.depthWrite = false;
    const { innerField } = cavity(params);
    const dust = stardustFill(innerField, { size: [mm(0.008), mm(0.045)], minPixels: 1, dust: 0, intensity: 0.8, renderOrder: 3 });
    extras.add(dust.object);
    update = dust.update;
  } else if (kind === "nebula") {
    const nebula = true;
    const volume = starVolume(field, {
      colors: nebula ? ["#ff2bb5", "#3fd8ff", "#ff8a1e"] : ["#1d3cff", "#7a2cff", "#c46bff"],
      density: nebula ? 1.25 : 1.6,
      cover: nebula ? 0.5 : 0.44,
      starScale: nebula ? 2.2 : 2.8,
    });
    material = new THREE.MeshPhysicalNodeMaterial({
      name: nebula ? "Lab_Nebula" : "Lab_Galaxy",
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      ior: 1.52,
      specularIntensity: 1,
    });
    // a través del volumen: el fondo de resina (azul noche) atenuado por las nubes
    const base = tint(nebula ? "#05030f" : "#040a26");
    material.colorNode = base.add(volume.xyz.mul(nebula ? 0.18 : 0.55));
    const starColor = tint(nebula ? "#fff4e8" : "#dfe8ff");
    material.emissiveNode = nebula
      ? volume.xyz.mul(0.75).add(starColor.mul(volume.a).mul(2.2))
      : volume.xyz.mul(0.22).add(starColor.mul(volume.a).mul(1.2));
  } else if (kind === "liquid") {
    // carcasa fina: sin refracción (en una pared fina apenas desvía), solo reflejo y brillo
    material = new THREE.MeshPhysicalNodeMaterial({
      name: "Lab_Shell",
      color: new THREE.Color("#ffffff"),
      roughness: 0.02,
      transparent: true,
      opacity: 0.06,
      clearcoat: 1,
      clearcoatRoughness: 0.01,
      specularIntensity: 1,
      depthWrite: false,
    });
    // el líquido: una estrella algo menor dentro de la carcasa
    const { inner, innerField } = cavity(params);
    const liquid = new THREE.Mesh(
      puffyStarGeometry(inner).geometry,
      // Azul profundo translúcido (no transmisión física: con absorción fuerte se tragaba las
      // partículas y sobre el fondo oscuro se veía gris). Se dibuja encima de las partículas y las
      // tiñe; más denso en los cantos, donde se ve más espesor.
      liquidMaterial(),
    );
    liquid.renderOrder = 1;
    extras.add(liquid);
    // polvo de estrellas que flota en el líquido (sin burbuja de aire: en una galaxia no pinta nada)
    const dust = stardustFill(innerField);
    extras.add(dust.object);
    update = dust.update;
  }
  return { material, extras, update: (dt, body) => update(dt, body), stats: update.stats, sim: update };
}
