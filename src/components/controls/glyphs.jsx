// Glifos de la chuleta de controles: botones del PSP (símbolos, serigrafías, cruceta) y teclas.
import { SYMBOLS } from "../../content/controls.js";

/** Símbolo de un botón de acción (✕ ○ △ □) con su color y nombre accesible. */
export function Sym({ name }) {
  const { char, label } = SYMBOLS[name];
  return (
    <span className={`sym sym--${name}`} role="img" aria-label={label}>
      {char}
    </span>
  );
}

function Dpad({ label }) {
  return (
    <span className="psp" role="img" aria-label={label}>
      <svg viewBox="0 0 14 14" aria-hidden="true" focusable="false">
        <path d="M5.4 1.6h3.2v3.8h3.8v3.2H8.6v3.8H5.4V8.6H1.6V5.4h3.8Z" />
      </svg>
    </span>
  );
}

/** Botón del PSP: { dpad } | { sym } | { tag, label? } (ver src/content/controls.js). */
export function PspButton({ button }) {
  if (button.dpad) return <Dpad label={button.dpad} />;
  return (
    <span className="psp">
      {button.sym ? (
        <Sym name={button.sym} />
      ) : button.label ? (
        <span className="tag" role="img" aria-label={button.label}>
          {button.tag}
        </span>
      ) : (
        <span className="tag">{button.tag}</span>
      )}
    </span>
  );
}

/** Teclas equivalentes (solo con ratón y teclado). */
export function Keys({ keys }) {
  return (
    <span className="keys" data-for="desk">
      {keys.map((key) => (
        <kbd key={key}>{key}</kbd>
      ))}
    </span>
  );
}

/** Glifo del botón «Controles»: los cuatro botones de la cara del PSP. */
export function FaceButtonsGlyph() {
  return (
    <svg className="controls__glyph" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path className="g-tri" d="M8 1.7 10 5.1H6Z" />
      <rect className="g-sq" x="1.6" y="6.3" width="3.4" height="3.4" rx="0.5" />
      <circle className="g-ci" cx="12.7" cy="8" r="1.8" />
      <path className="g-x" d="m6.4 11.2 3.2 3.2m0-3.2-3.2 3.2" />
    </svg>
  );
}

export function Chevron() {
  return (
    <svg className="controls__chevron" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
      <path d="M2.6 6.1 5 3.7l2.4 2.4" />
    </svg>
  );
}
