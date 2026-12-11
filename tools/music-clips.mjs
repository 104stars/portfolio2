// Plugin de Vite: de cada canción completa saca solo el fragmento que suena en la web.
//
// Las canciones completas van en assets/music/ (esa carpeta no se publica). Por cada pista de
// src/content/music.json con su canción se genera public/music/clips/<pista>_<start>_<duración>.mp3
// y la web usa ese archivo. Sin canción completa se usa "audio" tal cual (el preview).
// Corre solo: al arrancar `npm run dev` / `npm run build`, al guardar el JSON y al añadir canciones.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { parseStart } from "../src/content/parse-start.js";

const run = promisify(execFile);
const AUDIO_FILE = /\.(mp3|m4a|aac|flac|wav|ogg|opus|webm|mp4)$/i;
const TARGET_LUFS = -12; // mismo volumen que los previews
const MAX_BOOST = 3; // dB: una canción tranquila sube poco para no aplastar su dinámica

const plain = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const key = (s) => plain(s).replace(/[^a-z0-9]+/g, "");
const slug = (s) => plain(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Canción completa de una pista: la de "source" o, si no, la que coincida por nombre. */
function findSource(track, files) {
  if (track.source) return files.find((f) => f === track.source) ?? null;
  const stem = (f) => key(path.parse(f).name);
  const preview = key(path.parse(String(track.audio ?? "")).name);
  const title = key(track.title);
  const artist = key(String(track.artist ?? "").split(/[&,]| feat\.? /i)[0]);
  const byBoth = files
    .filter((f) => title && artist && stem(f).includes(title) && stem(f).includes(artist))
    .sort((a, b) => stem(a).length - stem(b).length); // "canción" antes que "canción (slowed)"
  return (
    files.find((f) => preview && stem(f) === preview) ??
    byBoth[0] ??
    files.find((f) => stem(f) === title) ??
    null
  );
}

async function seconds(file) {
  const args = ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file];
  return Number((await run("ffprobe", args)).stdout);
}

async function cut(src, out, start, duration) {
  const range = ["-ss", String(start), "-t", String(duration), "-i", src, "-map", "0:a:0"];
  const quiet = ["-hide_banner", "-nostats"];
  const measure = [...quiet, ...range, "-af", "loudnorm=print_format=json", "-f", "null", "-"];
  const { stderr } = await run("ffmpeg", measure, { maxBuffer: 1e7 });
  const lufs = Number(/"input_i"\s*:\s*"(-?[\d.]+)"/.exec(stderr)?.[1]);
  const gain = Number.isFinite(lufs) ? Math.min(MAX_BOOST, TARGET_LUFS - lufs) : 0;
  // Temporal propio de cada proceso: con dos servidores abiertos (o dev + build) todos recortan
  // al guardar el JSON y no deben escribir en el mismo archivo.
  const part = `${out}.${process.pid}.part`;
  try {
    await run("ffmpeg", [
      ...quiet, "-loglevel", "error", "-y", ...range, "-map_metadata", "-1",
      "-af", `volume=${gain.toFixed(2)}dB,alimiter=limit=0.84:level=false`,
      "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-q:a", "2", "-f", "mp3", part,
    ]);
    fs.renameSync(part, out);
  } catch (err) {
    if (!fs.existsSync(out)) throw err; // si otro proceso ya dejó este recorte, vale el suyo
  } finally {
    fs.rmSync(part, { force: true });
  }
}

