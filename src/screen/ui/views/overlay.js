// Aviso temporal abajo en el centro (volumen, brillo, tema...): icono + texto, o icono + texto +
// barra de niveles.
import { clamp } from "../../../utils/anim.js";
import { W } from "../layout.js";

/**
 * @param {import("../painter.js").Painter} p
 * @param {{ icon: string, label: string, value: number | null, steps: number, t: number, life: number }} o
 */
export function drawOverlay(p, o) {
  const { ctx } = p;
  const a = clamp(o.t / 0.3) * clamp((o.life - o.t) / 0.12);
  // Mide con la fuente que dejó el último texto dibujado (así fue siempre).
  const w = o.value === null ? Math.max(130, ctx.measureText(o.label).width + 60) : 190;
  const x = W / 2 - w / 2;
  const y = 228;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = "rgba(0, 6, 24, 0.55)";
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.roundRect(x, y - 13, w, 26, 13);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  p.icon(o.icon, x + 17, y, 13, a);
  if (o.value === null) {
    p.text(o.label, x + 32, y + 0.5, 10, 650, a);
  } else {
    p.text(o.label, x + 32, y + 0.5, 9.5, 650, a * 0.85);
    const bx = x + 92;
    const bw = w - 92 - 14;
    const n = o.steps;
    const gap = 2;
    const seg = (bw - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      ctx.globalAlpha = a * (i < Math.round(o.value * n) ? 0.95 : 0.22);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(bx + i * (seg + gap), y - 3.5, seg, 7, 1.5);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
