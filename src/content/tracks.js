// Canciones de la sección Música, ya normalizadas.
//
// Se configuran en src/content/music.json (con autocompletado por music.schema.json) y sus
// archivos van en public/music/. El JSON llega ya con los recortes de tools/music-clips.mjs.
import { parseStart } from "./parse-start.js";
import data from "./music.json";

/** Canciones del JSON con valores por defecto (descarta entradas sin título o audio). */
function loadTracks() {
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

export const tracks = loadTracks();
