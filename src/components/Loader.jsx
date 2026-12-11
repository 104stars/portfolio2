// Pantalla de carga: barra de progreso y estado. Se desvanece cuando la escena está compilada y
// vuelve con el aviso si la escena falla.
// (index.html trae una copia estática para el primer pintado, antes de que cargue el JavaScript.)
import { useAppState } from "../state/app.js";

export function Loader() {
  const progress = useAppState((s) => s.progress);
  const label = useAppState((s) => s.label);
  const done = useAppState((s) => s.loaded && !s.failed);

  return (
    <div id="loader" className={done ? "loader is-done" : "loader"} role="status">
      <div className="loader__bar">
        <span id="loader-progress" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
      <p id="loader-text">{label}</p>
    </div>
  );
}
