// Panel TFT LCD (TN, 480x272, retroiluminación LED por el borde) en TSL.
//
// Lo que imita, de cerca a lejos:
//  - Subpíxeles: cada píxel son tres franjas verticales R, G, B separadas por la matriz negra
//    (y una línea negra entre filas). Las franjas se filtran analíticamente con fwidth: al alejarse
//    se promedian solas a un color uniforme, sin moiré.
//  - Nivel de negro: un LCD nunca apaga la luz del todo (contraste ~300:1). El negro "encendido" es
//    un gris azulado tenue, con fugas de luz (bleeding) cerca de los bordes y las esquinas.
//  - Retroiluminación: cae un poco en los bordes y no es perfectamente uniforme (nubes suaves).
//  - Ángulo de visión (TN): desde arriba se lava y pierde contraste; desde abajo se oscurecen los
//    medios tonos (cambio de gamma); de lado pierde contraste. Sutil: la interfaz debe leerse.
import {
  Fn,
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  floor,
  fract,
  fwidth,
  max,
  min,
  mix,
  modelWorldMatrixInverse,
  normalize,
  positionWorld,
  pow,
  sin,
  smoothstep,
  step,
  vec3,
  vec4,
} from "three/tsl";

const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** Integral de un pulso periódico (periodo 1) de ancho `duty` centrado en `center`. */
const pulseIntegral = (x, center, duty) =>
  floor(x).mul(duty).add(clamp(fract(x).sub(center - duty / 2), 0, duty));

/** Pulso filtrado por caja sobre la huella del píxel (`w`) y normalizado a media 1. */
const filteredPulse = (x, w, center, duty) =>
  pulseIntegral(x.add(w.mul(0.5)), center, duty)
    .sub(pulseIntegral(x.sub(w.mul(0.5)), center, duty))
    .div(w.mul(duty));

/**
 * Máscara de subpíxeles RGB + matriz negra (vec3, media 1 por canal). `st` en 0..1 sobre el panel,
 * `res` = resolución del panel. A partir de ~2 px de pantalla por píxel del LCD empieza a verse.
 */
export const tftSubpixels = Fn(([st, res]) => {
  const cell = st.mul(res);
  const wx = max(fwidth(cell.x), 1e-4);
  const wy = max(fwidth(cell.y), 1e-4);
  const aperture = 0.27; // ancho de cada subpíxel (de 1/3) que deja pasar luz
  const r = filteredPulse(cell.x, wx, 1 / 6, aperture);
  const g = filteredPulse(cell.x, wx, 3 / 6, aperture);
  const b = filteredPulse(cell.x, wx, 5 / 6, aperture);
  const row = filteredPulse(cell.y, wy, 0.5, 0.86);
  // Un poco de diafonía entre subpíxeles (el filtro de color no es perfecto).
  const mask = mix(vec3(r, g, b), vec3(1), 0.07).mul(row);
  // Seguridad anti-moiré cerca del límite de resolución.
  const visible = smoothstep(0.72, 0.36, max(wx, wy));
  return mix(vec3(1), mask, visible);
});

/** Retroiluminación: caída en los bordes + falta de uniformidad muy suave. */
export const backlight = Fn(([st]) => {
  const e = smoothstep(0, 0.035, st.x)
    .mul(smoothstep(1, 0.965, st.x))
    .mul(smoothstep(0, 0.055, st.y))
    .mul(smoothstep(1, 0.945, st.y));
  const clouds = sin(st.x.mul(5.3).add(0.7))
    .mul(sin(st.y.mul(3.9).add(1.3)))
    .mul(0.028)
    .add(sin(st.x.mul(11.0).add(st.y.mul(6.5)).add(2.0)).mul(0.012));
  return mix(0.8, 1.0, e).mul(clouds.add(1));
});

/**
 * Luz que atraviesa un píxel "negro" (fracción del blanco), azulada y más intensa cerca de los
 * bordes y esquinas (fugas de la retroiluminación lateral).
 */
export const blackLevel = Fn(([st]) => {
  const dx = min(st.x, st.x.oneMinus());
  const dy = min(st.y, st.y.oneMinus());
  const edge = smoothstep(0.1, 0.0, min(dx.mul(1.75), dy));
  const corner = smoothstep(0.16, 0.0, dx).mul(smoothstep(0.22, 0.0, dy));
  const bleed = float(1).add(edge.mul(1.6)).add(corner.mul(1.4));
  return vec3(0.0032, 0.0037, 0.0052).mul(bleed);
});

/** Dirección hacia la cámara en el espacio local de la pantalla (u -> +X, v -> -Y, normal -> +Z). */
export const screenViewDir = Fn(() =>
  normalize(modelWorldMatrixInverse.mul(vec4(cameraPosition.sub(positionWorld), 0)).xyz),
);

/** Respuesta de un panel TN según el ángulo de visión (sutil). `color` lineal. */
export const tnViewingAngle = Fn(([color, V]) => {
  const luma = dot(color, LUMA);
  const above = smoothstep(0.05, 0.65, V.y);
  const below = smoothstep(0.05, 0.65, V.y.negate());
  const side = smoothstep(0.12, 0.85, abs(V.x));
  // Desde arriba: se lava (menos contraste y saturación, negros algo levantados).
  const washed = mix(vec3(luma), color, 0.82).mul(0.9).add(luma.mul(0.06)).add(0.006);
  // Desde abajo: los medios tonos se oscurecen (gamma más alta).
  const dark = pow(max(color, 0), vec3(1.4)).mul(1.05);
  // De lado: pierde contraste y vira apenas a cálido.
  const flat = mix(vec3(luma), color, 0.88).mul(vec3(0.95, 0.93, 0.88)).add(0.004);
  const c1 = mix(color, washed, above.mul(0.55));
  const c2 = mix(c1, dark, below.mul(0.6));
  return mix(c2, flat, side.mul(0.5));
});

/** 1 dentro del área activa del display (UV 0..1), 0 en el marco negro. */
export const insideDisplay = Fn(([st]) =>
  clamp(step(0, st.x).mul(step(st.x, 1)).mul(step(0, st.y)).mul(step(st.y, 1)), 0, 1),
);
