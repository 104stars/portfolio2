// Interfaz de la pantalla inspirada en un menú de barra cruzada (categorías en horizontal,
// elementos en vertical). Se dibuja en un canvas 2D de 480x272 unidades lógicas (la resolución
// del panel) escalado `k` veces; el canvas se sube como textura solo cuando cambia.
//
// Esta clase es el controlador: estado, navegación, animación y eventos. El dibujo vive en
// views/ (una función por vista) sobre las primitivas de painter.js; las medidas, en layout.js.
import { clamp, damp } from "../../utils/anim.js";
import { coverColor, hexToHsl } from "../../utils/color.js";
import { buildCategories } from "./categories.js";
import { clockText, fmtRate } from "./format.js";
import { ImageCache } from "./images.js";
import { BOOT_TIME, H, START_CATEGORY, W } from "./layout.js";
import { Painter } from "./painter.js";
import { drawBoot } from "./views/boot.js";
import { drawDetail } from "./views/detail.js";
import { drawGame } from "./views/game.js";
import { drawMenu } from "./views/menu.js";
import { drawOverlay } from "./views/overlay.js";
import { drawStatus } from "./views/status.js";

export class Xmb {
  /**
   * @param {object} o
   * @param {number} o.scale      píxeles de canvas por unidad lógica
   * @param {object} o.labels     textos de los ajustes y del sistema (screen/labels.js)
   * @param {(type:string, payload?:any)=>void} [o.emit]  eventos: sfx, setting, open, announce, ready
   * @param {import("../../audio/music.js").MusicPlayer} [o.music]  reproductor de la sección Música
   */
  constructor({ scale = 2.5, labels, emit, music = null }) {
    this.k = scale;
    this.canvas = document.createElement("canvas");
    this.canvas.width = Math.round(W * scale);
    this.canvas.height = Math.round(H * scale);
    this.painter = new Painter(this.canvas, scale);
    this.labels = labels;
    /** Receptor de eventos; se puede reasignar (la consola lo conecta al montarse). */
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

    this.images = new ImageCache(() => (this.dirty = true));
    this.categories = buildCategories({ labels, music, image: (src) => this.image(src) });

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
    /** Carga del modelo 3D de la habilidad abierta (lo actualiza screen.js). */
    this.modelState = "idle";
    this.liveT = 0;
    this.clock = "";
    /** Hay un juego en marcha: el menú se oculta y el shader muestra el juego (lo fija screen.js). */
    this.gameMode = false;
    this.gameState = "idle";
    this.dirty = true;
  }

  /** Cambia entre menú y juego (`state`: idle | loading | ready | error) y pide redibujar. */
  setGame(active, state) {
    if (this.gameMode === active && this.gameState === state) return;
    this.gameMode = active;
    this.gameState = state;
    this.dirty = true;
  }

  // ------------------------------------------------------------------ datos
  /** Imagen de la interfaz (se carga una vez y redibuja al llegar). */
  image(src) {
    return this.images.get(src);
  }

  /** Zonas táctiles del último fotograma dibujado. */
  get hits() {
    return this.painter.hits;
  }

  get current() {
    const cat = this.categories[this.cat];
    return { cat, item: cat.items[this.sel[this.cat]], index: this.sel[this.cat] };
  }

  /** ¿Está abierto el reproductor (detalle de una canción)? */
  get playerOpen() {
    return this.mode === "detail" && this.current.item?.detail === "track";
  }

  /** Color de la canción abierta (del JSON o de su portada): tiñe la pantalla mientras está abierta. */
  get accent() {
    return this.playerOpen ? this.#trackHex(this.current.item) : null;
  }

  #trackHex(item) {
    if (item.data.color) return item.data.color;
    const e = item.image;
    if (!e?.ready) return null;
    if (e.color === undefined) e.color = coverColor(e.img);
    return e.color;
  }

  /** Acento de la canción ajustado para la interfaz (legible sobre fondo oscuro), en HSL. */
  trackHue(item) {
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
      } else if (item.kind === "game") {
        // Como en el PSP: ✕ sobre un juego lo abre al instante.
        this.emit("sfx", "open");
        this.emit("game", item.game);
        this.emit("announce", `${item.label}. HOME para salir`);
        this.showOverlay("gamepad", "HOME para salir");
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
    if (this.gameMode) return false;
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
      case "prevTrack":
        this.nav("left");
        break;
      case "next":
      case "nextTrack":
        this.nav("right");
        break;
      case "open":
      case "toggle":
        this.confirm();
        break;
      case "seek":
        this.music?.seek((u * W - act.x) / act.w);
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

  /** Acción de la zona táctil en UV (0..1, y hacia abajo), o null. */
  hitTest(u, v) {
    return this.painter.hitTest(u * W, v * H);
  }

  #onMusic(type, track) {
    this.dirty = true;
    if (type === "play" && track) this.emit("announce", `Reproduciendo ${track.title}, de ${track.artist}`);
    else if (type === "error" && track) this.emit("announce", `No se encontró el audio de ${track.title}`);
    else if (type === "ended") {
      // Sigue sonando como un reproductor real (aleatorio / repetir), con o sin la vista abierta.
      const next = this.music.nextIndex();
      if (next < 0) return;
      if (this.playerOpen) {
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
  /** Avanza las animaciones. Devuelve true si hay que redibujar. */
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
    if (m?.animating) {
      this.musicT += dt;
      if (this.musicT >= 1 / 30) {
        this.musicT = 0;
        this.dirty = true;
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
    const p = this.painter;
    p.begin();
    if (this.mode === "boot") drawBoot(p, this.bootT);
    else if (this.gameMode) drawGame(p, this);
    else if (this.mode !== "off") {
      if (this.detailF < 0.995) drawMenu(p, this, 1 - this.detailF);
      if (this.detailF > 0.005) drawDetail(p, this, this.detailF);
      drawStatus(p, this);
    }
    if (this.overlay) drawOverlay(p, this.overlay);
    this.dirty = false;
  }
}
