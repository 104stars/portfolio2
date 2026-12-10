// Plástico negro lacado del PSP con desgaste (TSL).
//
// Modelo físico: pintura negra (capa base, especular débil y algo mate) bajo un barniz
// transparente (clearcoat, IOR 1.5). El barniz es lo que da el reflejo nítido "piano black" y es
// también donde viven las huellas, la grasa, los rastros de limpieza y las rayas finas: todo eso
// está pintado en el canal de rugosidad del ORM original, así que la rugosidad del barniz se
// deriva de ese mapa (antes el barniz tenía rugosidad uniforme 0.07 y tapaba ese detalle).
//
// El mapa llega con el contraste estirado (tools/optimize-model.mjs): rugosidad = G * factor.
// Un valor saturado (G = 1) es una zona rugosa de verdad (rejilla del altavoz, ranuras) -> 1.
import { clamp, float, length, max, mix, normalMap, smoothstep, step, texture, uniform, uv, vec3 } from "three/tsl";

/** Ajustes del desgaste (uniforms: se pueden cambiar en caliente desde la consola). */
export const plasticWear = {
  /** Rugosidad del plástico limpio en el mapa (por debajo no hay huella). */
  clean: uniform(0.084),
  /** Ganancia de las huellas/manchas sobre la rugosidad del barniz. */
  smudge: uniform(1.8),
  /** Rugosidad del barniz en las zonas limpias (pulido). */
  polish: uniform(0.03),
  /** Rugosidad extra en cantos y relieves (micro-rayas del uso), detectados en el mapa de normales. */
  edge: uniform(0.07),
  /** Especular de la pintura bajo el barniz (poco contraste de índice entre barniz y pintura). */
  baseSpecular: uniform(0.3),
  /**
   * Velo de la grasa: la película de una huella dispersa un poco de luz (albedo ~0.5 %), por eso
   * las manchas se ven grises aunque no reflejen una caja de luz. Solo en las manchas; 0 = apagado.
   */
  haze: uniform(0.008),
};

/**
 * Nodos de superficie del cuerpo.
 * @param {object} maps
 * @param {THREE.Texture} maps.map - color base (sRGB)
 * @param {THREE.Texture} maps.mrMap - metal/rugosidad (G = rugosidad estirada, B = metal)
 * @param {THREE.Texture} maps.normalMap
 * @param {THREE.Vector2} maps.normalScale
 * @param {number} maps.roughnessFactor - 1/k del estiramiento (roughnessFactor del glTF)
 */
export function plasticSurface({ map, mrMap, normalMap: nMap, normalScale, roughnessFactor = 1 }) {
  const W = plasticWear;
  const st = uv();

  const mr = texture(mrMap, st);
  const stored = mr.g;
  const rough = mix(stored.mul(roughnessFactor), float(1), step(0.996, stored));
  const metal = mr.b;

  const nTex = texture(nMap, st);
  const normal = normalMap(nTex, uniform(normalScale));
  // Biseles y relieves: donde el mapa de normales se aparta de (0, 0, 1).
  const bevel = smoothstep(0.06, 0.4, length(nTex.xy.mul(2).sub(1)));

  // Barniz solo en el plástico brillante (no en el anillo metálico ni en gomas/rejillas).
  const coat = smoothstep(0.42, 0.26, rough).mul(metal.oneMinus());
  // Cuánta grasa: lo que el mapa sube sobre el plástico limpio, comprimido arriba para que las
  // zonas muy sobadas (la tapa trasera) no acaben como mármol.
  const excess = max(rough.sub(W.clean), 0);
  const grime = excess.div(excess.mul(4).add(1));
  const coatRoughness = clamp(W.polish.add(grime.mul(W.smudge)).add(bevel.mul(W.edge)), 0.02, 0.6);
  const smudgeMask = smoothstep(0.012, 0.07, grime).mul(coat);
  const base = map ? texture(map, st).rgb : vec3(0.02);

  return {
    color: base.add(smudgeMask.mul(W.haze)),
    normal,
    metalness: metal,
    // Bajo el barniz la pintura es más mate; fuera del barniz se usa el mapa tal cual.
    roughness: mix(rough, clamp(rough.add(0.2), 0, 1), coat),
    specularIntensity: mix(float(1), W.baseSpecular, coat),
    clearcoat: coat,
    clearcoatRoughness: coatRoughness,
    wear: W,
  };
}
