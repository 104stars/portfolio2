// Modelo 3D que la pantalla del PSP muestra en el detalle de una habilidad (`model` en
// src/content/portfolio.js; hoy, la habitación de «Blender»). Es una escena aparte que se dibuja a
// una textura con fondo transparente; el material de la pantalla (material.js) la compone entre el
// fondo y la interfaz, así que pasa por el LCD como todo lo demás.
//
// El GLB se sirve tal cual (Draco + WebP) y trae la luz horneada en la textura emisiva, de modo
// que aquí no hacen falta luces.
import * as THREE from "three/webgpu";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { REDUCED_MOTION } from "../utils/motion.js";
import { ROOM } from "./ui/layout.js";

const FOV = 20;
/** Dirección desde la que se mira: la esquina abierta (las paredes están en -X y +Z), algo alta. */
const VIEW = new THREE.Vector3(1, 0.78, -1).normalize();
/** Vaivén horizontal: amplitud (rad) y velocidad (rad/s). Una vuelta entera enseñaría el reverso. */
const SWAY = { angle: 0.3, speed: 0.45 };
const UP = new THREE.Vector3(0, 1, 0);

export class RoomPreview {
  /**
   * @param {THREE.WebGPURenderer} renderer
   * @param {number} scale  píxeles por unidad lógica de la pantalla (como el lienzo de la interfaz)
   */
  constructor(renderer, scale) {
    this.renderer = renderer;
    this.target = new THREE.RenderTarget(Math.round(ROOM.w * scale), Math.round(ROOM.h * scale), { samples: 4 });
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, ROOM.w / ROOM.h, 0.5, 200);
    this.center = new THREE.Vector3();
    this.distance = 40;
    this.time = 0;
    /** idle | loading | ready | error */
    this.state = "idle";
    this.#draw(); // deja la textura creada (transparente) antes de que la muestre el material
  }

  get texture() {
    return this.target.texture;
  }

  /** Descarga el modelo (solo la primera vez). `onChange` avisa cuando cambia `state`. */
  load(url, onChange) {
    if (this.state !== "idle") return;
    this.state = "loading";
    const draco = new DRACOLoader();
    new GLTFLoader()
      .setDRACOLoader(draco)
      .loadAsync(url)
      .then((gltf) => {
        this.#add(gltf.scene);
        this.state = "ready";
      })
      .catch((error) => {
        console.error("[psp] No se pudo cargar la habitación", error);
        this.state = "error";
      })
      .finally(() => {
        draco.dispose(); // cierra sus workers: no se vuelve a decodificar nada
        onChange();
      });
  }

  /** Mueve la cámara y redibuja la textura. Solo se llama mientras se ve. */
  render(dt) {
    if (this.state !== "ready") return;
    this.time += dt;
    const yaw = REDUCED_MOTION ? 0 : Math.sin(this.time * SWAY.speed) * SWAY.angle;
    this.camera.position.copy(VIEW).applyAxisAngle(UP, yaw).multiplyScalar(this.distance).add(this.center);
    this.camera.lookAt(this.center);
    this.#draw();
  }

  /** Vuelve a la vista de frente (al abrir la página). */
  rewind() {
    this.time = 0;
  }

  #add(root) {
    const anisotropy = this.renderer.getMaxAnisotropy();
    const materials = new Map();
    root.traverse((o) => {
      if (!o.isMesh) return;
      const baked = o.material;
      if (!materials.has(baked)) {
        const map = baked.emissiveMap ?? baked.map;
        if (map) map.anisotropy = anisotropy;
        materials.set(baked, new THREE.MeshBasicNodeMaterial({ map, side: baked.side }));
        baked.dispose();
      }
      o.material = materials.get(baked);
    });
    this.scene.add(root);

    this.distance = frameModel(root, this.camera, this.center);
  }

  #draw() {
    const { renderer } = this;
    const previous = renderer.getRenderTarget();
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(previous);
    renderer.setClearColor(color, alpha);
  }
}

/**
 * Encuadre para todo el vaivén: deja en `center` el punto al que mirar y devuelve la distancia.
 * Usa la caja de cada malla y no la del conjunto, que tiene vacías las esquinas del lado abierto
 * y dejaría la habitación pequeña.
 */
function frameModel(root, camera, center) {
  root.updateMatrixWorld(true);
  const points = [];
  const bounds = new THREE.Box3();
  const box = new THREE.Box3();
  root.traverse((o) => {
    if (!o.isMesh) return;
    box.setFromObject(o);
    bounds.union(box);
    for (let i = 0; i < 8; i++)
      points.push(
        new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z),
      );
  });
  bounds.getCenter(center);

  const tanY = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const tanX = tanY * camera.aspect;
  const views = [-SWAY.angle, 0, SWAY.angle].map((yaw) => {
    const dir = VIEW.clone().applyAxisAngle(UP, yaw);
    const right = new THREE.Vector3().crossVectors(UP, dir).normalize();
    return { dir, right, up: new THREE.Vector3().crossVectors(dir, right) };
  });
  const point = new THREE.Vector3();
  const fit = () => {
    let distance = 0;
    for (const { dir, right, up } of views)
      for (const p of points) {
        point.subVectors(p, center);
        const depth = point.dot(dir);
        distance = Math.max(distance, depth + Math.abs(point.dot(right)) / tanX, depth + Math.abs(point.dot(up)) / tanY);
      }
    return distance;
  };

  // Centra la silueta en vertical (la perspectiva la descuadra) y vuelve a medir.
  let distance = fit();
  const { dir, up } = views[1];
  for (let pass = 0; pass < 3; pass++) {
    let min = Infinity;
    let max = -Infinity;
    for (const p of points) {
      point.subVectors(p, center);
      const y = point.dot(up) / (distance - point.dot(dir));
      min = Math.min(min, y);
      max = Math.max(max, y);
    }
    center.addScaledVector(up, ((min + max) / 2) * distance);
    distance = fit();
  }
  return distance;
}
