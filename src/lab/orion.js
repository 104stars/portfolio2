// Relleno "nebulosa de Orión" para la estrella de galaxia: volumen trazado en el shader.
//
// Como en la foto de Orión:
// - gas de hidrógeno que emite en magenta/rosa, blanco-rosado cerca del núcleo (donde están las
//   estrellas jóvenes que lo iluminan);
// - velos azul lavanda (polvo que refleja luz azul) en hilos finos hacia las afueras;
// - bandas de polvo oscuro, marrón, que tapan lo que hay detrás;
// - muchas estrellas pequeñas y pocas muy brillantes, azules, con destellos en cruz.
// Animado: las nubes se arremolinan despacio (ruido deformado que deriva en el tiempo) y las
// estrellas centellean.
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
  mx_cell_noise_float,
  mx_fractal_noise_float,
  mx_noise_vec3,
  mx_noise_float,
  mx_worley_noise_float,
  positionLocal,
  sin,
  smoothstep,
  texture,
  time,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

const tint = (hex) => color(new THREE.Color(hex));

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
 * @param {object} field campo de alturas de la estrella (resins.js)
 * @returns {Node} vec4(luz emitida, transmitancia)
 */
export function orionVolume(field, o = ORION) {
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

  return Fn(() => {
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
      const warp = mx_noise_vec3(q.mul(0.7).add(vec3(0, t, t.mul(0.6))));
      const w = q.add(warp.mul(1.1)).toVar();
      const n = mx_fractal_noise_float(w.add(vec3(t.mul(0.4), 0, 0)), 4, 2.05, 0.55).mul(0.5).add(0.5);
      // cercanía al núcleo
      const rc = p.xy.sub(core.xy);
      const k = exp(dot(rc, rc).div(-R2));
      // gas: más denso y brillante cerca del núcleo, blanco-rosado en su centro
      // textura: hilos densos (como en la nebulosa) y grano fino que rompe las nubes lisas
      const fil = mx_noise_float(w.mul(2.3).add(n.mul(1.7))).abs().oneMinus().pow(6);
      const grain = mx_fractal_noise_float(w.mul(3.4).add(vec3(1.7, t.mul(0.5), 0)), 2, 2.2, 0.6).mul(o.grain).add(1);
      const gas = smoothstep(o.cover, o.cover + 0.34, n)
        .pow(1.5)
        .add(fil.mul(o.filaments).mul(smoothstep(o.cover - 0.12, o.cover + 0.1, n)))
        .mul(grain.max(0))
        .mul(k.mul(2.2).add(0.25))
        .mul(inside)
        .mul(o.emission);
      const gasColor = mix(mix(C.deep, C.gas, smoothstep(0.45, 0.75, n)), C.core, k.pow(1.5).mul(smoothstep(0.45, 0.75, n)).mul(0.85));
      // velos azules: hilos finos, sobre todo lejos del núcleo
      const ridge = mx_noise_float(w.mul(1.7).add(vec3(5.2, 1.3, 0))).abs().oneMinus().pow(5);
      const veil = ridge.mul(k.oneMinus().mul(0.8).add(0.2)).mul(smoothstep(0.25, 0.55, n)).mul(inside).mul(o.veils);
      const veilColor = mix(C.veil, C.lavender, smoothstep(0.4, 0.7, n));
      // polvo oscuro: bandas que solo aparecen en algunas zonas
      const lane = mx_noise_float(w.mul(1.2).add(vec3(-3.1, 2.2, 1.7))).abs().oneMinus().pow(7);
      const zone = smoothstep(0.5, 0.72, mx_noise_float(q.mul(0.45).add(vec3(9.1, 0, t.mul(0.3)))).mul(0.5).add(0.5));
      const dust = lane.mul(zone).mul(inside).mul(o.dust);
      light.addAssign(gasColor.mul(gas).add(veilColor.mul(veil)).add(C.dust.mul(dust.mul(0.3))).mul(ds).mul(T));
      T.mulAssign(exp(gas.mul(0.12).add(veil.mul(0.1)).add(dust).mul(ds).negate()));
      // estrellas pequeñas (una por celda de Worley), blancas y algo cálidas, centelleando
      const sp = p.mul(3.2);
      const wn = mx_worley_noise_float(sp, 1);
      const r = mx_cell_noise_float(sp.floor());
      const size = r.mul(0.05).add(0.02);
      const tw = sin(time.mul(r.mul(4).add(1.5)).add(r.mul(40))).mul(0.3).add(0.7);
      const star = smoothstep(size, 0, wn).mul(r.pow(4).mul(1.6).add(0.06)).mul(tw).mul(inside).mul(T);
      light.addAssign(mix(tint("#ffe9d6"), tint("#dfe8ff"), r).mul(star));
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
}
