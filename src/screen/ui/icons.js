// Iconos vectoriales propios para la interfaz de la pantalla (dibujados con Canvas 2D).
// Cada función dibuja centrada en (0,0) con tamaño `s` usando el fillStyle actual.
//
// Todos comparten el mismo lenguaje: siluetas sólidas de esquinas suaves y, desde RELIEF_MIN,
// relieve con luz desde arriba a la izquierda (ver `relief`). Por debajo de ese tamaño (barra de
// estado, avisos) se dibuja solo la silueta: el relieve sería ruido.

const TAU = Math.PI * 2;
const RELIEF_MIN = 18;
/** Intensidad del relieve: bisel, sombras internas, brillos y caras (1 = máximo, 0 = plano). */
const RELIEF = 0.55;

/**
 * Pieza con relieve. `path()` añade la silueta al trazado actual; debe ser una silueta limpia
 * (subtrazados que no se solapan o huecos con "evenodd"), porque sus bordes se sombrean.
 * `gloss()` dibuja detalles extra ya recortados a la pieza (brillos, caras más oscuras...).
 */
function relief(ctx, s, path, { rule = "nonzero", gloss = null } = {}) {
  ctx.beginPath();
  path();
  ctx.fill(rule);
  if (s < RELIEF_MIN) return;

  ctx.save();
  ctx.shadowColor = "transparent";
  ctx.clip(rule);
  ctx.lineJoin = "round";
  // La silueta desplazada hacia la luz y trazada solo por dentro oscurece los bordes de
  // abajo/derecha; desplazada al revés ilumina los de arriba/izquierda (bisel).
  const edge = (dx, dy, width, color) => {
    ctx.save();
    ctx.translate(dx * s, dy * s);
    ctx.beginPath();
    path();
    ctx.restore();
    ctx.lineWidth = width * s;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  edge(-0.022, -0.03, 0.11, `rgba(38, 58, 92, ${0.1 * RELIEF})`);
  edge(-0.022, -0.03, 0.06, `rgba(38, 58, 92, ${0.17 * RELIEF})`);
  edge(0.014, 0.02, 0.035, `rgba(255, 255, 255, ${0.85 * RELIEF})`);
  gloss?.();
  ctx.restore();

  // Contorno fino para que no se funda con fondos claros.
  ctx.save();
  ctx.shadowColor = "transparent";
  ctx.beginPath();
  path();
  ctx.lineWidth = 0.014 * s;
  ctx.strokeStyle = "rgba(24, 38, 64, 0.22)";
  ctx.stroke();
  ctx.restore();
}

/** Brillo especular (para usar dentro de `gloss`). */
function specular(ctx, x, y, rx, ry, rot = 0) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
  g.addColorStop(0, `rgba(255, 255, 255, ${0.95 * RELIEF})`);
  g.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
}

/** Oscurece (alpha > 0) o aclara (alpha < 0) el trazado actual (para usar dentro de `gloss`). */
function shade(ctx, alpha) {
  const a = Math.abs(alpha) * RELIEF;
  ctx.fillStyle = alpha > 0 ? `rgba(38, 58, 92, ${a})` : `rgba(255, 255, 255, ${a})`;
  ctx.fill();
}

/** Polígono con esquinas redondeadas (radio en píxeles, uno o uno por vértice). */
function roundedPoly(ctx, pts, r) {
  const n = pts.length;
  const last = pts[n - 1];
  ctx.moveTo((last[0] + pts[0][0]) / 2, (last[1] + pts[0][1]) / 2);
  for (let i = 0; i < n; i++) ctx.arcTo(...pts[i], ...pts[(i + 1) % n], Array.isArray(r) ? r[i] : r);
  ctx.closePath();
}

const circle = (ctx, x, y, r) => {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, TAU);
};

