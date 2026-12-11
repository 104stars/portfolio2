// Medidas y tipografía de la interfaz de la pantalla, en unidades lógicas: el lienzo mide
// 480x272 (la resolución del panel) y se escala `k` veces al dibujar.
import { lerp } from "../../utils/anim.js";

export const W = 480;
export const H = 272;

// ---------------------------------------------------------------- tipografía
export const FONT = '"Manrope Variable", system-ui, sans-serif';
/** Fuente para `ctx.font`. */
export const font = (size, weight = 600) => `${weight} ${size}px ${FONT}`;

// ---------------------------------------------------------------- menú de barra cruzada
/** Centro del icono de la categoría seleccionada. */
export const CAT_X = 98;
export const CAT_Y = 74;
/** Separación entre categorías. */
export const CAT_SP = 66;
export const CAT_ICON = 34;
/** Elemento seleccionado (debajo de la barra). */
export const ITEM_Y0 = 128;
/** Elemento anterior (encima de la barra). */
export const ITEM_UP = 30;
/** Separación entre elementos. */
export const ITEM_SP = 36;
/** Categoría con la que arranca el menú (y a la que vuelve HOME): «Sobre mí». */
export const START_CATEGORY = 1;

/** Altura de un elemento según su distancia `d` al seleccionado (negativa = ya pasado). */
export const itemY = (d) =>
  d >= 0 ? ITEM_Y0 + d * ITEM_SP : d <= -1 ? ITEM_UP + (d + 1) * ITEM_SP : lerp(ITEM_UP, ITEM_Y0, d + 1);

// ---------------------------------------------------------------- modelo 3D de una habilidad
/** Recuadro donde la pantalla dibuja el modelo (screen/room.js), a la derecha de la ficha. */
export const ROOM = { x: 148, y: 28, w: 322, h: 218 };

// ---------------------------------------------------------------- arranque
/** Duración de la animación de arranque (segundos). */
export const BOOT_TIME = 2.7;

// ---------------------------------------------------------------- reproductor
// Layout de PSPMAN: portada grande a la izquierda; título, artista, álbum, velocidad y progreso a
// la derecha; controles redondos abajo. Medido sobre una referencia rectificada a 960x544.
export const PLAYER = {
  cover: { x: 11, y: 40, size: 180 },
  col: 208, // columna de texto
  right: 465, // fin de la barra de progreso
  heart: { x: 453.5, y: 57 },
  rows: { title: 56, artist: 89.5, album: 115.5, rate: 141, time: 164, format: 242 },
  barY: 180.5,
  ctrlY: 224,
  ctrl: { repeat: 217, prev: 268.5, play: 336, next: 403.5, order: 455 },
};

/**
 * Velo del fondo del reproductor (opacidad arriba a la izquierda → centro → abajo): deja ver el
 * color del tema (con el reproductor abierto, el degradado de la portada) sin restar legibilidad.
 */
export const PLAYER_VEIL = [0.66, 0.76, 0.86];
