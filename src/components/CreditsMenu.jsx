// «Créditos», abajo a la derecha: una palabra subrayada que despliega la atribución del modelo
// (mismo desplegable que «Controles»).
import { credits } from "../content/portfolio.js";
import { useDisclosure } from "../hooks/useDisclosure.js";

function ExternalLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener">
      {children}
    </a>
  );
}

export function CreditsMenu() {
  const { open, rootProps, toggleProps } = useDisclosure();

  return (
    <footer className={open ? "credits is-open" : "credits"} id="credits" {...rootProps}>
      <button className="credits__toggle" id="credits-toggle" aria-controls="credits-panel" {...toggleProps}>
        Créditos
      </button>

      <div className="credits__panel" id="credits-panel" role="region" aria-labelledby="credits-title">
        <p className="credits__title" id="credits-title">
          Créditos
        </p>
        <dl>
          <div className="credits__row">
            <dt>Modelo 3D</dt>
            <dd>
              «<ExternalLink href={credits.url}>{credits.title}</ExternalLink>» de{" "}
              <ExternalLink href={credits.authorUrl}>{credits.author}</ExternalLink>
            </dd>
          </div>
          <div className="credits__row">
            <dt>Licencia</dt>
            <dd>
              <ExternalLink href={credits.licenseUrl}>{credits.license}</ExternalLink>
            </dd>
          </div>
          <div className="credits__row">
            <dt>Juego</dt>
            <dd>
              DOOM © id Software (GPL-2.0), en WebAssembly por{" "}
              <ExternalLink href="https://github.com/diekmann/wasm-fizzbuzz">Cornelius Diekmann</ExternalLink>
            </dd>
          </div>
        </dl>
      </div>
    </footer>
  );
}
