// Nebulosa de Orión dentro de la estrella de galaxia: volumen trazado en el shader.
//
// Como en la foto de Orión:
// - gas de hidrógeno que emite en magenta/rosa, blanco-rosado cerca del núcleo (donde están las
//   estrellas jóvenes que lo iluminan);
// - velos azul lavanda (polvo que refleja luz azul) en hilos finos hacia las afueras;
// - bandas de polvo oscuro, marrón, que tapan lo que hay detrás;
// - muchas estrellas pequeñas y pocas muy brillantes, azules, con destellos en cruz.
// Animado: las nubes se arremolinan despacio (ruido deformado que deriva en el tiempo) y las
// estrellas centellean.
//
// El ruido sale de una textura 3D precalculada (ruido de gradiente periódico, 4 canales
// independientes), no de funciones de ruido en el shader: con mx_noise/mx_fractal/Worley en cada
// paso el shader era tan grande que el navegador tardaba ~11 s en compilarlo y congelaba la página
// al cargar. Las estrellas pequeñas las ponen los sprites (stardust.js).
import * as THREE from "three/webgpu";
import {
  Fn,
  Loop,
  cameraPosition,
  color,
  dot,
  exp,
  float,
  mix,
  modelWorldMatrixInverse,
  positionLocal,
  sin,
  smoothstep,
  texture,
  texture3D,
  time,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

const tint = (hex) => color(new THREE.Color(hex));

/** Textura de ruido: `RES`³ texeles, periodo de `PERIOD` celdas (en unidades del ruido). */
const NOISE = { res: 48, period: 12 };

/**
 * Ruido de gradiente 3D periódico (Perlin) en 4 canales independientes, guardado como
 * (n + 1) / 2 en RGBA8. Se repite cada NOISE.period unidades: muestrear en p / period.
 */
function noiseTexture() {
  const { res, period } = NOISE;
  const grads = Array.from({ length: 4 }, () => {
    const g = new Float32Array(period ** 3 * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < period ** 3; i++) v.randomDirection().toArray(g, i * 3);
    return g;
  });
  const data = new Uint8Array(res ** 3 * 4);
  const step = period / res;
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const at = (x, y, z) => (x % period) + period * ((y % period) + period * (z % period));
  for (let k = 0; k < res; k++) {
    const z = k * step;
    const z0 = Math.floor(z);
    const fz = z - z0;
    const wz = fade(fz);
    for (let j = 0; j < res; j++) {
      const y = j * step;
      const y0 = Math.floor(y);
      const fy = y - y0;
      const wy = fade(fy);
      for (let i = 0; i < res; i++) {
        const x = i * step;
        const x0 = Math.floor(x);
        const fx = x - x0;
        const wx = fade(fx);
        const o = (i + res * (j + res * k)) * 4;
        for (let c = 0; c < 4; c++) {
          const g = grads[c];
          const corner = (dx, dy, dz) => {
            const b = at(x0 + dx, y0 + dy, z0 + dz) * 3;
            return g[b] * (fx - dx) + g[b + 1] * (fy - dy) + g[b + 2] * (fz - dz);
          };
          const x00 = corner(0, 0, 0) + (corner(1, 0, 0) - corner(0, 0, 0)) * wx;
          const x10 = corner(0, 1, 0) + (corner(1, 1, 0) - corner(0, 1, 0)) * wx;
          const x01 = corner(0, 0, 1) + (corner(1, 0, 1) - corner(0, 0, 1)) * wx;
          const x11 = corner(0, 1, 1) + (corner(1, 1, 1) - corner(0, 1, 1)) * wx;
          const y0v = x00 + (x10 - x00) * wy;
          const y1v = x01 + (x11 - x01) * wy;
          // el ruido de gradiente 3D llega a ±√3/2; se lleva a ±1 como mx_noise
          const n = ((y0v + (y1v - y0v) * wz) / 0.866) * 0.5 + 0.5;
          data[o + c] = Math.max(0, Math.min(255, Math.round(n * 255)));
        }
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, res, res, res);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

export const ORION = {
  steps: 32,
  /** Escala del ruido (1/mm): más alto, nubes más pequeñas. */
  scale: 0.42,
  /** Velocidad del remolino de las nubes. */
  flow: 0.035,
  /** Núcleo brillante: desplazamiento desde el centro (mm) y radio. */
  core: [-0.9, 0.7],
  coreRadius: 1.8,
  /** Cuánto gas hay: umbral del ruido (más alto, más huecos oscuros). */
  cover: 0.46,
  emission: 0.5,
  veils: 0.3,
  /** Textura del gas: hilos densos (como la nebulosa) y grano fino (±). */
  filaments: 0.45,
  grain: 0.6,
  dust: 3,
  colors: {
    gas: "#ff2a6d",
    deep: "#b81f5c",
    core: "#ffd3e6",
    veil: "#6d7cff",
    lavender: "#b4a3ff",
    dust: "#2a120c",
  },
  /** Estrellas brillantes con destellos: cuántas y el cúmulo del núcleo (el Trapecio). */
  brightStars: 10,
  trapezium: 4,
};

/**
 * @param {object} field campo de alturas de la estrella (field.js)
 * @returns {{ node: Node, dispose: () => void }} node: vec4(luz emitida, transmitancia)
 */
export function orionVolume(field, o = ORION) {
  const noiseTex = noiseTexture();
  /** Ruido en p (4 canales independientes, ±1). */
  const N = (p) => texture3D(noiseTex, p.div(NOISE.period)).mul(2).sub(1);
  const toMm = 100;
  const H = field.H * toMm;
  const minMm = vec2(field.min.x * toMm, field.min.y * toMm);
  const spanMm = field.span * toMm;
  const ds = (2.6 * H) / o.steps;
  const cx = (field.min.x + field.span / 2) * toMm;
  const cy = (field.min.y + field.span / 2) * toMm;
  const core = vec3(cx + o.core[0], cy + o.core[1], 0);
  const R2 = o.coreRadius * o.coreRadius;
  const C = Object.fromEntries(Object.entries(o.colors).map(([k, v]) => [k, tint(v)]));
  const t = time.mul(o.flow);

  // estrellas brillantes: posiciones (mm) dentro de la estrella; el Trapecio junto al núcleo
  const bright = [];
  const inside = (x, y, z) => field.sample(x / toMm, y / toMm) * toMm > Math.abs(z) + 0.25;
  let guard = 0;
  while (bright.length < o.brightStars && guard++ < 5000) {
    const trap = bright.length < o.trapezium;
    const x = trap ? cx + o.core[0] + (Math.random() - 0.5) * 0.9 : cx + (Math.random() - 0.5) * spanMm;
    const y = trap ? cy + o.core[1] + (Math.random() - 0.5) * 0.9 : cy + (Math.random() - 0.5) * spanMm;
    const z = (Math.random() - 0.5) * H;
    if (!inside(x, y, z)) continue;
    const big = trap ? 0.7 + Math.random() * 0.4 : 0.35 + Math.random() ** 2 * 1.1;
    const hue = Math.random() < 0.8 ? (Math.random() < 0.5 ? "#9ec2ff" : "#d6e4ff") : "#ffe2b8";
    bright.push({ p: vec3(x, y, z), big, col: tint(hue), f: 1.5 + Math.random() * 2.5, ph: Math.random() * 6.28 });
  }

  const node = Fn(() => {
    const cam = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.mul(toMm);
    const start = positionLocal.mul(toMm).toVar();
    const dir = start.sub(cam).normalize().toVar();
    const T = float(1).toVar();
    const light = vec3(0).toVar();
    Loop(o.steps, ({ i }) => {
      const p = start.add(dir.mul(float(i).add(0.5).mul(ds))).toVar();
      const uv = p.xy.sub(minMm).div(spanMm);
      const h = texture(field.texture, uv).r.mul(H);
      const inside = smoothstep(0, 0.12, h.sub(p.z.abs()));
      const q = p.mul(o.scale);
      // ruido deformado (hilos y volutas) que se arremolina con el tiempo
      const warpSample = N(q.mul(0.7).add(vec3(0, t, t.mul(0.6)))).toVar();
      const w = q.add(warpSample.xyz.mul(1.1)).toVar();
      // fractal de 4 octavas (lacunaridad 2,05, ganancia 0,55)
      const wn = w.add(vec3(t.mul(0.4), 0, 0));
      const n = N(wn)
        .a.add(N(wn.mul(2.05)).a.mul(0.55))
        .add(N(wn.mul(4.2)).a.mul(0.3025))
        .add(N(wn.mul(8.62)).a.mul(0.166))
        .mul(0.5)
        .add(0.5)
        .toVar();
      // cercanía al núcleo
      const rc = p.xy.sub(core.xy);
      const k = exp(dot(rc, rc).div(-R2));
      // gas: más denso y brillante cerca del núcleo, blanco-rosado en su centro
      // textura: hilos densos (como en la nebulosa) y grano fino que rompe las nubes lisas
      const fine = N(w.mul(2.3).add(n.mul(1.7))).toVar();
      const fil = fine.r.abs().oneMinus().pow(6);
      const wg = w.mul(3.4).add(vec3(1.7, t.mul(0.5), 0));
      const grain = N(wg).g.add(N(wg.mul(2.2)).g.mul(0.6)).mul(o.grain).add(1);
      const gas = smoothstep(o.cover, o.cover + 0.34, n)
        .pow(1.5)
        .add(fil.mul(o.filaments).mul(smoothstep(o.cover - 0.12, o.cover + 0.1, n)))
        .mul(grain.max(0))
        .mul(k.mul(2.2).add(0.25))
        .mul(inside)
        .mul(o.emission);
      const gasColor = mix(mix(C.deep, C.gas, smoothstep(0.45, 0.75, n)), C.core, k.pow(1.5).mul(smoothstep(0.45, 0.75, n)).mul(0.85));
      // velos azules: hilos finos, sobre todo lejos del núcleo
      const coarse = N(w.mul(1.45).add(vec3(5.2, 1.3, 0))).toVar();
      const ridge = coarse.r.abs().oneMinus().pow(5);
      const veil = ridge.mul(k.oneMinus().mul(0.8).add(0.2)).mul(smoothstep(0.25, 0.55, n)).mul(inside).mul(o.veils);
      const veilColor = mix(C.veil, C.lavender, smoothstep(0.4, 0.7, n));
      // polvo oscuro: bandas que solo aparecen en algunas zonas
      const lane = coarse.b.abs().oneMinus().pow(7);
      const zone = smoothstep(0.5, 0.72, N(q.mul(0.45).add(vec3(9.1, 0, t.mul(0.3)))).b.mul(0.5).add(0.5));
      const dust = lane.mul(zone).mul(inside).mul(o.dust);
      light.addAssign(gasColor.mul(gas).add(veilColor.mul(veil)).add(C.dust.mul(dust.mul(0.3))).mul(ds).mul(T));
      T.mulAssign(exp(gas.mul(0.12).add(veil.mul(0.1)).add(dust).mul(ds).negate()));
    });
    // estrellas brillantes con destellos en cruz (ejes de la cámara, como en las fotos)
    // ejes de pantalla aproximados: horizontal ⟂ al rayo y a la vertical del mundo
    const worldUp = modelWorldMatrixInverse.mul(vec4(0, 1, 0, 0)).xyz;
    const right = dir.cross(worldUp).normalize().toVar();
    const up = right.cross(dir).normalize().toVar();
    const seen = mix(float(1), T, 0.5);
    for (const s of bright) {
      const v = s.p.sub(start);
      const along = dot(v, dir).max(0);
      const perp = v.sub(dir.mul(along));
      const a = dot(perp, right).abs();
      const b = dot(perp, up).abs();
      const d2 = dot(perp, perp);
      const L = 0.35 * s.big;
      const spikes = exp(a.div(-L)).mul(exp(b.div(-0.012))).add(exp(b.div(-L)).mul(exp(a.div(-0.012))));
      const glow = exp(d2.div(-0.004 * s.big))
        .mul(3)
        .add(exp(d2.sqrt().div(-0.18 * s.big)).mul(0.35))
        .add(spikes.mul(0.5));
      const tw = sin(time.mul(s.f).add(s.ph)).mul(0.12).add(0.88);
      light.addAssign(s.col.mul(glow.mul(s.big).mul(tw).mul(seen)));
    }
    return vec4(light, T);
  })();
  return { node, dispose: () => noiseTex.dispose() };
}
