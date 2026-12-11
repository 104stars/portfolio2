// Lienzo 3D (React Three Fiber sobre WebGPURenderer, con WebGL 2 de respaldo).
//
// Las props del <Canvas> son constantes de módulo: R3F recrea la cámara si cambia su objeto. La
// resolución (dpr) viene del store para que la bajada automática por rendimiento sobreviva a cada
// reconfiguración del lienzo, y el bucle no arranca hasta que la escena está compilada.
import { Canvas } from "@react-three/fiber";
import { Component } from "react";
import * as THREE from "three/webgpu";
import { useAppState } from "../state/app.js";
import { Experience } from "./Experience.jsx";

const CAMERA = { fov: 26, near: 0.05, far: 60, position: [0, 0.08, 4] };

/**
 * Sin mapas de sombra: la sombra de contacto es un plano (stage/ContactShadow.jsx). Se da el tipo
 * explícito porque con `shadows={false}` R3F fija PCFSoftShadowMap, que WebGPU ya no tiene.
 */
const SHADOWS = { enabled: false, type: THREE.PCFShadowMap };

async function createRenderer({ canvas }) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  await renderer.init();
  return renderer;
}

/** Si la escena no puede arrancar (sin WebGPU ni WebGL 2, modelo que no carga...), lo dice la carga. */
class SceneErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    useAppState.getState().fail(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Scene() {
  const dpr = useAppState((s) => s.dpr);
  const loaded = useAppState((s) => s.loaded);

  return (
    <div id="scene" aria-hidden="true">
      <SceneErrorBoundary>
        <Canvas
          gl={createRenderer}
          camera={CAMERA}
          dpr={dpr}
          shadows={SHADOWS}
          // El tono (Neutral) lo pone el escenario; `flat` evita que R3F imponga ACES.
          flat
          frameloop={loaded ? "always" : "never"}
          // Puntero propio (usePointerControls): solo se lanzan rayos contra botones y pantalla.
          events={null}
        >
          <Experience />
        </Canvas>
      </SceneErrorBoundary>
    </div>
  );
}
