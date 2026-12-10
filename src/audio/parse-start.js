// Lo usan el reproductor (navegador) y el recorte de canciones (Node), por eso va aparte.

/** Segundo de inicio: número de segundos (75) o texto "m:ss" ("1:15"); null si no se entiende. */
export function parseStart(value) {
  if (value == null || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(String(value).trim());
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : null;
}
