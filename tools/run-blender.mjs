// Ejecuta los scripts de tools/blender con Blender en segundo plano.
//   node tools/run-blender.mjs prepare|inspect [src.glb] [out.glb]   -> prepare_psp.py
//   node tools/run-blender.mjs white [src.glb] [out.glb]             -> make_white.py (variante blanca)
// Usa la variable BLENDER_PATH si existe; si no, busca instalaciones comunes en Windows.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const mode = process.argv[2] ?? "prepare";
const white = mode === "white";
const src = path.resolve(process.argv[3] ?? (white ? "assets/build/psp_prepared.glb" : "assets/source/psp.glb"));
const out = path.resolve(process.argv[4] ?? (white ? "assets/build/psp_white_prepared.glb" : "assets/build/psp_prepared.glb"));

function findBlender() {
  if (process.env.BLENDER_PATH && existsSync(process.env.BLENDER_PATH)) return process.env.BLENDER_PATH;
  const root = "C:/Program Files/Blender Foundation";
  if (existsSync(root)) {
    const versions = readdirSync(root).filter((d) => d.startsWith("Blender")).sort().reverse();
    for (const v of versions) {
      const exe = path.join(root, v, "blender.exe");
      if (existsSync(exe)) return exe;
    }
  }
  return "blender"; // en el PATH
}

if (!existsSync(src)) {
  console.error(`No se encontro el modelo fuente: ${src}`);
  process.exit(1);
}

const blender = findBlender();
const script = path.resolve(white ? "tools/blender/make_white.py" : "tools/blender/prepare_psp.py");
console.log(`Blender: ${blender}`);
const res = spawnSync(
  blender,
  ["-b", "--factory-startup", "-noaudio", "--python-exit-code", "1", "-P", script, "--", ...(white ? [] : [mode]), src, out],
  { stdio: "inherit" },
);
process.exit(res.status ?? 1);
