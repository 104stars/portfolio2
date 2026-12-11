// Ajustes visuales de la pantalla del PSP: temas de color y niveles de brillo.
// Edita o añade temas aquí: «Color del tema» (□ / Q) los recorre en este orden.

export const THEMES = [
  { name: "Azul", top: "#3aa8ea", bottom: "#061a6e" },
  { name: "Índigo", top: "#8f84f2", bottom: "#1f1260" },
  { name: "Esmeralda", top: "#4fd8a6", bottom: "#05473a" },
  { name: "Ámbar", top: "#f5b852", bottom: "#6e2e06" },
  { name: "Carmesí", top: "#f2687e", bottom: "#5e0a20" },
  { name: "Orquídea", top: "#ee9bdc", bottom: "#5a1858" },
  { name: "Grafito", top: "#a2adbf", bottom: "#161b24" },
];

/** Multiplicador de la retroiluminación para cada nivel de «Brillo de pantalla» (1..n). */
export const BRIGHTNESS = [0.5, 0.68, 0.84, 1.0];
