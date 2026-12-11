// Servicios compartidos de la escena 3D (dentro del <Canvas>): valores que escribe un sistema y
// leen otros en el mismo fotograma. Son uniforms TSL u objetos mutables, nunca estado de React:
// cambian en cada fotograma sin provocar renders.
import { createContext, use } from "react";
import * as THREE from "three/webgpu";
import { uniform } from "three/tsl";

/**
 * @typedef {object} Stage
 * @property {object} themeColor  uniform(Color): color del tema de la pantalla. Lo escribe la
 *   pantalla; tiñe el fondo, el charco de luz del suelo y el filo de la pintura de la carcasa.
 * @property {{ value: number }} screenPower  encendido de la pantalla (0..1): escala el bloom.
 * @property {{ strength: object, base: number, ref: { current: THREE.Mesh | null } }} shadow
 *   sombra de contacto: opacidad (uniform), opacidad base y malla (el rig la anima al flotar).
 * @property {{ fitDistance: number, closeDistance: number }} framing  distancias de cámara para
 *   encuadrar el PSP entero o solo la pantalla (según el aspecto de la ventana).
 * @property {() => void} render  dibuja un fotograma con o sin post-proceso (lo pone PostProcessing).
 * @property {object | null} fx  post-proceso: { pipeline, bloom, vignetteStrength, grainAmount }
 *   (lo pone PostProcessing; sus uniforms se pueden ajustar en caliente).
 * @property {object} lights  luces directas { ambient, key, fill } (las pone Lights).
 * @property {object} studio  estudio de luces horneado en el entorno (lighting-studio.js).
 * @property {() => void} rebakeEnvironment  vuelve a hornear `studio` (para ajustarlo en caliente).
 */

/** @returns {Stage} */
export function createStage() {
  return {
    themeColor: uniform(new THREE.Color("#3fa6e0")),
    screenPower: { value: 0 },
    shadow: { strength: uniform(0.55), base: 0.65, ref: { current: null } },
    framing: { fitDistance: 1, closeDistance: 1 },
    render: () => {},
    fx: null,
    lights: {},
    studio: null,
    rebakeEnvironment: () => {},
  };
}

export const StageContext = createContext(null);

/** @returns {Stage} */
export const useStage = () => use(StageContext);
