// Piezas del llavero: medidas reales (mm), punto de enganche, colisionadores y masa de cada una,
// más su modelo visual. Física y visual salen de las mismas medidas, para que lo que choca sea lo
// que se ve.
//
// Marco local de cada pieza: cuelga a lo largo de -Y; `top` es la Y del punto donde se apoya en
// la pieza de arriba (interior superior de su aro) y `bottom`, si lo tiene, la del punto donde se
// apoya la de abajo. Aros y eslabones están en su plano XY y se cuelgan girados 90° respecto al
// anterior; la argolla de los charms está en su YZ, así cada pieza queda perpendicular a la de
// arriba como en una cadena de verdad.
//
// La argolla de los charms no tiene colisionador: queda dentro de su anilla de salto, pegada al
// eslabón y a lo que cuelga a su lado, y como esos puntos de enganche son fijos, dos piezas que se
// tocaran ahí no podrían apartarse y trabarían el llavero. Lo que choca es el cuerpo del charm.
import { Group, Mesh, SphereGeometry, Vector3 } from "three";
import {
  cdCaseGeometry,
  d6Geometry,
  eightBallGeometry,
  filmCanisterGeometry,
  heartGeometry,
  loopGeometry,
  mm,
  puffyStarGeometry,
  screwEye,
  sparkleGeometry,
  splitRingGeometry,
} from "./geometry.js";
import { createGalaxyFill } from "./galaxy/index.js";

/** Densidades (g/cm³). 1 unidad³ de escena = 1000 cm³. */
const DENSITY = { steel: 7.8, zinc: 6.6, acrylic: 1.19, resin: 1.25, polystyrene: 1.05, filmCanister: 1.1 };
const grams = (volume, density) => volume * 1000 * density;

/** Volumen del alambre de un aro (línea media de largo `length`, sección circular). */
const wireVolume = (length, wire) => length * Math.PI * (wire / 2) ** 2;

const mesh = (geometry, material) => new Mesh(geometry, material);

// ---------------------------------------------------------------------------------------------
// Herrajes
// ---------------------------------------------------------------------------------------------

/**
 * Colisionador de un aro plano (plano XY): placa redondeada con el contorno exterior y el grosor
 * del alambre.
 */
function loopCollider(innerW, innerL, wire) {
  const r = wire / 2;
  return { type: "roundCuboid", half: [innerW / 2 + r, innerL / 2 + r, 1e-4], radius: r };
}

/**
 * Aro de `innerW` x `innerL` de hueco y alambre `wire`. `hang(x)`: punto del interior del arco de
 * abajo a `x` del centro (donde se apoya lo que cuelga a un lado del eslabón siguiente).
 */
function loopPart(name, { innerW, innerL = innerW, wire }) {
  const rc = (innerW + wire) / 2;
  const length = 2 * (innerL - innerW) + 2 * Math.PI * rc;
  const ri = innerW / 2;
  return {
    name,
    loop: true,
    top: innerL / 2,
    bottom: -innerL / 2,
    hang: (x) => [x, -(innerL - innerW) / 2 - Math.sqrt(Math.max(ri * ri - x * x, 0)), 0],
    mass: grams(wireVolume(length, wire), DENSITY.steel),
    colliders: [loopCollider(innerW, innerL, wire)],
    build: (m) => mesh(loopGeometry({ innerW, innerL, wire, samples: 40, sides: 14 }), m.steel),
  };
}

/** Anilla de salto (une la cadena a la anilla principal y cada charm a su eslabón). */
export const JUMP_RING = { innerW: mm(2.2), wire: mm(0.55) };
/**
 * Eslabón de la cadena (tipo cable, 2,9 x 3,7 mm por fuera). Su arco de abajo cabe el eslabón
 * siguiente y, a cada lado, la anilla de salto de un charm sin que los alambres se toquen.
 */
export const CHAIN_LINK = { innerW: mm(1.9), innerL: mm(2.7), wire: mm(0.5) };

export const createJumpRing = () => loopPart("jump", JUMP_RING);
export const createChainLink = () => loopPart("link", CHAIN_LINK);

