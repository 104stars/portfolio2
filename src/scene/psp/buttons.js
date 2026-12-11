// Botones físicos del PSP: se hunden en su eje local -Z con un muelle (rebote al soltar),
// admiten varias fuentes a la vez (ratón, teclado, mando) y repiten al mantener la cruceta.
import { Spring } from "../../utils/anim.js";

/** acción lógica + recorrido (unidades de escena: 0.01 = 1 mm) */
export const BUTTON_SPEC = {
  DPad_Up: { action: "up", travel: 0.0085, repeat: true },
  DPad_Down: { action: "down", travel: 0.0085, repeat: true },
  DPad_Left: { action: "left", travel: 0.0085, repeat: true },
  DPad_Right: { action: "right", travel: 0.0085, repeat: true },
  Btn_Cross: { action: "confirm", travel: 0.0085 },
  Btn_Circle: { action: "back", travel: 0.0085 },
  Btn_Triangle: { action: "zoom", travel: 0.0085 },
  Btn_Square: { action: "theme", travel: 0.0085 },
  Btn_Home: { action: "home", travel: 0.0045 },
  Btn_Select: { action: "select", travel: 0.0045 },
  Btn_Start: { action: "start", travel: 0.0045 },
  Btn_VolDown: { action: "volDown", travel: 0.0035, repeat: true },
  Btn_VolUp: { action: "volUp", travel: 0.0035, repeat: true },
  Btn_Display: { action: "display", travel: 0.0035 },
  Btn_Sound: { action: "sound", travel: 0.0035 },
};

const REPEAT_DELAY = 0.38;
const REPEAT_RATE = 0.11;
const MIN_HOLD = 0.09; // un clic rápido igual se ve hundirse

export class ButtonRig {
  /**
   * @param {Map<string, import('three').Mesh>} meshes
   * @param {(action:string, info:{name:string, repeat:boolean})=>void} onAction
   * @param {{onPress?:Function, onRelease?:Function}} hooks
   */
  constructor(meshes, onAction, hooks = {}) {
    this.onAction = onAction;
    this.hooks = hooks;
    this.buttons = new Map();
    for (const [name, mesh] of meshes) {
      const spec = BUTTON_SPEC[name] ?? { action: null, travel: 0.004 };
      this.buttons.set(name, {
        name,
        mesh,
        spec,
        restZ: mesh.position.z,
        spring: new Spring(0, { stiffness: 1500, damping: 46 }),
        holders: new Set(),
        held: 0,
        nextRepeat: REPEAT_DELAY,
        pendingRelease: false,
      });
    }
  }

  get meshes() {
    return [...this.buttons.values()].map((b) => b.mesh);
  }

  isButton(name) {
    return this.buttons.has(name);
  }

  press(name, source) {
    const b = this.buttons.get(name);
    if (!b || b.holders.has(source)) return;
    b.holders.add(source);
    if (b.holders.size > 1) return;
    b.spring.target = 1;
    b.held = 0;
    b.nextRepeat = REPEAT_DELAY;
    b.pendingRelease = false;
    this.hooks.onPress?.(name);
    if (b.spec.action) this.onAction(b.spec.action, { name, repeat: false });
  }

  release(name, source) {
    const b = this.buttons.get(name);
    if (!b || !b.holders.delete(source) || b.holders.size) return;
    if (b.held < MIN_HOLD) b.pendingRelease = true;
    else this.#up(b);
  }

  releaseAll(sourcePrefix = "") {
    for (const b of this.buttons.values()) {
      for (const s of [...b.holders]) if (s.startsWith(sourcePrefix)) this.release(b.name, s);
    }
  }

  #up(b) {
    b.spring.target = 0;
    b.pendingRelease = false;
    this.hooks.onRelease?.(b.name);
  }

  update(dt) {
    for (const b of this.buttons.values()) {
      const down = b.holders.size > 0 || b.pendingRelease;
      if (down) {
        b.held += dt;
        if (b.pendingRelease && b.held >= MIN_HOLD) this.#up(b);
        else if (b.holders.size && b.spec.repeat && b.held >= b.nextRepeat) {
          b.nextRepeat += REPEAT_RATE;
          this.onAction(b.spec.action, { name: b.name, repeat: true });
        }
      }
      if (!b.spring.settled) {
        b.spring.update(dt);
        b.mesh.position.z = b.restZ - b.spec.travel * b.spring.value;
      }
    }
  }
}