/** Silueta de la consola (con la pantalla, la cruceta y dos botones calados; usar "evenodd"). */
function handheldPath(ctx, s) {
  ctx.roundRect(-0.48 * s, -0.23 * s, 0.96 * s, 0.46 * s, 0.23 * s);
  ctx.roundRect(-0.21 * s, -0.15 * s, 0.42 * s, 0.3 * s, 0.03 * s);
  const [cx, L, t] = [-0.345, 0.095, 0.033];
  const cross = [[-t, -L], [t, -L], [t, -t], [L, -t], [L, t], [t, t], [t, L], [-t, L], [-t, t], [-L, t], [-L, -t], [-t, -t]];
  roundedPoly(ctx, cross.map(([x, y]) => [(cx + x) * s, y * s]), 0.012 * s);
  circle(ctx, 0.3 * s, 0.05 * s, 0.037 * s);
  circle(ctx, 0.375 * s, -0.035 * s, 0.037 * s);
}

// Dos corcheas unidas, como en una partitura grabada: cabezas ovaladas inclinadas, plicas a la
// derecha y una barra inclinada, en UNA silueta continua.
const NOTE = (() => {
  const rx = 0.165;
  const ry = 0.118;
  const rot = -0.4; // inclinación de las cabezas
  const stem = 0.068;
  const beam = 0.13;
  // x(t) del óvalo girado = R·cos(t − tMax): R es su semiancho y tMax el punto más a la derecha.
  const R = Math.hypot(rx * Math.cos(rot), ry * Math.sin(rot));
  const tMax = Math.atan2(-ry * Math.sin(rot), rx * Math.cos(rot));
  const point = (h, t) => [
    h.x + rx * Math.cos(t) * Math.cos(rot) - ry * Math.sin(t) * Math.sin(rot),
    h.y + rx * Math.cos(t) * Math.sin(rot) + ry * Math.sin(t) * Math.cos(rot),
  ];
  const heads = [
    { x: -0.215, y: 0.31 },
    { x: 0.235, y: 0.22 },
  ];
  for (const h of heads) {
    h.right = h.x + R - 0.005; // borde derecho de la plica, casi tangente a la cabeza
    h.left = h.right - stem;
    h.tA = tMax - Math.acos((h.right - h.x) / R); // la plica entra en la cabeza por la derecha…
    h.tB = tMax - Math.acos((h.left - h.x) / R) + TAU; // …y sale por arriba tras rodearla
    h.A = point(h, h.tA);
  }
  const x0 = heads[0].left;
  const x1 = heads[1].right;
  const top = (x) => -0.335 - (0.1 * (x - x0)) / (x1 - x0);
  return { rx, ry, rot, heads, x0, x1, top, bot: (x) => top(x) + beam };
})();

function notePath(ctx, s) {
  const { rx, ry, rot, x0, x1, top, bot } = NOTE;
  const [h1, h2] = NOTE.heads;
  const P = (x, y) => [x * s, y * s];
  const fillet = 0.05; // curva donde la plica se une a la barra
  const corner = 0.02;
  const mid = (x0 + x1) / 2;
  ctx.moveTo(...P(mid, top(mid)));
  ctx.arcTo(...P(x1, top(x1)), ...P(x1, top(x1) + 0.2), corner * s);
  ctx.lineTo(...P(...h2.A));
  ctx.ellipse(h2.x * s, h2.y * s, rx * s, ry * s, rot, h2.tA, h2.tB);
  ctx.lineTo(...P(h2.left, bot(h2.left) + fillet));
  ctx.quadraticCurveTo(...P(h2.left, bot(h2.left)), ...P(h2.left - fillet, bot(h2.left - fillet)));
  ctx.lineTo(...P(h1.right + fillet, bot(h1.right + fillet)));
  ctx.quadraticCurveTo(...P(h1.right, bot(h1.right)), ...P(h1.right, bot(h1.right) + fillet));
  ctx.lineTo(...P(...h1.A));
  ctx.ellipse(h1.x * s, h1.y * s, rx * s, ry * s, rot, h1.tA, h1.tB);
  ctx.arcTo(...P(x0, top(x0)), ...P(mid, top(mid)), corner * s);
  ctx.closePath();
}

