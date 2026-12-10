// Desplegable genérico (patrón "disclosure") para los overlays del DOM: un botón con
// aria-controls que muestra u oculta su panel. El marcado vive en index.html (rastreable sin JS);
// aquí solo se añade el comportamiento. Lo usan «Controles» y «Créditos».
//
// - Se abre y cierra con el propio botón (clic, toque, Enter o Espacio) y, opcionalmente, con
//   una tecla rápida.
// - Se cierra con Escape (que entonces no llega al PSP como ○), al tocar fuera, al llevar el
//   foco fuera con Tab y cuando SELECT oculta la interfaz (body.is-clean).
// - Mientras está abierto, el resto de teclas sigue mandando en el PSP.

/**
 * @param {string} rootId  contenedor; recibe la clase `is-open`
 * @param {{ hotkey?: string }} [o]  tecla (`KeyboardEvent.key`) que abre y cierra el panel
 */
export function initDisclosure(rootId, { hotkey } = {}) {
  const root = document.getElementById(rootId);
  const toggle = root?.querySelector("[aria-controls]");
  const panel = toggle && document.getElementById(toggle.getAttribute("aria-controls"));
  if (!root || !toggle || !panel || root.dataset.enhanced) return;
  root.dataset.enhanced = "true";

  // A partir de aquí lo oculta el CSS (visibility + opacity), lo que permite animarlo.
  panel.hidden = false;

  let open = false;
  const body = document.body;
  const visible = () => body.classList.contains("is-ready") && !body.classList.contains("is-clean");

  function setOpen(value, { restoreFocus = false } = {}) {
    if (value === open) return;
    open = value;
    root.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    if (!open && restoreFocus) toggle.focus();
  }

  // Con ratón o dedo el botón no se queda con el foco: así Enter/Espacio siguen yendo al PSP.
  // Con teclado (Tab) sí lo recibe, y entonces Enter/Espacio lo activan de forma nativa.
  toggle.addEventListener("mousedown", (e) => e.preventDefault());
  toggle.addEventListener("click", () => setOpen(!open));

  // Tocar o hacer clic fuera cierra el panel (y el gesto sigue su curso en la escena).
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (open && !root.contains(e.target)) setOpen(false);
    },
    true,
  );

  // Si el foco sale del panel con Tab hacia otro elemento, se cierra.
  root.addEventListener("focusout", (e) => {
    if (open && e.relatedTarget && !root.contains(e.relatedTarget)) setOpen(false);
  });

  // En `document` y en captura: corre antes que el manejador del PSP (window, burbuja), que
  // ignora los eventos con defaultPrevented. Así Escape cierra el panel sin pulsar ○.
  // Escape no mira defaultPrevented: si hay dos paneles abiertos, se cierran los dos.
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false, { restoreFocus: root.contains(document.activeElement) });
      } else if (hotkey && e.key === hotkey && !e.defaultPrevented && !e.repeat && !isTextField(e.target) && visible()) {
        e.preventDefault();
        setOpen(!open);
      }
    },
    true,
  );

  // SELECT (ocultar interfaz) también cierra el panel.
  new MutationObserver(() => {
    if (open && !visible()) setOpen(false);
  }).observe(body, { attributes: true, attributeFilter: ["class"] });
}

function isTextField(el) {
  return el instanceof Element && !!el.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])");
}
