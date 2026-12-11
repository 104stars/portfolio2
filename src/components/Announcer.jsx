// Región viva para lectores de pantalla: lee lo que anuncia la interfaz del PSP (secciones,
// canciones, ajustes). La `key` crea un nodo de texto nuevo en cada anuncio, así que dos anuncios
// iguales seguidos también se leen.
import { useAppState } from "../state/app.js";

export function Announcer() {
  const { text, id } = useAppState((s) => s.announcement);
  return (
    <div id="announcer" className="sr-only" aria-live="polite">
      <span key={id}>{text}</span>
    </div>
  );
}