/**
 * Anilla partida principal (la que pasa por el agujero de la correa): dos vueltas alrededor del
 * eje X, en el plano YZ. Su colisionador es un collar de cápsulas sobre la línea media.
 */
export function createSplitRing({ R, radial, axial }) {
  // Cápsulas a lo largo del alambre, con el grosor radial (el que toca la barra del agujero).
  const segs = 24;
  const radius = radial / 2;
  const colliders = [];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const p0 = new Vector3(0, Math.cos(a0) * R, Math.sin(a0) * R);
    const p1 = new Vector3(0, Math.cos(a1) * R, Math.sin(a1) * R);
    colliders.push({ type: "segment", a: p0.toArray(), b: p1.toArray(), radius });
  }
  return {
    name: "splitRing",
    mass: grams(2 * Math.PI * R * radial * axial * 2, DENSITY.steel),
    colliders,
    build: (m) => mesh(splitRingGeometry({ R, radial, axial, phase: 0.9, samples: 200, sides: 24 }), m.steelRing),
  };
}

// ---------------------------------------------------------------------------------------------
// Charms
// ---------------------------------------------------------------------------------------------

/** Puntos (x, y, z) de una geometría que cumplen `keep`, como Float32Array para un casco convexo. */
function pointsOf(geometry, keep = () => true) {
  const p = geometry.attributes.position;
  const out = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    if (keep(x, y, z)) out.push(x, y, z);
  }
  return out;
}

/** Área de la superficie de una malla indexada. */
function surfaceArea(geometry) {
  const p = geometry.attributes.position;
  const index = geometry.index;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let area = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(p, index.getX(i));
    b.fromBufferAttribute(p, index.getX(i + 1)).sub(a);
    c.fromBufferAttribute(p, index.getX(i + 2)).sub(a);
    area += b.cross(c).length() / 2;
  }
  return area;
}

/** Bola 8 de resina negra con su armella. */
function eightBall() {
  const r = mm(4.0);
  const eye = screwEye({ top: r - mm(0.1) });
  return {
    name: "eightBall",
    top: eye.anchorY,
    mass: grams((4 / 3) * Math.PI * r ** 3, DENSITY.resin),
    colliders: [{ type: "ball", radius: r }],
    height: eye.anchorY + r,
    build: (m) => {
      const g = new Group();
      g.add(mesh(eightBallGeometry(r), m.eightBall), mesh(eye.geometry, m.steel));
      return g;
    },
  };
}

/** Dado transparente de seis caras con los puntos pintados. */
function clearD6() {
  const edge = mm(7);
  const round = mm(1.05);
  const h = edge / 2;
  const eye = screwEye({ top: h - mm(0.05) });
  return {
    name: "d6",
    top: eye.anchorY,
    mass: grams(edge ** 3 * 0.97, DENSITY.acrylic),
    colliders: [{ type: "roundCuboid", half: [h - round, h - round, h - round], radius: round }],
    height: eye.anchorY + h,
    build: (m) => {
      const { body, pips } = d6Geometry(edge, round);
      const g = new Group();
      const pipMesh = mesh(pips, m.pipPaint);
      g.add(mesh(body, m.clearAcrylic), pipMesh, mesh(eye.geometry, m.steel));
      return g;
    },
  };
}

/**
 * Caja de CD en miniatura con el disco de Yeezus: caja transparente, disco sin etiqueta y la tira
 * de cinta roja en el canto derecho. Cuelga de una armella en el centro del canto de arriba, con
 * la cara (+Z) al frente como el destello y el corazón. Proporción de una caja real (142 x 125 mm);
 * de grosor, algo más que a escala (sería una lámina de 0,7 mm).
 */
