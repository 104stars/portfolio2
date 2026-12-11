// Estudio fotográfico virtual para el entorno (IBL) del PSP.
//
// El plástico del PSP es negro y brillante: casi todo lo que se ve en él es el REFLEJO del entorno,
// no su color (albedo ~0.02). Por eso el estudio se diseña como en una foto de producto real: cajas
// de luz grandes y suaves (con degradado y bordes difusos) que dibujan reflejos largos en biseles y
// botones, tiras laterales para el contorno y contraluces para separar la silueta del fondo.
// La zona justo delante (lo que refleja el vidrio de la pantalla vista de frente, ±8° alrededor de
// +Z) se deja oscura a propósito, como la "bandera negra" alrededor del objetivo en un estudio, para
// que la imagen no se vele.
//
// Todo se hornea una sola vez con PMREMGenerator (coste por fotograma: cero). Para ajustar en vivo:
// modifica `stage.studio` y llama a `stage.rebakeEnvironment()`.
import * as THREE from "three/webgpu";
import { Fn, abs, float, length, max, min, mix, positionLocal, pow, smoothstep, uv, vec2, vec3 } from "three/tsl";

const DEG = Math.PI / 180;

/**
 * Parámetros del estudio. Ángulos en grados: az 0 = frente (+Z, donde está la cámara), +90 = derecha;
 * el 0 = horizonte, +90 = cenit. w/h en unidades de escena a `dist` del centro.
 * grad: [abajo, arriba] multiplicador vertical del panel (degradado de difusor).
 */
export const STUDIO = {
  sigma: 0.02,
  size: 256,
  room: { floor: 0.006, horizon: 0.03, ceiling: 0.045, color: "#e4ebf5" },
  panels: [
    // Caja cenital grande: biseles superiores, cúpulas de los botones y cantos.
    { name: "top", az: 0, el: 64, dist: 6, w: 8.5, h: 3.2, r: 0.8, soft: 0.5, intensity: 4.2, color: "#ffffff", grad: [0.55, 1.0] },
    // Difusor frontal alto: degradado elegante en la mitad superior del frontal (su borde inferior
    // queda por encima de lo que refleja el vidrio de la pantalla visto de frente).
    { name: "front", az: 0, el: 12, dist: 6, w: 9, h: 4.2, r: 1.2, soft: 1.0, intensity: 1.6, color: "#f4f6ff", grad: [0.0, 1.0], gamma: 0.8 },
    // Tiras que flanquean la cámara (justo fuera del cono que refleja la pantalla): brillo vertical
    // en las alas del frontal (cruceta y botones) sin velar la imagen.
    { name: "flankL", az: -12.5, el: 2, dist: 6, w: 0.7, h: 4.5, r: 0.3, soft: 0.5, intensity: 1.2, color: "#ffffff", grad: [0.15, 1.0] },
    { name: "flankR", az: 12.5, el: 2, dist: 6, w: 0.7, h: 4.5, r: 0.3, soft: 0.5, intensity: 1.2, color: "#ffffff", grad: [0.15, 1.0] },
    // Tiras laterales (kickers): reflejos largos y nítidos en los extremos redondeados.
    { name: "left", az: -74, el: 14, dist: 6, w: 0.5, h: 7.5, r: 0.25, soft: 0.15, intensity: 4.5, color: "#eef3ff", grad: [0.35, 1.0] },
    { name: "right", az: 80, el: 14, dist: 6, w: 0.5, h: 7.5, r: 0.25, soft: 0.15, intensity: 4.0, color: "#fff8f0", grad: [0.35, 1.0] },
    // Contraluces: separan la silueta del fondo oscuro. "rim" queda justo detrás (lo que reflejan
    // los cantos vistos de frente); los laterales dibujan los costados en vistas de 3/4.
    { name: "rim", az: 180, el: 6, dist: 6, w: 7, h: 2.6, r: 0.6, soft: 0.8, intensity: 2.0, color: "#ffffff", grad: [0.5, 1.0] },
    { name: "rimL", az: -150, el: 22, dist: 6, w: 0.7, h: 6, r: 0.3, soft: 0.2, intensity: 3.2, color: "#cfdcff", grad: [0.3, 1.0] },
    { name: "rimR", az: 148, el: 26, dist: 6, w: 0.7, h: 6, r: 0.3, soft: 0.2, intensity: 3.6, color: "#ffffff", grad: [0.3, 1.0] },
    { name: "back", az: 180, el: 40, dist: 6, w: 6, h: 1.8, r: 0.7, soft: 0.8, intensity: 1.6, color: "#ffffff", grad: [0.6, 1.0] },
    // Rebote del suelo (tarjeta blanca baja): perfila el bisel inferior sin lavar la pantalla.
    { name: "floor", az: 0, el: -48, dist: 6, w: 9, h: 3.2, r: 1, soft: 1.2, intensity: 0.9, color: "#fff6ec", grad: [1.0, 0.5] },
  ],
};

