// Teclado y mando (Gamepad API) -> botones del PSP. Ambos pasan por ButtonRig, así que
// cualquier entrada hunde el botón 3D correspondiente. Las teclas están en src/config/input.js.
import { KEYMAP, PADMAP, PLAY_KEYMAP, STICK_THRESHOLD } from "../config/input.js";
import { useAppState } from "../state/app.js";

// Teclas que pertenecen a un control del DOM con foco de teclado (activarlo o cerrar con Escape):
// no deben pulsar también el PSP. En campos de texto y en zonas marcadas con [data-own-keys]
// (el panel de controles) el DOM se queda con todas.
const DOM_KEYS = new Set(["Enter", "NumpadEnter", "Space", "Escape"]);
const CONTROL = "button, a[href], summary, [role='button'], [role='link'], [role='menuitem'], [role='tab']";
const OWNS_ALL = "input, textarea, select, [contenteditable]:not([contenteditable='false']), [data-own-keys]";

export class Input {
  /**
   * @param {import("../scene/psp/buttons.js").ButtonRig} rig
   * @param {{ onFirstInteraction?: () => void }} [o]
   */
  constructor(rig, { onFirstInteraction } = {}) {
    this.rig = rig;
    this.onFirst = onFirstInteraction;
    this.padState = new Map();

    // ¿El foco actual llegó con un clic/toque? (un enlace pulsado con el ratón no debe quedarse
    // con Enter). Se registra en window+captura para ir antes que cualquier otro manejador.
    let pointerLast = false;
    let focusByPointer = false;
    const control = (e) => (e.target instanceof Element ? e.target.closest(CONTROL) : null);
    const domOwns = (e) =>
      (e.target instanceof Element && !!e.target.closest(OWNS_ALL)) ||
      (DOM_KEYS.has(e.code) && !focusByPointer && !!control(e));

    /** [tipo, manejador, captura] — se quitan todos en dispose(). */
    this.listeners = [
      ["pointerdown", () => (pointerLast = focusByPointer = true), true],
      ["keydown", () => (pointerLast = false), true],
      ["focusin", () => (focusByPointer = pointerLast), true],
      [
        "keydown",
        (e) => {
          if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
          const name = (useAppState.getState().game ? PLAY_KEYMAP : KEYMAP)[e.code];
          if (!name || domOwns(e)) return;
          e.preventDefault();
          // Un control enfocado con el ratón devuelve el teclado al PSP (y no luce anillo de foco).
          if (focusByPointer) control(e)?.blur();
          this.onFirst?.();
          if (!e.repeat) rig.press(name, `key:${e.code}`);
        },
        false,
      ],
      [
        "keyup",
        (e) => {
          // Se sueltan las dos asignaciones: el juego pudo abrirse o cerrarse con la tecla pulsada.
          for (const name of new Set([KEYMAP[e.code], PLAY_KEYMAP[e.code]])) {
            if (name) rig.release(name, `key:${e.code}`);
          }
        },
        false,
      ],
      ["blur", () => rig.releaseAll(), false],
    ];
    for (const [type, fn, capture] of this.listeners) window.addEventListener(type, fn, capture);
  }

  /** Sondeo del mando, una vez por fotograma. */
  update() {
    if (!navigator.getGamepads) return;
    for (const pad of navigator.getGamepads()) {
      if (!pad) continue;
      const pressed = new Set();
      for (const [i, name] of Object.entries(PADMAP)) if (pad.buttons[i]?.pressed) pressed.add(name);
      const [ax = 0, ay = 0] = pad.axes;
      if (ax < -STICK_THRESHOLD) pressed.add("DPad_Left");
      if (ax > STICK_THRESHOLD) pressed.add("DPad_Right");
      if (ay < -STICK_THRESHOLD) pressed.add("DPad_Up");
      if (ay > STICK_THRESHOLD) pressed.add("DPad_Down");

      const src = `pad:${pad.index}`;
      const prev = this.padState.get(pad.index) ?? new Set();
      for (const name of pressed) if (!prev.has(name)) (this.onFirst?.(), this.rig.press(name, src));
      for (const name of prev) if (!pressed.has(name)) this.rig.release(name, src);
      this.padState.set(pad.index, pressed);
    }
  }

  dispose() {
    for (const [type, fn, capture] of this.listeners) window.removeEventListener(type, fn, capture);
  }
}
