// Interfaz de la pantalla inspirada en un menú de barra cruzada (categorías en horizontal,
// elementos en vertical). Se dibuja en un canvas 2D de 480x272 unidades lógicas (la
// resolución del panel) escalado `k` veces; el canvas se sube como textura solo cuando cambia.
import { BARS, coverColor } from "../../audio/music.js";
import { credits, profile, projects, skills } from "../../content/portfolio.js";
import { clamp, damp, easeOutBack, easeOutCubic, lerp } from "../../utils/anim.js";
import { drawBattery, drawGlyph, icons } from "./icons.js";

export const W = 480;
export const H = 272;

const FONT = '"Manrope Variable", system-ui, sans-serif';
const font = (size, weight = 600) => `${weight} ${size}px ${FONT}`;

// Layout (unidades lógicas)
const CAT_X = 98;
const CAT_Y = 74;
const CAT_SP = 66;
const CAT_ICON = 34;
const ITEM_Y0 = 128; // elemento seleccionado (debajo de la barra)
const ITEM_UP = 30; // elemento anterior (encima de la barra)
const ITEM_SP = 36;
const BOOT_TIME = 2.7;
const START_CATEGORY = 1;

// Reproductor con el layout de PSPMAN: portada grande a la izquierda; título, artista, álbum,
// velocidad y progreso a la derecha; controles redondos abajo. Medidas en unidades lógicas.
const PLAYER = {
  cover: { x: 11, y: 40, size: 180 },
  col: 208, // columna de texto
  right: 465, // fin de la barra de progreso
  heart: { x: 453.5, y: 57 },
  rows: { title: 56, artist: 89.5, album: 115.5, rate: 141, time: 164, format: 242 },
  barY: 180.5,
  ctrlY: 224,
  ctrl: { repeat: 217, prev: 268.5, play: 336, next: 403.5, order: 455 },
};
// Velo del fondo del reproductor (opacidad arriba a la izquierda → centro → abajo): deja ver el
// color del tema (con el reproductor abierto, el degradado de la portada) sin restar legibilidad.
const PLAYER_VEIL = [0.66, 0.76, 0.86];

const TAU = Math.PI * 2;
const pad2 = (n) => String(n).padStart(2, "0");
const fmtTime = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
};
const fmtRate = (r) => `${Number.isInteger(r) ? r.toFixed(1) : r}×`;

/** Color hex -> {h (grados), s, l (0..1)}. */
function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}
const hsla = ({ h, s, l }, a = 1) => `hsla(${h.toFixed(1)}, ${(s * 100).toFixed(1)}%, ${(l * 100).toFixed(1)}%, ${a})`;

const itemY = (d) =>
  d >= 0 ? ITEM_Y0 + d * ITEM_SP : d <= -1 ? ITEM_UP + (d + 1) * ITEM_SP : lerp(ITEM_UP, ITEM_Y0, d + 1);

export class XMB {
  /**
   * @param {object} o
   * @param {number} o.scale      píxeles de canvas por unidad lógica
   * @param {object} o.settings   lectura de valores de ajustes (labels) y del sistema
   * @param {(type:string, payload?:any)=>void} o.emit  eventos: sfx, setting, open, announce, ready
   * @param {import("../../audio/music.js").MusicPlayer} [o.music]  reproductor de la sección Música
   */
  constructor({ scale = 2.5, settings, emit, music = null }) {
    this.k = scale;
    this.canvas = document.createElement("canvas");
    this.canvas.width = Math.round(W * scale);
    this.canvas.height = Math.round(H * scale);
    this.ctx = this.canvas.getContext("2d");
    this.settings = settings;
    this.emit = emit ?? (() => {});
    this.music = music;
    if (music) music.onEvent = (type, track) => this.#onMusic(type, track);
    this.musicT = 0;
    this.hueCache = null;
    /** Canciones marcadas con el corazón del reproductor (solo durante la visita). */
    this.liked = new Set();
    /** Nivel de batería real (0..1) si el navegador lo expone; si no, se muestra llena. */
    this.battery = null;
    navigator.getBattery?.()
      .then((b) => {
        const read = () => {
          this.battery = b.level;
          this.dirty = true;
        };
        read();
        b.addEventListener("levelchange", read);
      })
      .catch(() => {});

    this.images = new Map();
    this.categories = this.#buildCategories();

    this.mode = "off"; // off | boot | xmb | detail
    this.cat = START_CATEGORY;
    this.catF = START_CATEGORY;
    this.sel = this.categories.map(() => 0);
    this.selF = this.sel.slice();
    this.detail = 0;
    this.detailF = 0;
    this.swap = 1;
    this.swapDir = 0;
    this.bootT = 0;
    this.introT = 0;
    this.overlay = null;
    this.liveT = 0;
    this.clock = "";
    this.hits = [];
    this.dirty = true;
  }

