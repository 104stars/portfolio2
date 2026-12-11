// Utilidades de color para la interfaz de la pantalla (canvas 2D).

/** Color hex -> {h (grados), s, l (0..1)}. */
export function hexToHsl(hex) {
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

/** {h, s, l} -> cadena CSS `hsla(...)`. */
export const hsla = ({ h, s, l }, a = 1) =>
  `hsla(${h.toFixed(1)}, ${(s * 100).toFixed(1)}%, ${(l * 100).toFixed(1)}%, ${a})`;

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
