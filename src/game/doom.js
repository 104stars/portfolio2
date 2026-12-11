// DOOM (id Software, 1993) compilado a WebAssembly, con el episodio shareware dentro del binario.
//
// El módulo (public/doom/doom.wasm) viene del proyecto «WebAssembly from Scratch: From FizzBuzz to
// DooM» de Cornelius Diekmann (github.com/diekmann/wasm-fizzbuzz; DOOM es GPL-2.0). No tiene sonido:
// solo recibe eventos de teclado y entrega cada fotograma como 640x400 RGBA en su memoria.
//
// Aquí se carga, se avanza un paso por fotograma de la escena y el fotograma se copia a una
// DataTexture que la pantalla del PSP muestra a través de su shader (src/screen/material.js).
import * as THREE from "three/webgpu";

export const DOOM_W = 640;
export const DOOM_H = 400;
const WASM_URL = "/doom/doom.wasm";
const FRAME_BYTES = DOOM_W * DOOM_H * 4;

/** Códigos de tecla de DOOM (doomdef.h): flechas, Ctrl = disparar, Alt = desplazarse, Mayús = correr. */
const KEY = { left: 172, up: 173, right: 174, down: 175, ctrl: 157, alt: 184, shift: 182, enter: 13, escape: 27, space: 32, backspace: 127 };

/**
 * Botón del PSP -> teclas de DOOM. ✕ dispara y confirma en los menús; ○ usa/abre y vuelve atrás en
 * los menús; START es Enter y SELECT abre el menú (Esc). HOME no está aquí: sale del juego.
 */
const KEYS = {
  DPad_Up: [KEY.up],
  DPad_Down: [KEY.down],
  DPad_Left: [KEY.left],
  DPad_Right: [KEY.right],
  Btn_Cross: [KEY.ctrl, KEY.enter],
  Btn_Circle: [KEY.space, KEY.backspace],
  Btn_Square: [KEY.alt],
  Btn_Triangle: [KEY.shift],
  Btn_Start: [KEY.enter],
  Btn_Select: [KEY.escape],
};

export class Doom {
  constructor() {
    /** idle | loading | ready | error */
    this.state = "idle";
    this.texture = new THREE.DataTexture(new Uint8Array(FRAME_BYTES), DOOM_W, DOOM_H, THREE.RGBAFormat);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;

    this.memory = new WebAssembly.Memory({ initial: 108 });
    this.exports = null;
    /** Teclas de DOOM que están pulsadas (cada una con cuántos botones la mantienen). */
    this.down = new Map();
    /** Botones del PSP que están pulsados ahora mismo. */
    this.held = new Set();
  }

  get ready() {
    return this.state === "ready";
  }

  async load() {
    if (this.state !== "idle") return;
    this.state = "loading";
    try {
      const imports = {
        js: {
          js_console_log: () => {},
          js_stdout: () => {},
          js_stderr: () => {},
          js_draw_screen: (ptr) => this.#draw(ptr),
          js_milliseconds_since_start: () => performance.now(),
        },
        env: { memory: this.memory },
      };
      let result;
      try {
        result = await WebAssembly.instantiateStreaming(fetch(WASM_URL), imports);
      } catch {
        // El servidor no sirve .wasm como application/wasm: se instancia desde los bytes.
        const bytes = await (await fetch(WASM_URL)).arrayBuffer();
        result = await WebAssembly.instantiate(bytes, imports);
      }
      this.exports = result.instance.exports;
      this.exports.main();
      this.state = "ready";
    } catch (error) {
      console.error("[doom]", error);
      this.state = "error";
    }
  }

  #draw(ptr) {
    this.texture.image.data.set(new Uint8Array(this.memory.buffer, ptr, FRAME_BYTES));
    this.texture.needsUpdate = true;
  }

  /** Un paso del bucle del juego (DOOM lleva su propio reloj a 35 tics por segundo). */
  step() {
    if (this.ready) this.exports.doom_loop_step();
  }

  #send(code, isDown) {
    const n = (this.down.get(code) ?? 0) + (isDown ? 1 : -1);
    if (isDown && n === 1) this.exports.add_browser_event(0, code);
    if (!isDown && n === 0) this.exports.add_browser_event(1, code);
    if (n <= 0) this.down.delete(code);
    else this.down.set(code, n);
  }

  /** Pulsa un botón del PSP (nombre del nodo del GLB). Ignora los que no tienen tecla en DOOM. */
  press(name) {
    if (!this.ready || this.held.has(name) || !KEYS[name]) return;
    this.held.add(name);
    for (const code of KEYS[name]) this.#send(code, true);
  }

  /** Suelta un botón; siempre se envía, aunque el juego se haya cerrado entretanto. */
  release(name) {
    if (!this.held.delete(name)) return;
    for (const code of KEYS[name]) this.#send(code, false);
  }

  releaseAll() {
    for (const name of [...this.held]) this.release(name);
  }
}
