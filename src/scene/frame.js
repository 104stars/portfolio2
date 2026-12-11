// Fotogramas: orden de los sistemas (FRAME), reloj (FrameClock) y useTick. El bucle que avanza el
// reloj y ajusta la resolución es FrameLoop.jsx.
//
// Cada sistema se suscribe con `useTick(fn, FRAME.x)` (un useFrame de R3F con prioridad). Las
// prioridades reproducen este orden en cada fotograma:
//   reloj → rendimiento → encendido → mando → botones → pintura → rig (consola y cámara)
//   → matriz de la pintura → charms (física, con la consola ya movida) → música → pantalla → render
// Cualquier prioridad > 0 desactiva el render automático de R3F: lo hace PostProcessing al final.
import { useFrame } from "@react-three/fiber";
import { createContext, use } from "react";

export const FRAME = Object.freeze({
  clock: 1,
  power: 2,
  input: 3,
  buttons: 4,
  colorway: 5,
  rig: 6,
  colorwaySync: 7,
  charms: 8,
  music: 9,
  screen: 10,
  render: 11,
});

/** Por debajo de estos FPS durante 2 s seguidos, FrameClock.measure() pide bajar la resolución. */
const MIN_FPS = 45;

/**
 * Reloj de la escena: `dt` (segundos, entre 0 y 0,1) y `elapsed` desde que arranca el bucle, más
 * los FPS medidos cada segundo. Usa la marca de tiempo del fotograma (requestAnimationFrame, o la
 * que se pase a advance() al avanzar a mano).
 */
export class FrameClock {
  dt = 0;
  elapsed = 0;
  last = performance.now();
  /** Marca de tiempo del fotograma en curso (la pone el efecto global de R3F). */
  timestamp = null;
  /** FPS del último segundo (para la vista de sistema). */
  fps = 60;
  #frames = 0;
  #acc = 0;
  #slow = 0;

  /** Empieza a contar desde ahora (al arrancar el bucle). */
  reset() {
    this.last = performance.now();
    this.elapsed = 0;
  }

  tick() {
    const now = this.timestamp ?? performance.now();
    this.dt = Math.min(Math.max((now - this.last) / 1000, 0), 0.1);
    this.last = now;
    this.elapsed += this.dt;
  }

  /** Mide los FPS y devuelve true una vez cada 2 s seguidos por debajo de MIN_FPS. */
  measure() {
    this.#frames++;
    this.#acc += this.dt;
    if (this.#acc < 1) return false;
    this.fps = Math.round(this.#frames / this.#acc);
    this.#frames = 0;
    this.#acc = 0;
    this.#slow = this.fps < MIN_FPS ? this.#slow + 1 : 0;
    if (this.#slow < 2) return false;
    this.#slow = 0;
    return true;
  }
}

export const ClockContext = createContext(null);

/** @returns {FrameClock} */
export const useClock = () => use(ClockContext);

/** `callback(dt, clock)` en cada fotograma, en el puesto `priority` (ver FRAME). */
export function useTick(callback, priority) {
  const clock = useClock();
  useFrame(() => callback(clock.dt, clock), priority);
}
