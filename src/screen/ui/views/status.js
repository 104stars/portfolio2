// Barra de estado (arriba a la derecha): fecha, hora, batería y la canción que suena.
import { clamp, easeOutCubic } from "../../../utils/anim.js";
import { drawBattery } from "../glyphs.js";
import { W, font } from "../layout.js";

/**
 * @param {import("../painter.js").Painter} p
 * @param {import("../xmb.js").Xmb} xmb
 */
export function drawStatus(p, xmb) {
  const a = easeOutCubic(clamp(xmb.introT / 0.6));
  if (a <= 0) return;
  const level = xmb.battery ?? 1;
  // Misma barra superior en el menú y en el reproductor: fecha, hora y pila de 3 barras.
  p.shadow(true);
  p.text(xmb.clock, W - 34, 16, 10, 650, a, "right");
  p.ctx.fillStyle = "#ffffff";
  drawBattery(p.ctx, W - 28, 16, Math.max(1, Math.ceil(level * 3)));
  p.shadow(false);

  // Canción sonando o en pausa (salvo con el reproductor abierto, que ya la muestra)
  const m = xmb.music;
  if (m?.track && (m.active || m.status === "paused") && !(xmb.playerOpen && xmb.detailF > 0.5)) {
    const { ctx } = p;
    ctx.font = font(10, 650);
    const right = W - 34 - ctx.measureText(xmb.clock).width - 14;
    const label = p.fit(m.track.title, 130, 9.5, 650);
    const tw = ctx.measureText(label).width;
    p.shadow(true);
    p.text(label, right, 16, 9.5, 650, a * (m.playing ? 0.9 : 0.55), "right");
    p.eq(right - tw - 14, 16, 8, a * (m.playing ? 1 : 0.5), m.levels);
    p.shadow(false);
  }
}
