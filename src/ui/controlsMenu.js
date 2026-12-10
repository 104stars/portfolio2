// Menú desplegable de controles: un botón discreto abajo a la izquierda que muestra u oculta la
// chuleta de teclado, ratón, táctil y mando. El comportamiento es el desplegable genérico
// (ver disclosure.js), más la tecla «?».
//
// En teclados españoles «?» es Mayús + la tecla de «'» (code "Minus", volumen −): el
// desplegable hace preventDefault y así no baja además el volumen.

import { initDisclosure } from "./disclosure.js";

export function initControlsMenu() {
  initDisclosure("controls", { hotkey: "?" });
}

// «Créditos», abajo a la derecha: una palabra subrayada que despliega la atribución del modelo.
export function initCreditsMenu() {
  initDisclosure("credits");
}