function cdCase() {
  const width = mm(8.8);
  const height = mm(7.75);
  const depth = mm(1.1);
  const round = mm(0.2);
  const parts = cdCaseGeometry({ width, height, depth, round });
  const eye = screwEye({ top: height / 2 - mm(0.05) });
  return {
    name: "cdCase",
    top: eye.anchorY,
    // poliestireno (1,05 g/cm³) moldeado hueco, como las cajas reales: ~45 % de la caja maciza
    mass: grams(width * height * depth * 0.45, DENSITY.polystyrene),
    colliders: [{ type: "roundCuboid", half: [width / 2 - round, height / 2 - round, depth / 2 - round], radius: round }],
    height: eye.anchorY + height / 2,
    build: (m) => {
      const g = new Group();
      const disc = new Group();
      disc.position.copy(parts.discCenter);
      disc.add(mesh(parts.data, m.cdData), mesh(parts.stack, m.cdRing));
      // la caja se dibuja después de lo que lleva dentro (es transparente)
      const shell = mesh(parts.shell, m.casePlastic);
      shell.renderOrder = 1;
      const ribs = mesh(parts.ribs, m.casePlastic);
      ribs.renderOrder = 1;
      g.add(disc, mesh(parts.hub, m.trayHub), mesh(parts.tape, m.tape), ribs, shell, mesh(eye.geometry, m.steel));
      return g;
    },
  };
}

/**
 * Globo terráqueo de resina (7,6 mm) con su armella en el polo norte del charm. El eje de la Tierra
 * va inclinado 23,4° dentro de la bola, como en un globo de mesa; la cara de delante (+Z) muestra
 * el Atlántico con América y África. Cuelga solo al final de la cadena: junto al carrete quedaba
 * encajado entre la bola 8 y el corazón y el llavero temblaba en reposo. El tamaño sale de la
 * física (8-16 semillas), junto con el de la bola 8 (8 mm): el sistema es caótico y cada pareja de
 * tamaños se asienta distinta; 7,6 + 8,0 fue la que mejor reposaba de las que se probaron.
 */
function earth() {
  const r = mm(3.8);
  const eye = screwEye({ top: r - mm(0.1) });
  return {
    name: "earth",
    top: eye.anchorY,
    mass: grams((4 / 3) * Math.PI * r ** 3, DENSITY.resin),
    colliders: [{ type: "ball", radius: r }],
    height: eye.anchorY + r,
    build: (m) => {
      const g = new Group();
      // La textura empieza en la longitud -180° (-X): girada para que de frente quede la 25 O.
      const globe = mesh(new SphereGeometry(r, 96, 64).rotateY(-1.1345), m.earth);
      globe.rotation.z = -0.4084; // 23,4°: el norte se inclina hacia la derecha
      g.add(globe, mesh(eye.geometry, m.steel));
      return g;
    },
  };
}

/**
 * Carrete de película de 35 mm (Fujicolor 200) en miniatura, de pie, con la armella clavada en el
 * eje de la bobina y la etiqueta de frente (+Z); la boca de salida mira a un costado. Proporción de
 * la lata real (25 mm de diámetro por 46 de alto).
 */
function filmCanister() {
  const r = mm(2.35);
  const height = mm(8.5);
  const parts = filmCanisterGeometry({ r, height });
  const eye = screwEye({ top: parts.top - mm(0.05) });
  // Casco convexo: el cuerpo con el reborde de las tapas y la punta de la boca (la bobina y la
  // armella quedan fuera, como la argolla de los demás charms).
  const points = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    for (const y of [-height / 2, height / 2]) points.push(Math.sin(a) * parts.rim, y, Math.cos(a) * parts.rim);
  }
  for (const y of [-parts.lipHalf, parts.lipHalf]) points.push(parts.lipTip.x, y, parts.lipTip.z);
  return {
    name: "filmCanister",
    top: eye.anchorY,
    // lata de acero fina con el rollo dentro: ~1,1 g/cm³ de media, como la real (~25 g)
    mass: grams(Math.PI * r * r * height, DENSITY.filmCanister),
    colliders: [{ type: "hull", points }],
    height: eye.anchorY - parts.bottom,
    build: (m) => {
      const g = new Group();
      g.add(
        mesh(parts.label, m.filmLabel),
        mesh(parts.caps, m.capPaint),
        mesh(parts.lip, m.capPaint),
        mesh(parts.felt, m.felt),
        mesh(parts.spool, m.spoolPlastic),
        mesh(eye.geometry, m.steel),
      );
      return g;
    },
  };
}

