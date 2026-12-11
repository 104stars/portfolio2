// Vidrio protector de la pantalla del PSP (TSL).
//
// - Huellas, grasa y rastros de limpieza: el artista los pintó en la rugosidad del atlas, bajo la
//   pantalla. Blender conserva esas UV como TEXCOORD_1 y optimize-model.mjs recorta esa zona en 4k
//   (PSP_Screen_Glass). Solo cambian el reflejo (rugosidad del barniz): la imagen no se emborrona.
// - Polvo: motas procedurales diminutas que solo aparecen al acercarse (filtradas con fwidth).
// - Profundidad: el LCD está ~1 mm por debajo del vidrio -> paralaje de la imagen y del marco.
// - Fresnel: la luz del LCD atraviesa el vidrio (1 - F) y el panel pierde algo de brillo en ángulo.
//
// La pantalla se crea antes de cargar el GLB: los mapas empiezan con texturas neutras y se
// rellenan con layer.setMaps() (src/scene/psp/loadPsp.js lo hace desde onBeforeRender de la malla Screen,
// sin depender de singletons de módulo).
import * as THREE from "three/webgpu";
import {
  Fn,
  cameraPosition,
  clamp,
  dot,
  float,
  floor,
  fract,
  fwidth,
  hash,
  length,
  max,
  mix,
  modelWorldMatrixInverse,
  normalView,
  normalize,
  positionViewDirection,
  positionWorld,
  pow,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec4,
} from "three/tsl";

function solidTexture(value) {
  const t = new THREE.DataTexture(new Uint8Array([value, value, value, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/**
 * Capa de vidrio: mapas (texturas neutras hasta que llega el GLB), ajustes y nodos TSL.
 * @returns {{
 *   maps: object, wear: object, setMaps: (maps: object) => void,
 *   dust: (st: Node) => Node, roughness: (dust: Node) => Node, haze: () => Node,
 *   parallax: (st: Node) => Node, transmission: () => Node, occlusion: Node
 * }}
 */
export function createGlassLayer() {
  const maps = {
    /** Rugosidad estirada del atlas bajo la pantalla (G), con su KHR_texture_transform. */
    roughness: texture(solidTexture(0), uv(1)).setUpdateMatrix(true),
    /** AO del cuerpo leída con las UV del atlas: sombra suave del marco sobre el vidrio. */
    occlusion: texture(solidTexture(255), uv(1)),
    roughnessFactor: uniform(1),
    /** Tamaño del display en unidades de escena (ancho, alto). */
    displaySize: uniform(new THREE.Vector2(0.94, 0.53)),
  };

  /** Ajustes (uniforms: se pueden cambiar en caliente). */
  const wear = {
    /** Rugosidad del vidrio limpio en el mapa (por debajo no hay huella). */
    clean: uniform(0.104),
    /** Ganancia de huellas/manchas. */
    smudge: uniform(1.6),
    /** Rugosidad del vidrio limpio. */
    polish: uniform(0.016),
    /** Cantidad de polvo (0 = sin motas). */
    dust: uniform(1),
    /** Profundidad efectiva del LCD bajo el vidrio (unidades de escena; 0.01 = 1 mm). */
    depth: uniform(0.009),
    /** Velo de la grasa (albedo que añade una huella; se nota con la pantalla apagada). */
    haze: uniform(0.0025),
    /**
     * Fuerza del reflejo del vidrio (escala el clearcoat; 1 = Fresnel físico, F0 0.04). Es el ajuste
     * equivalente a envMapIntensity, que en NodeMaterial solo afecta a material.envMap y no al
     * scene.environment que usa esta escena.
     */
    reflection: uniform(0.9),
  };

  let current = null;
  const setMaps = (m) => {
    if (!m || m === current) return;
    current = m;
    if (m.roughnessMap) maps.roughness.value = m.roughnessMap;
    if (m.aoMap) maps.occlusion.value = m.aoMap;
    maps.roughnessFactor.value = m.roughnessFactor ?? 1;
    if (m.displaySize) maps.displaySize.value.copy(m.displaySize);
  };

  /**
   * Motas de polvo: una por celda (con probabilidad baja), radio de décimas de milímetro.
   * Se desvanecen cuando la mota mide menos de ~1.5 px para no producir parpadeo.
   */
  const dust = Fn(([st]) => {
    const mm = st.mul(maps.displaySize).mul(100); // milímetros sobre el display (1 unidad = 10 cm)
    const c = mm.div(1.4);
    const id = floor(c);
    const f = fract(c);
    const seed = id.x.add(id.y.mul(1543));
    const h1 = hash(seed);
    const h2 = hash(seed.add(7919 * 211));
    const h3 = hash(seed.add(104729 * 37));
    const present = smoothstep(0.955, 0.965, h1); // ~4 % de las celdas
    const center = vec2(h2, h3).mul(0.7).add(0.15);
    const radius = h2.mul(h3).mul(0.09).add(0.03); // en celdas: ~0.04-0.17 mm
    const aa = max(fwidth(c.x), 1e-4);
    const speck = smoothstep(radius.add(aa), radius.sub(aa), length(f.sub(center)));
    const visible = smoothstep(0.8, 0.35, aa.div(radius));
    return speck.mul(present).mul(visible).mul(wear.dust);
  });

  /** Cuánta grasa hay (rugosidad del mapa por encima del vidrio limpio). */
  const grime = Fn(() => max(maps.roughness.g.mul(maps.roughnessFactor).sub(wear.clean), 0));

  /** Rugosidad del vidrio a partir del mapa de huellas (+ motas de polvo). */
  const roughness = Fn(([dustMask]) =>
    clamp(wear.polish.add(grime().mul(wear.smudge)).add(dustMask.mul(0.5)), 0.012, 0.6),
  );

  /** Albedo que añade la película de grasa (dispersión): manchas grises sobre el negro. */
  const haze = Fn(() => smoothstep(0.01, 0.06, grime()).mul(wear.haze));

  /**
   * UV del LCD vistas a través del vidrio: el panel está `depth` por debajo, así que al mirar en
   * ángulo la imagen se desplaza (y el marco tapa un borde). Dirección de vista en el espacio
   * local de la pantalla (u -> +X, v -> -Y, normal -> +Z).
   */
  const parallax = Fn(([st]) => {
    const V = normalize(modelWorldMatrixInverse.mul(vec4(cameraPosition.sub(positionWorld), 0)).xyz);
    const tangential = vec2(V.x, V.y.negate()).div(max(V.z, 0.3));
    return st.sub(tangential.mul(wear.depth).div(maps.displaySize));
  });

  /**
   * Luz del LCD que sale por el vidrio: transmisión de Fresnel por las dos caras (1 - F)^2 y caída
   * suave del brillo del panel TFT fuera del eje.
   */
  const transmission = Fn(() => {
    const NdotV = clamp(dot(normalView, positionViewDirection), 0, 1);
    const F = float(0.04).add(float(0.96).mul(pow(NdotV.oneMinus(), 5)));
    // Relativa a la incidencia normal: el brillo de frente no cambia (lo calibra la exposición).
    const t = F.oneMinus().div(0.96);
    return t.mul(t).mul(mix(0.8, 1.0, smoothstep(0.15, 0.85, NdotV)));
  });

  return { maps, wear, setMaps, dust, roughness, haze, parallax, transmission, occlusion: maps.occlusion.r };
}
