// Movimiento del PSP y de la cámara: entrada animada, flotación, paralaje con el puntero,
// giro con arrastre (vuelve con un muelle) y zoom: a la pantalla o un poco hacia fuera, para ver
// el llavero entero.
import * as THREE from "three/webgpu";
import { Spring, clamp, damp, lerp } from "../../utils/anim.js";

const TAU = Math.PI * 2;
const REST_PITCH = -0.035;
// Movimiento en reposo: muy sutil (amplitudes en unidades de escena / radianes).
const IDLE = { bob: 0.0035, bobSpeed: 0.55, roll: 0.0018, rollSpeed: 0.4, yaw: 0.045, pitch: 0.028 };
/**
 * Recorrido del zoom: una sola curva suave desde lo más alejado hasta la pantalla.
 *
 * El zoom (0 = encuadre completo, 1 = pantalla, < 0 más lejos) avanza en escala logarítmica de la
 * distancia, así cada paso de la rueda acerca lo mismo en proporción. El centro de la mirada va
 * del centro del PSP + llavero (`top`..`bottom`), lo más alejado, al de la pantalla, la posición
 * final: el llavero pierde peso poco a poco según te acercas y la mirada se centra en la consola.
 * Es un smoothstep sobre todo el recorrido (pendiente 0 en los extremos, sin esquinas).
 */
const FRAME = {
  /** Borde superior del PSP (mitad de su alto, medido sobre el modelo). */
  top: 0.37,
  /** Lo más bajo del llavero en reposo (medido en la escena). */
  bottom: -0.79,
  margin: 0.06,
  /** El zoom hacia fuera llega hasta el mayor de: encuadre completo x `fitOut` o llavero x `unionOut`. */
  fitOut: 1.3,
  unionOut: 1.15,
  /** Cámara un poco por encima del objetivo en el encuadre completo (baja hasta 0 en la pantalla). */
  lift: 0.07,
};
const smoothstep = (t) => t * t * (3 - 2 * t);

export class ModelRig {
  /**
   * @param {object} o
   * @param {THREE.PerspectiveCamera} o.camera
   * @param {import("../stage/context.js").Stage} o.stage  encuadre y sombra de contacto
   * @param {THREE.Vector3} o.screenCenter  centro del display (espacio del modelo)
   * @param {boolean} [o.reducedMotion]
   */
  constructor({ camera, stage, screenCenter, reducedMotion = false }) {
    this.camera = camera;
    this.framing = stage.framing;
    this.shadow = stage.shadow;
    this.screenCenter = screenCenter;
    this.reduced = reducedMotion;

    /** Grupo que mueve la consola (el modelo se cuelga de él). */
    this.pivot = new THREE.Group();
    this.pivot.rotation.order = "YXZ";

    this.yaw = new Spring(0, { stiffness: 60, damping: 13 });
    this.pitch = new Spring(0, { stiffness: 60, damping: 13 });
    this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    // Muelle algo más que crítico: la velocidad del zoom es continua (arranca y frena suave) y
    // no se pasa del objetivo.
    this.zoomSpring = new Spring(0, { stiffness: 64, damping: 17 });
    this.zoomTarget = 0;
    /** Zoom mínimo (lo más alejado); depende del aspecto, se recalcula en cada fotograma. */
    this.zoomMin = -0.5;
    this.time = 0;
    this.introT = 0;
    this.introDuration = reducedMotion ? 0.6 : 2.4;
    this.dragging = false;
    this.base = { yaw: 0, pitch: 0 };
  }

  get introProgress() {
    return clamp(this.introT / this.introDuration);
  }

  setPointer(nx, ny) {
    this.pointer.tx = nx;
    this.pointer.ty = ny;
  }

  dragStart() {
    this.dragging = true;
    this.base.yaw = this.yaw.value;
    this.base.pitch = this.pitch.value;
  }

  drag(dx, dy) {
    this.yaw.target = this.base.yaw + dx * 0.0068;
    this.pitch.target = clamp(this.base.pitch + dy * 0.0052, -0.75, 0.75);
  }

