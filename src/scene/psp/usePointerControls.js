// Ratón y táctil sobre el lienzo: pulsar botones del PSP, tocar la pantalla, girar la consola
// arrastrando, zoom con la rueda o pellizcando y cursor de mano sobre lo que se puede pulsar.
//
// No usa el sistema de eventos de R3F: solo se lanzan rayos contra los botones y la pantalla, y
// una misma pulsación puede convertirse en arrastre o en pellizco según los dedos que haya.
import { useEffect } from "react";
import * as THREE from "three/webgpu";
import { useAppState } from "../../state/app.js";

/** Píxeles de movimiento a partir de los que una pulsación cuenta como arrastre. */
const DRAG_THRESHOLD = 5;
/** Un toque en la pantalla que se movió menos que esto (px) cuenta como toque. */
const TAP_THRESHOLD = 6;
const PINCH_ZOOM = 0.004;
const WHEEL_ZOOM = 0.0016;

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas
 * @param {THREE.Camera} o.camera
 * @param {import("./buttons.js").ButtonRig} o.buttons
 * @param {THREE.Mesh} o.screenMesh  malla del display
 * @param {import("../../screen/ui/xmb.js").Xmb} o.xmb
 * @param {import("./rig.js").ModelRig} o.rig
 * @param {() => void} o.onFirstInteraction  desbloquea el audio
 * @param {boolean} enabled  se conecta cuando la escena ya está lista
 */
export function usePointerControls({ canvas, camera, buttons, screenMesh, xmb, rig, onFirstInteraction }, enabled) {
  useEffect(() => {
    if (!enabled) return;
    const { setHover, setDragging } = useAppState.getState();
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const targets = [...buttons.meshes, screenMesh];
    const active = new Map(); // pointerId -> { kind, name?, x, y, sx, sy, uv? }
    let pinch = null;

    const pick = (e) => {
      ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.intersectObjects(targets, false)[0] ?? null;
    };

    const draggers = () => [...active.values()].filter((p) => p.kind === "drag");

    const onDown = (e) => {
      onFirstInteraction();
      canvas.setPointerCapture(e.pointerId);
      const hit = pick(e);
      const entry = { kind: "drag", x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
      if (hit && buttons.isButton(hit.object.name)) {
        entry.kind = "button";
        entry.name = hit.object.name;
        buttons.press(entry.name, `ptr:${e.pointerId}`);
      } else if (hit && hit.object === screenMesh && hit.uv) {
        entry.uv = hit.uv.clone();
      }
      active.set(e.pointerId, entry);
      const d = draggers();
      if (entry.kind === "drag") {
        if (d.length === 2) {
          rig.dragEnd();
          pinch = Math.hypot(d[0].x - d[1].x, d[0].y - d[1].y);
        } else if (d.length === 1) rig.dragStart();
      }
    };

    const onMove = (e) => {
      const entry = active.get(e.pointerId);
      if (!entry) {
        // Hover (solo ratón): paralaje y cursor de mano sobre botones y zonas de la pantalla.
        if (e.pointerType === "mouse") {
          rig.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
          const hit = pick(e);
          setHover(
            !!hit && (buttons.isButton(hit.object.name) || (hit.object === screenMesh && !!xmb.hitTest(hit.uv.x, hit.uv.y))),
          );
        }
        return;
      }
      entry.x = e.clientX;
      entry.y = e.clientY;
      if (entry.kind !== "drag") return;
      const d = draggers();
      if (d.length === 2 && pinch) {
        const dist = Math.hypot(d[0].x - d[1].x, d[0].y - d[1].y);
        rig.addZoom((dist - pinch) * PINCH_ZOOM);
        pinch = dist;
      } else if (d.length === 1) {
        if (Math.hypot(e.clientX - entry.sx, e.clientY - entry.sy) > DRAG_THRESHOLD) setDragging(true);
        rig.drag(e.clientX - entry.sx, e.clientY - entry.sy);
      }
    };

    const onEnd = (e) => {
      const entry = active.get(e.pointerId);
      if (!entry) return;
      active.delete(e.pointerId);
      if (entry.kind === "button") buttons.release(entry.name, `ptr:${e.pointerId}`);
      else {
        const moved = Math.hypot(e.clientX - entry.sx, e.clientY - entry.sy);
        if (entry.uv && moved < TAP_THRESHOLD && e.type === "pointerup") xmb.tap(entry.uv.x, entry.uv.y);
        const d = draggers();
        if (d.length < 2) pinch = null;
        if (d.length === 0) rig.dragEnd();
        else if (d.length === 1) {
          // Queda un dedo: sigue girando desde donde está.
          d[0].sx = d[0].x;
          d[0].sy = d[0].y;
          rig.dragStart();
        }
      }
      setDragging(false);
    };

    const onLeave = (e) => {
      if (e.pointerType === "mouse") rig.setPointer(0, 0);
    };

    const onWheel = (e) => {
      e.preventDefault();
      rig.addZoom(-e.deltaY * WHEEL_ZOOM);
    };

    const onContextMenu = (e) => e.preventDefault();

    /** [tipo, manejador, opciones] */
    const listeners = [
      ["pointerdown", onDown],
      ["pointermove", onMove],
      ["pointerup", onEnd],
      ["pointercancel", onEnd],
      ["pointerleave", onLeave],
      ["wheel", onWheel, { passive: false }],
      ["contextmenu", onContextMenu],
    ];
    for (const [type, fn, options] of listeners) canvas.addEventListener(type, fn, options);
    return () => {
      for (const [type, fn, options] of listeners) canvas.removeEventListener(type, fn, options);
    };
  }, [enabled, canvas, camera, buttons, screenMesh, xmb, rig, onFirstInteraction]);
}