export default function musicClips() {
  let root, jsonFile, sourceDir, clipDir, log;
  let queue = Promise.resolve();

  async function prepareTrack(track, files, clips) {
    const start = parseStart(track.start);
    const duration = Number(track.duration) > 0 ? Number(track.duration) : 30;
    if (start === null) return track; // el reproductor ya avisa de un start ilegible

    const source = findSource(track, files);
    const id = slug(`${track.artist ?? ""} ${track.title}`);
    const prefix = `${id}_${start}s_${duration}s_`;
    const use = (name) => ({ ...track, audio: `/music/clips/${name}`, start: 0 });
    // En pantalla (solo en desarrollo) va el mensaje corto; en la terminal, el detalle.
    const fail = (message, detail = "") => {
      log.warn(`[música] "${track.title}": ${message}${detail ? `. ${detail}` : ""}`);
      return { ...track, start: 0, clipError: message };
    };

    if (!source) {
      // Sin la canción (p. ej. otro equipo) vale el recorte ya hecho, si es el mismo.
      const done = clips.find((f) => f.startsWith(prefix) && f.endsWith(".mp3"));
      if (done) return use(done);
      if (track.source) return fail(`No está assets/music/${track.source}`);
      if (!start) return track;
      // El start cuenta desde el inicio de la canción, no del preview (que es otro trozo de 30 s):
      // aplicarlo al preview recortaría lo que se oye. Suena el preview entero hasta que esté.
      return fail(
        "Falta la canción completa",
        `start ${clock(start)} necesita la canción entera en assets/music/ ` +
          `(p. ej. "${track.artist} - ${track.title}.mp3"); mientras, suena el preview completo`,
      );
    }

    const file = path.join(sourceDir, source);
    const stat = fs.statSync(file);
    const hash = createHash("sha1").update(`${source}|${stat.size}|${stat.mtimeMs}`).digest("hex").slice(0, 8);
    const name = `${prefix}${hash}.mp3`;
    if (!clips.includes(name)) {
      try {
        const length = await seconds(file);
        if (start > length - 1) return fail(`start ${clock(start)}: la canción dura ${clock(length)}`);
        await cut(file, path.join(clipDir, name), start, duration);
        log.info(`[música] ${track.title}: recorte desde ${clock(start)} (${duration} s)`);
      } catch (err) {
        log.warn(String(err.stderr || err.message));
        return fail(err.code === "ENOENT" ? "Falta ffmpeg" : "No se pudo recortar");
      }
    }
    // Quita los recortes anteriores de esta pista (se pueden rehacer desde la canción).
    const old = new RegExp(`^${id}_[\\d.]+s_[\\d.]+s_[0-9a-f]{8}\\.mp3$`);
    for (const f of clips) if (f !== name && old.test(f)) fs.rmSync(path.join(clipDir, f), { force: true });
    return use(name);
  }

  async function prepare(raw) {
    const data = JSON.parse(raw);
    if (!Array.isArray(data.tracks)) return data;
    fs.mkdirSync(clipDir, { recursive: true });
    const files = fs.existsSync(sourceDir) ? fs.readdirSync(sourceDir).filter((f) => AUDIO_FILE.test(f)) : [];
    const tracks = [];
    for (const track of data.tracks) {
      tracks.push(track?.title ? await prepareTrack(track, files, fs.readdirSync(clipDir)) : track);
    }
    return { ...data, tracks };
  }

  // En serie: dos guardados seguidos no deben recortar a la vez.
  const enqueue = (raw) => (queue = queue.catch(() => {}).then(() => prepare(raw)));

  return {
    name: "music-clips",
    enforce: "pre", // antes de que Vite convierta el JSON en módulo

    // Aquí, y no más tarde, para que los recortes existan cuando Vite lista y copia public/.
    async configResolved(config) {
      root = config.root;
      log = config.logger;
      jsonFile = path.resolve(root, "src/content/music.json");
      sourceDir = path.resolve(root, "assets/music");
      clipDir = path.resolve(root, "public/music/clips");
      await enqueue(fs.readFileSync(jsonFile, "utf8")).catch((err) => log.warn(`[música] ${err.message}`));
    },

    async transform(code, id) {
      if (path.resolve(id.split("?")[0]) !== jsonFile) return null;
      return { code: JSON.stringify(await enqueue(code)), map: null };
    },

    // Al añadir, cambiar o quitar una canción completa se recorta y se recarga la página.
    configureServer(server) {
      let timer;
      server.watcher.add(sourceDir);
      server.watcher.on("all", (_event, file) => {
        if (!path.resolve(file).startsWith(sourceDir + path.sep) || !AUDIO_FILE.test(file)) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          const graph = server.environments.client.moduleGraph;
          for (const mod of graph.getModulesByFile(jsonFile.replaceAll("\\", "/")) ?? []) {
            graph.invalidateModule(mod);
          }
          server.ws.send({ type: "full-reload" });
        }, 800);
      });
    },
  };
}
