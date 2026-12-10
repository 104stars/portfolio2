// Reproductor de fragmentos para la sección Música.
//
// Las canciones se configuran en src/content/music.json (con autocompletado por music.schema.json)
// y sus archivos van en public/music/. El audio pasa por el mismo AudioContext que los efectos
// (src/audio/sfx.js), así que respeta el volumen y el silencio del PSP. Un AnalyserNode alimenta el
// visualizador de la pantalla y la energía de graves que hace latir las ondas del fondo.
import data from "../content/music.json"; // ya con los recortes de tools/music-clips.mjs
import { parseStart } from "./parse-start.js";

export const BARS = 24;
const FADE_IN = 0.35;
const FADE_OUT = 1.4;
const MUSIC_GAIN = 1.8; // compensa la ganancia de los efectos: volumen efectivo = v²

/** Canciones del JSON con valores por defecto (descarta entradas sin título o audio). */
export function loadTracks() {
  const list = Array.isArray(data?.tracks) ? data.tracks : [];
  const tracks = [];
  list.forEach((t, i) => {
    if (!t?.title || !t?.audio) {
      console.warn(`[música] La canción ${i + 1} necesita "title" y "audio"; se omite.`);
      return;
    }
    const start = parseStart(t.start);
    if (start === null) console.warn(`[música] "${t.title}": no entiendo start "${t.start}" (usa 75 o "1:15"); empieza desde 0.`);
    tracks.push({
      title: String(t.title),
      artist: String(t.artist ?? ""),
      album: t.album ? String(t.album) : "",
      year: Number.isFinite(t.year) ? t.year : null,
      cover: t.cover ? String(t.cover) : "",
      audio: String(t.audio),
      start: start ?? 0,
      duration: Number(t.duration) > 0 ? Number(t.duration) : 30,
      note: t.note ? String(t.note) : "",
      clipError: t.clipError ? String(t.clipError) : "",
      color: /^#[0-9a-f]{6}$/i.test(t.color ?? "") ? t.color : null,
    });
  });
  return tracks;
}

/** Color representativo de una portada (promedio ponderado por saturación), en hex sRGB. */
export function coverColor(img) {
  try {
    const n = 24;
    const c = document.createElement("canvas");
    c.width = c.height = n;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, n, n);
    const px = ctx.getImageData(0, 0, n, n).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let wsum = 0;
    for (let i = 0; i < px.length; i += 4) {
      const R = px[i] / 255;
      const G = px[i + 1] / 255;
      const B = px[i + 2] / 255;
      const max = Math.max(R, G, B);
      const min = Math.min(R, G, B);
      const sat = max > 0 ? (max - min) / max : 0;
      const w = 0.05 + sat * sat * max;
      r += R * w;
      g += G * w;
      b += B * w;
      wsum += w;
    }
    const hex = (v) => Math.round((v / wsum) * 255).toString(16).padStart(2, "0");
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  } catch {
    return null;
  }
}

export class MusicPlayer {
  /** @param {import("./sfx.js").Sfx} sfx */
  constructor(sfx, tracks) {
    this.sfx = sfx;
    this.tracks = tracks;
    this.index = -1;
    /** idle | loading | playing | paused | ended | error | blocked */
    this.status = "idle";
    this.elapsed = 0;
    /** Segundo del archivo donde empieza lo que suena (el start de la canción, ya validado). */
    this.offset = 0;
    this.levels = new Float32Array(BARS);
    this.bass = 0;
    this.audio = null;
    this.loadId = 0;
    this.fadingOut = false;
    this.shuffle = false;
    /** off | all (repite la lista) | one (repite la canción) */
    this.repeat = "all";
    /** Velocidad de reproducción (mantiene el tono). */
    this.rate = 1;
    /** (type: "play" | "ended" | "error" | "blocked", track) => void */
    this.onEvent = () => {};
  }

  get track() {
    return this.tracks[this.index] ?? null;
  }

  get playing() {
    return this.status === "playing";
  }

  /** Suena o está a punto de sonar. */
  get active() {
    return this.status === "playing" || this.status === "loading";
  }

