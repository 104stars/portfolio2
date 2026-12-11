// Vista de detalle de un elemento: cabecera, página (pages.js o el reproductor), pistas de botones
// y zonas laterales para pasar al anterior / siguiente.
import { easeOutCubic } from "../../../utils/anim.js";
import { PLAYER, W, font } from "../layout.js";
import { pages } from "./pages.js";
import { drawPlayer, drawPlayerBackground } from "./player.js";

/**
 * @param {import("../painter.js").Painter} p
 * @param {import("../xmb.js").Xmb} xmb
 * @param {number} a  0..1, entrada de la vista
 */
export function drawDetail(p, xmb, a) {
  const { ctx } = p;
  const { cat, item } = xmb.current;
  const player = item.detail === "track";
  const ox = 36 * (1 - a);
  const sw = easeOutCubic(xmb.swap);
  const sx = xmb.swapDir * 20 * (1 - sw);
  const sa = a * (0.15 + 0.85 * sw);
  const details = cat.items.filter((it) => it.kind === "detail");

  if (player) {
    // Reproductor: aplicación a pantalla completa con su propio fondo y título.
    drawPlayerBackground(p, xmb, item, a);
    // Cabecera en mayúsculas arriba a la izquierda (tocarla vuelve al menú).
    const head = "MÚSICA";
    p.shadow(true);
    p.text(head, PLAYER.cover.x + ox, 16, 12.5, 500, a * 0.86);
    if (details.length > 1) {
      ctx.font = font(12.5, 500);
      const lw = ctx.measureText(head).width;
      p.text(`${details.indexOf(item) + 1}/${details.length}`, PLAYER.cover.x + ox + lw + 6, 16, 12.5, 500, a * 0.5);
    }
    p.shadow(false);
    if (a > 0.9) p.hit(0, 0, 110, 30, { type: "back" });
  } else {
    // Encabezado: categoría + título
    p.icon(cat.icon, 27 + ox, 22, 15, a * 0.9);
    p.shadow(true);
    p.text(cat.label, 40 + ox, 22, 9.5, 650, a * 0.75);
    if (details.length > 1) {
      const pos = details.indexOf(item) + 1;
      p.text(`${pos} / ${details.length}`, W - 22, 44, 9.5, 650, a * 0.6, "right");
    }
    p.shadow(false);
  }

  ctx.save();
  ctx.translate(ox + sx, 0);
  const page = player ? drawPlayer : pages[item.detail];
  page?.(p, xmb, item, sa);
  ctx.restore();

  // Pistas de botones (el reproductor ocupa la pantalla entera, sin pistas: como PSPMAN).
  if (!player) {
    const hints = [["circle", "Volver", { type: "back" }]];
    if (details.length > 1) hints.push(["lr", "Anterior / Siguiente", null]);
    if (item.url) hints.push(["cross", item.detail === "project" ? "Ver código" : "Abrir enlace", { type: "open" }]);
    p.hints(hints, a);
  }

  if (details.length > 1 && a > 0.9 && !player) {
    p.hit(0, 60, 22, 170, { type: "prev" });
    p.hit(W - 22, 60, 22, 170, { type: "next" });
  }
}
