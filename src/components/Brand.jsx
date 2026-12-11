// Nombre y rol, arriba a la izquierda.
import { profile } from "../content/portfolio.js";

export function Brand() {
  return (
    <header className="brand">
      <p className="brand__name">{profile.name}</p>
      <p className="brand__role">{profile.tagline}</p>
    </header>
  );
}
