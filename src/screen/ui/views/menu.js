// Menú de barra cruzada: categorías en horizontal y elementos de la categoría en vertical.
import { clamp, easeOutCubic } from "../../../utils/anim.js";
import { CAT_ICON, CAT_SP, CAT_X, CAT_Y, H, W, font, itemY } from "../layout.js";

/** Cuánto baja (unidades lógicas) la fila seleccionada de un juego respecto a las demás filas. */
const GAME_DROP = 10;

/**
 * @param {import("../painter.js").Painter} p
 * @param {import("../xmb.js").Xmb} xmb
 * @param {number} alpha  1 = menú a la vista; baja al abrir una vista de detalle
 */
export function drawMenu(p, xmb, alpha) {
  const { ctx } = p;
  const ox = -46 * (1 - alpha);
  const intro = xmb.introT;

  // Categorías
  xmb.categories.forEach((cat, i) => {
    const d = i - xmb.catF;
    const near = clamp(1 - Math.abs(d));
    const ti = easeOutCubic(clamp((intro - i * 0.07) / 0.55));
    const a = alpha * ti * (0.48 + 0.52 * near);
    const x = CAT_X + d * CAT_SP + ox + 34 * (1 - ti);
    if (a > 0.01) {
      p.icon(cat.icon, x, CAT_Y, CAT_ICON * (1 + 0.14 * near), a);
      if (near > 0.02) {
        p.shadow(true);
        p.text(cat.label, x, CAT_Y + 27, 11, 650, a * near, "center");
        p.shadow(false);
      }
    }
    if (alpha > 0.9) p.hit(x - 28, CAT_Y - 28, 56, 64, { type: "cat", index: i });
  });

  // Elementos (se muestran los de la categoría actual; en la transición, se cruzan)
  const itemsIntro = easeOutCubic(clamp((intro - 0.28) / 0.6));
  xmb.categories.forEach((cat, c) => {
    const ca = clamp(1 - Math.abs(c - xmb.catF) * 1.7);
    if (ca <= 0.01) return;
    const baseX = CAT_X + (c - xmb.catF) * CAT_SP + ox;
    cat.items.forEach((item, j) => {
      const d = j - xmb.selF[c];
      const near = clamp(1 - Math.abs(d));
      // Las portadas de juego son altas: al seleccionarlas bajan un poco para no tocar el nombre de la categoría.
      const y = itemY(d) + (item.cover ? GAME_DROP * near : 0) + 12 * (1 - itemsIntro);
      if (y < -24 || y > H + 24) return;
      const crossing = d < 0 && d > -1 ? 0.35 + 0.65 * Math.abs(2 * (d + 1) - 1) : 1;
      const a = alpha * ca * itemsIntro * crossing * (d <= -0.5 ? 0.5 : 0.58 + 0.42 * near);
      if (a <= 0.01) return;
      const size = 22 + 10 * near;
      p.itemIcon(item, baseX, y, size, a);

      const tx = baseX + p.itemIconWidth(item, size) / 2 + 10;
      const sub = item.kind === "setting" ? item.value() : item.sub;
      p.shadow(true);
      p.text(item.label, tx, y - (sub ? 5.5 * near : 0), 11.5 + 2 * near, 650, a, "left");
      if (sub && near > 0.05) p.text(sub, tx, y + 9, 9, 550, a * near * 0.78, "left");
      // Canción sonando (o en pausa): mini ecualizador tras el título
      const m = xmb.music;
      if (cat.id === "music" && m && item.track === m.index && (m.active || m.status === "paused")) {
        ctx.font = font(11.5 + 2 * near, 650);
        const lw = ctx.measureText(item.label).width;
        p.eq(tx + lw + 8, y - (sub ? 5.5 * near : 0), 9, a * (m.playing ? 1 : 0.5), m.levels);
      }
      // línea de selección
      if (near > 0.05 && c === xmb.cat) {
        ctx.globalAlpha = a * near * 0.55;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(tx, y + (sub ? 17 : 11), Math.min(260, W - tx - 18), 0.7);
      }
      p.shadow(false);
      if (c === xmb.cat && alpha > 0.9) p.hit(baseX - 20, y - 17, W - baseX, 34, { type: "item", index: j });
    });
  });
  ctx.globalAlpha = 1;
}
