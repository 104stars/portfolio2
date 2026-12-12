// Página de laboratorio (solo en desarrollo: /lab.html). No forma parte de la build del
// portafolio: vite build solo empaqueta index.html.
import { Canvas } from "@react-three/fiber";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import * as THREE from "three/webgpu";
import { StarLab, VARIANTS, lab } from "./StarLab.jsx";

const R = (await import("@dimforge/rapier3d-compat")).default;
await R.init();

async function createRenderer({ canvas }) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  await renderer.init();
  return renderer;
}

const CAMERA = { fov: 26, near: 0.005, far: 20, position: [0, -0.03, 0.62] };

function Panel() {
  const [active, setActive] = useState(null);
  const focus = (i) => {
    setActive(i);
    lab.focus(i);
  };
  return (
    <div className="lab-panel">
      <h1>Resinas para la estrella</h1>
      <div className="lab-buttons">
        <button className={active === null ? "on" : ""} onClick={() => focus(null)}>
          Todas
        </button>
        {VARIANTS.map((v, i) => (
          <button key={v.id} className={active === i ? "on" : ""} onClick={() => focus(i)}>
            {i + 1}. {v.name}
          </button>
        ))}
        <button onClick={() => lab.shake()}>Sacudir</button>
        <button onClick={() => lab.home()}>Centrar barra</button>
      </div>
      <p>
        Arrastra una estrella para moverla · arrastra la barra para mover el llavero · arrastra el fondo para girar · rueda para
        acercar · clic derecho para desplazar
      </p>
    </div>
  );
}

function App() {
  return (
    <>
      <Canvas gl={createRenderer} camera={CAMERA} flat dpr={[1, 2]} events={null} style={{ position: "fixed", inset: 0 }}>
        <StarLab R={R} />
      </Canvas>
      <Panel />
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
