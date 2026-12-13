// Relleno de la estrella puffy: resina con la nebulosa de Orión dentro (orion.js) y miles de
// estrellas sueltas que flotan en ella como en una lámpara de lava y se revuelven al sacudirla
// (stardust.js, movidas por fluid.js).
import * as THREE from "three/webgpu";
import { color } from "three/tsl";
import { cavityField, scatterInside, starHeightField } from "./field.js";
import { tracerFlow } from "./fluid.js";
import { orionVolume } from "./orion.js";
import { STARDUST, createStardust } from "./stardust.js";
import { mm } from "../geometry.js";

/**
 * @param {object} params medidas de la estrella (PUFFY_STAR)
 * @returns {{ material: THREE.Material, object: THREE.Object3D,
 *   update: (dt: number, body: object, gravity: {x: number, y: number, z: number}) => void, dispose: () => void }}
 *   `material` para la carcasa (renderOrder 2); `object` va dentro del charm; `update` cada
 *   fotograma con su cuerpo de Rapier y la gravedad del mundo de los charms
 */
export function createGalaxyFill(params) {
  // 128²: el shader lo filtra; más resolución solo alarga la carga
  const field = starHeightField(params, 128);
  const orion = orionVolume(field);
  const volume = orion.node;
  // Resina pulida. No escribe profundidad (va con las transparentes) para que las estrellas de
  // dentro, que se dibujan después sumando luz, no queden tapadas por su propia cara.
  const material = new THREE.MeshPhysicalNodeMaterial({
    name: "Charm_Galaxy",
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    ior: 1.52,
    specularIntensity: 1,
    transparent: true,
    depthWrite: false,
  });
  // fondo casi negro (espacio) donde no hay gas; la luz de la nebulosa es emisiva
  material.colorNode = color(new THREE.Color("#04030a")).mul(volume.a).add(volume.xyz.mul(0.12));
  material.emissiveNode = volume.xyz.mul(0.6);

  const cavity = cavityField(params);
  const tracers = scatterInside(cavity, STARDUST.tracers, mm(0.2)).map((p) => ({ p }));
  const stars = createStardust(cavity, tracers);
  const flow = tracerFlow(cavity, tracers);
  let acc = 0;
  let phase = 0;
  return {
    material,
    object: stars.object,
    // A 30 Hz y repartido: un fotograma mueve el líquido y las partículas (con el tiempo de los
    // dos) y el siguiente recoloca las estrellas. Lo de dentro se mueve décimas de mm por segundo:
    // no se nota, y ningún fotograma carga con todo (la estrella sigue al llavero en cada uno).
    update(dt, body, gravity) {
      acc += dt;
      if ((phase ^= 1)) {
        flow(acc, body, gravity);
        acc = 0;
      } else stars.update();
    },
    dispose() {
      material.dispose();
      field.texture.dispose();
      orion.dispose();
      cavity.texture.dispose();
      stars.dispose();
    },
  };
}
