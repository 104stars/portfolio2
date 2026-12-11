// Estado de la aplicación que comparten el DOM y la escena 3D: progreso de la carga, fases del
// arranque, interfaz oculta (SELECT), cursor, anuncios para lectores de pantalla y resolución.
import { create } from "zustand";

/** Resolución inicial del lienzo (como mucho 2x). Baja sola si el equipo no llega a 45 FPS. */
export const MAX_DPR = Math.min(window.devicePixelRatio || 1, 2);

export const useAppState = create((set, get) => ({
  // ---- carga
  progress: 0,
  label: "Cargando",
  /** La escena está compilada: se oculta la carga y arranca el bucle de render. */
  loaded: false,
  /** La escena no pudo arrancar o falló: la carga vuelve con el aviso. */
  failed: false,

  // ---- interfaz
  /** El PSP terminó de arrancar: aparecen la marca, los controles y los créditos. */
  ready: false,
  /** SELECT oculta la interfaz del DOM. */
  clean: false,
  /** Cursor de mano sobre botones y zonas táctiles de la pantalla. */
  hover: false,
  /** Arrastrando la consola. */
  dragging: false,

  /** Juego que se está jugando en la pantalla (`id` de src/content/games.js) o null. */
  game: null,

  /** Último anuncio para lectores de pantalla (`id` distingue dos anuncios iguales seguidos). */
  announcement: { text: "", id: 0 },

  /** Píxeles del lienzo por píxel CSS. */
  dpr: MAX_DPR,

  setProgress: (progress, label) => set(label ? { progress, label } : { progress }),
  setLoaded: () => set({ progress: 1, loaded: true }),
  fail: (error) => {
    console.error(error);
    set({ failed: true, label: "No se pudo iniciar el visor 3D" });
  },
  setReady: () => set({ ready: true }),
  openGame: (id) => set({ game: id }),
  closeGame: () => set({ game: null }),
  toggleClean: () => set((s) => ({ clean: !s.clean })),
  setHover: (hover) => get().hover !== hover && set({ hover }),
  setDragging: (dragging) => get().dragging !== dragging && set({ dragging }),
  announce: (text) => set((s) => ({ announcement: { text, id: s.announcement.id + 1 } })),
  setDpr: (dpr) => set({ dpr }),
}));

/** ¿Se ven los overlays del DOM? (interfaz arrancada y no oculta con SELECT) */
export const selectOverlaysVisible = (s) => s.ready && !s.clean;
