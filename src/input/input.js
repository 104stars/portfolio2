// Teclado y mando (Gamepad API) -> botones del PSP. Ambos pasan por ButtonRig, así que
// cualquier entrada hunde el botón 3D correspondiente.

const KEYMAP = {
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

// Mapeo "standard" de la Gamepad API
const PADMAP = {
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

// Teclas que pertenecen a un control del DOM con foco de teclado (activarlo o cerrar con Escape):
// no deben pulsar también el PSP. En campos de texto y en zonas marcadas con [data-own-keys]
// (el panel de controles) el DOM se queda con todas.
const DOM_KEYS = new Set(["Enter", "NumpadEnter", "Space", "Escape"]);
const CONTROL = "button, a[href], summary, [role='button'], [role='link'], [role='menuitem'], [role='tab']";
const OWNS_ALL = "input, textarea, select, [contenteditable]:not([contenteditable='false']), [data-own-keys]";

export class Input {
  constructor(rig, { onFirstInteraction } = {}) {
    this.rig = rig;
    this.onFirst = onFirstInteraction;
    this.padState = new Map();

    // ¿El foco actual llegó con un clic/toque? (un enlace pulsado con el ratón no debe quedarse
    // con Enter). Se registra en window+captura para ir antes que cualquier otro manejador.
    let pointerLast = false;
    let focusByPointer = false;
    window.addEventListener("pointerdown", () => (pointerLast = focusByPointer = true), true);
    window.addEventListener("keydown", () => (pointerLast = false), true);
    window.addEventListener("focusin", () => (focusByPointer = pointerLast), true);
    const control = (e) => (e.target instanceof Element ? e.target.closest(CONTROL) : null);
    const domOwns = (e) =>
      (e.target instanceof Element && !!e.target.closest(OWNS_ALL)) ||
      (DOM_KEYS.has(e.code) && !focusByPointer && !!control(e));

    window.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const name = KEYMAP[e.code];
      if (!name || domOwns(e)) return;
      e.preventDefault();
      // Un control enfocado con el ratón devuelve el teclado al PSP (y no luce anillo de foco).
      if (focusByPointer) control(e)?.blur();
      this.onFirst?.();
      if (!e.repeat) rig.press(name, `key:${e.code}`);
    });
    window.addEventListener("keyup", (e) => {
      const name = KEYMAP[e.code];
      if (name) rig.release(name, `key:${e.code}`);
    });
    window.addEventListener("blur", () => rig.releaseAll());
  }

  /** Sondeo del mando, una vez por fotograma. */
  update() {
    if (!navigator.getGamepads) return;
    for (const pad of navigator.getGamepads()) {
      if (!pad) continue;
      const pressed = new Set();
      for (const [i, name] of Object.entries(PADMAP)) if (pad.buttons[i]?.pressed) pressed.add(name);
      const [ax = 0, ay = 0] = pad.axes;
      if (ax < -0.6) pressed.add("DPad_Left");
      if (ax > 0.6) pressed.add("DPad_Right");
      if (ay < -0.6) pressed.add("DPad_Up");
      if (ay > 0.6) pressed.add("DPad_Down");

      const src = `pad:${pad.index}`;
      const prev = this.padState.get(pad.index) ?? new Set();
      for (const name of pressed) if (!prev.has(name)) (this.onFirst?.(), this.rig.press(name, src));
      for (const name of prev) if (!pressed.has(name)) this.rig.release(name, src);
      this.padState.set(pad.index, pressed);
    }
  }
}
