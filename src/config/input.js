// Asignación de teclado y mando a los botones del PSP (nombres de nodo del GLB, ver
// src/scene/psp/buttons.js). Cambia aquí las teclas; la chuleta de «Controles» está en
// src/content/controls.js.

/** `KeyboardEvent.code` -> botón. */
export const KEYMAP = {
  ArrowUp: "DPad_Up",
  ArrowDown: "DPad_Down",
  ArrowLeft: "DPad_Left",
  ArrowRight: "DPad_Right",
  Enter: "Btn_Cross",
  NumpadEnter: "Btn_Cross",
  Space: "Btn_Cross",
  KeyX: "Btn_Cross",
  Escape: "Btn_Circle",
  Backspace: "Btn_Circle",
  KeyC: "Btn_Circle",
  KeyT: "Btn_Triangle",
  KeyQ: "Btn_Square",
  KeyH: "Btn_Home",
  KeyS: "Btn_Select",
  KeyP: "Btn_Start",
  Equal: "Btn_VolUp",
  NumpadAdd: "Btn_VolUp",
  Minus: "Btn_VolDown",
  NumpadSubtract: "Btn_VolDown",
  KeyM: "Btn_Sound",
  KeyB: "Btn_Display",
};

/**
 * Cambios sobre KEYMAP mientras se juega a DOOM: WASD para moverse, E para usar y Esc para el menú
 * del juego (SELECT). Salir es HOME (H).
 */
export const PLAY_KEYMAP = {
  ...KEYMAP,
  KeyW: "DPad_Up",
  KeyA: "DPad_Left",
  KeyS: "DPad_Down",
  KeyD: "DPad_Right",
  KeyE: "Btn_Circle",
  Escape: "Btn_Select",
};

/** Mapeo "standard" de la Gamepad API: índice del botón -> botón. */
export const PADMAP = {
  12: "DPad_Up",
  13: "DPad_Down",
  14: "DPad_Left",
  15: "DPad_Right",
  0: "Btn_Cross",
  1: "Btn_Circle",
  2: "Btn_Square",
  3: "Btn_Triangle",
  8: "Btn_Select",
  9: "Btn_Start",
  16: "Btn_Home",
};

/** Inclinación del stick a partir de la cual cuenta como cruceta. */
export const STICK_THRESHOLD = 0.6;
