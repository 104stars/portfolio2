// Copia semántica del contenido del portafolio para lectores de pantalla y buscadores (la
// interfaz del PSP se dibuja en un canvas).
import { profile, projects, skills } from "../content/portfolio.js";
import { tracks } from "../content/tracks.js";

export function AccessibleContent() {
  return (
    <main id="sr-content" className="sr-only">
      <h1>{profile.name}</h1>
      <section>
        <h2>Sobre mí</h2>
        <p>{profile.bio}</p>
      </section>
      <section>
        <h2>Proyectos</h2>
        <ul>
          {projects.map((p) => (
            <li key={p.title}>
              <h3>{p.title}</h3>
              <p>{p.description}</p>
              <p>{p.stack.join(", ")}</p>
              {p.url && <a href={p.url}>Repositorio</a>}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Habilidades</h2>
        <ul>
          {skills.map((s) => (
            <li key={s.name}>{s.name}</li>
          ))}
        </ul>
      </section>
      {tracks.length > 0 && (
        <section>
          <h2>Música</h2>
          <ul>
            {tracks.map((t, i) => (
              <li key={i}>{`${t.title}, de ${t.artist}${t.note ? `. ${t.note}` : ""}`}</li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
