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
import { Group, Mesh, Vector3 } from "three";
import {
  beadStickGeometry,
  d20Geometry,
  d6Geometry,
  eightBallGeometry,
  loopGeometry,
  mm,
  puffyStarGeometry,
  screwEye,
  sparkleGeometry,
  splitRingGeometry,
} from "./geometry.js";

/** Densidades (g/cm³). 1 unidad³ de escena = 1000 cm³. */
const DENSITY = { steel: 7.8, zinc: 6.6, acrylic: 1.19, resin: 1.25, glass: 2.6, pearl: 2.7 };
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

/** Bola 8 de resina negra con su armella. */
function eightBall() {
  const r = mm(4.3);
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

/** Dado de 20 caras en acrílico esmerilado, con números dorados; cuelga de un vértice. */
function frostedD20() {
  const rc = mm(4.65);
  const { geometry } = d20Geometry(rc);
  let maxY = -Infinity;
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) maxY = Math.max(maxY, p.getY(i));
  const eye = screwEye({ top: maxY - mm(0.05) });
  // volumen de un icosaedro de radio circunscrito rc
  const a = rc / Math.sin((2 * Math.PI) / 5);
  return {
    name: "d20",
    top: eye.anchorY,
    mass: grams((5 / 12) * (3 + Math.sqrt(5)) * a ** 3, DENSITY.acrylic),
    colliders: [{ type: "hull", points: pointsOf(geometry) }],
    height: eye.anchorY + rc,
    build: (m) => {
      const g = new Group();
      g.add(mesh(geometry, m.frostedAcrylic), mesh(eye.geometry, m.steel));
      return g;
    },
  };
}

/** Destello de cuatro puntas de metal pulido, con una anilla soldada en la punta de arriba. */
function sparkle() {
  const ax = mm(3.5);
  const ay = mm(4.5);
  const { geometry, outline } = sparkleGeometry({ ax, ay, h: mm(1.25), edge: mm(0.32) });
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
  const thickness = 2 * mm(0.32) + (2 * (mm(1.25) - mm(0.32))) / 3;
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

/** Estrella "puffy" de cinco puntas en acrílico translúcido brillante (tipo gominola). */
function puffyStar() {
  const outer = mm(4.9);
  const inner = mm(2.4);
  const thickness = mm(3.1);
  const { geometry, outline, topY } = puffyStarGeometry({
    outer,
    inner,
    thickness,
    tipRadius: mm(0.75),
    notchRadius: mm(0.7),
  });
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
      g.add(mesh(geometry, m.jelly), mesh(eye.geometry, m.steel));
      return g;
    },
  };
}

/** Alfiler con una cuenta de ónix y una perla. */
function beadStick() {
  const onyxR = mm(1.7);
  const pearlR = mm(2.05);
  const b = beadStickGeometry({ onyxR, pearlR });
  return {
    name: "beadStick",
    top: b.anchorY,
    mass:
      grams((4 / 3) * Math.PI * onyxR ** 3, DENSITY.glass) +
      grams((4 / 3) * Math.PI * pearlR ** 3 * 1.04, DENSITY.pearl) +
      grams(mm(9) * Math.PI * mm(0.25) ** 2, DENSITY.steel),
    colliders: [
      { type: "ball", radius: onyxR, at: [0, b.onyxY, 0] },
      { type: "ball", radius: pearlR * 1.02, at: [0, b.pearlY, 0] },
      { type: "segment", a: [0, b.anchorY - mm(1.2), 0], b: [0, b.onyxY, 0], radius: mm(0.6) },
    ],
    height: b.anchorY - b.bottomY,
    build: (m) => {
      const g = new Group();
      g.add(mesh(b.metal, m.steel), mesh(b.onyx, m.onyx), mesh(b.pearl, m.pearl));
      return g;
    },
  };
}

/** Charms disponibles por nombre. */
export const CHARMS = { eightBall, d6: clearD6, d20: frostedD20, sparkle, puffyStar, beadStick };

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