export const icons = {
  /** Ajustes: engranaje con dientes redondeados, eje hueco y una ranura grabada. */
  gear(ctx, s) {
    const teeth = 8;
    const step = TAU / teeth;
    const polar = (r, a) => [Math.cos(a) * r * s, Math.sin(a) * r * s];
    relief(
      ctx,
      s,
      () => {
        const pts = [];
        const radii = [];
        for (let i = 0; i < teeth; i++) {
          const a = i * step - Math.PI / 2;
          pts.push(polar(0.35, a - step * 0.27), polar(0.47, a - step * 0.17));
          pts.push(polar(0.47, a + step * 0.17), polar(0.35, a + step * 0.27));
          radii.push(0.025 * s, 0.035 * s, 0.035 * s, 0.025 * s);
        }
        roundedPoly(ctx, pts, radii);
        circle(ctx, 0, 0, 0.13 * s);
      },
      {
        rule: "evenodd",
        gloss() {
          // Ranura circular: sombra en su pared de arriba, luz en la de abajo.
          ctx.lineWidth = 0.032 * s;
          ctx.strokeStyle = `rgba(38, 58, 92, ${0.24 * RELIEF})`;
          ctx.beginPath();
          ctx.arc(-0.005 * s, -0.007 * s, 0.245 * s, 0, TAU);
          ctx.stroke();
          ctx.lineWidth = 0.02 * s;
          ctx.strokeStyle = `rgba(255, 255, 255, ${0.8 * RELIEF})`;
          ctx.beginPath();
          ctx.arc(0.008 * s, 0.011 * s, 0.245 * s, 0, TAU);
          ctx.stroke();
        },
      },
    );
  },

  /** Sobre mí: busto con cabeza redonda. */
  person(ctx, s) {
    relief(
      ctx,
      s,
      () => {
        circle(ctx, 0, -0.2 * s, 0.165 * s);
        ctx.moveTo(-0.37 * s, 0.4 * s);
        ctx.bezierCurveTo(-0.37 * s, 0.12 * s, -0.22 * s, 0.02 * s, 0, 0.02 * s);
        ctx.bezierCurveTo(0.22 * s, 0.02 * s, 0.37 * s, 0.12 * s, 0.37 * s, 0.4 * s);
        ctx.quadraticCurveTo(0.37 * s, 0.46 * s, 0.31 * s, 0.46 * s);
        ctx.lineTo(-0.31 * s, 0.46 * s);
        ctx.quadraticCurveTo(-0.37 * s, 0.46 * s, -0.37 * s, 0.4 * s);
        ctx.closePath();
      },
      { gloss: () => specular(ctx, -0.055 * s, -0.26 * s, 0.075 * s, 0.045 * s, -0.5) },
    );
  },

  /** Proyectos: dos fotos apiladas; la de delante con montañas y sol recortados. */
  cards(ctx, s) {
    ctx.save();
    ctx.rotate(-0.21);
    relief(ctx, s, () => ctx.roundRect(-0.34 * s, -0.37 * s, 0.62 * s, 0.48 * s, 0.07 * s), {
      gloss() {
        ctx.beginPath();
        ctx.rect(-s, -s, 2 * s, 2 * s);
        shade(ctx, 0.2); // la de atrás, en sombra
      },
    });
    ctx.restore();
    const p = (x, y) => [x * s, y * s];
    relief(
      ctx,
      s,
      () => {
        ctx.roundRect(-0.39 * s, -0.17 * s, 0.79 * s, 0.58 * s, 0.08 * s);
        roundedPoly(ctx, [p(-0.28, 0.3), p(-0.08, 0.05), p(0.04, 0.18), p(0.13, 0.09), p(0.3, 0.3)], 0.02 * s);
        circle(ctx, 0.18 * s, -0.03 * s, 0.06 * s);
      },
      { rule: "evenodd" },
    );
  },

  /** Habilidades: cubo isométrico de tres caras biseladas, cada una con su luz. */
  cube(ctx, s) {
    const g = 0.025;
    const p = (x, y) => [x * s, y * s];
    const face = (pts, dx, dy) => roundedPoly(ctx, pts.map(([x, y]) => p(x + dx, y + dy)), 0.03 * s);
    const top = () => face([[0, -0.44], [0.38, -0.22], [0, 0], [-0.38, -0.22]], 0, -g);
    const left = () => face([[-0.38, -0.2], [0, 0.02], [0, 0.46], [-0.38, 0.24]], -g, g);
    const right = () => face([[0, 0.02], [0.38, -0.2], [0.38, 0.24], [0, 0.46]], g, g);
    relief(
      ctx,
      s,
      () => {
        top();
        left();
        right();
      },
      {
        gloss() {
          ctx.beginPath();
          left();
          shade(ctx, 0.12);
          ctx.beginPath();
          right();
          shade(ctx, 0.27);
          specular(ctx, -0.06 * s, -0.27 * s, 0.16 * s, 0.07 * s, 0.1);
        },
      },
    );
  },

  /** Perfil: tarjeta de identidad con foto y líneas de texto recortadas. */
  idcard(ctx, s) {
    relief(
      ctx,
      s,
      () => {
        ctx.roundRect(-0.45 * s, -0.31 * s, 0.9 * s, 0.62 * s, 0.085 * s);
        circle(ctx, -0.21 * s, -0.08 * s, 0.08 * s);
        ctx.moveTo(-0.34 * s, 0.2 * s);
        ctx.bezierCurveTo(-0.34 * s, 0.02 * s, -0.08 * s, 0.02 * s, -0.08 * s, 0.2 * s);
        ctx.closePath();
        for (const [y, w] of [[-0.14, 0.31], [0, 0.24], [0.14, 0.28]]) {
          ctx.roundRect(0.04 * s, y * s, w * s, 0.075 * s, 0.0375 * s);
        }
      },
      { rule: "evenodd" },
    );
  },

  /** Este portafolio: consola portátil genérica con pantalla, cruceta y botones recortados. */
  handheld(ctx, s) {
    relief(ctx, s, () => handheldPath(ctx, s), { rule: "evenodd" });
  },

  /** Color de la consola: la misma consola partida en diagonal en dos tonos (como el barrido). */
  shell(ctx, s) {
    relief(ctx, s, () => handheldPath(ctx, s), {
      rule: "evenodd",
      gloss() {
        ctx.beginPath();
        ctx.moveTo(0.06 * s, -0.6 * s);
        ctx.lineTo(0.6 * s, -0.6 * s);
        ctx.lineTo(0.6 * s, 0.6 * s);
        ctx.lineTo(-0.18 * s, 0.6 * s);
        ctx.closePath();
        ctx.fillStyle = "rgba(30, 44, 70, 0.5)";
        ctx.fill();
      },
    });
  },

  /** Créditos: estrella de puntas suaves tallada en facetas. */
  star(ctx, s) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.21 : 0.47;
      const a = (i / 10) * TAU - Math.PI / 2;
      pts.push([Math.cos(a) * r * s, (Math.sin(a) * r + 0.03) * s]);
    }
    const c = [0, 0.03 * s];
    const light = [-0.55, -0.83];
    relief(ctx, s, () => roundedPoly(ctx, pts, pts.map((_, i) => (i % 2 ? 0.015 : 0.04) * s)), {
      gloss() {
        // Cada faceta (centro + arista exterior) se aclara u oscurece según mire a la luz.
        for (let i = 0; i < 10; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % 10];
          let [nx, ny] = [b[1] - a[1], a[0] - b[0]];
          const len = Math.hypot(nx, ny);
          if (nx * ((a[0] + b[0]) / 2 - c[0]) + ny * ((a[1] + b[1]) / 2 - c[1]) < 0) [nx, ny] = [-nx, -ny];
          const lit = (nx * light[0] + ny * light[1]) / len;
          ctx.beginPath();
          ctx.moveTo(...c);
          ctx.lineTo(...a);
          ctx.lineTo(...b);
          ctx.closePath();
          shade(ctx, lit > 0 ? -0.3 * lit : -0.2 * lit);
        }
      },
    });
  },

  /** Color del tema: paleta de pintor con hueco para el pulgar y cuatro pocillos. */
  palette(ctx, s) {
    relief(
      ctx,
      s,
      () => {
        ctx.moveTo(0, -0.42 * s);
        ctx.bezierCurveTo(0.3 * s, -0.42 * s, 0.46 * s, -0.2 * s, 0.44 * s, 0.04 * s);
        ctx.bezierCurveTo(0.42 * s, 0.2 * s, 0.22 * s, 0.16 * s, 0.18 * s, 0.26 * s);
        ctx.bezierCurveTo(0.14 * s, 0.38 * s, 0.06 * s, 0.44 * s, -0.06 * s, 0.42 * s);
        ctx.bezierCurveTo(-0.34 * s, 0.38 * s, -0.46 * s, 0.16 * s, -0.44 * s, -0.06 * s);
        ctx.bezierCurveTo(-0.42 * s, -0.28 * s, -0.24 * s, -0.42 * s, 0, -0.42 * s);
        ctx.closePath();
        for (const [x, y] of [[-0.23, -0.04], [-0.09, -0.24], [0.15, -0.23], [0.27, -0.02]]) {
          circle(ctx, x * s, y * s, 0.072 * s);
        }
        ctx.moveTo(-0.02 * s, 0.22 * s);
        ctx.ellipse(-0.09 * s, 0.22 * s, 0.075 * s, 0.06 * s, -0.3, 0, TAU);
      },
      { rule: "evenodd" },
    );
  },

  /** Sonido: altavoz con dos ondas. */
  speaker(ctx, s) {
    const p = (x, y) => [x * s, y * s];
    // Onda: banda en arco con extremos redondos.
    const wave = (cx, r, h, a) => {
      ctx.moveTo((cx + Math.cos(-a) * (r + h)) * s, Math.sin(-a) * (r + h) * s);
      ctx.arc(cx * s, 0, (r + h) * s, -a, a);
      ctx.arc((cx + Math.cos(a) * r) * s, Math.sin(a) * r * s, h * s, a, a + Math.PI);
      ctx.arc(cx * s, 0, (r - h) * s, a, -a, true);
      ctx.arc((cx + Math.cos(-a) * r) * s, Math.sin(-a) * r * s, h * s, Math.PI - a, TAU - a);
      ctx.closePath();
    };
    relief(ctx, s, () => {
      roundedPoly(ctx, [p(-0.43, -0.13), p(-0.22, -0.13), p(0.02, -0.35), p(0.02, 0.35), p(-0.22, 0.13), p(-0.43, 0.13)], 0.03 * s);
      wave(0.04, 0.2, 0.04, 0.7);
      wave(0.04, 0.36, 0.04, 0.72);
    });
  },

  /** Brillo: sol con ocho rayos redondeados. */
  sun(ctx, s) {
    relief(
      ctx,
      s,
      () => {
        circle(ctx, 0, 0, 0.19 * s);
        for (let i = 0; i < 8; i++) {
          ctx.save();
          ctx.rotate((i / 8) * TAU);
          ctx.roundRect(0.29 * s, -0.0375 * s, 0.16 * s, 0.075 * s, 0.0375 * s);
          ctx.restore();
        }
      },
      { gloss: () => specular(ctx, -0.06 * s, -0.065 * s, 0.1 * s, 0.065 * s, -0.6) },
    );
  },

  /** Efectos de luz: tres destellos de cuatro puntas. */
  sparkle(ctx, s) {
    const star = (cx, cy, r) => {
      const k = 0.12; // cuánto se abre la curva entre puntas (0 = muy fina)
      const tips = [[0, -r], [r, 0], [0, r], [-r, 0]];
      ctx.moveTo((cx + tips[0][0]) * s, (cy + tips[0][1]) * s);
      for (let i = 0; i < 4; i++) {
        const [ax, ay] = tips[i];
        const [bx, by] = tips[(i + 1) % 4];
        ctx.quadraticCurveTo((cx + (ax + bx) * k) * s, (cy + (ay + by) * k) * s, (cx + bx) * s, (cy + by) * s);
      }
      ctx.closePath();
    };
    relief(
      ctx,
      s,
      () => {
        star(-0.07, 0.06, 0.39);
        star(0.27, -0.25, 0.17);
        star(0.3, 0.31, 0.09);
      },
      { gloss: () => specular(ctx, -0.1 * s, 0.02 * s, 0.09 * s, 0.07 * s) },
    );
  },

  /** Información del sistema: chip con patas, núcleo hundido y marca de la pata 1. */
  chip(ctx, s) {
    relief(
      ctx,
      s,
      () => {
        ctx.roundRect(-0.29 * s, -0.29 * s, 0.58 * s, 0.58 * s, 0.07 * s);
        ctx.roundRect(-0.14 * s, -0.14 * s, 0.28 * s, 0.28 * s, 0.035 * s);
        circle(ctx, -0.205 * s, -0.205 * s, 0.03 * s);
        for (const o of [-0.16, 0, 0.16]) {
          const a = (o - 0.0325) * s;
          ctx.roundRect(a, -0.45 * s, 0.065 * s, 0.12 * s, 0.025 * s);
          ctx.roundRect(a, 0.33 * s, 0.065 * s, 0.12 * s, 0.025 * s);
          ctx.roundRect(-0.45 * s, a, 0.12 * s, 0.065 * s, 0.025 * s);
          ctx.roundRect(0.33 * s, a, 0.12 * s, 0.065 * s, 0.025 * s);
        }
      },
      { rule: "evenodd" },
    );
  },

  /** Música: dos corcheas unidas con brillo en las cabezas. */
  note(ctx, s) {
    relief(ctx, s, () => notePath(ctx, s), {
      gloss() {
        for (const h of NOTE.heads) {
          specular(ctx, (h.x - 0.05) * s, (h.y - 0.045) * s, 0.085 * s, 0.045 * s, NOTE.rot);
        }
      },
    });
  },
};

