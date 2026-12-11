// Clases del <body> que dependen del estado de la aplicación (las usa la hoja de estilos):
//   is-ready     la interfaz del PSP terminó de arrancar: aparecen la marca, controles y créditos
//   is-clean     SELECT ocultó la interfaz del DOM
//   is-hover     cursor de mano sobre algo que se puede pulsar en el PSP
//   is-dragging  arrastrando la consola
// Se aplican con una suscripción al store, sin renders de React (cambian al mover el ratón).
import { useEffect } from "react";
import { useAppState } from "../state/app.js";

const CLASSES = {
  "is-ready": (s) => s.ready,
  "is-clean": (s) => s.clean,
  "is-hover": (s) => s.hover,
  "is-dragging": (s) => s.dragging,
};

export function useBodyClasses() {
  useEffect(() => {
    const apply = (state) => {
      for (const [name, on] of Object.entries(CLASSES)) document.body.classList.toggle(name, on(state));
    };
    apply(useAppState.getState());
    return useAppState.subscribe(apply);
  }, []);
}
