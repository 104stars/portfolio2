// La pantalla del PSP: la interfaz (Xmb, canvas 2D), su textura y el material TSL que la muestra.
//
// Cada fotograma anima los uniforms del material (encendido, destello, ondas, brillo, pulso de la
// música y color del tema, que con el reproductor abierto toma el de la portada) y redibuja la
// interfaz solo si cambió. El color del tema se publica en el stage (fondo, charco de luz y filo
// de la pintura lo usan) y también su encendido (escala el bloom).
import * as THREE from "three/webgpu";
import { BRIGHTNESS, THEMES } from "../config/screen.js";
import { Doom } from "../game/doom.js";
import { useAppState } from "../state/app.js";
import { useSettings } from "../state/settings.js";
import { clamp, damp, easeOutCubic } from "../utils/anim.js";
import { REDUCED_MOTION } from "../utils/motion.js";
import { createScreenMaterial } from "./material.js";
import { RoomPreview } from "./room.js";
import { Xmb } from "./ui/xmb.js";

/** Segundos desde el primer fotograma hasta que se enciende la pantalla. */
export const POWER_ON_AT = REDUCED_MOTION ? 0.3 : 1.2;

/** Escala del lienzo de la interfaz según el ancho de la ventana (se decide al cargar). */
export const uiScaleFor = (width) => (width >= 1700 ? 3 : width >= 900 ? 2.5 : 2);

export class Screen {
  /**
   * @param {object} o
   * @param {THREE.WebGPURenderer} o.renderer
   * @param {import("../scene/stage/context.js").Stage} o.stage
   * @param {import("../audio/music.js").MusicPlayer} o.music
   * @param {import("../audio/sfx.js").Sfx} o.sfx
   * @param {object} o.labels    textos de los ajustes y del sistema para la interfaz (labels.js)
   * @param {number} [o.scale]   píxeles de lienzo por unidad lógica
   */
  constructor({ renderer, stage, music, sfx, labels, scale = uiScaleFor(innerWidth) }) {
    this.stage = stage;
    this.music = music;
    this.sfx = sfx;
    this.xmb = new Xmb({ scale, music, labels });

    const texture = new THREE.CanvasTexture(this.xmb.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false; // las UV del GLB tienen v=0 arriba
    texture.premultiplyAlpha = true;
    texture.anisotropy = renderer.getMaxAnisotropy();
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture = texture;

    /** Modelo 3D que se ve en el detalle de algunas habilidades. */
    this.room = new RoomPreview(renderer, scale);
    /** DOOM (WebAssembly): se carga la primera vez que se abre y se pausa al salir. */
    this.doom = new Doom();
    const { material, uniforms } = createScreenMaterial(texture, this.room.texture, this.doom.texture);
    this.material = material;
    this.uniforms = uniforms;

    /** Encendido: `powered` es el objetivo, `power` la curva (0..1); `flash`, el destello. */
    this.powered = false;
    this.power = 0;
    this.flash = 0;

    // Colores objetivo del degradado (el tema, o la portada de la canción abierta).
    this.theme = { top: new THREE.Color(), bottom: new THREE.Color() };
    this.accent = null;
    this.themeIndex = useSettings.getState().theme;
    this.#setThemeTargets();
    uniforms.top.value.copy(this.theme.top);
    uniforms.bottom.value.copy(this.theme.bottom);
    uniforms.brightness.value = BRIGHTNESS[useSettings.getState().brightness - 1];
  }

  /** Receptor de los eventos de la interfaz: sfx, setting, open, announce, ready. */
  setEventHandler(handler) {
    this.xmb.emit = handler;
  }

  /** Enciende la pantalla (una sola vez) cuando el reloj llega a POWER_ON_AT. */
  checkPowerOn(elapsed) {
    if (!this.powered && elapsed >= POWER_ON_AT) this.powerOn();
  }

  /** Destello, animación de arranque y acorde. */
  powerOn() {
    this.powered = true;
    this.flash = 1;
    this.xmb.boot();
    this.sfx.play("boot");
  }

  /** Destello de al menos `amount` (la pantalla "suelta" la pintura al cambiar de color). */
  flashAtLeast(amount) {
    this.flash = Math.max(this.flash, amount);
  }

  update(dt) {
    const { uniforms: u, xmb, stage } = this;
    const settings = useSettings.getState();
    u.time.value += dt;
    this.power = damp(this.power, this.powered ? 1 : 0, 14, dt);
    this.flash *= Math.exp(-dt * 6);
    u.power.value = this.power;
    u.flash.value = this.flash * 0.55;
    u.waves.value = damp(u.waves.value, xmb.wavesTarget, 2.4, dt);
    u.brightness.value = damp(u.brightness.value, BRIGHTNESS[settings.brightness - 1], 8, dt);
    u.pulse.value = damp(u.pulse.value, this.music.bass, 14, dt);
    if (xmb.accent !== this.accent || settings.theme !== this.themeIndex) {
      this.accent = xmb.accent;
      this.themeIndex = settings.theme;
      this.#setThemeTargets();
    }
    const t = 1 - Math.exp(-dt * 4);
    u.top.value.lerp(this.theme.top, t);
    u.bottom.value.lerp(this.theme.bottom, t);
    stage.themeColor.value.copy(u.top.value);
    stage.screenPower.value = this.power;
    this.#updateModel(dt);
    this.#updateGame(dt);

    if (xmb.update(dt)) {
      xmb.draw();
      this.texture.needsUpdate = true;
    }
  }

  /** Carga el modelo al entrar en su categoría y lo dibuja mientras su página está abierta. */
  #updateModel(dt) {
    const { xmb, room, uniforms: u } = this;
    const { cat, item } = xmb.current;
    const url = cat.items.find((it) => it.data?.model)?.data.model;
    if (url && room.state === "idle") {
      room.load(url, () => xmb.invalidate());
    }
    xmb.modelState = room.state;

    const open = item.data?.model && xmb.detailF > 0.005;
    u.model.value = open && room.state === "ready" ? xmb.detailF * easeOutCubic(xmb.swap) : 0;
    if (open) room.render(dt);
    else room.rewind();
  }

  /** Juego en marcha: lo carga la primera vez, avanza un paso por fotograma y se muestra en el shader. */
  #updateGame(dt) {
    const { doom, xmb, uniforms: u } = this;
    const playing = useAppState.getState().game === "doom";
    if (playing && doom.state === "idle") doom.load();
    xmb.setGame(playing, doom.state);
    u.game.value = damp(u.game.value, playing && doom.ready ? 1 : 0, 12, dt);
    if (playing) doom.step();
    else doom.releaseAll(); // al salir no se queda ninguna tecla pulsada dentro del juego
  }

  #setThemeTargets() {
    const { theme, accent } = this;
    if (accent) {
      // Degradado a partir del color de la portada (claro arriba, profundo abajo), en sRGB.
      const hsl = {};
      new THREE.Color(accent).getHSL(hsl, THREE.SRGBColorSpace);
      theme.top.setHSL(hsl.h, clamp(hsl.s, 0.35, 0.8), 0.52, THREE.SRGBColorSpace);
      theme.bottom.setHSL(hsl.h, clamp(hsl.s * 1.1, 0.45, 0.9), 0.12, THREE.SRGBColorSpace);
      return;
    }
    const th = THEMES[this.themeIndex];
    theme.top.set(th.top);
    theme.bottom.set(th.bottom);
  }
}
