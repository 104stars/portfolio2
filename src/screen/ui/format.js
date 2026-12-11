// Textos con formato que muestra la pantalla: tiempos, velocidad y reloj.

const pad2 = (n) => String(n).padStart(2, "0");

/** Segundos -> "mm:ss". */
export const fmtTime = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
};

/** Velocidad de reproducción: 1 -> "1.0×", 1.25 -> "1.25×". */
export const fmtRate = (r) => `${Number.isInteger(r) ? r.toFixed(1) : r}×`;

/** Fecha y hora de la barra de estado ("10/12  14:05"). */
export function clockText() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()}/${d.getMonth() + 1}  ${hh}:${mm}`;
}

/** Formato del audio bajo la portada ("MP3 44.1kHz / VBR" en los recortes de music-clips). */
export function audioFormat(track) {
  const ext = (track.audio.match(/\.([a-z0-9]{2,4})(?:[?#].*)?$/i)?.[1] ?? "audio").toUpperCase();
  // tools/music-clips.mjs codifica a 44,1 kHz estéreo con LAME VBR (-q:a 2).
  return track.audio.includes("/music/clips/") ? `${ext} 44.1kHz / VBR` : ext;
}
