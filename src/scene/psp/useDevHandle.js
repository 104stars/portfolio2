// Solo en desarrollo: `window.__psp` da acceso a la escena para depurar desde la consola, y
// `__psp.step(segundos, fps)` avanza fotogramas a mano (p. ej. si la pestaña está en segundo
// plano y el navegador no entrega requestAnimationFrame). `settings` es el store de zustand:
// `__psp.settings.getState()`.
import { advance, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { useSound } from "../../audio/SoundProvider.jsx";
import { useSettings } from "../../state/settings.js";
import { useClock } from "../frame.js";
import { useStage } from "../stage/context.js";

export function useDevHandle({ psp, rig, buttons, screen }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const stage = useStage();
  const clock = useClock();
  const { music } = useSound();

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__psp = {
      renderer: gl,
      scene,
      camera,
      stage,
      rig,
      xmb: screen.xmb,
      screen,
      settings: useSettings,
      perf: clock,
      uiTexture: screen.texture,
      psp,
      buttons,
      music,
      step(seconds = 1, fps = 60) {
        for (let i = 0; i < Math.round(seconds * fps); i++) advance(clock.last + 1000 / fps);
      },
    };
    return () => {
      delete window.__psp;
    };
  }, [gl, scene, camera, stage, clock, music, psp, rig, buttons, screen]);
}
