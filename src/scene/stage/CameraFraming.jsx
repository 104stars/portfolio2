// Distancias de cámara para encuadrar el PSP completo o solo la pantalla, según el aspecto del
// lienzo (R3F ya ajusta el aspecto y la proyección de la cámara al cambiar de tamaño). Es un
// componente aparte para que un cambio de tamaño no vuelva a renderizar el resto del escenario.
import { useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import * as THREE from "three/webgpu";

/** @param {number} aspect @param {number} fov grados */
export function computeFraming(aspect, fov) {
  const v = 2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2);
  const portrait = aspect < 1;
  return {
    fitDistance: Math.max(0.98 / v, (portrait ? 1.82 : 2.05) / (v * aspect)),
    closeDistance: Math.max(0.62 / v, 1.06 / (v * aspect)),
  };
}

/** Mantiene `framing` ({ fitDistance, closeDistance }) al día con el tamaño del lienzo. */
export function CameraFraming({ framing }) {
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);
  useLayoutEffect(() => {
    Object.assign(framing, computeFraming(size.width / size.height, camera.fov));
  }, [framing, size, camera]);
  return null;
}
