// Ajustes persistentes del PSP (tema, sonido, brillo, efectos, color de la consola).
//
// Store de zustand: los componentes de React lo leen con `useSettings(selector)` y el resto del
// código (bucle 3D, acciones) con `useSettings.getState()`. Cada cambio se guarda al momento en
// localStorage con la misma clave y el mismo formato de siempre, así que los ajustes de visitas
// anteriores se conservan.
import { create } from "zustand";
import { BRIGHTNESS, THEMES } from "../config/screen.js";
import { clamp } from "../utils/anim.js";

const KEY = "psp-portfolio:settings";

/** Valores por defecto. `colorway`: 0 = negro, 1 = blanco (src/scene/psp/colorway.js). */
const DEFAULTS = { theme: 0, volume: 6, muted: false, brightness: 4, fx: true, colorway: 0 };
const PERSISTED = Object.keys(DEFAULTS);

function load() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    saved = {};
  }
  const state = Object.assign({}, DEFAULTS, saved);
  state.theme %= THEMES.length;
  state.colorway = state.colorway === 1 ? 1 : 0;
  return state;
}

function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(PERSISTED.map((k) => [k, state[k]]))));
  } catch {
    /* modo privado: no pasa nada */
  }
}

export const useSettings = create((set) => ({
  ...load(),

  /** Siguiente tema de color de la pantalla. */
  cycleTheme: () => set((s) => ({ theme: (s.theme + 1) % THEMES.length })),
  /** Sube o baja el volumen (0..10); subirlo quita el silencio. */
  changeVolume: (d) =>
    set((s) => ({ volume: clamp(s.volume + d, 0, 10), muted: d > 0 && s.muted ? false : s.muted })),
  toggleMute: () => set((s) => ({ muted: !s.muted })),
  /** Siguiente nivel de brillo (1..BRIGHTNESS.length, vuelve a 1). */
  cycleBrightness: () => set((s) => ({ brightness: (s.brightness % BRIGHTNESS.length) + 1 })),
  toggleFx: () => set((s) => ({ fx: !s.fx })),
  setColorway: (colorway) => set({ colorway }),
}));

useSettings.subscribe(save);
