// Carga del PSP preparado (tools/blender/prepare_psp.py + tools/optimize-model.mjs).
// Contrato de nombres: Body, Screen, DPad_{Up,Down,Left,Right},
// Btn_{Cross,Circle,Triangle,Square,Home,VolDown,VolUp,Display,Sound,Select,Start}.
import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { plasticSurface } from "../shaders/wear-plastic.js";

export async function loadPSP(url, { renderer, onProgress } = {}) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url, (e) => {
    if (e.total) onProgress?.(e.loaded / e.total);
  });

  const root = gltf.scene;
  const parts = { root, body: null, screen: null, buttons: new Map() };
  const maxAniso = renderer?.getMaxAnisotropy?.() ?? 8;
  let bodyMaterial = null;
  let bodyAO = null;

  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === "Body") parts.body = o;
    else if (o.name === "Screen") parts.screen = o;
    else if (/^(DPad|Btn)_/.test(o.name)) parts.buttons.set(o.name, o);
    if (o.material?.name === "PSP_Body") bodyMaterial ??= o.material;
  });

  if (!parts.body || !parts.screen) throw new Error("El GLB no tiene los nodos Body/Screen esperados");

  // Cuerpo -> MeshPhysicalNodeMaterial: pintura negra + barniz cuya rugosidad sale del mapa de
  // desgaste (huellas, manchas, rayas). Ver src/shaders/wear-plastic.js.
  if (bodyMaterial) {
    const m = bodyMaterial;
    bodyAO = m.aoMap;
    for (const t of [m.map, m.normalMap, m.roughnessMap, m.aoMap]) if (t) t.anisotropy = maxAniso;
    const physical = new THREE.MeshPhysicalNodeMaterial({
      name: "PSP_Body_TSL",
      map: m.map,
      aoMap: m.aoMap,
      aoMapIntensity: m.aoMapIntensity ?? 1,
      ior: 1.5,
    });
    if (m.roughnessMap && m.normalMap) {
      const s = plasticSurface({
        map: m.map,
        mrMap: m.roughnessMap,
        normalMap: m.normalMap,
        normalScale: m.normalScale,
        roughnessFactor: m.roughness,
      });
      physical.colorNode = s.color;
      physical.normalNode = s.normal;
      physical.clearcoatNormalNode = s.normal; // el barniz sigue biseles y serigrafías en relieve
      physical.roughnessNode = s.roughness;
      physical.metalnessNode = s.metalness;
      physical.specularIntensityNode = s.specularIntensity;
      physical.clearcoatNode = s.clearcoat;
      physical.clearcoatRoughnessNode = s.clearcoatRoughness;
      physical.userData.wear = s.wear; // ajustes en caliente (depuración)
    } else {
      Object.assign(physical, { normalMap: m.normalMap, roughnessMap: m.roughnessMap, roughness: m.roughness });
      Object.assign(physical, { clearcoat: 0.8, clearcoatRoughness: 0.06 });
    }

    root.traverse((o) => {
      if (o.isMesh && o.material?.name === "PSP_Body") o.material = physical;
    });
    m.dispose();
  }

  // Vidrio de la pantalla: main.js le asigna después el material TSL de screenMaterial.js (creado
  // antes de cargar el GLB). Sus mapas (huellas del atlas vía TEXCOORD_1 + AO del marco) quedan
  // en la malla y se entregan al material que tenga en cada render (userData.useGlassMaps).
  const glassSrc = parts.screen.material;
  const glassRoughness = glassSrc?.roughnessMap;
  if (glassRoughness && parts.screen.geometry.getAttribute("uv1")) {
    glassRoughness.anisotropy = maxAniso;
    parts.screen.geometry.computeBoundingBox();
    const size = parts.screen.geometry.boundingBox.getSize(new THREE.Vector3()).multiply(parts.screen.scale);
    const glassMaps = {
      roughnessMap: glassRoughness,
      roughnessFactor: glassSrc.roughness,
      // Misma imagen que la AO del cuerpo: se usa ese objeto para no subirla dos veces a la GPU.
      aoMap: bodyAO ?? glassSrc.aoMap,
      displaySize: new THREE.Vector2(size.x, size.y),
    };
    parts.screen.userData.glassMaps = glassMaps;
    parts.screen.onBeforeRender = (_r, _s, _c, _g, material) => material?.userData?.useGlassMaps?.(glassMaps);
  } else {
    console.warn("[psp] El GLB no trae el mapa del vidrio (TEXCOORD_1): ejecuta `npm run model`.");
  }

  // Bounds para la sombra y el encuadre
  const box = new THREE.Box3().setFromObject(root);
  parts.size = box.getSize(new THREE.Vector3());
  parts.center = box.getCenter(new THREE.Vector3());

  // Centro del display (en coordenadas del modelo) para el zoom a la pantalla.
  parts.screenCenter = parts.screen.position.clone();
  return parts;
}
