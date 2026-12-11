// Avanza el reproductor de la sección Música en cada fotograma (fin de fragmento, siguiente
// canción, analizador del visualizador). Va justo antes que la pantalla, que usa sus graves.
import { FRAME, useTick } from "../scene/frame.js";
import { useSound } from "./SoundProvider.jsx";

export function MusicPlayback() {
  const { music } = useSound();
  useTick((dt) => music.update(dt), FRAME.music);
  return null;
}
