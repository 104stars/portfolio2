// Fondo de estudio (TSL): halo suave detrás del PSP, teñido por el tema, que cae a casi negro.
import { useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import { Fn, exp, interleavedGradientNoise, mix, screenCoordinate, screenUV, vec2, vec3 } from "three/tsl";
import { useStage } from "./context.js";

/** @param {object} theme uniform(Color) del tema de la pantalla */
function backgroundNode(theme) {
  return Fn(() => {
    // El halo separa la silueta del PSP del fondo.
    const p = screenUV.sub(vec2(0.5, 0.47)).mul(vec2(1.0, 1.3));
    const d2 = p.dot(p);
    const halo = mix(vec3(0.034, 0.037, 0.046), theme.mul(0.1), 0.3).mul(exp(d2.mul(-5.5)));
    const col = vec3(0.0032, 0.0036, 0.005).add(halo);
    // Dither (1 código sRGB aprox.): sin bandeado aunque los efectos estén apagados.
    const n = interleavedGradientNoise(screenCoordinate.xy).sub(0.5);
    return col.mul(n.mul(0.09).add(1.0));
  })();
}

export function Background() {
  const scene = useThree((s) => s.scene);
  const { themeColor } = useStage();

  useLayoutEffect(() => {
    scene.backgroundNode = backgroundNode(themeColor);
    return () => {
      scene.backgroundNode = null;
    };
  }, [scene, themeColor]);

  return null;
}
