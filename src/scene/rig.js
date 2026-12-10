// Movimiento del PSP y de la cámara: entrada animada, flotación, paralaje con el puntero,
// giro con arrastre (vuelve con un muelle) y zoom a la pantalla.
import * as THREE from "three/webgpu";
import { Spring, clamp, damp, easeInOutCubic, lerp } from "../utils/anim.js";

const TAU = Math.PI * 2;
const REST_PITCH = -0.035;
// Movimiento en reposo: muy sutil (amplitudes en unidades de escena / radianes).
const IDLE = { bob: 0.0035, bobSpeed: 0.55, roll: 0.0018, rollSpeed: 0.4, yaw: 0.045, pitch: 0.028 };

export class ModelRig {
  constructor(stage, model, { screenCenter, reducedMotion = false }) {
    this.stage = stage;
    this.camera = stage.camera;
    this.screenCenter = screenCenter;
    this.reduced = reducedMotion;

    this.pivot = new THREE.Group();
    this.pivot.rotation.order = "YXZ";
    this.pivot.add(model);
    stage.add(this.pivot);

    this.yaw = new Spring(0, { stiffness: 60, damping: 13 });
    this.pitch = new Spring(0, { stiffness: 60, damping: 13 });
    this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    this.zoom = 0;
    this.zoomTarget = 0;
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
    this.zoomTarget = clamp(this.zoomTarget + delta);
  }

  update(dt) {
    this.time += dt;
    this.introT += dt;
    const e = 1 - Math.pow(1 - this.introProgress, 4);

    this.yaw.update(dt);
    this.pitch.update(dt);
    this.pointer.x = damp(this.pointer.x, this.pointer.tx, 2.5, dt);
    this.pointer.y = damp(this.pointer.y, this.pointer.ty, 2.5, dt);
    this.zoom = damp(this.zoom, this.zoomTarget, 5, dt);
    const z = easeInOutCubic(this.zoom);

    const calm = (1 - z * 0.85) * (this.reduced ? 0 : 1);
    const bob = Math.sin(this.time * IDLE.bobSpeed) * IDLE.bob * calm;
    const p = this.pivot;
    p.rotation.y = lerp(-0.85, 0, e) + this.yaw.value + this.pointer.x * IDLE.yaw * calm;
    p.rotation.x = lerp(0.9, REST_PITCH, e) + this.pitch.value - this.pointer.y * IDLE.pitch * calm;
    p.rotation.z = lerp(0.32, 0, e) + Math.sin(this.time * IDLE.rollSpeed) * IDLE.roll * calm;
    p.position.set(0, lerp(-0.45, 0, e) + bob, lerp(-1.8, 0, e));

    // Cámara: encuadre completo <-> pantalla
    const sc = this.screenCenter;
    const ty = lerp(0, sc.y, z);
    this.camera.position.set(0, ty + lerp(0.07, 0, z), lerp(this.stage.fitDistance, this.stage.closeDistance + sc.z, z));
    this.camera.lookAt(0, ty, 0);

    // Sombra de contacto: se aclara y se agranda cuando el PSP sube.
    this.stage.shadowStrength.value = (this.stage.shadowBase ?? 0.5) * e * (1 - bob * 10);
    this.stage.shadow.scale.setScalar(1 + bob * 3);
  }
}
