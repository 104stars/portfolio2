// Qué hace cada botón del PSP y cada evento de la interfaz de la pantalla. Los ajustes se cambian
// en el store (que los guarda y ajusta el sonido) y la pantalla muestra un aviso con el resultado.
import { BRIGHTNESS, THEMES } from "../../config/screen.js";
import { useAppState } from "../../state/app.js";
import { useSettings } from "../../state/settings.js";

/**
 * @param {object} o
 * @param {import("../../screen/screen.js").Screen} o.screen
 * @param {import("./rig.js").ModelRig} o.rig
 * @param {import("./colorway.js").Colorway} o.colorway
 * @param {import("../../audio/sfx.js").Sfx} o.sfx
 * @returns {{ onAction: (action: string) => void, onUiEvent: (type: string, payload?: any) => void }}
 */
export function createConsoleActions({ screen, rig, colorway, sfx }) {
  const { xmb } = screen;
  const settings = () => useSettings.getState();
  const app = () => useAppState.getState();

  // ---------------------------------------------------------------- ajustes
  const cycleTheme = () => {
    settings().cycleTheme();
    xmb.showOverlay("palette", `Color: ${THEMES[settings().theme].name}`);
  };

  const toggleColorway = () => {
    const fresh = !colorway.animating;
    colorway.toggle();
    settings().setColorway(colorway.index);
    if (fresh) screen.flashAtLeast(0.32); // la pantalla "suelta" la pintura
    xmb.showOverlay("shell", `Consola: ${colorway.name}`);
  };

  const changeVolume = (delta) => {
    settings().changeVolume(delta);
    xmb.showOverlay("speaker", "Volumen", settings().volume / 10, 10);
    sfx.play("move");
  };

  const toggleMute = () => {
    settings().toggleMute();
    xmb.showOverlay("speaker", settings().muted ? "Sonido desactivado" : "Sonido activado");
  };

  const cycleBrightness = () => {
    settings().cycleBrightness();
    xmb.showOverlay("sun", "Brillo", settings().brightness / BRIGHTNESS.length, BRIGHTNESS.length);
  };

  const toggleFx = () => {
    settings().toggleFx();
    xmb.showOverlay("sparkle", settings().fx ? "Efectos de luz activados" : "Efectos de luz desactivados");
  };

  /** Ajustes que se cambian desde la sección Ajustes de la interfaz. */
  const SETTINGS = {
    theme: cycleTheme,
    colorway: toggleColorway,
    sound: toggleMute,
    brightness: cycleBrightness,
    fx: toggleFx,
  };

  /** Acción lógica de cada botón (ver BUTTON_SPEC en buttons.js). */
  const BUTTONS = {
    up: () => xmb.nav("up"),
    down: () => xmb.nav("down"),
    left: () => xmb.nav("left"),
    right: () => xmb.nav("right"),
    confirm: () => xmb.confirm(),
    start: () => xmb.confirm(),
    back: () => xmb.back(),
    home: () => xmb.home(),
    zoom: () => rig.toggleZoom(),
    theme: cycleTheme,
    select: () => app().toggleClean(),
    volUp: () => changeVolume(1),
    volDown: () => changeVolume(-1),
    sound: toggleMute,
    display: cycleBrightness,
  };

  /** Botones que siguen siendo del sistema con un juego abierto (el resto, ver src/game/doom.js). */
  const PLAYING_ACTIONS = new Set(["volUp", "volDown", "sound", "display"]);

  return {
    onAction(action) {
      sfx.unlock();
      // Jugando, los botones de juego son de DOOM (Psp.jsx los reenvía); HOME sale y los de sistema
      // (volumen, sonido, brillo) siguen funcionando, con su aviso sobre el juego.
      if (app().game) {
        if (action === "home") app().closeGame();
        else if (PLAYING_ACTIONS.has(action)) BUTTONS[action]();
        return;
      }
      BUTTONS[action]?.();
    },

    onUiEvent(type, payload) {
      switch (type) {
        case "sfx":
          sfx.play(payload);
          break;
        case "setting":
          SETTINGS[payload]?.();
          break;
        case "open":
          window.open(payload, "_blank", "noopener");
          break;
        case "game":
          app().openGame(payload);
          break;
        case "announce":
          app().announce(payload);
          break;
        case "ready":
          app().setReady();
          break;
      }
    },
  };
}