  /** Duración real del fragmento (la del JSON, recortada si el archivo es más corto). */
  get length() {
    const t = this.track;
    if (!t) return 0;
    const d = this.audio?.duration;
    return Number.isFinite(d) ? Math.max(0, Math.min(t.duration, d - this.offset)) : t.duration;
  }

  get progress() {
    const len = this.length;
    return len ? Math.min(1, this.elapsed / len) : 0;
  }

  /** ¿Hay barras del visualizador todavía en movimiento? */
  get animating() {
    return this.active || this.levels.some((v) => v > 0.004);
  }

  play(i) {
    const t = this.tracks[i];
    if (!t) return;
    if (!this.#graph()) {
      this.status = "blocked";
      return;
    }
    if (i === this.index && (this.status === "paused" || this.status === "blocked")) return this.#start();
    if (i === this.index && this.active) return;

    const a = this.audio;
    const id = ++this.loadId;
    this.index = i;
    this.offset = t.start;
    this.elapsed = 0;
    this.fadingOut = false;
    this.status = "loading";
    this.#ramp(0, 0.05);
    a.pause();
    a.onloadedmetadata = () => {
      if (id !== this.loadId) return;
      // Un start más allá del final del archivo dejaría la canción muda: se ignora.
      if (Number.isFinite(a.duration) && t.start > a.duration - 1) {
        console.warn(`[música] "${t.title}": start ${t.start}s no cabe en un archivo de ${Math.round(a.duration)}s; empieza desde 0.`);
        this.offset = 0;
      }
      try {
        a.currentTime = this.offset;
      } catch {
        /* sin seek: empieza desde 0 */
      }
      this.#start();
    };
    a.src = t.audio;
    a.load();
  }

  /** ✕ en el reproductor: pausa / continúa / vuelve a empezar. */
  toggle() {
    if (this.status === "playing" || this.status === "loading") this.pause();
    else if (this.status === "paused" || this.status === "blocked") this.#start();
    else if (this.status === "ended" || this.status === "idle") {
      const i = Math.max(0, this.index);
      this.index = -1;
      this.play(i);
    }
  }

  pause() {
    if (!this.active || !this.audio) return;
    this.status = "paused";
    this.#ramp(0, 0.12);
    clearTimeout(this.pauseTimer);
    this.pauseTimer = setTimeout(() => {
      if (this.status === "paused") this.audio.pause();
    }, 160);
  }

  cycleRepeat() {
    this.repeat = { off: "all", all: "one", one: "off" }[this.repeat];
    return this.repeat;
  }

  /** 1.0× → 1.25× → 1.5× → 0.75× → 1.0×. El tiempo mostrado sigue siendo el del fragmento. */
  cycleRate() {
    const rates = [1, 1.25, 1.5, 0.75];
    this.rate = rates[(rates.indexOf(this.rate) + 1) % rates.length];
    if (this.audio) {
      // load() vuelve a defaultPlaybackRate: se fijan los dos para que valga en la siguiente canción.
      this.audio.defaultPlaybackRate = this.rate;
      this.audio.playbackRate = this.rate;
    }
    return this.rate;
  }

  /** Siguiente canción al terminar (según aleatorio / repetir); -1 = parar. */
  nextIndex(from = this.index) {
    const n = this.tracks.length;
    if (!n) return -1;
    if (this.repeat === "one") return from;
    if (this.shuffle && n > 1) {
      let i;
      do i = Math.floor(Math.random() * n);
      while (i === from);
      return i;
    }
    const i = from + 1;
    return i < n ? i : this.repeat === "all" ? 0 : -1;
  }

  /** Salta a una fracción (0..1) del fragmento. */
  seek(frac) {
    const t = this.track;
    if (!t || !this.audio || !Number.isFinite(this.audio.duration)) return;
    const f = Math.min(Math.max(frac, 0), 0.98);
    this.audio.currentTime = this.offset + f * this.length;
    this.elapsed = f * this.length;
    if (this.fadingOut && this.playing) this.#ramp(1, FADE_IN);
    this.fadingOut = false;
  }

