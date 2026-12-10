// Ajustes persistentes (localStorage) y temas de color de la pantalla.

export const THEMES = [
  { name: "Azul", top: "#3aa8ea", bottom: "#061a6e" },
  { name: "Índigo", top: "#8f84f2", bottom: "#1f1260" },
  { name: "Esmeralda", top: "#4fd8a6", bottom: "#05473a" },
  { name: "Ámbar", top: "#f5b852", bottom: "#6e2e06" },
  { name: "Carmesí", top: "#f2687e", bottom: "#5e0a20" },
  { name: "Orquídea", top: "#ee9bdc", bottom: "#5a1858" },
  { name: "Grafito", top: "#a2adbf", bottom: "#161b24" },
];

export const BRIGHTNESS = [0.5, 0.68, 0.84, 1.0];

const KEY = "psp-portfolio:settings";
const DEFAULTS = { theme: 0, volume: 6, muted: false, brightness: 4, fx: true, colorway: 0 };

export class Settings {
  constructor() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    } catch {
      saved = {};
    }
    Object.assign(this, DEFAULTS, saved);
    this.theme %= THEMES.length;
    this.colorway = this.colorway === 1 ? 1 : 0; // 0 = negro, 1 = blanco (src/scene/colorway.js)
  }

  save() {
    const { theme, volume, muted, brightness, fx, colorway } = this;
    try {
      localStorage.setItem(KEY, JSON.stringify({ theme, volume, muted, brightness, fx, colorway }));
    } catch {
      /* modo privado: no pasa nada */
    }
  }
}
