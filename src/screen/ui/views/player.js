// Reproductor de la sección Música (layout de PSPMAN, medidas en layout.js → PLAYER).
import { BARS } from "../../../audio/music.js";
import { clamp } from "../../../utils/anim.js";
import { hsla } from "../../../utils/color.js";
import { audioFormat, fmtRate, fmtTime } from "../format.js";
import { drawPlayerGlyph, heartPath } from "../glyphs.js";
import { icons } from "../icons.js";
import { H, PLAYER, PLAYER_VEIL, W, font } from "../layout.js";

const TAU = Math.PI * 2;

/**
 * Fondo del reproductor: velo gris carbón con luz arriba a la izquierda, como el panel de PSPMAN,
 * pero translúcido: debajo se ve el fondo del tema con sus ondas (el shader de la pantalla compone
 * el canvas encima). Más opaco abajo, donde están los controles. Encima, un halo suave del color
 * de la portada y el espectro tenue.
 */
export function drawPlayerBackground(p, xmb, item, a) {
  const { ctx } = p;
  const acc = xmb.trackHue(item);
  ctx.save();
  ctx.globalAlpha = a;
  const g = ctx.createLinearGradient(0, 0, W * 0.42, H * 1.05);
  g.addColorStop(0, `rgba(40, 42, 47, ${PLAYER_VEIL[0]})`);
  g.addColorStop(0.5, `rgba(24, 25, 29, ${PLAYER_VEIL[1]})`);
  g.addColorStop(1, `rgba(10, 11, 13, ${PLAYER_VEIL[2]})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const { cover: C } = PLAYER;
  const glow = ctx.createRadialGradient(C.x + C.size / 2, C.y + C.size / 2, 20, C.x + C.size / 2, C.y + C.size / 2, 250);
  glow.addColorStop(0, hsla(acc, 0.1));
  glow.addColorStop(1, hsla(acc, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const m = xmb.music;
  if (m && m.index === item.track) {
    // Barras que se desvanecen hacia abajo, con un canto más claro arriba. Tono algo más claro
    // que el acento: sobre el fondo del tema (del mismo color) no se funden.
    const tone = { h: acc.h, s: acc.s * 0.75, l: 0.72 };
    const step = W / BARS;
    for (let i = 0; i < BARS; i++) {
      const h = m.levels[i] * 42;
      if (h <= 0.5) continue;
      const bx = i * step + 1;
      const bar = ctx.createLinearGradient(0, H - h, 0, H);
      bar.addColorStop(0, hsla(tone, 0.1));
      bar.addColorStop(1, hsla(tone, 0.03));
      ctx.fillStyle = bar;
      ctx.fillRect(bx, H - h, step - 2, h);
      ctx.fillStyle = hsla(tone, 0.19);
      ctx.fillRect(bx, H - h, step - 2, Math.min(1, h));
    }
  }
  ctx.restore();
}

/** Página del reproductor: portada, textos, progreso, corazón y controles. */
export function drawPlayer(p, xmb, item, a) {
  const { ctx } = p;
  const m = xmb.music;
  const t = item.data;
  const mine = !!m && m.index === item.track;
  const { cover: C, col: x, right, heart, rows: Y, ctrl, barY, ctrlY: cy } = PLAYER;
  const w = right - x;
  const live = a > 0.9;
  const acc = xmb.trackHue(item); // color principal de la portada, ajustado para fondo oscuro

  // Portada (tocarla pausa / reanuda) + formato del audio centrado debajo
  drawCover(p, item.image, C.x, C.y, C.size, a);
  if (live) p.hit(C.x, C.y, C.size, C.size, { type: "toggle" });
  p.shadow(true);
  p.text(audioFormat(t), C.x + C.size / 2, Y.format, 12, 500, a * 0.8, "center");

  // Título, artista y álbum tal como se escriben (respeta minúsculas como "blackbirds"),
  // de más a menos destacado
  const title = p.fitSize(t.title, heart.x - 14 - x, 24, 16, 450);
  p.text(title.text, x, Y.title, title.size, 450, a);
  const artist = p.fitSize(t.artist, w, 16.5, 12, 500);
  p.text(artist.text, x, Y.artist, artist.size, 500, a * 0.78);
  const meta = [t.album, t.year].filter(Boolean).join(" · ");
  if (meta) {
    const album = p.fitSize(meta, w, 14.5, 11, 500);
    p.text(album.text, x, Y.album, album.size, 500, a * 0.56);
  }

  // Velocidad de reproducción (tocarla la cambia)
  const rate = fmtRate(m?.rate ?? 1);
  p.text(rate, x, Y.rate, 11, 550, a * 0.75);
  if (live) {
    ctx.font = font(11, 550);
    p.hit(x - 6, Y.rate - 10.5, ctx.measureText(rate).width + 14, 21, { type: "rate" });
  }

  // Tiempo transcurrido / duración sobre la barra
  const len = mine ? m.length : t.duration;
  const el = mine ? m.elapsed : 0;
  const progress = len ? clamp(el / len) : 0;
  p.text(fmtTime(el), x, Y.time, 11, 550, a * 0.86);
  p.text(fmtTime(Math.round(len)), right, Y.time, 11, 550, a * 0.86, "right"); // 29,99 s → 00:30
  p.shadow(false);

  // Barra de progreso fina con punto blanco (clic para saltar)
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.globalAlpha = a * 0.35;
  ctx.beginPath();
  ctx.roundRect(x, barY - 1.1, w, 2.2, 1.1);
  ctx.fill();
  ctx.globalAlpha = a * 0.85;
  ctx.beginPath();
  ctx.roundRect(x, barY - 1.1, Math.max(2.2, w * progress), 2.2, 1.1);
  ctx.fill();
  ctx.globalAlpha = a;
  p.shadow(true);
  ctx.beginPath();
  ctx.arc(x + w * progress, barY, 3.6, 0, TAU);
  ctx.fill();
  ctx.restore();
  if (live) p.hit(x, barY - 9, w, 18, { type: "seek", x, w });

  // Corazón (contorno; relleno del color de la portada si se marca)
  const liked = xmb.liked.has(item.track);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(heart.x, heart.y);
  ctx.scale(0.86, 1);
  ctx.beginPath();
  heartPath(ctx, 0, 0, 8.4);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = a;
  if (liked) {
    ctx.fillStyle = hsla(acc);
    ctx.fill();
  }
  ctx.lineWidth = 1.4;
  ctx.lineJoin = "round";
  ctx.strokeStyle = liked ? hsla(acc) : "#ffffff";
  ctx.stroke();
  ctx.restore();
  if (live) p.hit(heart.x - 13, heart.y - 13, 26, 26, { type: "like" });

  // Controles: repetir · anterior · reproducir/pausa · siguiente · orden (seguido / aleatorio)
  const playing = mine && m.active;
  const repeat = m?.repeat ?? "off";
  drawSideIcon(p, repeat === "one" ? "repeat1" : "repeat", ctrl.repeat, cy, a * (repeat === "off" ? 0.45 : 1));
  drawRoundButton(p, "prev", ctrl.prev, cy, 21.5, a, null);
  drawRoundButton(p, playing ? "pause" : "play", ctrl.play, cy, 27.5, a, acc);
  drawRoundButton(p, "next", ctrl.next, cy, 21.5, a, null);
  drawSideIcon(p, m?.shuffle ? "shuffle" : "order", ctrl.order, cy, a);
  if (live) {
    const hit = (cx, r, type) => p.hit(cx - r, cy - r, r * 2, r * 2, { type });
    hit(ctrl.repeat, 16, "repeat");
    hit(ctrl.prev, 22, "prevTrack");
    hit(ctrl.play, 28, "toggle");
    hit(ctrl.next, 22, "nextTrack");
    hit(ctrl.order, 16, "shuffle");
  }
}

/** Portada grande con sombra (o una nota mientras carga). */
function drawCover(p, entry, x, y, size, a) {
  const { ctx, k } = p;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = 8 * k;
  ctx.shadowOffsetY = 2 * k;
  ctx.fillStyle = "#2a2b31";
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 1.5);
  ctx.fill();
  p.shadow(false);
  if (entry?.ready) {
    ctx.clip();
    const { naturalWidth: iw, naturalHeight: ih } = entry.img;
    const s = Math.max(size / iw, size / ih);
    ctx.drawImage(entry.img, x + size / 2 - (iw * s) / 2, y + size / 2 - (ih * s) / 2, iw * s, ih * s);
  } else {
    ctx.globalAlpha = a * 0.3;
    ctx.fillStyle = "#ffffff";
    ctx.translate(x + size / 2, y + size / 2);
    icons.note(ctx, size * 0.4);
  }
  ctx.restore();
}

/** Botón redondo con aro: gris fino (anterior / siguiente) o del color `acc` (reproducir). */
function drawRoundButton(p, kind, x, y, r, a, acc) {
  const { ctx } = p;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  if (acc) {
    ctx.fillStyle = hsla(acc, 0.12);
    ctx.fill();
  }
  ctx.lineWidth = acc ? 1.6 : 1.1;
  ctx.strokeStyle = acc ? hsla(acc) : "rgba(255, 255, 255, 0.45)";
  ctx.stroke();
  const s = kind === "play" || kind === "pause" ? r * 0.24 : r * 0.43;
  drawPlayerGlyph(ctx, kind, x + (kind === "play" ? s * 0.18 : 0), y, s, "#ffffff");
  ctx.restore();
}

/** Icono de línea suelto (repetir / orden) a los lados de los botones. */
function drawSideIcon(p, kind, x, y, a) {
  const { ctx } = p;
  ctx.save();
  ctx.globalAlpha = a;
  drawPlayerGlyph(ctx, kind, x, y, 9, "#ffffff", 1.9);
  ctx.restore();
}
