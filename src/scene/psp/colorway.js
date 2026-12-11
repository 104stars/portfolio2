// Color de la carcasa (negro piano / blanco cerámico) con cambio animado: "pintura de luz".
//
// Las dos variantes viven en el mismo GLB (KHR_materials_variants, ver tools/optimize-model.mjs)
// y comparten geometría, AO, rugosidad y normales: solo cambia el atlas de color. El material del
// cuerpo muestrea los dos atlas y los mezcla con `whiteness` (src/shaders/wear-plastic.js), así
// que cambiar de color solo mueve uniforms: no se cambia de material (no se recompila ningún
// pipeline) ni se sube nada a la GPU. Se puede alternar sin parar sin que cueste nada.
//
// La transición (la consola no se mueve):
//   - La pintura nueva brota del marco de la pantalla, cubre el frente y termina doblando los
//     cantos; por detrás nace en el disco del UMD (ver `paintDistance`). El frente se deforma con
//     ruido fractal 3D para que sea orgánico.
//   - El borde es un filo de luz iridiscente, teñido con el color del tema, con destellos. Es
//     emisivo, así que el bloom lo hace brillar.
//   - Justo detrás del frente la pintura está "fresca": barniz de espejo y sin huellas, que se
//     asienta en un instante.
// Si se pide otro cambio a mitad, todo se invierte desde donde está, sin saltos: el frente vuelve
// hacia la pantalla. Con "reducir movimiento" es un fundido de 0,45 s.
import * as THREE from "three/webgpu";
import {
  abs,
  clamp,
  cos,
  dot,
  fract,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalView,
  positionView,
  positionWorld,
  pow,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { easeInOutCubic } from "../../utils/anim.js";

export const COLORWAYS = ["Negro", "Blanco"];

const TAU = Math.PI * 2;
// Medidas del frente, en fracciones del recorrido (del marco de la pantalla al canto más lejano).
const WIDTH = 0.035; // medio ancho de la mezcla entre colores
const NOISE_AMP = 0.07; // cuánto se deforma el frente
const NOISE_FREQ = 4.2; // frecuencia del ruido (por unidad del modelo; 1 unidad = 10 cm)
const WET = 0.16; // ancho de la franja de pintura fresca
const PAD = WIDTH + NOISE_AMP * 1.2; // el frente empieza y acaba fuera de la carcasa

/**
 * Cuándo llega la pintura a cada punto (nodo TSL, en unidades del modelo). Frente: distancia en XY
 * al rectángulo de la pantalla, más la profundidad al bajar por los cantos. Dorso: distancia al
 * centro del UMD (escalada para que termine a la vez que los cantos) más el grosor; en el centro
 * del dorso coinciden los dos caminos.
 */
function paintDistance(p, u) {
  const q = abs(p.sub(u.origin));
  const T = u.thickness;
  const depth = max(u.origin.z.sub(p.z), 0);
  const front = length(max(q.xy.sub(u.halfSize.xy), 0)).add(depth);
  const back = length(p.xy.sub(u.umd)).mul(u.backScale).add(T);
  return mix(front, back, smoothstep(T.mul(0.55), T.mul(0.95), depth));
}

export class Colorway {
  constructor({ index = 0, reducedMotion = false, duration = reducedMotion ? 0.45 : 1.5, tint = null } = {}) {
    this.index = index === 1 ? 1 : 0;
    this.duration = duration;
    this.phase = 1; // 0..1 lineal; `progress` es su versión suavizada
    this.root = null;

    const w = this.index;
    const u = (this.u = {
      from: uniform(w),
      to: uniform(w),
      progress: uniform(1),
      flip: uniform(0),
      time: uniform(0),
      spatial: uniform(reducedMotion ? 0 : 1), // 1 = pintura de luz, 0 = fundido uniforme
      toModel: uniform(new THREE.Matrix4()),
      origin: uniform(new THREE.Vector3()), // centro de la pantalla (espacio del modelo)
      halfSize: uniform(new THREE.Vector3()), // semiejes del rectángulo de la pantalla
      thickness: uniform(0.2), // de la pantalla al dorso
      umd: uniform(new THREE.Vector2()), // centro del disco del UMD (XY del modelo)
      backScale: uniform(1),
      invRange: uniform(1),
      /** Intensidad del filo de luz y los destellos. */
      glow: uniform(1),
      /** Ganancia del atlas blanco (ajuste fino de exposición). */
      whiteGain: uniform(1),
    });

    const p = u.toModel.mul(vec4(positionWorld, 1)).xyz;
    const warp = mx_fractal_noise_float(p.mul(NOISE_FREQ), 3, 2.1, 0.5);
    // Acotada a 0..1: así el frente empieza fuera de la carcasa y al terminar no queda nada sin pintar.
    const s0 = clamp(paintDistance(p, u).mul(u.invRange).add(warp.mul(NOISE_AMP)), 0, 1);
    const s = mix(s0, s0.oneMinus(), u.flip);
    const front = u.progress.mul(1 + 2 * PAD).sub(PAD);
    const dist = s.sub(front); // < 0: ya pintado con el color nuevo
    const behind = smoothstep(-WIDTH, WIDTH, dist).oneMinus();
    /** Nodo TSL: 0 = negro, 1 = blanco, por fragmento. */
    this.whiteness = mix(u.from, u.to, mix(u.progress, behind, u.spatial));

    // Solo durante el cambio (simétrica: la misma a la ida y a la vuelta).
    const active = pow(u.progress.mul(u.progress.oneMinus()).mul(4), 0.35).mul(u.spatial);
    const d = abs(dist);
    const core = smoothstep(WIDTH * 0.55, 0, d);
    const halo = smoothstep(WIDTH * 2.5, 0, d);
    // Iridiscencia de película fina: el tono cambia con la distancia, el ángulo de vista y el tiempo
    // (con s0, no s: así el tono no salta al invertir a mitad).
    const facing = dot(normalView, positionView.normalize().negate()).clamp(0, 1);
    const hue = fract(s0.mul(2.6).add(facing.mul(0.55)).sub(u.time.mul(0.35)));
    const rainbow = cos(hue.add(vec3(0, 0.33, 0.67)).mul(TAU)).mul(0.5).add(0.5);
    const tintColor = tint ?? vec3(0.4, 0.7, 1);
    const rim = mix(tintColor.mul(1.15), rainbow, 0.3);
    // Destellos: puntitos que titilan a lo largo del filo.
    const grain = mx_noise_float(p.mul(85).add(vec3(0, 0, u.time.mul(2.5))));
    const sparkle = smoothstep(0.58, 0.82, grain).mul(halo);
    /** Nodo TSL: filo de luz + destellos (emisivo). */
    this.emissive = mix(rim, vec3(1), core.mul(0.45))
      .mul(core.mul(2.4).add(halo.mul(0.3)))
      .add(vec3(1, 0.97, 0.92).mul(sparkle.mul(3)))
      .mul(active.mul(u.glow));
    /** Nodo TSL: pintura fresca (barniz de espejo, sin huellas) justo detrás del frente. */
    this.wet = behind.mul(smoothstep(WET, 0, dist.negate())).mul(active);
  }

  /** Raíz del modelo y rectángulo de la pantalla (centro y semiejes, espacio del modelo). */
  attach(root, origin, halfSize) {
    this.root = root;
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(root).applyMatrix4(root.matrixWorld.clone().invert());
    const center = box.getCenter(new THREE.Vector3());
    const thickness = origin.z - box.min.z;
    const u = this.u;
    u.origin.value.copy(origin);
    u.halfSize.value.copy(halfSize);
    u.thickness.value = thickness;
    u.umd.value.set(center.x, center.y); // el disco está en el centro del dorso
    // Recorrido: del marco de la pantalla a la esquina del frente y por el canto hasta atrás. Toda
    // la duración se dedica a lo que se ve de frente; el dorso se pinta a la vez, escalado.
    const far =
      Math.hypot(
        Math.max(box.max.x - origin.x, origin.x - box.min.x) - halfSize.x,
        Math.max(box.max.y - origin.y, origin.y - box.min.y) - halfSize.y,
      ) + thickness;
    const backRadius = Math.max(box.max.x - center.x, center.x - box.min.x);
    u.backScale.value = (far - thickness) / backRadius;
    u.invRange.value = 1 / far;
    this.sync(true);
  }

  get name() {
    return COLORWAYS[this.index];
  }

  get animating() {
    return this.phase < 1;
  }

  /** Cambia al color `index`. Devuelve false si ya era ese color. */
  set(index, { instant = false } = {}) {
    index = index === 1 ? 1 : 0;
    if (index === this.index && !(instant && this.phase < 1)) return false;
    this.index = index;
    const u = this.u;
    if (instant) {
      u.from.value = u.to.value = index;
      this.phase = 1;
    } else if (this.phase < 1) {
      // A mitad del cambio: invertir origen/destino, sentido y fase da exactamente la misma
      // imagen (las curvas son simétricas), así que el frente se da la vuelta sin saltar.
      [u.from.value, u.to.value] = [u.to.value, u.from.value];
      u.flip.value = 1 - u.flip.value;
      this.phase = 1 - this.phase;
    } else {
      u.from.value = u.to.value;
      u.to.value = index;
      u.flip.value = 0; // siempre desde la pantalla hacia fuera
      this.phase = 0;
    }
    u.progress.value = easeInOutCubic(this.phase);
    this.sync(true);
    return true;
  }

  toggle() {
    return this.set(1 - this.index);
  }

  update(dt) {
    if (this.phase >= 1) return;
    this.phase = Math.min(1, this.phase + dt / this.duration);
    this.u.progress.value = easeInOutCubic(this.phase);
    this.u.time.value += dt;
  }

  /**
   * Copia la matriz del modelo al shader (el frente va en espacio del modelo). Llamar después de
   * mover la consola (ModelRig.update) para que no vaya un fotograma por detrás al arrastrarla.
   */
  sync(force = false) {
    if (!this.root || (!force && this.phase >= 1 && !this.#lastFrame)) return;
    this.#lastFrame = this.phase < 1;
    this.root.updateWorldMatrix(true, false);
    this.u.toModel.value.copy(this.root.matrixWorld).invert();
  }

  #lastFrame = false;
}
