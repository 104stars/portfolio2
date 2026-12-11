// Desplegable genérico (patrón "disclosure") para los overlays del DOM: un botón que muestra u
// oculta su panel. Lo usan «Controles» y «Créditos».
//
// - Se abre y cierra con el propio botón (clic, toque, Enter o Espacio) y, opcionalmente, con
//   una tecla rápida.
// - Se cierra con Escape (que entonces no llega al PSP como ○), al tocar fuera, al llevar el
//   foco fuera con Tab y cuando SELECT oculta la interfaz.
// - Mientras está abierto, el resto de teclas sigue mandando en el PSP.
import { useCallback, useEffect, useRef, useState } from "react";
import { selectOverlaysVisible, useAppState } from "../state/app.js";

const TEXT_FIELD = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";
const isTextField = (el) => el instanceof Element && !!el.closest(TEXT_FIELD);

/**
 * @param {{ hotkey?: string }} [o]  tecla (`KeyboardEvent.key`) que abre y cierra el panel
 * @returns {{ open: boolean, rootProps: object, toggleProps: object }}
 */
export function useDisclosure({ hotkey } = {}) {
  const [open, setOpenState] = useState(false);
  const openRef = useRef(false);
  const rootRef = useRef(null);
  const toggleRef = useRef(null);

  const setOpen = useCallback((value, { restoreFocus = false } = {}) => {
    if (value === openRef.current) return;
    openRef.current = value;
    setOpenState(value);
    if (!value && restoreFocus) toggleRef.current?.focus();
  }, []);

  useEffect(() => {
    // Tocar o hacer clic fuera cierra el panel (y el gesto sigue su curso en la escena).
    const onPointerDown = (e) => {
      if (openRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };

    // En `document` y en captura: corre antes que el manejador del PSP (window, burbuja), que
    // ignora los eventos con defaultPrevented. Así Escape cierra el panel sin pulsar ○.
    // Escape no mira defaultPrevented: si hay dos paneles abiertos, se cierran los dos.
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape" && openRef.current) {
        e.preventDefault();
        setOpen(false, { restoreFocus: rootRef.current.contains(document.activeElement) });
      } else if (
        hotkey &&
        e.key === hotkey &&
        !e.defaultPrevented &&
        !e.repeat &&
        !isTextField(e.target) &&
        selectOverlaysVisible(useAppState.getState())
      ) {
        e.preventDefault();
        setOpen(!openRef.current);
      }
    };

    // SELECT (ocultar interfaz) también cierra el panel.
    const unsubscribe = useAppState.subscribe((state) => {
      if (openRef.current && !selectOverlaysVisible(state)) setOpen(false);
    });

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      unsubscribe();
    };
  }, [hotkey, setOpen]);

  return {
    open,
    rootProps: {
      ref: rootRef,
      // Si el foco sale del panel con Tab hacia otro elemento, se cierra.
      onBlur: (e) => {
        if (openRef.current && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      },
    },
    toggleProps: {
      ref: toggleRef,
      type: "button",
      "aria-expanded": open,
      // Con ratón o dedo el botón no se queda con el foco: así Enter/Espacio siguen yendo al PSP.
      // Con teclado (Tab) sí lo recibe, y entonces Enter/Espacio lo activan de forma nativa.
      onMouseDown: (e) => e.preventDefault(),
      onClick: () => setOpen(!openRef.current),
    },
  };
}
