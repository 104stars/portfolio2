// Símbolos de línea de la interfaz de la pantalla (Canvas 2D): batería, botones de acción para las
// pistas, controles del reproductor y corazón. Los iconos con relieve de categorías y elementos
// están en icons.js.
import { font } from "./layout.js";

const TAU = Math.PI * 2;

/** Batería de la barra de estado (usa el fillStyle actual). */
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

/**
 * Iconos del reproductor, centrados en (x, y); `s` = medio tamaño.
 * play · pause · prev · next · shuffle · repeat · repeat1 · order
 */
export function drawPlayerGlyph(ctx, kind, x, y, s, color, lineWidth = 1.3) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (kind === "play") {
    ctx.moveTo(x - s * 0.8, y - s);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x - s * 0.8, y + s);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "pause") {
    ctx.roundRect(x - s * 0.8, y - s, s * 0.55, s * 2, s * 0.12);
    ctx.roundRect(x + s * 0.25, y - s, s * 0.55, s * 2, s * 0.12);
    ctx.fill();
  } else if (kind === "prev" || kind === "next") {
    // Barra + dos triángulos (|◀◀ y ▶▶|); `s` = medio ancho.
    const d = kind === "next" ? -1 : 1; // 1: apuntan a la izquierda
    const h = s * 0.5;
    const bar = s * 0.22;
    const edge = x - d * s; // lado de la barra
    ctx.rect(d > 0 ? edge : edge - bar, y - h, bar, h * 2);
    const tri = (tip, base) => {
      ctx.moveTo(tip, y);
      ctx.lineTo(base, y - h);
      ctx.lineTo(base, y + h);
      ctx.closePath();
    };
    const t1 = edge + d * (bar + s * 0.04);
    const tw = (s * 2 - bar - s * 0.04) / 2;
    tri(t1, t1 + d * tw);
    tri(t1 + d * tw, t1 + d * tw * 2);
    ctx.fill();
  } else if (kind === "shuffle") {
    const w = s * 1.1;
    const h = s * 0.55;
    ctx.moveTo(x - w, y - h);
    ctx.bezierCurveTo(x - w * 0.15, y - h, x + w * 0.05, y + h, x + w, y + h);
    ctx.moveTo(x - w, y + h);
    ctx.bezierCurveTo(x - w * 0.15, y + h, x + w * 0.05, y - h, x + w, y - h);
    for (const yy of [y - h, y + h]) {
      ctx.moveTo(x + w - s * 0.38, yy - s * 0.34);
      ctx.lineTo(x + w, yy);
      ctx.lineTo(x + w - s * 0.38, yy + s * 0.34);
    }
    ctx.stroke();
  } else if (kind === "repeat" || kind === "repeat1") {
    // Dos ganchos en S (como PSPMAN): arriba vuelve por la izquierda y sale con flecha a la
    // derecha; abajo vuelve por la derecha y acaba plano a la izquierda.
    const w = s * 1.1;
    const h = s * 0.7;
    const R = h * 0.6; // radio de cada gancho
    const tail = w * 0.25;
    const head = s * 0.4;
    const up = x - w + R; // centro del gancho de arriba (izquierda)
    ctx.moveTo(up + tail, y - h + 2 * R);
    ctx.lineTo(up, y - h + 2 * R);
    ctx.arc(up, y - h + R, R, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.lineTo(x + w, y - h);
    ctx.moveTo(x + w - head, y - h - head);
    ctx.lineTo(x + w, y - h);
    ctx.lineTo(x + w - head, y - h + head);
    const down = x + w - R; // centro del gancho de abajo (derecha)
    ctx.moveTo(x - w, y + h);
    ctx.lineTo(down, y + h);
    ctx.arc(down, y + h - R, R, Math.PI / 2, -Math.PI / 2, true);
    ctx.lineTo(down - tail, y + h - 2 * R);
    ctx.stroke();
    if (kind === "repeat1") {
      ctx.font = font(s * 0.8, 800);
      ctx.textAlign = "center";
      ctx.fillText("1", x, y + 0.4);
    }
  } else if (kind === "order") {
    // Reproducción en orden: línea que entra por arriba, gira por la izquierda y sale con
    // flecha hacia la derecha por abajo.
    const w = s * 1.05;
    const h = s * 0.62;
    const head = s * 0.4;
    ctx.moveTo(x + w, y - h);
    ctx.lineTo(x - w + h, y - h);
    ctx.arc(x - w + h, y, h, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(x + w, y + h);
    ctx.moveTo(x + w - head, y + h - head);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w - head, y + h + head);
    ctx.stroke();
  }
  ctx.restore();
}

/** Corazón centrado en (x, y); `w` = medio ancho. Solo añade el trazado. */
export function heartPath(ctx, x, y, w) {
  ctx.moveTo(x, y + w * 0.82);
  ctx.bezierCurveTo(x - w * 0.5, y + w * 0.42, x - w, y + w * 0.08, x - w, y - w * 0.3);
  ctx.bezierCurveTo(x - w, y - w * 0.82, x - w * 0.28, y - w * 1.02, x, y - w * 0.5);
  ctx.bezierCurveTo(x + w * 0.28, y - w * 1.02, x + w, y - w * 0.82, x + w, y - w * 0.3);
  ctx.bezierCurveTo(x + w, y + w * 0.08, x + w * 0.5, y + w * 0.42, x, y + w * 0.82);
  ctx.closePath();
}
