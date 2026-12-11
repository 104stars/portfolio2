// Chuleta del menú «Controles» (abajo a la izquierda). Solo es texto: las teclas reales se
// asignan en src/config/input.js.
//
// Cada fila describe una acción:
//   psp      botón del PSP: { dpad: "Cruceta" } | { sym: "cross" | "circle" | "triangle" | "square" }
//            | { tag: "Home" } | { tag: "♪", label: "Sonido" } (con `label`, el texto es un icono)
//   keys     teclas equivalentes (solo con ratón y teclado)
//   gesture  gesto en lugar de botón: texto, o { desk, touch } según el tipo de pantalla
//   pairs    botones del mando: [tecla, símbolo del PSP]
//   action   lo que hace
// `deskOnly` en un grupo lo oculta en pantallas táctiles.

/** Símbolos de los botones de acción: carácter, nombre accesible y clase de color. */
export const SYMBOLS = {
  cross: { char: "✕", label: "Cruz" },
  circle: { char: "○", label: "Círculo" },
  triangle: { char: "△", label: "Triángulo" },
  square: { char: "□", label: "Cuadrado" },
};

export const CONTROL_COLUMNS = [
  [
    {
      id: "nav",
      label: "Navegación",
      rows: [
        { psp: { dpad: "Cruceta" }, keys: ["←", "↑", "→", "↓"], action: "Moverse" },
        { psp: { sym: "cross" }, keys: ["Enter"], action: "Abrir" },
        { psp: { sym: "circle" }, keys: ["Esc"], action: "Volver" },
        { psp: { tag: "Home" }, keys: ["H"], action: "Inicio" },
        { gesture: { desk: "Clic", touch: "Toca" }, action: "Botones y pantalla" },
      ],
    },
    {
      id: "cam",
      label: "Cámara",
      rows: [
        { psp: { sym: "triangle" }, keys: ["T"], action: "Acercar a la pantalla" },
        { gesture: { desk: "Arrastrar", touch: "Desliza" }, action: "Girar la consola" },
        { gesture: { desk: "Rueda", touch: "Pellizca" }, action: "Zoom" },
      ],
    },
  ],
  [
    {
      id: "sys",
      label: "Sistema",
      rows: [
        { psp: { sym: "square" }, keys: ["Q"], action: "Color del tema" },
        { psp: { tag: "Select" }, keys: ["S"], action: "Ocultar la interfaz" },
        { psp: { tag: "Vol" }, keys: ["+", "−"], action: "Volumen" },
        { psp: { tag: "♪", label: "Sonido" }, keys: ["M"], action: "Sonido sí / no" },
        { psp: { tag: "☼", label: "Pantalla" }, keys: ["B"], action: "Brillo" },
      ],
    },
    {
      id: "game",
      label: "Jugando a DOOM",
      rows: [
        { psp: { dpad: "Cruceta" }, keys: ["W", "A", "S", "D"], action: "Moverse y girar" },
        { psp: { sym: "cross" }, keys: ["Enter"], action: "Disparar" },
        { psp: { sym: "circle" }, keys: ["E"], action: "Usar / abrir" },
        { psp: { tag: "Home" }, keys: ["H"], action: "Salir del juego" },
      ],
    },
    {
      id: "pad",
      label: "Mando",
      deskOnly: true,
      rows: [
        { gesture: "Cruceta o stick", action: "Moverse" },
        {
          pairs: [
            ["A", "cross"],
            ["B", "circle"],
            ["Y", "triangle"],
            ["X", "square"],
          ],
          srLabel: "Botones",
        },
      ],
    },
  ],
];
