// Sombra de contacto bajo el PSP, en dos capas: núcleo con la forma de la consola vista desde
// arriba + penumbra ancha (luz cenital grande). Debajo, un charco de luz en el suelo (luz cenital +
// derrame de la pantalla, teñido por el tema) que hace visible la sombra sobre el fondo oscuro.
// El rig anima su opacidad (stage.shadow.strength) y su escala al flotar.
import { useEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import { Fn, abs, exp, length, max, min, mix, smoothstep, uniform, uv, vec2, vec3 } from "three/tsl";
import { useStage } from "./context.js";

/** Desvanece los bordes del plano para que no se vean cortes. */
const fadeEdges = Fn(() => {
  const a = abs(uv().sub(0.5));
  return smoothstep(0.4, 0.5, max(a.x, a.y)).oneMinus();
});

function shadowMaterial(width, depth, strength) {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.colorNode = vec3(0);
  material.opacityNode = Fn(() => {
    // Rectángulo redondeado (SDF) con el tamaño aproximado del PSP visto desde arriba.
    const q = uv().sub(0.5).mul(vec2(width, depth));
    const e = abs(q).sub(vec2(0.62, 0.02));
    const sdf = max(length(max(e, 0.0)).add(min(max(e.x, e.y), 0.0)).sub(0.1), 0.0);
    const core = exp(sdf.mul(sdf).mul(-55.0));
    const soft = exp(sdf.mul(sdf).mul(-5.0));
    return core.mul(0.6).add(soft.mul(0.4)).mul(fadeEdges()).mul(strength);
  })();
  return material;
}

function poolMaterial(width, depth, strength, theme, intensity) {
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  material.colorNode = Fn(() => {
    const q = uv().sub(vec2(0.5, 0.48)).mul(vec2(width / 1.3, depth / 0.42));
    const fall = exp(q.dot(q).mul(-1.0));
    const tint = mix(vec3(0.85, 0.88, 0.95), theme, 0.35);
    // Su fuerza sigue a la de la sombra para entrar con la intro.
    return tint.mul(fall.mul(fadeEdges()).mul(intensity).mul(strength.mul(2.0).min(1.0)));
  })();
  return material;
}

/**
 * @param {object} props
 * @param {number} [props.width] ancho del plano (X)
 * @param {number} [props.depth] fondo del plano (Z)
 * @param {number} [props.y] altura del suelo: por debajo del llavero, que cuelga hasta ~-0,785
 *   (charms/bundle.js), para que nunca lo atraviese
 * @param {number} [props.floorGlow] intensidad del charco de luz
 */
export function ContactShadow({ width = 3.6, depth = 2.2, y = -0.87, floorGlow = 0.11 }) {
  const { shadow, themeColor } = useStage();

  const parts = useMemo(() => {
    const glow = uniform(floorGlow);
    return {
      floorGlow: glow,
      geometry: new THREE.PlaneGeometry(width, depth),
      shadow: shadowMaterial(width, depth, shadow.strength),
      pool: poolMaterial(width, depth, shadow.strength, themeColor, glow),
    };
  }, [width, depth, shadow, themeColor]); // floorGlow cambia abajo sin recrear los materiales

  useEffect(() => {
    parts.floorGlow.value = floorGlow;
  }, [parts, floorGlow]);

  useEffect(
    () => () => {
      parts.geometry.dispose();
      parts.shadow.dispose();
      parts.pool.dispose();
    },
    [parts],
  );

  return (
    <mesh
      ref={shadow.ref}
      geometry={parts.geometry}
      material={parts.shadow}
      rotation-x={-Math.PI / 2}
      position-y={y}
      renderOrder={-1}
    >
      {/* Hijo de la sombra: sigue su escala. */}
      <mesh geometry={parts.geometry} material={parts.pool} renderOrder={-2} />
    </mesh>
  );
}
