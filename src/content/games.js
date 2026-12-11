// Juegos de la sección «Juegos» del menú. Se lanzan al pulsar ✕ y se juegan en la propia pantalla
// del PSP: el juego se dibuja en una textura que pasa por el shader de la pantalla
// (src/screen/screen.js). Hoy solo existe DOOM (src/game/doom.js); `id` es lo que se guarda en el
// store de la aplicación.
//
//   cover  portada de 144x80 (proporción de los iconos de juego del PSP), en public/games/
//   info   segunda línea de la fila, como la fecha y el tamaño de los juegos del PSP

export const games = [
  {
    id: "doom",
    title: "DOOM",
    info: "12/10/1993 12:00 AM  4098 KB",
    cover: "/games/doom.jpg",
  },
];