/**
 * Destello de cuatro puntas (✦) de metal pulido, abombado en el centro y de puntas largas y finas
 * (el de arriba y el de abajo más largos que los de los lados), con una anilla soldada en la punta
 * de arriba.
 */
function sparkle() {
  const ax = mm(3.0);
  const ay = mm(4.6);
  const h = mm(1.25);
  const edge = mm(0.28);
  const dome = 1.7;
  const { geometry, outline } = sparkleGeometry({ ax, ay, h, edge, dome, p: 0.66 });
  const inner = mm(1.3);
  const wire = mm(0.55);
  const rc = (inner + wire) / 2;
  const cy = ay + rc - wire * 0.9;
  const bail = loopGeometry({ innerW: inner, wire, samples: 32, sides: 10 });
  bail.rotateY(Math.PI / 2);
  bail.translate(0, cy, 0);
  // área del contorno (fórmula del lazador) para la masa
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    area += a.x * b.y - b.x * a.y;
  }
  area = Math.abs(area) / 2;
  // grosor medio: el canto más el perfil z = (h - edge)(1 - s^dome), cuya media por área es 1 - 2/(dome + 2)
  const thickness = 2 * edge + 2 * (h - edge) * (1 - 2 / (dome + 2));
  return {
    name: "sparkle",
    top: cy + inner / 2,
    mass: grams(area * thickness, DENSITY.zinc),
    // Dos cascos convexos en cruz (puntas de arriba y abajo; puntas de los lados), que se cortan
    // en esquinas abiertas de 90° en las muescas.
    // - Con un casco por punta (cuñas que llegan al centro), la cuenta y el alfiler de su pareja se
    //   metían en una muesca entre dos cuñas en los tirones; cada una los empujaba contra la otra y
    //   se quedaban dentro hasta 3 mm.
    // - Con un solo casco (el rombo de las puntas) el destello es ancho y su pareja, estrecha, se
    //   colgaba detrás de él en vez de a su lado, apretada contra su cara por el tope de la rótula.
    colliders: [
      { type: "hull", points: pointsOf(geometry, (x, y) => Math.abs(y) * ax >= Math.abs(x) * ay - 1e-6) },
      { type: "hull", points: pointsOf(geometry, (x, y) => Math.abs(y) * ax <= Math.abs(x) * ay + 1e-6) },
    ],
    height: cy + inner / 2 + ay,
    build: (m) => {
      const g = new Group();
      g.add(mesh(geometry, m.chrome), mesh(bail, m.chrome));
      return g;
    },
  };
}

/** Medidas de la estrella puffy. */
const PUFFY_STAR = { outer: mm(4.9), inner: mm(2.4), thickness: mm(3.1), tipRadius: mm(0.75), notchRadius: mm(0.7) };

/**
 * Estrella "puffy" de cinco puntas de resina con una galaxia dentro: la nebulosa de Orión animada
 * y miles de estrellas sueltas que flotan y se revuelven al sacudirla (galaxy/).
 */
function puffyStar() {
  const { thickness } = PUFFY_STAR;
  const { geometry, outline, topY } = puffyStarGeometry(PUFFY_STAR);
  const eye = screwEye({ top: topY - mm(0.35) });
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    area += a.x * b.y - b.x * a.y;
  }
  area = Math.abs(area) / 2;
  const low = outline.reduce((m, p) => Math.min(m, p.y), 0);
  return {
    name: "puffyStar",
    top: eye.anchorY,
    mass: grams(area * thickness * 0.62, DENSITY.resin),
    // Un solo casco convexo (un pentágono redondeado), no uno por brazo: cuelga junto a la cadena y
    // un eslabón se encajaba en el hueco entre dos brazos; como los dos están sujetos por sus
    // articulaciones, no podían soltarse y se quedaban metidos uno en otro.
    colliders: [{ type: "hull", points: pointsOf(geometry) }],
    height: eye.anchorY - low,
    build: (m) => {
      const g = new Group();
      const fill = createGalaxyFill(PUFFY_STAR);
      const shell = mesh(geometry, fill.material);
      shell.renderOrder = 2;
      g.add(shell, fill.object, mesh(eye.geometry, m.steel));
      // lo anima Charms.jsx (con el cuerpo del charm) y lo libera al desmontar
      g.userData.tick = fill.update;
      g.userData.dispose = fill.dispose;
      return g;
    },
  };
}

