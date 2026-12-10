import { defineConfig } from "vite";
import musicClips from "./tools/music-clips.mjs";

export default defineConfig({
  plugins: [musicClips()],
  build: {
    target: "es2022",
    // three/webgpu ronda los 900 kB minificados (~260 kB gzip); es esperado.
    chunkSizeWarningLimit: 1200,
  },
});
