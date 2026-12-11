// Tono y exposición del render. Neutral (Khronos PBR Neutral) respeta el color de la pantalla;
// AgX/ACES la desaturan.
//
// R3F fija su propio tono al configurar el lienzo (`flat` en Scene.jsx lo deja en NoToneMapping):
// se vuelve a poner tras cada reconfiguración (cambio de tamaño o de resolución).
import { useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import * as THREE from "three/webgpu";

export function ToneMapping({ mapping = THREE.NeutralToneMapping, exposure = 1.0 }) {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  useLayoutEffect(() => {
    gl.toneMapping = mapping;
    gl.toneMappingExposure = exposure;
  }, [gl, size, dpr, mapping, exposure]);

  return null;
}