function direction(az, el, dist) {
  const a = az * DEG;
  const e = el * DEG;
  return new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).multiplyScalar(dist);
}

const vec3Of = (c) => vec3(c.r, c.g, c.b);

/** Caja de luz: rectángulo redondeado con borde difuso, punto caliente central y degradado vertical. */
function softbox(p) {
  const { w, h, r = 0.3, soft = 0.4, intensity = 1, color = "#ffffff", grad = [1, 1], gamma = 1 } = p;
  const tint = new THREE.Color(color).multiplyScalar(intensity);
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  mat.colorNode = Fn(() => {
    const q = uv().sub(0.5).mul(vec2(w, h));
    const b = vec2(w / 2 - r, h / 2 - r);
    const e = abs(q).sub(b);
    const sdf = length(max(e, 0.0)).add(min(max(e.x, e.y), 0.0)).sub(r); // < 0 dentro
    const mask = smoothstep(0.0, soft, sdf.negate());
    const qn = q.div(vec2(w / 2, h / 2));
    const hot = float(1.0).sub(qn.dot(qn).mul(0.12)); // difusor: centro algo más caliente
    const g = mix(float(grad[0]), float(grad[1]), pow(uv().y, gamma));
    return vec3Of(tint).mul(mask.mul(hot).mul(g));
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.name = p.name ?? "softbox";
  mesh.position.copy(direction(p.az, p.el, p.dist ?? 6));
  if (Math.abs(p.el) > 75) mesh.up.set(0, 0, -1);
  mesh.lookAt(0, 0, 0);
  if (p.roll) mesh.rotateZ(p.roll * DEG);
  return mesh;
}

/** Sala: esfera con degradado suelo -> horizonte -> techo (base tenue que da forma a todo el cuerpo). */
function room({ floor, horizon, ceiling, color = "#ffffff" }) {
  const f = new THREE.Color(color).multiplyScalar(floor);
  const hz = new THREE.Color(color).multiplyScalar(horizon);
  const c = new THREE.Color(color).multiplyScalar(ceiling);
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  mat.colorNode = Fn(() => {
    const y = positionLocal.normalize().y;
    const down = mix(vec3Of(hz), vec3Of(f), smoothstep(0.0, 0.5, y.negate()));
    const up = mix(vec3Of(hz), vec3Of(c), smoothstep(0.0, 0.7, y));
    return y.greaterThan(0.0).select(up, down);
  })();
  return new THREE.Mesh(new THREE.SphereGeometry(20, 64, 32), mat);
}

/** Hornea el estudio a un mapa de entorno prefiltrado. Devuelve el RenderTarget (su .texture es el env). */
export function bakeStudio(renderer, params = STUDIO) {
  const env = new THREE.Scene();
  env.add(room(params.room));
  for (const p of params.panels) if (p.intensity > 0) env.add(softbox(p));

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(env, params.sigma ?? 0.02, 0.1, 50, { size: params.size ?? 256 });
  pmrem.dispose();
  env.traverse((o) => {
    if (o.isMesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
  return target;
}