/** Batería de la barra de estado. */
export function drawBattery(ctx, x, y, level = 3) {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = ctx.fillStyle;
  ctx.beginPath();
  ctx.roundRect(x, y - 4.5, 16, 9, 1.6);
  ctx.stroke();
  ctx.fillRect(x + 16.5, y - 2, 1.6, 4);
  for (let i = 0; i < level; i++) ctx.fillRect(x + 2 + i * 4.4, y - 2.6, 3.4, 5.2);
  ctx.restore();
}

/** Símbolos de los botones de acción para las pistas en pantalla. */
export function drawGlyph(ctx, kind, x, y, r = 4.2) {
  ctx.save();
  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const colors = { cross: "#9cc0ff", circle: "#ff9aa6", triangle: "#8ef0d0", square: "#f5b2ea" };
  ctx.strokeStyle = colors[kind] ?? "#fff";
  ctx.beginPath();
  if (kind === "cross") {
    ctx.moveTo(x - r * 0.8, y - r * 0.8);
    ctx.lineTo(x + r * 0.8, y + r * 0.8);
    ctx.moveTo(x + r * 0.8, y - r * 0.8);
    ctx.lineTo(x - r * 0.8, y + r * 0.8);
  } else if (kind === "circle") {
    ctx.arc(x, y, r * 0.9, 0, TAU);
  } else if (kind === "triangle") {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r * 0.95, y + r * 0.7);
    ctx.lineTo(x - r * 0.95, y + r * 0.7);
    ctx.closePath();
  } else if (kind === "square") {
    ctx.rect(x - r * 0.75, y - r * 0.75, r * 1.5, r * 1.5);
  } else if (kind === "lr") {
    ctx.strokeStyle = "#fff";
    ctx.moveTo(x - r * 0.3, y - r * 0.8);
    ctx.lineTo(x - r * 1.1, y);
    ctx.lineTo(x - r * 0.3, y + r * 0.8);
    ctx.moveTo(x + r * 0.3, y - r * 0.8);
    ctx.lineTo(x + r * 1.1, y);
    ctx.lineTo(x + r * 0.3, y + r * 0.8);
  }
  ctx.stroke();
  ctx.restore();
}