  // ------------------------------------------------------------------ datos
  #buildCategories() {
    const img = (src) => this.#image(src);
    return [
      {
        id: "settings",
        label: "Ajustes",
        icon: "gear",
        items: [
          { label: "Color del tema", icon: "palette", kind: "setting", action: "theme", value: () => this.settings.themeLabel() },
          { label: "Color de la consola", icon: "shell", kind: "setting", action: "colorway", value: () => this.settings.colorwayLabel() },
          { label: "Sonido", icon: "speaker", kind: "setting", action: "sound", value: () => this.settings.soundLabel() },
          { label: "Brillo de pantalla", icon: "sun", kind: "setting", action: "brightness", value: () => this.settings.brightnessLabel() },
          { label: "Efectos de luz", icon: "sparkle", kind: "setting", action: "fx", value: () => this.settings.fxLabel() },
          { label: "Información del sistema", icon: "chip", kind: "detail", detail: "system", sub: "Renderizador y rendimiento" },
        ],
      },
      {
        id: "about",
        label: "Sobre mí",
        icon: "person",
        items: [
          { label: profile.name, sub: profile.headline, icon: "idcard", kind: "detail", detail: "profile" },
          { label: "Este portafolio", sub: "Cómo está hecho", icon: "handheld", kind: "detail", detail: "site" },
          { label: "Créditos", sub: "Modelo 3D y licencia", icon: "star", kind: "detail", detail: "credits", url: credits.url },
        ],
      },
      {
        id: "projects",
        label: "Proyectos",
        icon: "cards",
        items: projects.map((p) => ({
          label: p.title,
          sub: p.summary,
          image: img(p.cover),
          kind: "detail",
          detail: "project",
          data: p,
          url: p.url,
        })),
      },
      {
        id: "skills",
        label: "Habilidades",
        icon: "cube",
        items: skills.map((s) => ({
          label: s.name,
          sub: s.group,
          logo: { ...s, img: img(s.logo) },
          kind: "detail",
          detail: "skill",
          data: s,
        })),
      },
      {
        id: "music",
        label: "Música",
        icon: "note",
        items: this.music?.tracks.length
          ? this.music.tracks.map((t, i) => ({
              label: t.title,
              sub: t.artist,
              image: img(t.cover),
              kind: "detail",
              detail: "track",
              data: t,
              track: i,
            }))
          : [{ label: "Agrega tus canciones", sub: "src/content/music.json", icon: "note", kind: "detail", detail: "musicEmpty" }],
      },
    ];
  }

  #image(src) {
    if (this.images.has(src)) return this.images.get(src);
    const entry = { img: new Image(), ready: false };
    entry.img.decoding = "async";
    entry.img.onload = () => {
      entry.ready = true;
      this.dirty = true;
    };
    entry.img.src = src;
    this.images.set(src, entry);
    return entry;
  }

  get current() {
    const cat = this.categories[this.cat];
    return { cat, item: cat.items[this.sel[this.cat]], index: this.sel[this.cat] };
  }

  /** ¿Está abierto el reproductor (detalle de una canción)? */
  #playerOpen() {
    return this.mode === "detail" && this.current.item?.detail === "track";
  }

  /** Color de la canción abierta (del JSON o de su portada): tiñe la pantalla mientras está abierta. */
  get accent() {
    return this.#playerOpen() ? this.#trackHex(this.current.item) : null;
  }

  #trackHex(item) {
    if (item.data.color) return item.data.color;
    const e = item.image;
    if (!e?.ready) return null;
    if (e.color === undefined) e.color = coverColor(e.img);
    return e.color;
  }

  /** Acento de la canción ajustado para la interfaz (legible sobre fondo oscuro). */
  #trackHue(item) {
    const hex = this.#trackHex(item) ?? "#ff5a36";
    if (this.hueCache?.hex !== hex) {
      const hsl = hexToHsl(hex);
      hsl.s = Math.max(hsl.s, 0.55);
      hsl.l = clamp(hsl.l, 0.56, 0.64);
      this.hueCache = { hex, hsl };
    }
    return this.hueCache.hsl;
  }

  /** Mezcla del fondo animado que debe mostrar el shader (0 en arranque). */
  get wavesTarget() {
    return this.mode === "xmb" || this.mode === "detail" ? 1 : 0;
  }

  // ------------------------------------------------------------------ control
  boot() {
    this.mode = "boot";
    this.bootT = 0;
    this.dirty = true;
  }

  skipBoot() {
    if (this.mode === "boot") this.bootT = BOOT_TIME;
  }

  nav(dir) {
    if (this.mode === "xmb") {
      if (dir === "left" || dir === "right") {
        const n = clamp(this.cat + (dir === "right" ? 1 : -1), 0, this.categories.length - 1);
        if (n === this.cat) return this.emit("sfx", "bump");
        this.cat = n;
      } else {
        const items = this.categories[this.cat].items;
        const n = clamp(this.sel[this.cat] + (dir === "down" ? 1 : -1), 0, items.length - 1);
        if (n === this.sel[this.cat]) return this.emit("sfx", "bump");
        this.sel[this.cat] = n;
      }
      this.emit("sfx", "move");
      this.#announce();
    } else if (this.mode === "detail") {
      const step = dir === "left" || dir === "up" ? -1 : 1;
      const items = this.categories[this.cat].items;
      let n = this.sel[this.cat] + step;
      // En el detalle se saltan los ajustes "en línea" (no tienen vista propia).
      while (items[n] && items[n].kind !== "detail") n += step;
      if (!items[n]) return this.emit("sfx", "bump");
      this.sel[this.cat] = n;
      this.selF[this.cat] = n;
      this.swap = 0;
      this.swapDir = step;
      if (items[n].detail === "track") this.music?.play(items[n].track);
      this.emit("sfx", "move");
      this.#announce();
    }
    this.dirty = true;
  }

  confirm() {
    if (this.mode === "boot") return this.skipBoot();
    const { item } = this.current;
    if (this.mode === "xmb") {
      if (item.kind === "setting") {
        this.emit("setting", item.action);
        this.emit("sfx", "toggle");
        this.#announce(`${item.label}: ${item.value()}`);
      } else {
        this.mode = "detail";
        this.detail = 1;
        this.swap = 1;
        this.emit("sfx", "open");
        this.#announce();
        if (item.detail === "track") this.music?.play(item.track);
      }
    } else if (this.mode === "detail") {
      if (item.detail === "track") {
        this.music?.toggle();
        this.emit("sfx", "toggle");
      } else if (item.url) {
        this.emit("sfx", "open");
        this.emit("open", item.url);
      } else this.emit("sfx", "bump");
    }
    this.dirty = true;
  }

  back() {
    if (this.mode === "detail") {
      this.mode = "xmb";
      this.detail = 0;
      this.emit("sfx", "back");
      this.#announce();
    } else this.emit("sfx", "bump");
    this.dirty = true;
  }

  home() {
    if (this.mode !== "xmb" && this.mode !== "detail") return;
    this.mode = "xmb";
    this.detail = 0;
    this.cat = START_CATEGORY;
    this.sel = this.sel.map(() => 0);
    this.emit("sfx", "back");
    this.#announce();
    this.dirty = true;
  }

  /** Overlay temporal (volumen, brillo, tema...). `value` 0..1 con `steps`, o solo texto. */
  showOverlay(icon, label, value = null, steps = 0) {
    this.overlay = { icon, label, value, steps, t: 1.7, life: 1.7 };
    this.dirty = true;
  }

  invalidate() {
    this.dirty = true;
  }

  /** Toque/clic sobre la pantalla en UV (0..1, y hacia abajo). Devuelve true si se usó. */
  tap(u, v) {
    if (this.mode === "boot") {
      this.skipBoot();
      return true;
    }
    const act = this.hitTest(u, v);
    if (!act) return false;
    switch (act.type) {
      case "cat":
        if (act.index === this.cat) return true;
        this.cat = act.index;
        this.emit("sfx", "move");
        this.#announce();
        break;
      case "item":
        if (act.index === this.sel[this.cat]) this.confirm();
        else {
          this.sel[this.cat] = act.index;
          this.emit("sfx", "move");
          this.#announce();
        }
        break;
      case "back":
        this.back();
        break;
      case "prev":
        this.nav("left");
        break;
      case "next":
        this.nav("right");
        break;
      case "open":
      case "toggle":
        this.confirm();
        break;
      case "seek":
        this.music?.seek((u * W - act.x) / act.w);
        break;
      case "prevTrack":
        this.nav("left");
        break;
      case "nextTrack":
        this.nav("right");
        break;
      case "shuffle":
        if (this.music) {
          this.music.shuffle = !this.music.shuffle;
          this.emit("sfx", "toggle");
          this.emit("announce", `Aleatorio ${this.music.shuffle ? "activado" : "desactivado"}`);
        }
        break;
      case "repeat":
        if (this.music) {
          const mode = this.music.cycleRepeat();
          this.emit("sfx", "toggle");
          this.emit("announce", { off: "Repetir desactivado", all: "Repetir la lista", one: "Repetir la canción" }[mode]);
        }
        break;
      case "rate":
        if (this.music) {
          const r = this.music.cycleRate();
          this.emit("sfx", "toggle");
          this.emit("announce", `Velocidad ${fmtRate(r)}`);
        }
        break;
      case "like": {
        const { item } = this.current;
        const on = !this.liked.has(item.track);
        if (on) this.liked.add(item.track);
        else this.liked.delete(item.track);
        this.emit("sfx", "toggle");
        this.emit("announce", on ? `${item.label}: favorita` : `${item.label}: quitada de favoritas`);
        break;
      }
    }
    this.dirty = true;
    return true;
  }

  hitTest(u, v) {
    const x = u * W;
    const y = v * H;
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h.action;
    }
    return null;
  }

  #onMusic(type, track) {
    this.dirty = true;
    if (type === "play" && track) this.emit("announce", `Reproduciendo ${track.title}, de ${track.artist}`);
    else if (type === "error" && track) this.emit("announce", `No se encontró el audio de ${track.title}`);
    else if (type === "ended") {
      // Sigue sonando como un reproductor real (aleatorio / repetir), con o sin la vista abierta.
      const next = this.music.nextIndex();
      if (next < 0) return;
      if (this.#playerOpen()) {
        const items = this.categories[this.cat].items;
        const j = items.findIndex((it) => it.track === next);
        const cur = this.sel[this.cat];
        if (j >= 0 && j !== cur) {
          this.sel[this.cat] = j;
          this.selF[this.cat] = j;
          this.swap = 0;
          this.swapDir = j > cur ? 1 : -1;
        }
      }
      this.music.play(next);
    }
  }

  #announce(text) {
    const { cat, item } = this.current;
    if (!text) {
      if (this.mode !== "detail") text = `${cat.label}: ${item.label}${item.kind === "setting" ? `, ${item.value()}` : ""}`;
      // El reproductor no dibuja la nota de la canción: se lee aquí.
      else if (item.detail === "track") text = `${item.label}, de ${item.sub}. ${item.data.note}`.trim();
      else text = `${item.label}. ${item.data?.description ?? item.sub ?? ""}`;
    }
    this.emit("announce", text);
  }

  // ------------------------------------------------------------------ update
  update(dt) {
    let moving = false;
    const approach = (cur, target, lambda) => {
      const v = damp(cur, target, lambda, dt);
      if (Math.abs(v - target) < 5e-4) return target;
      moving = true;
      return v;
    };

    if (this.mode === "boot") {
      this.bootT += dt;
      moving = true;
      if (this.bootT >= BOOT_TIME) {
        this.mode = "xmb";
        this.introT = 0;
        this.emit("ready");
        this.#announce();
      }
    } else if (this.mode !== "off" && this.introT < 1) {
      this.introT = Math.min(1, this.introT + dt / 1.15);
      moving = true;
    }

    this.catF = approach(this.catF, this.cat, 13);
    for (let i = 0; i < this.sel.length; i++) this.selF[i] = approach(this.selF[i], this.sel[i], 15);
    this.detailF = approach(this.detailF, this.detail, 10);
    if (this.swap < 1) {
      this.swap = Math.min(1, this.swap + dt / 0.3);
      moving = true;
    }
    if (this.overlay) {
      this.overlay.t -= dt;
      moving = true;
      if (this.overlay.t <= 0) this.overlay = null;
    }
    // Vista de sistema: refresca los FPS dos veces por segundo.
    if (this.mode === "detail" && this.current.item.detail === "system") {
      this.liveT += dt;
      if (this.liveT > 0.5) {
        this.liveT = 0;
        this.dirty = true;
      }
    }
    // Música: visualizador y progreso (redibujo a ~30 fps mientras suena).
    const m = this.music;
    if (m) {
      if (m.animating) {
        this.musicT += dt;
        if (this.musicT >= 1 / 30) {
          this.musicT = 0;
          this.dirty = true;
        }
      }
    }

    const clock = clockText();
    if (clock !== this.clock) {
      this.clock = clock;
      this.dirty = true;
    }
    if (moving) this.dirty = true;
    return this.dirty;
  }

  // ------------------------------------------------------------------ draw
  draw() {
    const { ctx, k, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.textBaseline = "middle";
    ctx.globalAlpha = 1;
    this.hits = [];

    if (this.mode === "boot") this.#drawBoot();
    else if (this.mode !== "off") {
      if (this.detailF < 0.995) this.#drawRoot(1 - this.detailF);
      if (this.detailF > 0.005) this.#drawDetail(this.detailF);
      this.#drawStatus();
    }
    if (this.overlay) this.#drawOverlay();
    this.dirty = false;
  }

  #shadow(on = true) {
    const { ctx, k } = this;
    ctx.shadowColor = on ? "rgba(0, 10, 40, 0.42)" : "transparent";
    ctx.shadowBlur = on ? 3.2 * k : 0;
    ctx.shadowOffsetY = on ? 0.9 * k : 0;
  }

  #text(str, x, y, size, weight, alpha, align = "left", color = "#ffffff") {
    const { ctx } = this;
    ctx.globalAlpha = alpha;
    ctx.font = font(size, weight);
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  #icon(name, x, y, size, alpha) {
    const { ctx } = this;
    if (!icons[name] || alpha <= 0.002) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    const g = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(1, "#d9e3f0");
    ctx.fillStyle = g;
    this.#shadow(true);
    icons[name](ctx, size);
    ctx.restore();
  }

  #thumb(entry, x, y, size, alpha, radius = size * 0.2) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    this.#shadow(true);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.roundRect(x - size / 2, y - size / 2, size, size, radius);
    ctx.fill();
    this.#shadow(false);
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

  #logoTile(logo, x, y, size, alpha) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    this.#shadow(true);
    ctx.fillStyle = logo.tile;
    ctx.beginPath();
    ctx.roundRect(x - size / 2, y - size / 2, size, size, size * 0.24);
    ctx.fill();
    this.#shadow(false);
    if (logo.img.ready) {
      const s = size * logo.scale;
      ctx.drawImage(logo.img.img, x - s / 2, y - s / 2, s, s);
    }
    ctx.restore();
  }

  #itemIcon(item, x, y, size, alpha) {
    if (item.image) this.#thumb(item.image, x, y, size, alpha);
    else if (item.logo) this.#logoTile(item.logo, x, y, size * 0.92, alpha);
    else this.#icon(item.icon, x, y, size, alpha);
  }

  #drawStatus() {
    const a = easeOutCubic(clamp(this.introT / 0.6));
    if (a <= 0) return;
    const level = this.battery ?? 1;
    // Misma barra superior en el menú y en el reproductor: fecha, hora y pila de 3 barras.
    this.#shadow(true);
    this.#text(this.clock, W - 34, 16, 10, 650, a, "right");
    this.ctx.fillStyle = "#ffffff";
    drawBattery(this.ctx, W - 28, 16, Math.max(1, Math.ceil(level * 3)));
    this.#shadow(false);

    const m = this.music;
    if (m?.track && (m.active || m.status === "paused") && !(this.#playerOpen() && this.detailF > 0.5)) {
      const { ctx } = this;
      ctx.font = font(10, 650);
      const right = W - 34 - ctx.measureText(this.clock).width - 14;
      const label = this.#fit(m.track.title, 130, 9.5, 650);
      const tw = ctx.measureText(label).width;
      this.#shadow(true);
      this.#text(label, right, 16, 9.5, 650, a * (m.playing ? 0.9 : 0.55), "right");
      this.#eq(right - tw - 14, 16, 8, a * (m.playing ? 1 : 0.5));
      this.#shadow(false);
    }
  }

  /** Texto recortado con "…" para que quepa en `maxW`. Deja la fuente puesta. */
  #fit(str, maxW, size, weight) {
    const { ctx } = this;
    ctx.font = font(size, weight);
    if (ctx.measureText(str).width <= maxW) return str;
    let s = str;
    while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
    return `${s.trimEnd()}…`;
  }

  /** Mini ecualizador de 3 barras (canción sonando). */
  #eq(x, y, h, alpha) {
    const { ctx } = this;
    const lv = this.music?.levels;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#ffffff";
    [2, 9, 16].forEach((b, i) => {
      const v = lv ? lv[b] : 0;
      const bh = h * (0.22 + 0.78 * Math.min(1, v * 1.3));
      ctx.beginPath();
      ctx.roundRect(x + i * 3.3, y + h / 2 - bh, 2, bh, 0.8);
      ctx.fill();
    });
    ctx.restore();
  }

  #drawBoot() {
    const { ctx } = this;
    const t = this.bootT;
    const out = 1 - clamp((t - 2.15) / 0.5);
    const cx = W / 2;
    const cy = 112;

    // Anillo que se dibuja
    const p = easeOutCubic(clamp((t - 0.1) / 1.0));
    ctx.save();
    ctx.globalAlpha = out * 0.95;
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    const ring = ctx.createLinearGradient(cx - 34, cy - 34, cx + 34, cy + 34);
    ring.addColorStop(0, "#ffffff");
    ring.addColorStop(1, "rgba(160,200,255,0.55)");
    ctx.strokeStyle = ring;
    ctx.beginPath();
    ctx.arc(cx, cy, 32, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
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
      this.#text(profile.name, cx, 168, 15, 700, out * n, "center");
      ctx.restore();
    }
    const s = clamp((t - 1.35) / 0.6);
    if (s > 0) {
      ctx.save();
      ctx.letterSpacing = "3px";
      this.#text("PORTAFOLIO", cx, 188, 8.5, 650, out * s * 0.6, "center");
      ctx.restore();
    }
  }

  #drawRoot(alpha) {
    const { ctx } = this;
    const ox = -46 * (1 - alpha);
    const intro = this.introT;

    // Categorías
    this.categories.forEach((cat, i) => {
      const d = i - this.catF;
      const near = clamp(1 - Math.abs(d));
      const ti = easeOutCubic(clamp((intro - i * 0.07) / 0.55));
      const a = alpha * ti * (0.48 + 0.52 * near);
      const x = CAT_X + d * CAT_SP + ox + 34 * (1 - ti);
      if (a > 0.01) {
        this.#icon(cat.icon, x, CAT_Y, CAT_ICON * (1 + 0.14 * near), a);
        if (near > 0.02) {
          this.#shadow(true);
          this.#text(cat.label, x, CAT_Y + 27, 11, 650, a * near, "center");
          this.#shadow(false);
        }
      }
      if (alpha > 0.9) this.hits.push({ x: x - 28, y: CAT_Y - 28, w: 56, h: 64, action: { type: "cat", index: i } });
    });

    // Elementos (se muestran los de la categoría actual; en la transición, se cruzan)
    const itemsIntro = easeOutCubic(clamp((intro - 0.28) / 0.6));
    this.categories.forEach((cat, c) => {
      const ca = clamp(1 - Math.abs(c - this.catF) * 1.7);
      if (ca <= 0.01) return;
      const baseX = CAT_X + (c - this.catF) * CAT_SP + ox;
      cat.items.forEach((item, j) => {
        const d = j - this.selF[c];
        const y = itemY(d) + 12 * (1 - itemsIntro);
        if (y < -24 || y > H + 24) return;
        const near = clamp(1 - Math.abs(d));
        const crossing = d < 0 && d > -1 ? 0.35 + 0.65 * Math.abs(2 * (d + 1) - 1) : 1;
        const a = alpha * ca * itemsIntro * crossing * (d <= -0.5 ? 0.5 : 0.58 + 0.42 * near);
        if (a <= 0.01) return;
        const size = 22 + 10 * near;
        this.#itemIcon(item, baseX, y, size, a);

        const tx = baseX + size / 2 + 10;
        const sub = item.kind === "setting" ? item.value() : item.sub;
        this.#shadow(true);
        this.#text(item.label, tx, y - (sub ? 5.5 * near : 0), 11.5 + 2 * near, 650, a, "left");
        if (sub && near > 0.05) this.#text(sub, tx, y + 9, 9, 550, a * near * 0.78, "left");
        const m = this.music;
        if (cat.id === "music" && m && item.track === m.index && (m.active || m.status === "paused")) {
          ctx.font = font(11.5 + 2 * near, 650);
          const lw = ctx.measureText(item.label).width;
          this.#eq(tx + lw + 8, y - (sub ? 5.5 * near : 0), 9, a * (m.playing ? 1 : 0.5));
        }
        // línea de selección
        if (near > 0.05 && c === this.cat) {
          ctx.globalAlpha = a * near * 0.55;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(tx, y + (sub ? 17 : 11), Math.min(260, W - tx - 18), 0.7);
        }
        this.#shadow(false);
        if (c === this.cat && alpha > 0.9)
          this.hits.push({ x: baseX - 20, y: y - 17, w: W - baseX, h: 34, action: { type: "item", index: j } });
      });
    });
    ctx.globalAlpha = 1;
  }

  #drawDetail(a) {
    const { ctx } = this;
    const { cat, item } = this.current;
    const player = item.detail === "track";
    const ox = 36 * (1 - a);
    const sw = easeOutCubic(this.swap);
    const sx = this.swapDir * 20 * (1 - sw);
    const sa = a * (0.15 + 0.85 * sw);
    const details = cat.items.filter((it) => it.kind === "detail");

    if (player) {
      // Reproductor: aplicación a pantalla completa con su propio fondo y título.
      this.#playerBackground(item, a);
      // Cabecera en mayúsculas arriba a la izquierda (tocarla vuelve al menú).
      const head = "MÚSICA";
      this.#shadow(true);
      this.#text(head, PLAYER.cover.x + ox, 16, 12.5, 500, a * 0.86);
      if (details.length > 1) {
        ctx.font = font(12.5, 500);
        const lw = ctx.measureText(head).width;
        this.#text(`${details.indexOf(item) + 1}/${details.length}`, PLAYER.cover.x + ox + lw + 6, 16, 12.5, 500, a * 0.5);
      }
      this.#shadow(false);
      if (a > 0.9) this.hits.push({ x: 0, y: 0, w: 110, h: 30, action: { type: "back" } });
    } else {
      // Encabezado: categoría + título
      this.#icon(cat.icon, 27 + ox, 22, 15, a * 0.9);
      this.#shadow(true);
      this.#text(cat.label, 40 + ox, 22, 9.5, 650, a * 0.75);
      if (details.length > 1) {
        const pos = details.indexOf(item) + 1;
        this.#text(`${pos} / ${details.length}`, W - 22, 44, 9.5, 650, a * 0.6, "right");
      }
      this.#shadow(false);
    }

    ctx.save();
    ctx.translate(ox + sx, 0);
    const draw = {
      profile: () => this.#detailProfile(sa),
      site: () => this.#detailSite(sa),
      credits: () => this.#detailCredits(sa),
      project: () => this.#detailProject(item.data, sa),
      skill: () => this.#detailSkill(item.data, sa),
      system: () => this.#detailSystem(sa),
      track: () => this.#detailTrack(item, sa),
      musicEmpty: () => this.#detailMusicEmpty(sa),
    }[item.detail];
    draw?.();
    ctx.restore();

    // Pistas de botones (el reproductor ocupa la pantalla entera, sin pistas: como PSPMAN).
    if (!player) {
      const hints = [["circle", "Volver", { type: "back" }]];
      if (details.length > 1) hints.push(["lr", "Anterior / Siguiente", null]);
      if (item.url) hints.push(["cross", item.detail === "project" ? "Ver código" : "Abrir enlace", { type: "open" }]);
      this.#hints(hints, a);
    }

    if (details.length > 1 && a > 0.9 && !player) {
      this.hits.push({ x: 0, y: 60, w: 22, h: 170, action: { type: "prev" } });
      this.hits.push({ x: W - 22, y: 60, w: 22, h: 170, action: { type: "next" } });
    }
  }

  #title(str, x, y, alpha, size = 17) {
    this.#shadow(true);
    this.#text(str, x, y, size, 750, alpha);
    this.#shadow(false);
  }

  #paragraph(str, x, y, maxW, size, lh, alpha, weight = 520) {
    const { ctx } = this;
    ctx.font = font(size, weight);
    const words = str.split(/\s+/);
    let line = "";
    let yy = y;
    this.#shadow(true);
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxW && line) {
        this.#text(line, x, yy, size, weight, alpha);
        line = w;
        yy += lh;
      } else line = test;
    }
    if (line) this.#text(line, x, yy, size, weight, alpha);
    this.#shadow(false);
    return yy + lh;
  }

  #chips(list, x, y, maxW, alpha) {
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
      this.#text(t, cx + w / 2, cy + 0.5, 8.5, 700, alpha, "center");
      cx += w + 5;
    }
    return cy + 19;
  }

  #hints(list, alpha) {
    const { ctx } = this;
    let x = W - 20;
    const y = 254;
    ctx.font = font(9, 650);
    for (const [glyph, label, action] of [...list].reverse()) {
      const w = ctx.measureText(label).width;
      this.#shadow(true);
      this.#text(label, x, y, 9, 650, alpha * 0.85, "right");
      this.#shadow(false);
      x -= w + 9;
      ctx.globalAlpha = alpha;
      drawGlyph(ctx, glyph, x, y, 4.2);
      if (action && alpha > 0.9) this.hits.push({ x: x - 8, y: y - 10, w: w + 18, h: 20, action });
      x -= 16;
    }
  }

  #detailProfile(a) {
    const { ctx } = this;
    const cx = 80;
    const cy = 140;
    ctx.save();
    ctx.globalAlpha = a;
    this.#shadow(true);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, Math.PI * 2);
    ctx.fill();
    this.#shadow(false);
    const ring = ctx.createLinearGradient(cx - 44, cy - 44, cx + 44, cy + 44);
    ring.addColorStop(0, "rgba(255,255,255,0.95)");
    ring.addColorStop(1, "rgba(255,255,255,0.15)");
    ctx.strokeStyle = ring;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    this.#shadow(true);
    this.#text(profile.initials, cx, cy + 1, 30, 750, a, "center");
    this.#shadow(false);

    const x = 146;
    this.#title(profile.name, x, 98, a, 21);
    this.#text(`${profile.headline} · ${profile.role}`, x, 118, 10.5, 650, a * 0.72);
    const end = this.#paragraph(profile.bio, x, 144, W - x - 26, 11.5, 16, a * 0.95);
    this.#chips(profile.focus, x, end + 6, W - x - 26, a);
  }

  #detailSite(a) {
    const x = 22;
    this.#title("Este portafolio", x, 48, a);
    const sys = this.settings.system();
    let y = this.#paragraph(
      "Todo el portafolio vive dentro de esta consola portátil en 3D: navega con la cruceta como en un menú de consola.",
      x,
      74,
      W - 44,
      10.5,
      14.5,
      a,
    );
    y = this.#paragraph(
      `Render con Three.js ${sys.revision} sobre ${sys.backend}. La pantalla es un material de nodos TSL: el fondo y las ondas se calculan en la GPU y esta interfaz se dibuja en un canvas que solo se sube como textura cuando cambia.`,
      x,
      y + 6,
      W - 44,
      10.5,
      14.5,
      a * 0.85,
    );
    y = this.#paragraph(
      "El modelo se preparó en Blender: botones separados con su pivote para hundirse, pantalla con UV propias y compresión Meshopt + WebP (de 12 MB a 2,2 MB).",
      x,
      y + 6,
      W - 44,
      10.5,
      14.5,
      a * 0.85,
    );
    this.#chips(["Three.js", "WebGPU", "TSL", "Blender", "Canvas 2D", "Web Audio"], x, y + 8, W - 44, a);
  }

  #detailCredits(a) {
    const x = 22;
    this.#title("Créditos", x, 48, a);
    const rows = [
      ["Modelo 3D", credits.model],
      ["Licencia", "Creative Commons Atribución 4.0"],
      ["Fuente", "sketchfab.com/strov"],
      ["Diseño y desarrollo", profile.name],
      ["Tipografía", "Manrope (SIL Open Font License)"],
    ];
    rows.forEach(([k, v], i) => {
      const y = 80 + i * 30;
      this.#shadow(true);
      this.#text(k.toUpperCase(), x, y, 8, 750, a * 0.55);
      this.#text(v, x, y + 13, 11.5, 650, a);
      this.#shadow(false);
    });
  }

  #detailProject(p, a) {
    const size = 112;
    this.#thumb(this.#image(p.cover), 22 + size / 2, 64 + size / 2, size, a, 10);
    const x = 150;
    const w = W - x - 22;
    this.#title(p.title, 22, 48, a);
    this.#shadow(true);
    this.#text(p.summary, x, 72, 10.5, 700, a * 0.78);
    this.#shadow(false);
    const end = this.#paragraph(p.description, x, 92, w, 10.3, 14.2, a * 0.95);
    this.#chips(p.stack, x, Math.max(end + 4, 190), w, a);
  }

  #detailSkill(s, a) {
    const item = this.current.item;
    this.#logoTile(item.logo, 22 + 46, 68 + 46, 92, a);
    const x = 136;
    this.#title(s.name, 22, 48, a);
    this.#shadow(true);
    this.#text(s.group, x, 76, 10.5, 650, a * 0.78);
    this.#text("USADO EN", x, 102, 8, 750, a * 0.55);
    this.#shadow(false);
    const used = projects.filter((p) => p.skills.includes(s.name));
    if (!used.length) {
      this.#paragraph("Aún no hay proyectos con esta herramienta en el portafolio.", x, 122, W - x - 22, 10.5, 14, a * 0.8);
      return;
    }
    used.slice(0, 5).forEach((p, i) => {
      const y = 124 + i * 24;
      this.#thumb(this.#image(p.cover), x + 9, y, 18, a, 4);
      this.#shadow(true);
      this.#text(p.title, x + 26, y, 10.5, 650, a);
      this.#shadow(false);
    });
  }

  #detailSystem(a) {
    const s = this.settings.system();
    const x = 22;
    this.#title("Información del sistema", x, 48, a);
    const rows = [
      ["Renderizador", s.backend],
      ["Three.js", s.revision],
      ["Fotogramas", `${s.fps} FPS`],
      ["Resolución", s.resolution],
      ["Modelo", s.model],
      ["Pantalla", s.screen],
    ];
    rows.forEach(([k, v], i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const xx = x + col * 222;
      const y = 82 + row * 46;
      this.#shadow(true);
      this.#text(k.toUpperCase(), xx, y, 8, 750, a * 0.55);
      this.#text(v, xx, y + 15, 12, 650, a);
      this.#shadow(false);
    });
  }

  /**
   * Fondo del reproductor: velo gris carbón con luz arriba a la izquierda, como el panel de PSPMAN,
   * pero translúcido: debajo se ve el fondo del tema con sus ondas (el shader de la pantalla compone
   * el canvas encima). Más opaco abajo, donde están los controles. Encima, un halo suave del color
   * de la portada y el espectro tenue.
   */
  #playerBackground(item, a) {
    const { ctx } = this;
    const acc = this.#trackHue(item);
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
    const m = this.music;
    if (m && m.index === item.track) {
      // Barras que se desvanecen hacia abajo, con un canto más claro arriba. Tono algo más claro
      // que el acento: sobre el fondo del tema (del mismo color) no se funden.
      const tone = { h: acc.h, s: acc.s * 0.75, l: 0.72 };
      const step = W / BARS;
      for (let i = 0; i < BARS; i++) {
        const h = m.levels[i] * 42;
        if (h <= 0.5) continue;
        const bx = i * step + 1;
        const g = ctx.createLinearGradient(0, H - h, 0, H);
        g.addColorStop(0, hsla(tone, 0.1));
        g.addColorStop(1, hsla(tone, 0.03));
        ctx.fillStyle = g;
        ctx.fillRect(bx, H - h, step - 2, h);
        ctx.fillStyle = hsla(tone, 0.19);
        ctx.fillRect(bx, H - h, step - 2, Math.min(1, h));
      }
    }
    ctx.restore();
  }

  /** Texto que cabe en `maxW`: primero reduce el tamaño hasta `minSize`, luego recorta con "…". */
  #fitSize(str, maxW, size, minSize, weight) {
    const { ctx } = this;
    let s = size;
    ctx.font = font(s, weight);
    while (s > minSize && ctx.measureText(str).width > maxW) {
      s = Math.max(minSize, s - 0.5);
      ctx.font = font(s, weight);
    }
    return { text: this.#fit(str, maxW, s, weight), size: s };
  }

  /** Formato del audio bajo la portada ("MP3 44.1kHz / VBR" en los recortes de music-clips). */
  #audioFormat(t) {
    const ext = (t.audio.match(/\.([a-z0-9]{2,4})(?:[?#].*)?$/i)?.[1] ?? "audio").toUpperCase();
    // tools/music-clips.mjs codifica a 44,1 kHz estéreo con LAME VBR (-q:a 2).
    return t.audio.includes("/music/clips/") ? `${ext} 44.1kHz / VBR` : ext;
  }

  #detailTrack(item, a) {
    const { ctx } = this;
    const m = this.music;
    const t = item.data;
    const mine = !!m && m.index === item.track;
    const { cover: C, col: x, right, heart, rows: Y, ctrl, barY, ctrlY: cy } = PLAYER;
    const w = right - x;
    const live = a > 0.9;
    const acc = this.#trackHue(item); // color principal de la portada, ajustado para fondo oscuro

    // Portada (tocarla pausa / reanuda) + formato del audio centrado debajo
    this.#cover(item.image, C.x, C.y, C.size, a);
    if (live) this.hits.push({ x: C.x, y: C.y, w: C.size, h: C.size, action: { type: "toggle" } });
    this.#shadow(true);
    this.#text(this.#audioFormat(t), C.x + C.size / 2, Y.format, 12, 500, a * 0.8, "center");

    // Título, artista y álbum tal como se escriben (respeta minúsculas como "blackbirds"),
    // de más a menos destacado
    const title = this.#fitSize(t.title, heart.x - 14 - x, 24, 16, 450);
    this.#text(title.text, x, Y.title, title.size, 450, a);
    const artist = this.#fitSize(t.artist, w, 16.5, 12, 500);
    this.#text(artist.text, x, Y.artist, artist.size, 500, a * 0.78);
    const meta = [t.album, t.year].filter(Boolean).join(" · ");
    if (meta) {
      const album = this.#fitSize(meta, w, 14.5, 11, 500);
      this.#text(album.text, x, Y.album, album.size, 500, a * 0.56);
    }

    // Velocidad de reproducción (tocarla la cambia)
    const rate = fmtRate(m?.rate ?? 1);
    this.#text(rate, x, Y.rate, 11, 550, a * 0.75);
    if (live) {
      ctx.font = font(11, 550);
      this.hits.push({ x: x - 6, y: Y.rate - 10.5, w: ctx.measureText(rate).width + 14, h: 21, action: { type: "rate" } });
    }

    // Tiempo transcurrido / duración sobre la barra
    const len = mine ? m.length : t.duration;
    const el = mine ? m.elapsed : 0;
    const p = len ? clamp(el / len) : 0;
    this.#text(fmtTime(el), x, Y.time, 11, 550, a * 0.86);
    this.#text(fmtTime(Math.round(len)), right, Y.time, 11, 550, a * 0.86, "right"); // 29,99 s → 00:30
    this.#shadow(false);

    // Barra de progreso fina con punto blanco (clic para saltar)
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.globalAlpha = a * 0.35;
    ctx.beginPath();
    ctx.roundRect(x, barY - 1.1, w, 2.2, 1.1);
    ctx.fill();
    ctx.globalAlpha = a * 0.85;
    ctx.beginPath();
    ctx.roundRect(x, barY - 1.1, Math.max(2.2, w * p), 2.2, 1.1);
    ctx.fill();
    ctx.globalAlpha = a;
    this.#shadow(true);
    ctx.beginPath();
    ctx.arc(x + w * p, barY, 3.6, 0, TAU);
    ctx.fill();
    ctx.restore();
    if (live) this.hits.push({ x, y: barY - 9, w, h: 18, action: { type: "seek", x, w } });

    // Corazón (contorno; relleno naranja si se marca)
    const liked = this.liked.has(item.track);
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
    if (live) this.hits.push({ x: heart.x - 13, y: heart.y - 13, w: 26, h: 26, action: { type: "like" } });

    // Controles: repetir · anterior · reproducir/pausa · siguiente · orden (seguido / aleatorio)
    const playing = mine && m.active;
    const repeat = m?.repeat ?? "off";
    this.#playerIcon(repeat === "one" ? "repeat1" : "repeat", ctrl.repeat, cy, a * (repeat === "off" ? 0.45 : 1));
    this.#roundButton("prev", ctrl.prev, cy, 21.5, a, null);
    this.#roundButton(playing ? "pause" : "play", ctrl.play, cy, 27.5, a, acc);
    this.#roundButton("next", ctrl.next, cy, 21.5, a, null);
    this.#playerIcon(m?.shuffle ? "shuffle" : "order", ctrl.order, cy, a);
    if (live) {
      const hit = (cx, r, type) => this.hits.push({ x: cx - r, y: cy - r, w: r * 2, h: r * 2, action: { type } });
      hit(ctrl.repeat, 16, "repeat");
      hit(ctrl.prev, 22, "prevTrack");
      hit(ctrl.play, 28, "toggle");
      hit(ctrl.next, 22, "nextTrack");
      hit(ctrl.order, 16, "shuffle");
    }
  }

  #cover(entry, x, y, size, a) {
    const { ctx, k } = this;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 8 * k;
    ctx.shadowOffsetY = 2 * k;
    ctx.fillStyle = "#2a2b31";
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, 1.5);
    ctx.fill();
    this.#shadow(false);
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
  #roundButton(kind, x, y, r, a, acc) {
    const { ctx } = this;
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
    this.#glyph(kind, x + (kind === "play" ? s * 0.18 : 0), y, s, "#ffffff");
    ctx.restore();
  }

  /** Icono de línea suelto (repetir / orden) a los lados de los botones. */
  #playerIcon(kind, x, y, a) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = a;
    this.#glyph(kind, x, y, 9, "#ffffff", 1.9);
    ctx.restore();
  }

  /** Iconos del reproductor (centrados en x, y; `s` = medio tamaño). */
  #glyph(kind, x, y, s, color, lineWidth = 1.3) {
    const { ctx } = this;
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

  /** Párrafo con un máximo de líneas (la última termina en "…" si no cabe). */
  #lines(str, x, y, maxW, size, lh, maxLines, alpha) {
    const { ctx } = this;
    ctx.font = font(size, 560);
    const words = str.split(/\s+/);
    const lines = [];
    let line = "";
    for (let i = 0; i < words.length; i++) {
      const test = line ? `${line} ${words[i]}` : words[i];
      if (ctx.measureText(test).width > maxW && line) {
        lines.push(line);
        line = words[i];
        if (lines.length === maxLines) {
          line = "";
          lines[maxLines - 1] = this.#fit(`${lines[maxLines - 1]} ${words.slice(i).join(" ")}`, maxW, size, 560);
          break;
        }
      } else line = test;
    }
    if (line) lines.push(line);
    this.#shadow(true);
    lines.forEach((l, i) => this.#text(l, x, y + i * lh, size, 560, alpha));
    this.#shadow(false);
  }

  #detailMusicEmpty(a) {
    const x = 22;
    this.#title("Tu música", x, 48, a);
    const y = this.#paragraph(
      "Agrega aquí las canciones de los artistas que te gustan: edita src/content/music.json con el título, el artista, la portada y un fragmento de audio.",
      x,
      76,
      W - 44,
      10.5,
      14.5,
      a,
    );
    this.#paragraph(
      "Las portadas van en public/music/covers y los fragmentos (mp3) en public/music/previews.",
      x,
      y + 6,
      W - 44,
      10.5,
      14.5,
      a * 0.8,
    );
  }

  #drawOverlay() {
    const { ctx } = this;
    const o = this.overlay;
    const a = clamp(o.t / 0.3) * clamp((o.life - o.t) / 0.12);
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
    this.#icon(o.icon, x + 17, y, 13, a);
    if (o.value === null) {
      this.#text(o.label, x + 32, y + 0.5, 10, 650, a);
    } else {
      this.#text(o.label, x + 32, y + 0.5, 9.5, 650, a * 0.85);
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
}

/** Corazón centrado en (x, y); `w` = medio ancho. Solo añade el trazado. */
function heartPath(ctx, x, y, w) {
  ctx.moveTo(x, y + w * 0.82);
  ctx.bezierCurveTo(x - w * 0.5, y + w * 0.42, x - w, y + w * 0.08, x - w, y - w * 0.3);
  ctx.bezierCurveTo(x - w, y - w * 0.82, x - w * 0.28, y - w * 1.02, x, y - w * 0.5);
  ctx.bezierCurveTo(x + w * 0.28, y - w * 1.02, x + w, y - w * 0.82, x + w, y - w * 0.3);
  ctx.bezierCurveTo(x + w, y + w * 0.08, x + w * 0.5, y + w * 0.42, x, y + w * 0.82);
  ctx.closePath();
}

function clockText() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()}/${d.getMonth() + 1}  ${hh}:${mm}`;
}
