// Primitivas de dibujo de la interfaz de la pantalla (Canvas 2D, unidades lógicas de 480x272).
//
// Las vistas (views/) dibujan solo con estas primitivas y registran aquí las zonas táctiles de
// cada fotograma (`hit`), que luego consulta el toque sobre la pantalla 3D.
//
// Ojo: igual que la API de Canvas, el estado del contexto (globalAlpha, font, fillStyle...) se
// queda como lo deja la última llamada; algunas vistas cuentan con ello.
import { drawGlyph } from "./glyphs.js";
import { icons } from "./icons.js";
import { W, font } from "./layout.js";

/** Iconos de juego del PSP (ICON0): 144x80. `GAME_ICON_H` es su alto respecto al `size` del menú. */
const GAME_ICON_ASPECT = 144 / 80;
const GAME_ICON_H = 1.35;

export class Painter {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {number} k  píxeles de lienzo por unidad lógica
   */
  constructor(canvas, k) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.k = k;
    /** Zonas táctiles del último fotograma: { x, y, w, h, action }. */
    this.hits = [];
  }

  /** Empieza un fotograma: limpia el lienzo, aplica la escala y olvida las zonas táctiles. */
  begin() {
    const { ctx, k, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.textBaseline = "middle";
    ctx.globalAlpha = 1;
    this.hits = [];
  }

  /** Zona táctil (unidades lógicas) que dispara `action` al tocarla. */
  hit(x, y, w, h, action) {
    this.hits.push({ x, y, w, h, action });
  }

  /** Acción de la zona táctil en (x, y); las últimas registradas quedan encima. */
  hitTest(x, y) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h.action;
    }
    return null;
  }

  // ---------------------------------------------------------------- texto
  /** Sombra suave bajo textos e iconos (legibles sobre cualquier tema). */
  shadow(on = true) {
    const { ctx, k } = this;
    ctx.shadowColor = on ? "rgba(0, 10, 40, 0.42)" : "transparent";
    ctx.shadowBlur = on ? 3.2 * k : 0;
    ctx.shadowOffsetY = on ? 0.9 * k : 0;
  }

  text(str, x, y, size, weight, alpha, align = "left", color = "#ffffff") {
    const { ctx } = this;
    ctx.globalAlpha = alpha;
    ctx.font = font(size, weight);
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  title(str, x, y, alpha, size = 17) {
    this.shadow(true);
    this.text(str, x, y, size, 750, alpha);
    this.shadow(false);
  }

  /** Texto recortado con "…" para que quepa en `maxW`. Deja la fuente puesta. */
  fit(str, maxW, size, weight) {
    const { ctx } = this;
    ctx.font = font(size, weight);
    if (ctx.measureText(str).width <= maxW) return str;
    let s = str;
    while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
    return `${s.trimEnd()}…`;
  }

  /** Texto que cabe en `maxW`: primero reduce el tamaño hasta `minSize`, luego recorta con "…". */
  fitSize(str, maxW, size, minSize, weight) {
    const { ctx } = this;
    let s = size;
    ctx.font = font(s, weight);
    while (s > minSize && ctx.measureText(str).width > maxW) {
      s = Math.max(minSize, s - 0.5);
      ctx.font = font(s, weight);
    }
    return { text: this.fit(str, maxW, s, weight), size: s };
  }

  /** Párrafo con salto de línea automático. Devuelve la `y` de la línea siguiente. */
  paragraph(str, x, y, maxW, size, lh, alpha, weight = 520) {
    const { ctx } = this;
    ctx.font = font(size, weight);
    const words = str.split(/\s+/);
    let line = "";
    let yy = y;
    this.shadow(true);
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxW && line) {
        this.text(line, x, yy, size, weight, alpha);
        line = w;
        yy += lh;
      } else line = test;
    }
    if (line) this.text(line, x, yy, size, weight, alpha);
    this.shadow(false);
    return yy + lh;
  }

  /** Etiquetas redondeadas que saltan de línea. Devuelve la `y` siguiente. */
  chips(list, x, y, maxW, alpha) {
    const { ctx } = this;
    ctx.font = font(8.5, 700);
    let cx = x;
    let cy = y;
    for (const t of list) {
      const w = ctx.measureText(t).width + 14;
      if (cx + w > x + maxW) {
        cx = x;
        cy += 19;
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.roundRect(cx, cy - 7.5, w, 15, 7.5);
      ctx.fill();
      ctx.stroke();
      this.text(t, cx + w / 2, cy + 0.5, 8.5, 700, alpha, "center");
      cx += w + 5;
    }
    return cy + 19;
  }

  /**
   * Pistas de botones abajo a la derecha: [glifo, texto, acción al tocarla | null], de izquierda
   * a derecha.
   */
  hints(list, alpha) {
    const { ctx } = this;
    let x = W - 20;
    const y = 254;
    ctx.font = font(9, 650);
    for (const [glyph, label, action] of [...list].reverse()) {
      const w = ctx.measureText(label).width;
      this.shadow(true);
      this.text(label, x, y, 9, 650, alpha * 0.85, "right");
      this.shadow(false);
      x -= w + 9;
      ctx.globalAlpha = alpha;
      drawGlyph(ctx, glyph, x, y, 4.2);
      if (action && alpha > 0.9) this.hit(x - 8, y - 10, w + 18, 20, action);
      x -= 16;
    }
  }

  // ---------------------------------------------------------------- iconos e imágenes
  /** Icono con relieve (icons.js), con degradado blanco y sombra. */
  icon(name, x, y, size, alpha) {
    const { ctx } = this;
    if (!icons[name] || alpha <= 0.002) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    const g = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(1, "#d9e3f0");
    ctx.fillStyle = g;
    this.shadow(true);
    icons[name](ctx, size);
    ctx.restore();
  }

  /** Miniatura cuadrada redondeada (imagen recortada para cubrirla). */
  thumb(entry, x, y, size, alpha, radius = size * 0.2) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    this.shadow(true);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.roundRect(x - size / 2, y - size / 2, size, size, radius);
    ctx.fill();
    this.shadow(false);
    if (entry.ready) {
      ctx.clip();
      const { naturalWidth: iw, naturalHeight: ih } = entry.img;
      const s = Math.max(size / iw, size / ih);
      ctx.drawImage(entry.img, x - (iw * s) / 2, y - (ih * s) / 2, iw * s, ih * s);
    }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = alpha * 0.55;
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.roundRect(x - size / 2, y - size / 2, size, size, radius);
    ctx.stroke();
    ctx.restore();
  }

  /** Portada de un juego: icono ancho de 144x80 como los del PSP (imagen recortada para cubrirlo). */
  gameTile(entry, x, y, h, alpha) {
    const { ctx } = this;
    const w = h * GAME_ICON_ASPECT;
    const r = h * 0.07;
    ctx.save();
    ctx.globalAlpha = alpha;
    this.shadow(true);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, r);
    ctx.fill();
    this.shadow(false);
    if (entry.ready) {
      ctx.clip();
      const { naturalWidth: iw, naturalHeight: ih } = entry.img;
      const s = Math.max(w / iw, h / ih);
      ctx.drawImage(entry.img, x - (iw * s) / 2, y - (ih * s) / 2, iw * s, ih * s);
    }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = alpha * 0.55;
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, r);
    ctx.stroke();
    ctx.restore();
  }

  /** Logo de una habilidad sobre su baldosa de color. */
  logoTile(logo, x, y, size, alpha) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    this.shadow(true);
    ctx.fillStyle = logo.tile;
    ctx.beginPath();
    ctx.roundRect(x - size / 2, y - size / 2, size, size, size * 0.24);
    ctx.fill();
    this.shadow(false);
    if (logo.img.ready) {
      const s = size * logo.scale;
      ctx.drawImage(logo.img.img, x - s / 2, y - s / 2, s, s);
    }
    ctx.restore();
  }

  /** Ancho que ocupa el icono de un elemento del menú para un `size` dado (los juegos son anchos). */
  itemIconWidth(item, size) {
    return item.cover ? size * GAME_ICON_H * GAME_ICON_ASPECT : size;
  }

  /** Icono de un elemento del menú: portada de juego, miniatura, logo o icono. */
  itemIcon(item, x, y, size, alpha) {
    if (item.cover) this.gameTile(item.cover, x, y, size * GAME_ICON_H, alpha);
    else if (item.image) this.thumb(item.image, x, y, size, alpha);
    else if (item.logo) this.logoTile(item.logo, x, y, size * 0.92, alpha);
    else this.icon(item.icon, x, y, size, alpha);
  }

  /** Mini ecualizador de 3 barras (canción sonando), con los niveles del visualizador. */
  eq(x, y, h, alpha, levels) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#ffffff";
    [2, 9, 16].forEach((b, i) => {
      const v = levels ? levels[b] : 0;
      const bh = h * (0.22 + 0.78 * Math.min(1, v * 1.3));
      ctx.beginPath();
      ctx.roundRect(x + i * 3.3, y + h / 2 - bh, 2, bh, 0.8);
      ctx.fill();
    });
    ctx.restore();
  }
}
