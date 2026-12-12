// Materiales de los charms (MeshPhysicalNodeMaterial + TSL). Cada uno imita su material real:
// metal pulido, resina con barniz, acrílico transparente, gominola, y la caja de CD (poliestireno,
// disco con su rejilla de difracción y cinta de papel) el carrete de película (lata impresa) y el globo terráqueo (foto de la NASA).
// El brillo sale del entorno del estudio (scene.environment) y de las luces directas.
import * as THREE from "three/webgpu";
import {
  Fn,
  Loop,
  cameraPosition,
  color,
  dot,
  float,
  fwidth,
  length,
  materialEnvIntensity,
  max,
  min,
  mix,
  modelWorldMatrix,
  mx_noise_float,
  normalView,
  normalWorld,
  pmremTexture,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  smoothstep,
  step,
  texture,
  uniformArray,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

const linear = (hex) => new THREE.Color(hex);
// Ojo: vec3(new Color()) da negro en esta versión de TSL; los colores constantes van con color().
const tint = (hex) => color(linear(hex));

/**
 * Calcomanía de la bola 8 pintada en el shader: círculo marfil y un "8" de dos anillos (SDF), en
 * la cara que mira a `axis` (espacio local de la esfera). Nítida a cualquier distancia.
 */
function eightBallColor(axis = new THREE.Vector3(0.05, 0.16, 1).normalize()) {
  const R = THREE.MathUtils.degToRad(30);
  const right = new THREE.Vector3(0, 1, 0).cross(axis).normalize();
  const up = axis.clone().cross(right).normalize();
  const black = tint("#050506");
  const ivory = tint("#ece6d6");
  return Fn(() => {
    const n = positionLocal.normalize();
    const d = dot(n, vec3(axis));
    const q = vec2(dot(n, vec3(right)), dot(n, vec3(up))).div(Math.sin(R));
    const edge = max(fwidth(d), 1e-4);
    const rim = float(Math.cos(R));
    const disc = smoothstep(rim.sub(edge), rim.add(edge), d);
    // "8": anillo pequeño arriba y uno algo mayor abajo, tocándose en la cintura.
    const ring = (cx, cy, rx, ry) => q.sub(vec2(cx, cy)).div(vec2(rx, ry)).length().sub(1).abs().mul(Math.min(rx, ry));
    const g = min(ring(0, 0.255, 0.205, 0.19), ring(0, -0.2, 0.25, 0.235));
    const stroke = float(0.074);
    const aa = max(fwidth(g), 1e-4);
    const glyph = smoothstep(stroke.add(aa), stroke.sub(aa), g).mul(step(0, d));
    return mix(black, ivory, disc.mul(glyph.oneMinus()));
  })();
}

/**
 * Respuesta RGB (lineal) de una longitud de onda (nm): ajuste de Wyman, Sloan y Shirley (2013) de
 * las funciones del observador CIE 1931, pasado a sRGB lineal y sin negativos.
 */
function spectrumRGB(nm) {
  const g = (mu, s1, s2) => Math.exp(-0.5 * ((nm - mu) / (nm < mu ? s1 : s2)) ** 2);
  const X = 1.056 * g(599.8, 37.9, 31.0) + 0.362 * g(442.0, 16.0, 26.7) - 0.065 * g(501.1, 20.4, 26.2);
  const Y = 0.821 * g(568.8, 46.9, 40.5) + 0.286 * g(530.9, 16.3, 31.1);
  const Z = 1.217 * g(437.0, 11.8, 36.0) + 0.681 * g(459.0, 26.0, 13.8);
  return [
    Math.max(0, 3.2406 * X - 1.5372 * Y - 0.4986 * Z),
    Math.max(0, -0.9689 * X + 1.8758 * Y + 0.0415 * Z),
    Math.max(0, 0.0557 * X - 0.204 * Y + 1.057 * Z),
  ];
}

/** Longitudes de onda repartidas en el visible, con pesos RGB que suman blanco entre todas. */
function spectralSamples(count, from = 405, to = 695) {
  const nms = Array.from({ length: count }, (_, i) => from + ((i + 0.5) / count) * (to - from));
  const rgb = nms.map(spectrumRGB);
  const sum = [0, 1, 2].map((c) => rgb.reduce((t, w) => t + w[c], 0));
  return nms.map((nm, i) => ({ nm, weight: rgb[i].map((w, c) => w / sum[c]) }));
}

/**
 * Iridiscencia de un CD: la capa de aluminio lleva una pista en espiral de 1,6 µm de paso, una
 * rejilla de difracción cuyas líneas son círculos alrededor del centro. La luz que llega al ojo en
 * el orden m con longitud de onda λ viene de la dirección del reflejo especular desplazada m·λ/d a
 * lo largo del radio (en el plano del disco): por eso cada zona brillante del estudio se abre en un
 * abanico de colores a lo largo del radio y el disco muestra sus sectores de arcoíris, que giran al
 * moverlo, como en la foto. Se muestrea el entorno horneado (`env`) en esa dirección para varias λ
 * y los órdenes ±1 y ±2; el orden 0 (el espejo) lo pone el propio material metálico.
 *
 * Va en `emissiveNode` (se suma a la luz que ya calcula el material) y escala con la intensidad
 * del entorno. El disco tiene su origen en el centro, así que el radio sale de `positionLocal`.
 * Devuelve el nodo y la consulta al entorno (`env.value` se cambia si se vuelve a hornear).
 */
function cdDiffraction(environment, { pitch = 1600, blur = 0.08, orders = [[1, 0.4, 9], [2, 0.16, 6]] } = {}) {
  // Una entrada por (orden, signo, λ): desplazamiento en el plano y peso RGB. Todo en un bucle con
  // una sola consulta al entorno: cada pmremTexture ocupa un sampler y hay 16 por etapa.
  const shifts = [];
  const weights = [];
  for (const [m, efficiency, count] of orders) {
    for (const { nm, weight } of spectralSamples(count)) {
      for (const sign of [1, -1]) {
        shifts.push((sign * m * nm) / pitch);
        weights.push(new THREE.Vector3(...weight).multiplyScalar(efficiency * 0.5));
      }
    }
  }
  const shiftArray = uniformArray(shifts, "float");
  const weightArray = uniformArray(weights, "vec3");
  const L = vec3(0, 0, 1).toVar("cdLight");
  const env = pmremTexture(environment, L, float(blur));
  const node = Fn(() => {
    const n = normalWorld.toVar();
    const V = cameraPosition.sub(positionWorld).normalize();
    const R = V.negate().reflect(n);
    // dirección de la rejilla: el radio del disco en el mundo, dentro del plano tangente
    const radial = positionLocal.xy.div(max(length(positionLocal.xy), 1e-6));
    const gw = modelWorldMatrix.mul(vec4(radial, 0, 0)).xyz;
    const g = gw.sub(n.mul(dot(gw, n))).normalize().toVar();
    const Rt = R.sub(n.mul(dot(R, n))).toVar();
    const sum = vec3(0).toVar();
    Loop(shifts.length, ({ i }) => {
      const Lt = Rt.add(g.mul(shiftArray.element(i)));
      const t2 = dot(Lt, Lt);
      // más allá de 90° esa luz no existe (onda evanescente)
      L.assign(Lt.add(n.mul(max(float(1).sub(t2), 0).sqrt())));
      sum.addAssign(env.mul(weightArray.element(i)).mul(step(t2, 1)));
    });
    return sum.mul(materialEnvIntensity);
  })();
  return { node, env };
}

/** Papel de la cinta roja: rojo bermellón mate con fibras y algo gastado en el borde. */
function tapePaper() {
  const base = tint("#e8301a");
  const darker = tint("#b8170a");
  const worn = tint("#f06a4f");
  return Fn(() => {
    const p = positionLocal.mul(9000);
    const fibers = mx_noise_float(vec3(p.x.mul(0.35), p.y.mul(2.2), p.z)).mul(0.5).add(0.5);
    const blotch = mx_noise_float(positionLocal.mul(1800)).mul(0.5).add(0.5);
    const c = mix(darker, base, smoothstep(0.15, 0.85, fibers.mul(0.6).add(blotch.mul(0.4))));
    return mix(c, worn, smoothstep(0.78, 0.95, blotch).mul(0.35));
  })();
}

/**
 * Etiqueta impresa del carrete (verde y blanco, como un Fujicolor 200), pintada en un canvas que
 * envuelve el cilindro: u = 0,5 de frente y crece hacia +X (la boca está en u ≈ 0,76); arriba del
 * canvas = arriba del carrete. Los textos van girados 90° (se leen de arriba abajo), como en la
 * lata real. Posiciones medidas sobre la foto del usuario y pasadas de la proyección al ángulo.
 */
function filmLabelTexture() {
  const W = 2048;
  const H = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const green = "#14873a";
  const white = "#f5f5f1";
  const ink = "#141414";
  const sans = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
  const narrow = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';

  // Texto vertical centrado en la columna u, de y0 a y1 (px), con la altura de letra `cap` (px).
  const vtext = (text, u, y0, y1, cap, { font = sans, weight = 900, fill = ink, fit = true } = {}) => {
    ctx.save();
    ctx.translate(u * W, (y0 + y1) / 2);
    ctx.rotate(Math.PI / 2);
    ctx.font = `${weight} ${cap / 0.72}px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = fill;
    const w = ctx.measureText(text).width;
    if (fit) ctx.scale((y1 - y0) / w, 1);
    ctx.fillText(text, 0, cap * 0.04);
    ctx.restore();
  };
  // Marco vertical de u0 a u1.
  const box = (u0, u1, y0, y1, line) => {
    ctx.strokeStyle = ink;
    ctx.lineWidth = line;
    ctx.strokeRect(u0 * W, y0, (u1 - u0) * W, y1 - y0);
  };

  ctx.fillStyle = green;
  ctx.fillRect(0, 0, W, H);

  // Frente: panel blanco a la izquierda, "FUJIFILM" grande en el verde a la derecha.
  ctx.fillStyle = white;
  ctx.fillRect(0.325 * W, 0, 0.203 * W, H);
  vtext("FUJIFILM", 0.614, 84, 960, 180, { fill: white });
  vtext("200", 0.506, 358, 528, 64, { font: sans });
  box(0.429, 0.465, 176, 854, 5);
  vtext("FILM FOR COLOR PRINTS", 0.447, 205, 825, 40, { font: narrow, weight: 700 });
  box(0.355, 0.386, 528, 790, 3);
  vtext("CN-16 | C-41 | ISO 200", 0.3705, 545, 773, 19, { font: narrow, weight: 700 });
  vtext("135-36  ·  24×36 mm  ·  DX", 0.398, 470, 850, 12, { font: narrow, weight: 400 });

  // Detrás de la boca: código DX (cuadros de metal y pintura) en una franja clara.
  ctx.fillStyle = "#cfd2d4";
  ctx.fillRect(0.80 * W, 120, 0.05 * W, 784);
  ctx.fillStyle = ink;
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 2; j++) if ((i * 7 + j * 3) % 5 < 2 || (i + j) % 2 === 0) ctx.fillRect((0.80 + j * 0.025) * W, 120 + i * 65.3, 0.025 * W, 65.3);
  }

  // Dorso: otra banda blanca con la marca de la película y la sensibilidad grande.
  ctx.fillStyle = white;
  ctx.fillRect(0.0 * W, 0, 0.11 * W, H);
  vtext("FUJICOLOR", 0.04, 120, 600, 70, { font: sans });
  vtext("200", 0.085, 650, 900, 80, { font: sans, fill: green });
  vtext("FUJIFILM", 0.2, 140, 900, 120, { fill: white });
  vtext("36 EXP.", 0.29, 380, 640, 46, { font: sans, fill: white });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * @param {THREE.Texture | null} environment  el entorno PMREM de la escena (para la iridiscencia
 *   del CD); `update` lo mantiene al día si el estudio se vuelve a hornear.
 */
export function createCharmMaterials(environment = null) {
  const physical = (o) => new THREE.MeshPhysicalNodeMaterial(o);

  // Metales: cromo de joyería (muy reflectante) y acero de los herrajes, algo más mate.
  const chrome = physical({ name: "Charm_Chrome", color: linear("#efede8"), metalness: 1, roughness: 0.09 });
  // Acero inoxidable pulido de las anillas y la cadena: reflejo casi de espejo (no más liso: en
  // alambres de 0,5 mm un reflejo perfecto parpadea al moverse).
  const steel = physical({ name: "Charm_Steel", color: linear("#f2f0ec"), metalness: 1, roughness: 0.09 });
  const steelRing = physical({ name: "Charm_SplitRing", color: linear("#efede8"), metalness: 1, roughness: 0.1 });

  // Bola 8: resina negra con barniz grueso y la calcomanía.
  const eightBall = physical({
    name: "Charm_EightBall",
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.035,
    ior: 1.5,
  });
  eightBall.colorNode = eightBallColor();

  // Dado transparente: acrílico pulido (IOR 1,49) con un leve tinte frío y algo de dispersión.
  // La transmisión solo refracta lo opaco (la cadena, la bola 8, los puntos): lo que está detrás y
  // también es transmisivo (la caja de CD, la estrella) no entra en esa captura y el dado lo tapaba
  // entero. Con `opacity` < 1 el dado se mezcla además con lo que ya está dibujado detrás.
  const clearAcrylic = physical({
    name: "Charm_ClearAcrylic",
    color: linear("#ffffff"),
    roughness: 0.035,
    transmission: 1,
    transparent: true,
    opacity: 0.72,
    thickness: 0.05,
    ior: 1.49,
    attenuationColor: linear("#173a9c"),
    attenuationDistance: 0.25,
    dispersion: 0.25,
    specularIntensity: 1,
  });
  // Pintura de los puntos (los del fondo se ven a través del dado).
  const pipPaint = physical({ name: "Charm_PipPaint", color: linear("#f7f7f5"), roughness: 0.45, side: THREE.DoubleSide });

  // Caja de CD: poliestireno cristal (IOR 1,59) pulido de molde, con un brillo de espejo. Sin
  // rugosidad ni grosor de refracción: lo de dentro se ve nítido (con rugosidad la transmisión lo
  // emborronaba como plástico esmerilado). Un barniz sin rugosidad duplica el reflejo, y el entorno
  // reflejado va más fuerte que en el resto (envMapIntensity): con el estudio oscuro, un plástico
  // con un 5 % de reflejo apenas se veía.
  const casePlastic = physical({
    name: "Charm_CasePlastic",
    color: linear("#ffffff"),
    roughness: 0,
    transmission: 1,
    transparent: true,
    opacity: 0.6,
    thickness: 0,
    ior: 1.59,
    attenuationColor: linear("#d8e6ee"),
    attenuationDistance: 0.1,
    specularIntensity: 1,
    clearcoat: 1,
    clearcoatRoughness: 0,
    envMap: environment,
    envMapIntensity: 2.6,
  });
  // Roseta de la bandeja: el mismo plástico, translúcido y lechoso.
  const trayHub = physical({
    name: "Charm_TrayHub",
    color: linear("#f4f6f8"),
    roughness: 0.3,
    transmission: 0.2,
    thickness: 0.01,
    ior: 1.59,
    sheen: 0.5,
    sheenRoughness: 0.4,
    sheenColor: linear("#ffffff"),
  });

  // Disco: aluminio bajo policarbonato. El espejo (orden 0) es el metal, algo más oscuro que el
  // cromo porque parte de la luz se va a los órdenes de difracción, con la laca del policarbonato
  // encima; el arcoíris lo añade cdDiffraction.
  // (un cubo vacío mientras no haya entorno: PMREMNode lo da por "no listo" y no muestrea nada)
  const { node: diffraction, env } = cdDiffraction(environment ?? new THREE.CubeTexture());
  const cdData = physical({
    name: "Charm_CdData",
    color: linear("#b9bdc2"),
    metalness: 1,
    roughness: 0.07,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
  });
  cdData.emissiveNode = diffraction;
  // Anillo de apilado del disco: policarbonato ahumado, casi negro y brillante.
  const cdRing = physical({
    name: "Charm_CdRing",
    color: linear("#0c0e12"),
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  });

  // Cinta roja: papel adhesivo mate.
  const tape = physical({ name: "Charm_Tape", roughness: 0.62, sheen: 0.4, sheenRoughness: 0.6, sheenColor: linear("#ff9a80") });
  tape.colorNode = tapePaper();

  // Carrete: lata de acero con la etiqueta impresa y barnizada, tapas pintadas de negro brillante,
  // bobina de plástico negro y el terciopelo de la boca.
  const labelMap = filmLabelTexture();
  const filmLabel = physical({
    name: "Charm_FilmLabel",
    map: labelMap,
    roughness: 0.32,
    clearcoat: 0.8,
    clearcoatRoughness: 0.08,
  });
  const capPaint = physical({
    name: "Charm_CapPaint",
    color: linear("#0b0b0c"),
    roughness: 0.25,
    metalness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });
  const spoolPlastic = physical({ name: "Charm_SpoolPlastic", color: linear("#101012"), roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.2 });
  const felt = physical({
    name: "Charm_Felt",
    color: linear("#3a1416"),
    roughness: 1,
    sheen: 1,
    sheenRoughness: 0.55,
    sheenColor: linear("#b05a54"),
  });

  // Globo terráqueo: bola de resina con la Blue Marble de la NASA impresa (relieve y fondo marino,
  // diciembre de 2004, dominio público; public/textures/earth.webp, 2048 x 1024) y barnizada, con
  // un halo azul de atmósfera en el borde. Bajo el barniz el mar es liso y la tierra mate: el mar
  // se reconoce en la propia imagen porque es mucho más azul que rojo o verde (el hielo, blanco,
  // no lo es).
  const earthMap = new THREE.TextureLoader().load("/textures/earth.webp");
  earthMap.colorSpace = THREE.SRGBColorSpace;
  earthMap.anisotropy = 8;
  const earth = physical({
    name: "Charm_Earth",
    map: earthMap,
  });
  const ground = texture(earthMap);
  const water = smoothstep(1.25, 1.7, ground.b.div(max(max(ground.r, ground.g), 1e-3)));
  earth.roughnessNode = mix(float(0.6), float(0.12), water);
  const facing = dot(normalView, positionViewDirection).clamp(0, 1);
  earth.emissiveNode = tint("#3f86ff").mul(pow(facing.oneMinus(), 3.5)).mul(0.55);

  // Estrella puffy: acrílico tipo gominola, brillante, rosa intenso donde es más gruesa. Algo de
  // difusa (transmisión 0,7) para que conserve el color delante del fondo oscuro.
  const jelly = physical({
    name: "Charm_Jelly",
    color: linear("#ffffff"),
    roughness: 0.12,
    transmission: 0.9,
    thickness: 0.035,
    ior: 1.5,
    attenuationColor: linear("#ff2e86"),
    attenuationDistance: 0.035,
    specularIntensity: 1,
  });

  const all = { chrome, steel, steelRing, eightBall, clearAcrylic, pipPaint, jelly, casePlastic, trayHub, cdData, cdRing, tape, filmLabel, capPaint, spoolPlastic, felt, earth };
  return {
    ...all,
    /** Sigue al entorno de la escena (se vuelve a hornear al ajustar el estudio). */
    update(environment) {
      if (!environment || env.value === environment) return;
      env.value = environment;
      casePlastic.envMap = environment;
    },
    dispose() {
      for (const m of Object.values(all)) m.dispose();
      labelMap.dispose();
      earthMap.dispose();
    },
  };
}
