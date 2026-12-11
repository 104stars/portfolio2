// Interfaz mientras se juega: el juego lo dibuja el shader de la pantalla, así que aquí solo queda
// el aviso de carga (o de error). Con el juego en marcha esta vista no dibuja nada.
import { H, W } from "../layout.js";

/**
 * @param {import("../painter.js").Painter} p
 * @param {import("../xmb.js").Xmb} xmb
 */
export function drawGame(p, xmb) {
  if (xmb.gameState === "ready") return;
  const text = xmb.gameState === "error" ? "No se pudo cargar el juego" : "Cargando…";
  p.shadow(true);
  p.text(text, W / 2, H / 2, 12, 650, 0.9, "center");
  p.shadow(false);
}
