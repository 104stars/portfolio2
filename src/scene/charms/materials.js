// Materiales de los charms (MeshPhysicalNodeMaterial + TSL). Cada uno imita su material real:
// metal pulido, resina con barniz, acrílico transparente y esmerilado, gominola, ónix y perla.
// El brillo sale del entorno del estudio (scene.environment) y de las luces directas.
import * as THREE from "three/webgpu";
import { Fn, color, dot, float, fwidth, max, min, mix, positionLocal, smoothstep, step, texture, uv, vec2, vec3 } from "three/tsl";

const linear = (hex) => new THREE.Color(hex);
// Ojo: vec3(new Color()) da negro en esta versión de TSL; los colores constantes van con color().
const tint = (hex) => color(linear(hex));

/**
 * Atlas de números del d20: 5x5 celdas, números 1..20 en las 20 primeras (blanco sobre negro).
 * El 6 y el 9 llevan un guion debajo, como en los dados reales.
 */
function digitAtlas() {
  const size = 1024;
  const cell = size / 5;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let n = 1; n <= 20; n++) {
    const col = (n - 1) % 5;
    const row = Math.floor((n - 1) / 5);
    const cx = (col + 0.5) * cell;
    const cy = (row + 0.5) * cell;
    const text = String(n);
    ctx.font = `750 ${Math.round(cell * (text.length > 1 ? 0.33 : 0.38))}px "Manrope Variable", sans-serif`;
    ctx.fillText(text, cx, cy + cell * 0.02);
    if (n === 6 || n === 9) ctx.fillRect(cx - cell * 0.07, cy + cell * 0.19, cell * 0.14, cell * 0.035);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}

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

export function createCharmMaterials() {
  const physical = (o) => new THREE.MeshPhysicalNodeMaterial(o);

  // Metales: cromo de joyería (muy reflectante) y acero de los herrajes, algo más mate.
  const chrome = physical({ name: "Charm_Chrome", color: linear("#efede8"), metalness: 1, roughness: 0.09 });
  // Acero inoxidable pulido de las anillas y la cadena: reflejo casi de espejo (no más liso: en
  // alambres de 0,5 mm un reflejo perfecto parpadea al moverse).
  const steel = physical({ name: "Charm_Steel", color: linear("#f2f0ec"), metalness: 1, roughness: 0.055 });
  const steelRing = physical({ name: "Charm_SplitRing", color: linear("#efede8"), metalness: 1, roughness: 0.065 });

  // Bola 8: resina negra con barniz grueso y la calcomanía.
  const eightBall = physical({
    name: "Charm_EightBall",
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.035,
    ior: 1.5,
  });
  eightBall.colorNode = eightBallColor();

  // Dado transparente: acrílico pulido (IOR 1,49) con un leve tinte frío y algo de dispersión.
  const clearAcrylic = physical({
    name: "Charm_ClearAcrylic",
    color: linear("#ffffff"),
    roughness: 0.035,
    transmission: 1,
    thickness: 0.05,
    ior: 1.49,
    attenuationColor: linear("#e6eeff"),
    attenuationDistance: 0.25,
    dispersion: 0.25,
    specularIntensity: 1,
  });
  // Pintura de los puntos (los del fondo se ven a través del dado).
  const pipPaint = physical({ name: "Charm_PipPaint", color: linear("#d21b2e"), roughness: 0.45, side: THREE.DoubleSide });

  // d20: acrílico esmerilado lila con números dorados, opacos y metálicos. El esmerilado dispersa
  // la luz dentro de la pieza: con transmisión pura se vería solo el fondo oscuro a través, así que
  // parte de la luz se queda como difusa lechosa (transmisión 0,6).
  const atlas = digitAtlas();
  const frostedAcrylic = physical({
    name: "Charm_FrostedAcrylic",
    roughness: 0.46,
    transmission: 1,
    thickness: 0.06,
    ior: 1.49,
    attenuationColor: linear("#a98cff"),
    attenuationDistance: 0.07,
  });
  const ink = texture(atlas, uv()).r;
  frostedAcrylic.colorNode = mix(tint("#e4d8ff"), tint("#e0b25a"), ink);
  frostedAcrylic.metalnessNode = ink;
  frostedAcrylic.roughnessNode = mix(float(0.46), float(0.28), ink);
  frostedAcrylic.transmissionNode = ink.oneMinus().mul(0.6);

  // Estrella puffy: acrílico tipo gominola, brillante, rosa intenso donde es más gruesa. Algo de
  // difusa (transmisión 0,7) para que conserve el color delante del fondo oscuro.
  const jelly = physical({
    name: "Charm_Jelly",
    color: linear("#ff8fc0"),
    roughness: 0.12,
    transmission: 0.7,
    thickness: 0.035,
    ior: 1.5,
    attenuationColor: linear("#ff2e86"),
    attenuationDistance: 0.035,
    specularIntensity: 1,
  });

  // Cuentas: ónix (vidrio negro pulido) y perla (nácar iridiscente con brillo sedoso).
  const onyx = physical({ name: "Charm_Onyx", color: linear("#070708"), roughness: 0.05, ior: 1.6, clearcoat: 1, clearcoatRoughness: 0.02 });
  const pearl = physical({
    name: "Charm_Pearl",
    color: linear("#f3ede3"),
    roughness: 0.24,
    iridescence: 0.85,
    iridescenceIOR: 1.45,
    iridescenceThicknessRange: [180, 520],
    sheen: 0.5,
    sheenColor: linear("#ffdbe8"),
    sheenRoughness: 0.4,
    clearcoat: 0.6,
    clearcoatRoughness: 0.12,
  });

  const all = { chrome, steel, steelRing, eightBall, clearAcrylic, pipPaint, frostedAcrylic, jelly, onyx, pearl };
  return {
    ...all,
    dispose() {
      for (const m of Object.values(all)) m.dispose();
      atlas.dispose();
    },
  };
}
