// Shaders TSL del fondo de la pantalla: degradado del tema + cintas de ondas animadas.
// Todo corre en GPU (no hay que re-subir texturas para animar el fondo).
//
// Convención de coordenadas: `p` = (x * aspecto, y) con y hacia ARRIBA, ambos en 0..1 (x hasta aspecto).
import {
  Fn,
  Loop,
  abs,
  exp,
  float,
  fwidth,
  length,
  max,
  min,
  mix,
  pow,
  sin,
  smoothstep,
  vec2,
  vec3,
} from "three/tsl";

/** Degradado diagonal del tema con un brillo suave arriba a la derecha. */
export const xmbBackground = Fn(([p, aspect, top, bottom]) => {
  // pow(): en espacio lineal la mezcla aclara demasiado los tonos medios; así se conserva el azul profundo.
  const g = pow(smoothstep(-0.1, 1.2, p.y.mul(0.78).add(p.x.div(aspect).mul(0.32))), 1.7);
  const base = mix(bottom, top, g);
  const glow = exp(length(p.sub(vec2(aspect.mul(0.82), 1.0))).mul(-2.4)).mul(0.22);
  const low = exp(length(p.sub(vec2(aspect.mul(0.1), -0.1))).mul(-3.0)).mul(0.1);
  return base.add(top.mul(glow)).sub(base.mul(low));
});

/**
 * Cinta de líneas que se tuerce entre dos curvas senoidales + una onda ancha y suave detrás.
 * Devuelve la intensidad (escalar) para sumar sobre el fondo.
 */
export const xmbWaves = Fn(([p, t]) => {
  const x = p.x;

  // Bordes de la cinta: fases distintas -> la cinta "gira" al avanzar.
  const a = float(0.47)
    .add(sin(x.mul(1.55).add(t.mul(0.31))).mul(0.085))
    .add(sin(x.mul(3.6).sub(t.mul(0.19)).add(1.7)).mul(0.028));
  const b = float(0.39)
    .add(sin(x.mul(1.85).sub(t.mul(0.26)).add(2.1)).mul(0.105))
    .add(sin(x.mul(4.2).add(t.mul(0.17))).mul(0.022));

  const acc = float(0).toVar();
  const lines = 14;
  const aa = fwidth(p.y).mul(1.25);

  Loop(lines, ({ i }) => {
    const s = float(i).div(lines - 1);
    const y = mix(a, b, s);
    const d = abs(p.y.sub(y));
    const core = float(1).sub(smoothstep(0, aa.add(0.0009), d));
    const glow = exp(d.mul(-110)).mul(0.22);
    // Las líneas del borde brillan más que las interiores (efecto de lámina con canto).
    const edge = mix(0.28, 1.0, pow(abs(s.mul(2).sub(1)), 4));
    acc.addAssign(core.mul(0.2).add(glow.mul(0.14)).mul(edge));
  });

  // Relleno translúcido entre los dos bordes.
  const lo = min(a, b);
  const hi = max(a, b);
  const fill = smoothstep(lo.sub(0.003), lo.add(0.003), p.y).mul(smoothstep(hi.add(0.003), hi.sub(0.003), p.y));
  acc.addAssign(fill.mul(0.075));

  // Onda ancha y difusa al fondo.
  const c = float(0.27).add(sin(x.mul(1.05).add(t.mul(0.14)).add(4.0)).mul(0.11));
  acc.addAssign(exp(abs(p.y.sub(c)).mul(-13)).mul(0.09));

  // Segunda cinta fina, más lenta, arriba.
  const e = float(0.68).add(sin(x.mul(1.2).sub(t.mul(0.12)).add(0.6)).mul(0.06));
  const de = abs(p.y.sub(e));
  acc.addAssign(float(1).sub(smoothstep(0, aa.add(0.0007), de)).mul(0.1).add(exp(de.mul(-70)).mul(0.05)));

  return acc;
});

/** Color de las ondas: blanco teñido levemente con el tono claro del tema. */
export const waveTint = Fn(([top]) => mix(top, vec3(1), 0.72));
