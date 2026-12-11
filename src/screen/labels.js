// Textos que la interfaz de la pantalla lee de los ajustes y del sistema (Ajustes e Información
// del sistema). Son funciones: la interfaz las consulta al dibujar, siempre con el valor actual.
import * as THREE from "three/webgpu";
import { BRIGHTNESS, THEMES } from "../config/screen.js";
import { COLORWAYS } from "../scene/psp/colorway.js";
import { useAppState } from "../state/app.js";
import { useSettings } from "../state/settings.js";
import { LCD_RES } from "./material.js";
import { H, W } from "./ui/layout.js";

/** Datos fijos del modelo (tools/optimize-model.mjs). */
const MODEL_INFO = "58,2 k triángulos · 2,2 MB";

/**
 * @param {object} o
 * @param {THREE.WebGPURenderer} o.renderer
 * @param {{ fps: number }} o.clock  reloj de la escena (FPS medidos)
 * @param {number} o.uiScale  escala del lienzo de la interfaz
 */
export function createScreenLabels({ renderer, clock, uiScale }) {
  const settings = () => useSettings.getState();
  const backend = renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL 2";
  const ui = `${Math.round(W * uiScale)}×${Math.round(H * uiScale)}`;

  return {
    themeLabel: () => THEMES[settings().theme].name,
    colorwayLabel: () => COLORWAYS[settings().colorway],
    soundLabel: () => {
      const { muted, volume } = settings();
      return muted ? "Desactivado" : `Activado · volumen ${volume}`;
    },
    brightnessLabel: () => `Nivel ${settings().brightness} de ${BRIGHTNESS.length}`,
    fxLabel: () => (settings().fx ? "Activados" : "Desactivados"),
    system: () => {
      const { dpr } = useAppState.getState();
      return {
        backend,
        revision: `r${THREE.REVISION}`,
        fps: clock.fps,
        resolution: `${Math.round(innerWidth * dpr)}×${Math.round(innerHeight * dpr)} (${dpr.toFixed(2)}x)`,
        model: MODEL_INFO,
        screen: `${LCD_RES.x}×${LCD_RES.y} → ${ui}`,
      };
    },
  };
}
