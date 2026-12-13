// Montaje del llavero: dónde está el agujero de la correa en el modelo, la anilla que pasa por él
// y qué charms cuelgan de ella.
import { mm } from "./geometry.js";

/**
 * Agujero de la correa (esquina inferior izquierda, en la pestaña central de la carcasa), en el
 * espacio del modelo (x derecha, y arriba, z hacia el frente). Medido con rayos en Blender sobre
 * assets/build/psp_prepared.glb: la ranura mide ~8,5 x 3,6 mm y atraviesa la pestaña de delante
 * atrás; debajo queda una barra de 2 mm de alto y 6 mm de grosor.
 */
export const LUG = {
  /** Centro de la ranura a lo largo de la barra. */
  x: -0.632,
  /** Cara superior de la barra (la anilla se apoya en sus dos esquinas). */
  barTop: -0.3506,
  /** Plano medio de la pestaña y medio grosor. */
  finZ: 0.0058,
  finHalf: 0.0297,
  /** Alto de la barra, medio largo de la ranura (a lo largo de X) y alto de la ranura. */
  barHeight: mm(2),
  slotHalf: mm(4.25),
  slotHeight: mm(3.6),
};

/** Centro de la barra del agujero (espacio del modelo). */
export const barCenter = () => [LUG.x, LUG.barTop - LUG.barHeight / 2, LUG.finZ];

/** Anilla partida de 9,75 mm: alambre plano de 0,75 x 0,48 mm, dos vueltas. */
export const SPLIT_RING = { R: mm(4.5), radial: mm(0.75), axial: mm(0.48) };

/** Radio interior de la anilla principal. */
export const ringInnerRadius = () => SPLIT_RING.R - SPLIT_RING.radial / 2;

/**
 * Centro inicial de la anilla en el espacio del modelo: colgando apoyada en las dos esquinas
 * superiores de la barra (su círculo interior pasa por ellas), con una holgura mínima. Luego se
 * mueve libre alrededor de la barra.
 */
export function ringCenter() {
  const ri = ringInnerRadius();
  return [LUG.x, LUG.barTop - Math.sqrt(ri * ri - LUG.finHalf * LUG.finHalf) - mm(0.04), LUG.finZ];
}

/**
 * Llavero vertical: de la anilla cuelga una anilla de salto y de ella una cadena de `CHAIN_LINKS`
 * eslabones. Los aros de la cadena (0 = esa anilla de salto, 1.. = eslabones) alternan de cara a la
 * cámara y de canto; los charms cuelgan, cada uno con su anilla de salto, de los eslabones de canto
 * (índices impares), a la izquierda (`side` -1) o a la derecha (1), escalonados como en un llavero
 * de bolso: la caja de CD y el dado arriba, la bola 8 sola en el eslabón 3, el carrete y la estrella
 * en el 5, el destello y el corazón en el 7 y, sola al final, la Tierra. La estrella iba junto a la
 * bola 8 y el tramo de arriba quedaba muy apretado: un eslabón más abajo los solapes en sacudidas
 * bajan a la mitad (fotogramas >1 mm 0,45 % → 0,19 %) y el llavero flota más quieto. Cada pareja
 * junta dos charms anchos o dos estrechos:
 * dos anchos no caben uno delante del otro y se reparten a los lados; uno estrecho
 * junto a uno ancho se iba detrás de la cadena y quedaba tapado. El destello, plano, se enganchaba
 * en los eslabones si colgaba junto a la cadena; por eso va al final.
 *
 * El conjunto cuelga ~4 cm bajo el centro de la anilla (hasta y ≈ -0,80 en reposo, la Tierra): el suelo del
 * estudio está más abajo (ContactShadow.jsx) y el zoom hacia fuera lo encuadra entero (rig.js).
 */
export const CHAIN_LINKS = 9;

/** Interruptor para pruebas: con `false` la estrella puffy no se crea (ni se pinta ni se simula). */
export const SHOW_PUFFY_STAR = true;

export const DANGLES = [
  { charm: "cdCase", loop: 1, side: -1 },
  { charm: "d6", loop: 1, side: 1 },
  { charm: "puffyStar", loop: 5, side: 1 },
  { charm: "eightBall", loop: 3, side: 1 },
  { charm: "filmCanister", loop: 5, side: -1 },
  { charm: "sparkle", loop: 7, side: -1 },
  { charm: "heart", loop: 7, side: 1 },
  { charm: "earth", loop: 9, side: -1 },
].filter((d) => SHOW_PUFFY_STAR || d.charm !== "puffyStar");