/**
 * Corazón "puffy" de cromo, redondeado e inflado, sin aristas, con una anilla soldada en la
 * hendidura de arriba. Plano como el destello (su pareja en la cadena): los dos son anchos.
 *
 * Medidas ajustadas con la física (8-16 semillas de reposo, flotación y puntero): cuelga cara a
 * cara con el destello, a ~1,7 mm entre centros, y su tamaño y su masa cambian cómo se asienta
 * toda la cadena. Macizo pesaba casi el doble que el resto de charms planos y los eslabones de
 * arriba temblaban con el puntero; hueco, como los de verdad, queda tan quieto como antes.
 */
function heart() {
  const width = mm(6.5);
  const h = mm(1.0);
  const { geometry, bottomY, volume, depthFor } = heartGeometry({ width, h });
  const inner = mm(1.3);
  const wire = mm(0.55);
  const rc = (inner + wire) / 2;
  // la anilla se hunde hasta donde el metal ya la cubre por los dos lados
  const cy = depthFor(wire * 0.6) + rc;
  const bail = loopGeometry({ innerW: inner, wire, samples: 32, sides: 12 });
  bail.rotateY(Math.PI / 2);
  bail.translate(0, cy, 0);
  const top = cy + inner / 2;
  return {
    name: "heart",
    top,
    // hueco: dos mitades estampadas de 0,3 mm de pared
    mass: grams(Math.min(volume, surfaceArea(geometry) * mm(0.3)), DENSITY.zinc),
    // Un solo casco convexo (como la estrella puffy): un eslabón no se cuela en la hendidura. Es
    // un 15 % más fino que la malla (0,16 mm por cara como mucho): el casco tiende un puente sobre
    // la hendidura y ahí apretaba al destello junto al punto de cuelgue, y el par temblaba en
    // reposo. La piel de contacto (0,15 mm por pieza) sigue separando las superficies visibles.
    colliders: [{ type: "hull", points: pointsOf(geometry).map((v, i) => (i % 3 === 2 ? v * 0.85 : v)) }],
    height: top - bottomY,
    build: (m) => {
      const g = new Group();
      g.add(mesh(geometry, m.chrome), mesh(bail, m.chrome));
      return g;
    },
  };
}

/** Charms disponibles por nombre. */
export const CHARMS = { eightBall, d6: clearD6, cdCase, filmCanister, earth, sparkle, puffyStar, heart };

/**
 * Charm `name` con su anilla de salto, como una sola pieza. La anilla queda en el plano XY del
 * charm (perpendicular a su argolla, que está en YZ) y cuelga del eslabón por su interior
 * superior: ese es el nuevo `top`.
 *
 * En la física van juntas a propósito: la anilla de salto real pesa 0,01 g, 40 veces menos que un
 * dado, y como cuerpo aparte entre el eslabón y el charm hacía que el solver no convergiera (el
 * charm temblaba en reposo). La anilla no tiene colisionador: rodea el eslabón y la argolla.
 */
export function createCharm(name) {
  const charm = CHARMS[name]();
  const jump = createJumpRing();
  const lift = JUMP_RING.innerW;
  return {
    ...charm,
    top: charm.top + lift,
    height: charm.height + lift,
    mass: charm.mass + jump.mass,
    build: (m) => {
      const g = new Group();
      const ring = jump.build(m);
      ring.position.y = charm.top + lift / 2;
      g.add(charm.build(m), ring);
      return g;
    },
  };
}
