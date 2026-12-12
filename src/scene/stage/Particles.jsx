// Polvo en suspensión detrás del PSP (TSL): un único Sprite instanciado cuyo vértice calcula todo
// en la GPU a partir de instanceIndex (posición, deriva, parpadeo, tamaño). No hay búferes ni
// cómputo en la CPU: solo un uniform de tiempo.
//
// Vive en el mundo (no en pantalla) detrás de la consola, así que el zoom de la cámara le da
// paralaje y el PSP lo tapa con el depth test. El color sale del tema normalizado a brillo 1 y
// mezclado con blanco: con temas oscuros (Índigo) o claros (Ámbar) se ve igual de tenue.
import { useEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  Fn,
  PI2,
  exp,
  float,
  fract,
  hash,
  instanceIndex,
  length,
  max,
  mix,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
} from "three/tsl";
import { REDUCED_MOTION } from "../../utils/motion.js";
import { FRAME, useTick } from "../frame.js";
import { useStage } from "./context.js";

/** Caja de las partículas (mundo): detrás del PSP y holgada para el zoom más alejado. */
const BOX = { x: 16, y: 8, centerY: 0.1, zNear: -1.4, zFar: -8 };

/**
 * @param {object} o
 * @param {object} o.theme uniform(Color) del tema
 * @param {object} o.time uniform(float) segundos
 * @param {object} o.intensity uniform(float) brillo máximo (lineal)
 */
function particleMaterial({ theme, time, intensity }) {
  const material = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Números aleatorios fijos por partícula.
  const rand = (k) => hash(instanceIndex.mul(7).add(k));
  const seed = vec3(rand(0), rand(1), rand(2));
  const speed = rand(3); // 0..1
  const phase = rand(4).mul(PI2);
  const big = rand(5);

  // Profundidad 0 (cerca) .. 1 (lejos), algo sesgada hacia el fondo (más motas tenues que nítidas).
  const depth = seed.z.pow(0.8);
  // Sube despacio y da la vuelta; el borde de la vuelta se desvanece (sin saltos).
  const rise = fract(seed.y.add(time.mul(speed.mul(0.006).add(0.004))));
  const wander = sin(time.mul(speed.mul(0.25).add(0.08)).add(phase));

  material.positionNode = vec3(
    seed.x.sub(0.5).mul(BOX.x).add(wander.mul(0.12)),
    rise.sub(0.5).mul(BOX.y).add(BOX.centerY),
    mix(float(BOX.zNear), float(BOX.zFar), depth),
  );

  // Tamaño en unidades de mundo, crecido con la distancia a la cámara (×2,6 de la caja cercana a la
  // lejana) para que en pantalla midan casi lo mismo: la profundidad la da la opacidad, y las del
  // fondo no bajan de 1 px en pantallas pequeñas. Casi todas motas finas, alguna algo mayor.
  material.scaleNode = mix(0.011, 0.024, big.pow(5)).mul(mix(1.0, 2.6, depth));

  const tint = Fn(() => {
    const t = vec3(theme);
    const peak = max(t.x, max(t.y, t.z)).max(0.05);
    return mix(vec3(0.82, 0.88, 1.0), t.div(peak), 0.55);
  })();

  material.colorNode = tint.mul(intensity);
  material.opacityNode = Fn(() => {
    // Mota suave: núcleo gaussiano que llega a 0 en el borde del sprite.
    const d = length(uv().sub(0.5)).mul(2.0);
    const disc = exp(d.mul(d).mul(-6.0)).mul(smoothstep(0.7, 1.0, d).oneMinus());
    const edges = smoothstep(0.0, 0.12, rise).mul(smoothstep(0.88, 1.0, rise).oneMinus());
    const twinkle = sin(time.mul(speed.mul(1.2).add(0.4)).add(phase.mul(3.0))).mul(0.35).add(0.65);
    // La profundidad se lee en la opacidad: las cercanas nítidas, las del fondo casi invisibles.
    // Las grandes son algo más tenues (bokeh).
    const air = mix(1.0, 0.15, depth);
    const bokeh = mix(1.0, 0.6, big.pow(5));
    return disc.mul(edges).mul(twinkle).mul(air).mul(bokeh);
  })();

  return material;
}

/**
 * @param {object} props
 * @param {number} [props.count] número de partículas
 * @param {number} [props.intensity] brillo máximo (lineal, antes del tono)
 */
export function Particles({ count = 240, intensity = 0.1 }) {
  const { themeColor } = useStage();

  const { sprite, time, strength } = useMemo(() => {
    const time = uniform(0);
    const strength = uniform(intensity);
    const sprite = new THREE.Sprite(particleMaterial({ theme: themeColor, time, intensity: strength }));
    sprite.count = count;
    sprite.frustumCulled = false; // las posiciones salen del shader
    sprite.renderOrder = -1; // antes que el resto de transparentes (charco de luz, vidrio)
    return { sprite, time, strength };
  }, [themeColor, count]); // intensity cambia abajo sin recrear el material

  useEffect(() => {
    strength.value = intensity;
  }, [strength, intensity]);

  useEffect(() => () => sprite.material.dispose(), [sprite]);

  // Con «reducir movimiento» se quedan quietas (y sin parpadeo).
  useTick((dt) => {
    if (!REDUCED_MOTION) time.value += dt;
  }, FRAME.screen);

  return <primitive object={sprite} />;
}
