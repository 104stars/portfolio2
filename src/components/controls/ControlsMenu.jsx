// Menú de controles: un botón discreto abajo a la izquierda que muestra u oculta la chuleta de
// teclado, ratón, táctil y mando (contenido en src/content/controls.js). Se abre también con «?».
//
// En teclados españoles «?» es Mayús + la tecla de «'» (code "Minus", volumen −): el
// desplegable hace preventDefault y así no baja además el volumen.
//
// data-for="desk" solo se ve con ratón y teclado; data-for="touch", en pantallas táctiles.
import { CONTROL_COLUMNS } from "../../content/controls.js";
import { useDisclosure } from "../../hooks/useDisclosure.js";
import { ControlRow } from "./ControlRow.jsx";
import { Chevron, FaceButtonsGlyph } from "./glyphs.jsx";

const HOTKEY = "?";

function ControlGroup({ group }) {
  const labelId = `controls-${group.id}`;
  return (
    <div
      className="controls__group"
      role="group"
      aria-labelledby={labelId}
      data-for={group.deskOnly ? "desk" : undefined}
    >
      <p className="controls__label" id={labelId}>
        {group.label}
      </p>
      <dl>
        {group.rows.map((row, i) => (
          <ControlRow row={row} key={i} />
        ))}
      </dl>
    </div>
  );
}

export function ControlsMenu() {
  const { open, rootProps, toggleProps } = useDisclosure({ hotkey: HOTKEY });

  return (
    <div className={open ? "controls is-open" : "controls"} id="controls" {...rootProps}>
      <button
        className="controls__toggle"
        id="controls-toggle"
        aria-controls="controls-panel"
        aria-keyshortcuts={HOTKEY}
        {...toggleProps}
      >
        <FaceButtonsGlyph />
        <span>Controles</span>
        <Chevron />
      </button>

      <div className="controls__panel" id="controls-panel" role="region" aria-labelledby="controls-title" data-own-keys="">
        <div className="controls__head">
          <p className="controls__title" id="controls-title">
            Controles
          </p>
          <p className="controls__hint" data-for="desk">
            <kbd>{HOTKEY}</kbd> mostrar u ocultar
          </p>
        </div>

        <div className="controls__cols">
          {CONTROL_COLUMNS.map((column, i) => (
            <div className="controls__col" key={i}>
              {column.map((group) => (
                <ControlGroup group={group} key={group.id} />
              ))}
            </div>
          ))}
        </div>

        <p className="controls__foot" data-for="desk">
          También <kbd>Espacio</kbd> o <kbd>X</kbd> para abrir, <kbd>Retroceso</kbd> o <kbd>C</kbd> para volver y{" "}
          <kbd>P</kbd> como START.
        </p>
      </div>
    </div>
  );
}
