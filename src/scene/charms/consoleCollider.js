// Colisionador de la consola para los charms: los triángulos del propio modelo (carcasa y
// botones) que quedan a su alcance alrededor del agujero de la correa. Es la malla que se ve, así
// que un charm no puede atravesar ni quedarse flotando sobre la carcasa.
import { Matrix4, Vector3 } from "three";

/**
 * Recorta una sopa de triángulos a los que tocan una esfera (prueba conservadora por la esfera
 * que envuelve cada triángulo) y compacta los vértices.
 * @param {Float32Array} positions  xyz por vértice
 * @param {ArrayLike<number>} indices  tres por triángulo
 * @param {number[]} center
 * @param {number} radius
 */
export function cropTriangles(positions, indices, center, radius) {
  const [cx, cy, cz] = center;
  const keep = [];
  const remap = new Map();
  const verts = [];
  const vx = (i) => positions[i * 3];
  const vy = (i) => positions[i * 3 + 1];
  const vz = (i) => positions[i * 3 + 2];
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t];
    const b = indices[t + 1];
    const c = indices[t + 2];
    const mx = (vx(a) + vx(b) + vx(c)) / 3;
    const my = (vy(a) + vy(b) + vy(c)) / 3;
    const mz = (vz(a) + vz(b) + vz(c)) / 3;
    let r = 0;
    for (const i of [a, b, c]) r = Math.max(r, Math.hypot(vx(i) - mx, vy(i) - my, vz(i) - mz));
    if (Math.hypot(mx - cx, my - cy, mz - cz) > radius + r) continue;
    for (const i of [a, b, c]) {
      if (!remap.has(i)) {
        remap.set(i, verts.length / 3);
        verts.push(vx(i), vy(i), vz(i));
      }
      keep.push(remap.get(i));
    }
  }
  return { vertices: new Float32Array(verts), indices: new Uint32Array(keep) };
}

/**
 * Junta las mallas de `root` en el espacio de su padre (el pivote que mueve la consola) y recorta
 * las que quedan a menos de `radius` de `center`. No depende de que `root` ya esté colgado del
 * pivote: se usa su matriz local, así sirve también durante el primer render.
 * @param {import("three").Object3D} root
 */
export function consoleCollider(root, center, radius) {
  root.updateWorldMatrix(true, true);
  const toParent = new Matrix4().copy(root.matrixWorld).invert().premultiply(root.matrix);
  const positions = [];
  const indices = [];
  const v = new Vector3();
  const m = new Matrix4();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    m.multiplyMatrices(toParent, o.matrixWorld);
    const p = o.geometry.attributes.position;
    const base = positions.length / 3;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      positions.push(v.x, v.y, v.z);
    }
    const index = o.geometry.index;
    if (index) for (let i = 0; i < index.count; i++) indices.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) indices.push(base + i);
  });
  const mesh = cropTriangles(new Float32Array(positions), indices, center, radius);
  if (!mesh.indices.length) throw new Error("charms: no hay triángulos de la consola cerca del agujero de la correa");
  return mesh;
}