  dragEnd() {
    this.dragging = false;
    // Vuelve al frente por el camino más corto (si diste media vuelta, sigue girando).
    this.yaw.target = Math.round(this.yaw.value / TAU) * TAU;
    this.pitch.target = 0;
  }

  toggleZoom() {
    this.zoomTarget = this.zoomTarget > 0.5 ? 0 : 1;
  }

  addZoom(delta) {
    this.zoomTarget = clamp(this.zoomTarget + delta, this.zoomMin, 1);
  }

  get zoom() {
    return this.zoomSpring.value;
  }

  /**
   * Cámara para un zoom dado: distancia al plano z = 0 y altura del punto al que mira.
   * @param {number} zoom
   */
  zoomPath(zoom) {
    const v = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const sc = this.screenCenter;
    const lnFit = Math.log(this.framing.fitDistance);
    const lnClose = Math.log(this.framing.closeDistance + sc.z);
    const lnUnion = Math.log((FRAME.top - FRAME.bottom + 2 * FRAME.margin) / v);
    const lnFar = Math.max(lnFit + Math.log(FRAME.fitOut), lnUnion + Math.log(FRAME.unionOut));
    const span = Math.max(lnFit - lnClose, 1e-3);
    this.zoomMin = -(lnFar - lnFit) / span;

    const z = clamp(zoom, this.zoomMin, 1);
    const lnD = lnFit - z * span;
    // 0 lo más alejado (PSP + llavero centrados); 1 en la pantalla.
    const t = clamp((lnFar - lnD) / Math.max(lnFar - lnClose, 1e-3));
    const mid = (FRAME.top + FRAME.bottom) / 2;
    const distance = Math.exp(lnD);
    return {
      distance,
      targetY: lerp(mid, sc.y, smoothstep(t)),
      lift: FRAME.lift * Math.max(0, (lnD - lnClose) / span),
      /** 0 en el encuadre completo o más lejos, 1 en la pantalla. */
      closeness: clamp(z),
    };
  }

  update(dt) {
    this.time += dt;
    this.introT += dt;
    const e = 1 - Math.pow(1 - this.introProgress, 4);

    this.yaw.update(dt);
    this.pitch.update(dt);
    this.pointer.x = damp(this.pointer.x, this.pointer.tx, 2.5, dt);
    this.pointer.y = damp(this.pointer.y, this.pointer.ty, 2.5, dt);
    // El zoom mínimo depende del aspecto (zoomPath lo actualiza): se acota el objetivo con él.
    this.zoomPath(this.zoomTarget);
    this.zoomTarget = clamp(this.zoomTarget, this.zoomMin, 1);
    this.zoomSpring.target = this.zoomTarget;
    this.zoomSpring.update(dt);
    const path = this.zoomPath(this.zoom);
    const z = path.closeness;

    const calm = (1 - z * 0.85) * (this.reduced ? 0 : 1);
    const bob = Math.sin(this.time * IDLE.bobSpeed) * IDLE.bob * calm;
    const p = this.pivot;
    p.rotation.y = lerp(-0.85, 0, e) + this.yaw.value + this.pointer.x * IDLE.yaw * calm;
    p.rotation.x = lerp(0.9, REST_PITCH, e) + this.pitch.value - this.pointer.y * IDLE.pitch * calm;
    p.rotation.z = lerp(0.32, 0, e) + Math.sin(this.time * IDLE.rollSpeed) * IDLE.roll * calm;
    p.position.set(0, lerp(-0.45, 0, e) + bob, lerp(-1.8, 0, e));

    // Cámara: alejada (llavero entero) -> encuadre completo -> pantalla, por una sola curva.
    const { distance, targetY, lift } = path;
    this.camera.position.set(0, targetY + lift, distance);
    this.camera.lookAt(0, targetY, 0);

    // Sombra de contacto: se aclara y se agranda cuando el PSP sube.
    const shadow = this.shadow;
    shadow.strength.value = shadow.base * e * (1 - bob * 10);
    shadow.ref.current?.scale.setScalar(1 + bob * 3);
  }
}
