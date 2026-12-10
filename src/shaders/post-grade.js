// Acabado fotográfico final (TSL), barato: viñeta óptica suave y grano de película muy fino.
// El grano también actúa como "dither" y elimina el bandeado de los degradados oscuros del fondo.
import { Fn, dot, float, fract, length, mix, screenCoordinate, screenUV, sin, smoothstep, time, vec2, vec3, vec4 } from "three/tsl";

/** Viñeta en espacio lineal (antes del tone mapping): oscurece levemente las esquinas. */
export const vignette = Fn(([color, strength]) => {
  const p = screenUV.sub(0.5).mul(vec2(1.0, 0.82));
  const v = smoothstep(0.32, 0.86, length(p)).mul(strength);
  return vec4(color.rgb.mul(float(1.0).sub(v)), color.a);
});

/** Ruido animado por fotograma (hash barato, sin texturas). */
const hash = Fn(([p]) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453)));

/**
 * Grano en espacio de pantalla (después del tone mapping). Más visible en medios tonos, casi nulo
 * en negros puros y altas luces, como en una foto real.
 */
export const filmGrain = Fn(([color, amount]) => {
  const t = fract(time.mul(0.61)).mul(97.0);
  const n = hash(screenCoordinate.xy.add(vec2(t, t.mul(1.37)))).sub(0.5);
  const luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  const w = mix(0.35, 1.0, smoothstep(0.0, 0.25, luma)).mul(smoothstep(0.6, 1.0, luma).oneMinus().mul(0.6).add(0.4));
  return vec4(color.rgb.add(n.mul(amount).mul(w)), color.a);
});
