// Sonido de la aplicación: efectos sintetizados (Sfx) y reproductor de la sección Música, creados
// una sola vez y compartidos por contexto (también dentro del <Canvas>: R3F hace de puente).
//
// El volumen y el silencio siguen al store de ajustes. La suscripción de zustand es síncrona, así
// que un sonido que se pide justo después de cambiar el volumen ya suena con el valor nuevo.
import { createContext, use, useEffect, useState } from "react";
import { tracks } from "../content/tracks.js";
import { useSettings } from "../state/settings.js";
import { MusicPlayer } from "./music.js";
import { Sfx } from "./sfx.js";

const SoundContext = createContext(null);

/** @returns {{ sfx: Sfx, music: MusicPlayer }} */
export const useSound = () => use(SoundContext);

export function SoundProvider({ children }) {
  const [sound] = useState(() => {
    const { volume, muted } = useSettings.getState();
    const sfx = new Sfx({ volume: volume / 10, muted });
    return { sfx, music: new MusicPlayer(sfx, tracks) };
  });

  useEffect(
    () =>
      useSettings.subscribe((s, prev) => {
        if (s.muted !== prev.muted) sound.sfx.setMuted(s.muted);
        if (s.volume !== prev.volume) sound.sfx.setVolume(s.volume / 10);
      }),
    [sound],
  );

  return <SoundContext value={sound}>{children}</SoundContext>;
}