  update(dt) {
    const a = this.audio;
    const t = this.track;
    if (a && t && this.status === "playing") {
      this.elapsed = Math.max(0, a.currentTime - this.offset);
      const len = this.length;
      if (len && !this.fadingOut && this.elapsed >= len - FADE_OUT) {
        this.fadingOut = true;
        this.#ramp(0, FADE_OUT);
      }
      if (len && this.elapsed >= len) this.#finish();
    }

    // Espectro (barras en escala logarítmica) + energía de graves.
    if (!this.analyser || !this.animating) return;
    const live = this.status === "playing";
    if (live) this.analyser.getByteFrequencyData(this.bins);
    const hzPerBin = this.ctx.sampleRate / this.analyser.fftSize;
    const lo = 45;
    const hi = Math.min(12000, this.ctx.sampleRate / 2);
    for (let b = 0; b < BARS; b++) {
      let v = 0;
      if (live) {
        const f0 = lo * (hi / lo) ** (b / BARS);
        const f1 = lo * (hi / lo) ** ((b + 1) / BARS);
        const i0 = Math.max(1, Math.floor(f0 / hzPerBin));
        const i1 = Math.max(i0 + 1, Math.ceil(f1 / hzPerBin));
        let sum = 0;
        for (let k = i0; k < i1; k++) sum += this.bins[k];
        v = sum / (i1 - i0) / 255;
        v = Math.min(1, v ** 1.35 * (0.8 + (b / BARS) * 1.1));
      }
      const cur = this.levels[b];
      this.levels[b] = v > cur ? cur + (v - cur) * Math.min(1, dt * 30) : Math.max(v, cur - dt * 1.6);
    }
    let bass = 0;
    if (live) {
      const end = Math.max(2, Math.round(140 / hzPerBin));
      for (let k = 1; k < end; k++) bass += this.bins[k];
      bass = (bass / (end - 1) / 255) ** 2.6;
    }
    this.bass += (bass - this.bass) * Math.min(1, dt * (bass > this.bass ? 25 : 6));
  }

  // ---------------------------------------------------------------- internos
  #graph() {
    this.sfx.unlock();
    const ctx = this.sfx.ctx;
    if (!ctx || !this.sfx.master) return false;
    if (this.audio) return true;
    const a = new Audio();
    a.preload = "auto";
    a.crossOrigin = "anonymous";
    a.preservesPitch = true;
    a.defaultPlaybackRate = this.rate;
    a.addEventListener("ended", () => this.status === "playing" && this.#finish());
    a.addEventListener("error", () => this.#fail());
    const src = ctx.createMediaElementSource(a);
    this.fade = ctx.createGain();
    this.fade.gain.value = 0;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.7;
    this.analyser.minDecibels = -82;
    this.analyser.maxDecibels = -16; // margen para graves fuertes sin saturar las barras
    this.bins = new Uint8Array(this.analyser.frequencyBinCount);
    const out = ctx.createGain();
    out.gain.value = MUSIC_GAIN;
    src.connect(this.fade);
    this.fade.connect(this.analyser);
    this.fade.connect(out);
    out.connect(this.sfx.master);
    this.audio = a;
    this.ctx = ctx;
    return true;
  }

  #start() {
    const a = this.audio;
    if (!a) return;
    clearTimeout(this.pauseTimer);
    this.status = "playing";
    this.fadingOut = false;
    this.#ramp(1, FADE_IN);
    const p = a.play();
    this.onEvent("play", this.track);
    p?.catch((err) => {
      if (err?.name === "AbortError" || this.status !== "playing") return;
      this.status = "blocked";
      this.onEvent("blocked", this.track);
    });
  }

  #finish() {
    this.status = "ended";
    this.elapsed = this.length;
    this.#ramp(0, 0.05);
    this.audio?.pause();
    this.onEvent("ended", this.track);
  }

  #fail() {
    if (!this.track || this.status === "idle") return;
    this.status = "error";
    this.onEvent("error", this.track);
  }

  #ramp(target, time) {
    if (!this.fade) return;
    const g = this.fade.gain;
    const now = this.ctx.currentTime;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now);
    else {
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
    }
    g.setTargetAtTime(target, now, Math.max(0.01, time / 3));
  }
}
