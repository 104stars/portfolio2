// Una fila de la chuleta: botón del PSP (o gesto) + teclas → acción. Ver src/content/controls.js.
import { Keys, PspButton, Sym } from "./glyphs.jsx";

function Gesture({ gesture }) {
  if (typeof gesture === "string") return gesture;
  return (
    <>
      <span data-for="desk">{gesture.desk}</span>
      <span data-for="touch">{gesture.touch}</span>
    </>
  );
}

export function ControlRow({ row }) {
  if (row.pairs) {
    return (
      <div className="controls__row controls__row--pairs">
        <dt className="sr-only">{row.srLabel}</dt>
        <dd>
          {row.pairs.map(([key, sym]) => (
            <span className="pair" key={key}>
              <kbd>{key}</kbd>
              <Sym name={sym} />
            </span>
          ))}
        </dd>
      </div>
    );
  }

  if (row.gesture) {
    return (
      <div className="controls__row controls__row--gesture">
        <dt>
          <Gesture gesture={row.gesture} />
        </dt>
        <dd>{row.action}</dd>
      </div>
    );
  }

  return (
    <div className="controls__row">
      <dt>
        <PspButton button={row.psp} />
        {row.keys && <Keys keys={row.keys} />}
      </dt>
      <dd>{row.action}</dd>
    </div>
  );
}
