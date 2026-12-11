import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import musicClips from "./tools/music-clips.mjs";

export default defineConfig({
  plugins: [react(), musicClips()],
  resolve: {
    // React Three Fiber (y el GLTFLoader) importan "three": se les da la build de WebGPU, que
    // trae el mismo núcleo, para no empaquetar además el WebGLRenderer clásico y sus shaders.
    alias: [{ find: /^three$/, replacement: "three/webgpu" }],
  },
  build: {
    target: "es2022",
    // Tamaños esperados: three/webgpu + React + React Three Fiber rondan 1,7 MB minificados
    // (~490 kB gzip), y Rapier (física de los charms, chunk aparte que se carga en paralelo con el
    // modelo) 4,3 MB (~1,7 MB gzip) porque la versión compat lleva su WASM en base64.
    chunkSizeWarningLimit: 4400,
    rolldownOptions: {
      onwarn(warning, warn) {
        // R3F solo crea un WebGLRenderer si no recibe renderer; aquí siempre recibe el de WebGPU.
        if (warning.code === "IMPORT_IS_UNDEFINED" && warning.message.includes("WebGLRenderer")) return;
        warn(warning);
      },
    },
  },
});
