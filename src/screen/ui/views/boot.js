// Animación de arranque: anillo que se dibuja, monograma con brillo y nombre con tracking.
import { profile } from "../../../content/portfolio.js";
import { clamp, easeOutBack, easeOutCubic, lerp } from "../../../utils/anim.js";
import { W, font } from "../layout.js";

/**
 * @param {import("../painter.js").Painter} p
 * @param {number} t  segundos desde el encendido
 */
export function drawBoot(p, t) {
  const { ctx } = p;
  const out = 1 - clamp((t - 2.15) / 0.5);
  const cx = W / 2;
  const cy = 112;

  // Anillo que se dibuja
  const ringT = easeOutCubic(clamp((t - 0.1) / 1.0));
  ctx.save();
  ctx.globalAlpha = out * 0.95;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  const ring = ctx.createLinearGradient(cx - 34, cy - 34, cx + 34, cy + 34);
  ring.addColorStop(0, "#ffffff");
  ring.addColorStop(1, "rgba(160,200,255,0.55)");
  ctx.strokeStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, cy, 32, -Math.PI / 2, -Math.PI / 2 + ringT * Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Monograma con brillo que barre
  const m = clamp((t - 0.45) / 0.55);
  if (m > 0) {
    ctx.save();
    ctx.globalAlpha = out * m;
    ctx.font = font(27, 750);
    ctx.textAlign = "center";
    const sweep = lerp(-60, 60, clamp((t - 0.7) / 0.9));
    const g = ctx.createLinearGradient(cx + sweep - 24, 0, cx + sweep + 24, 0);
    g.addColorStop(0, "#e6eefb");
    g.addColorStop(0.5, "#ffffff");
    g.addColorStop(1, "#c9d7ee");
    ctx.fillStyle = g;
    ctx.translate(cx, cy + 1 + 6 * (1 - easeOutBack(m)));
    ctx.fillText(profile.initials, 0, 0);
    ctx.restore();
  }

  // Nombre con tracking que se cierra
  const n = clamp((t - 0.95) / 0.6);
  if (n > 0) {
    ctx.save();
    ctx.letterSpacing = `${lerp(7, 0.5, easeOutCubic(n))}px`;
    p.text(profile.name, cx, 168, 15, 700, out * n, "center");
    ctx.restore();
  }
  const s = clamp((t - 1.35) / 0.6);
  if (s > 0) {
    ctx.save();
    ctx.letterSpacing = "3px";
    p.text("PORTAFOLIO", cx, 188, 8.5, 650, out * s * 0.6, "center");
    ctx.restore();
  }
}
