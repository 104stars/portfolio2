// Física del llavero con Rapier. La consola (con su malla real como colisionador) cuelga la anilla
// partida, de la anilla una anilla de salto con una cadena y, a lo largo de la cadena, cada charm
// con su anilla de salto.
//
// Se simula en el marco de la consola: la consola es un cuerpo fijo en su pose inicial y su
// movimiento (lo que la mueve el rig) entra como aceleraciones de inercia en cada pieza: gravedad
// menos la aceleración del pivote, centrífuga, Coriolis y la del cambio de giro (#gravityAt,
// #damp). Para dibujar, la pose de cada pieza en ese marco se lleva a la pose actual del pivote.
// Con la consola moviéndose de verdad (cuerpo cinemático), en las sacudidas fuertes su malla
// arrastraba la parte alta de la cadena y la anilla contra el borde del agujero y se metían en
// ella; así nada se mueve más deprisa que el propio llavero, y la carga que puede transmitir una
// sacudida tiene tope (MAX_LOAD, MAX_SPIN_LOAD) sin que el llavero se separe del agujero.
//
// Uniones, como en un llavero de verdad:
// - consola → anilla: ninguna articulación. La anilla va suelta alrededor de la barra del agujero
//   y se apoya en ella por contacto con el contorno de la ranura: gira, se desliza de un extremo a
//   otro y se balancea. #contain() impide que se salga de la barra si los contactos fallan.
// - aro → aro (anilla → anilla de salto → eslabones) y eslabón → charm: rótulas en el punto de
//   apoyo, con topes donde el aro de arriba frena al de abajo (giro sobre sí mismo e inclinación
//   dentro del plano del aro de arriba). El balanceo sobre el alambre queda libre.
//
// Medido con una prueba sin navegador que mueve el ModelRig real sobre la malla real del PSP
// (temblor en reposo, solapes, holgura de las articulaciones, la anilla en la barra, balanceo y
// energía tras un golpe):
// - Paso fijo. Con un paso distinto en cada fotograma (el tiempo del fotograma repartido en
//   subpasos) el solver arrastra impulsos de un paso de otro tamaño y los charms tiemblan aunque
//   la consola esté quieta. Se simula con paso fijo y, para dibujar, se interpola entre los dos
//   últimos pasos en el marco de la consola: el llavero va pegado al agujero en cada fotograma.
// - Rótulas, no bisagras, entre aros. Una bisagra bloquea dos giros, y entre eslabones de 0,2 g
//   que cargan con charms de 0,4 g esos bloqueos no convergían: las bisagras se abrían hasta 20° y
//   la cadena temblaba. Las rótulas con topes no transmiten par salvo en el tope.
// - Las anillas de salto de los charms van pegadas al charm (parts.createCharm): como cuerpos
//   aparte (0,06 g entre un eslabón y un dado) eran lo que más temblaba.
// - Gravedad de escena, no la real. El llavero se ve varias veces más grande que uno de verdad, y
//   con la gravedad real oscila como uno de 4 cm (cada charm a 6-7 Hz): en pantalla parece un
//   temblor y un tirón apenas lo mueve. Con GRAVITY_SCALE todo va más lento, como un llavero
//   grande, y se balancea más con los movimientos de la consola.
// - Amortiguación respecto a la consola (#damp), no rozamiento en cada rótula ni motores.
// - Contactos blandos y sin rebote: con contactos más rígidos, la anilla, apoyada en las aristas
//   de la barra, cogía energía de ellos y se quedaba meciéndose sin parar.
// - CCD suave, no el completo: el completo lleva cada cuerpo al instante del impacto sin mirar las
//   articulaciones y estiraba la cadena hasta 14 mm.
// - Subpasos extra en los giros rápidos: el agujero no avanza más de LUG_STEP por subpaso; si no,
//   la barra atraviesa el alambre de la anilla (0,75 mm).
// - Tope a la carga de inercia: sin él, en una sacudida de lado a lado de la pantalla los charms
//   sentían 20-30 veces su peso y se metían unos en otros (y la cadena en la consola) más de 1 mm.
import { Quaternion, Vector3 } from "three";
import { CHAIN_LINKS, DANGLES, LUG, SPLIT_RING, barCenter, ringCenter, ringInnerRadius } from "./bundle.js";
import { mm } from "./geometry.js";
import { CHAIN_LINK, JUMP_RING, createChainLink, createCharm, createJumpRing, createSplitRing } from "./parts.js";

/** Gravedad real (1 unidad = 10 cm) y la parte que se aplica (ver la cabecera). */
const REAL_GRAVITY = 98.1;
const GRAVITY_SCALE = 0.15;
export const GRAVITY = REAL_GRAVITY * GRAVITY_SCALE;

/** Paso fijo de la simulación (s). */
const STEP = 1 / 240;
/**
 * Subpasos en los giros rápidos: el agujero de la correa no avanza más de LUG_STEP (unidades) por
 * subpaso. Crecen de uno en uno con la velocidad: antes se doblaban (×2 en cuanto hacía falta más de
 * uno) y un giro normal con el ratón cuadruplicaba de golpe el coste de la física sin que los
 * solapes medidos mejoraran.
 */
const LUG_STEP = mm(1.5);
const MAX_SUBSTEPS = 8;
/** Fotograma más largo (s) del que se sacan aceleraciones de la consola; uno mayor no cuenta. */
const MAX_FRAME = 0.1;
/**
 * Aceleración máxima (unidades/s²) que la consola le transmite a una pieza, gravedad incluida:
 * unas dos veces la gravedad de escena. Un balanceo o un giro normal quedan por debajo; una
 * sacudida violenta lanza el llavero igual de lejos pero sin aplastar las piezas unas contra otras.
 */
const MAX_LOAD = 30;
/** Aceleración angular máxima (rad/s²) que el giro de la consola le transmite a una pieza. */
const MAX_SPIN_LOAD = 100;
/** Pasos máximos por fotograma: cubre los fotogramas más largos del reloj (0,1 s). */
const MAX_STEPS = 32;
/**
 * Pasos del mundo (subpasos incluidos) máximos por fotograma: tope de coste (~0,6 ms cada uno). Con
 * 128, un giro rápido encadenaba fotogramas de 100 ms: el fotograma lento traía un `dt` mayor, más
 * pasos y otro fotograma lento. Si no caben, se quitan subpasos y no pasos: perder tiempo dejaba el
 * llavero a cámara lenta un momento en los fotogramas lentos, y se veía como un tirón.
 */
const MAX_WORLD_STEPS = 32;
/** Segundos que se simula al crear el llavero (con mucho rozamiento) para que empiece en reposo. */
const SETTLE_SECONDS = 2.5;
const SETTLE_DAMPING = 6;

/**
 * Radio alrededor del centro de la anilla en el que se recorta la malla de la consola: más que
 * todo el llavero estirado (~4 cm), para que ningún charm llegue a una parte de la consola sin
 * colisionador y la atraviese.
 */
export const COLLIDER_RADIUS = 0.5;

/** Iteraciones del solver y frecuencia natural de los contactos (Hz): blandos (ver la cabecera). */
const SOLVER = { iterations: 8, contactFrequency: 40 };
/**
 * Masa mínima de cada pieza (g). Anillas y eslabones reales pesan 0,01-0,016 g, 25 veces menos que
 * un dado, y una pieza tan ligera entre dos pesadas hace que el solver no converja. Con estas
 * masas la diferencia no se ve.
 */
export const MIN_MASS = { ring: 3, chain: 0.25, charm: 0.2 };
/**
 * Lo que #contain() deja a la anilla antes de corregirla (unidades): solape de su alambre con la
 * barra y recorrido más allá de los extremos de la ranura.
 * Por encima de lo que dejan los contactos: solo corrige cuando estos fallan.
 */
const RING_SLACK = mm(0.2);
/** Puntos del alambre de la anilla que #contain() comprueba contra los extremos de la ranura. */
const RING_SAMPLES = 32;
/**
 * Piel de contacto de los charms (unidades): chocan como si fueran esta cantidad más gruesos, así
 * los contactos blandos, que siempre se hunden un poco, se hunden en la piel y no en la forma que
 * se ve (en reposo, 0,09 mm de solape -> 0). Solo en los charms: en la anilla roza la barra como
 * un freno (el balanceo duraba la mitad) y en los eslabones dejaba la cadena meciéndose tras un golpe.
 */
const CHARM_SKIN = mm(0.15);
/**
 * Piel del primer eslabón (unidades). En las sacudidas fuertes, la anilla de salto lo lleva hasta
 * el alambre de la anilla partida y, entre tres aros enganchados tirando a la vez, el contacto
 * perdía frente a las rótulas: se metía 1,5-2 mm un par de fotogramas. Con la piel, en la carga
 * que hay en ese contacto la parte blanda queda en la piel.
 */
const TOP_LINK_SKIN = mm(0.5);
/** Distancia de predicción del CCD suave (unidades). */
const SOFT_CCD = 0.05;

/**
 * Grupos de colisión: miembros (16 bits altos) y con quién chocan (16 bits bajos). La anilla de
 * salto de la cadena solo choca con la consola: va pegada a la anilla y al primer eslabón. Los
 * eslabones sí chocan con los charms (la cadena cuelga entre ellos y no puede atravesarlos). La
 * anilla partida no choca con la malla de la consola sino con el contorno de la ranura (cajas
 * redondeadas): es lo único que puede tocar, y contra miles de triángulos costaba un tercio de la
 * simulación.
 */
const G = { body: 1, ring: 2, jump: 4, link: 8, charm: 16, bar: 32 };
const FILTER = {
  body: G.jump | G.link | G.charm,
  bar: G.ring,
  ring: G.bar | G.link | G.charm,
  jump: G.body,
  link: G.body | G.ring | G.charm,
  charm: G.body | G.ring | G.link | G.charm,
};
const groups = (kind) => (G[kind] << 16) | FILTER[kind];

/**
 * Amortiguación (1/s) del movimiento de cada pieza respecto a la consola (ver #damp): rozamiento
 * del metal en las articulaciones y del aire. Tras un tirón el balanceo pierde la mitad de su
 * amplitud en ~1,4 s (ln 2 / (DAMPING / 2)).
 */
export const DAMPING = 1;
/**
 * Rozamiento seco (ver #damp): velocidad que pierde cada pieza por segundo respecto a la consola,
 * lineal (unidades/s²) y de giro (rad/s²), que se desvanece al acercarse a linearFade (unidades/s)
 * y angularFade (rad/s). Un balanceo de verdad apenas lo nota; un movimiento lento se para del todo
 * en un par de segundos en vez de apagarse sin acabar nunca. Constante (sin desvanecerse) acortaba
 * los balanceos a la mitad para parar lo mismo.
 */
export const STICTION = { linear: 0.08, angular: 8, linearFade: 0.3, angularFade: 3 };
/** Arrastre del aire y contacto (sin rebote). */
export const BODY = { linearDamping: 0.08, angularDamping: 0.15, friction: 0.4, restitution: 0 };
/**
 * Inclinación inicial (rad) de los charms hacia su lado, antes de asentarse, para que no empiecen
 * unos dentro de otros ni dentro de la cadena.
 */
const FAN = 0.9;
/** Distancia al centro del arco donde cuelga un charm: al lado del aro siguiente. */
const SIDE_OFFSET = (CHAIN_LINK.wire + JUMP_RING.wire) / 2 + mm(0.06);
/**
 * Topes de las rótulas (rad), en los ejes del aro de arriba: Y es el giro sobre sí mismo y Z la
 * inclinación dentro de su plano (el alambre de abajo va según X: ahí el balanceo es libre).
 * - Eslabones: el de arriba no deja que el de abajo gire ni se tumbe dentro de su arco.
 * - Charms (ejes de la consola; cuelgan de eslabones de canto, cuyo alambre va según Z): hacia
 *   delante y atrás (X) apenas, así dos charms del mismo eslabón no caben uno delante del otro y
 *   se reparten a los lados de la cadena, como en una foto del llavero; la cadena entera sí se
 *   balancea hacia delante y atrás.
 */
export const LIMITS = {
  jump: { twist: 0.5 },
  link: { twist: 0.35, tilt: 0.6 },
  charm: { swing: 0.2, twist: 0.5 },
};

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
/** Giro de 90° sobre Y: cada aro cuelga perpendicular al de arriba. */
const TURN = new Quaternion().setFromAxisAngle(Y, Math.PI / 2);
const _p = new Vector3();
const _a = new Vector3();
const _b = new Vector3();
const _q = new Quaternion();
const _r = new Quaternion();
const _c = new Quaternion();
const _d = new Quaternion();
const _e = new Quaternion();
const _o = new Vector3();
const _s = new Vector3();
const _n = new Vector3();
const _u = new Vector3();
const _v = new Vector3();
const _w = new Vector3();
const _k = new Vector3();
const _j = new Vector3();

/** Radio de los cantos de la ranura (unidades). */
const LUG_EDGE = mm(0.35);

/** Cajas [medias medidas, centro] que forman el contorno de la ranura, en el espacio del modelo. */
function lugFrame() {
  const post = mm(1.2);
  const { x, barTop, finZ, finHalf, barHeight, slotHalf, slotHeight } = LUG;
  const bottom = barTop - barHeight;
  const top = barTop + slotHeight;
  const ends = slotHalf + post;
  return [
    [[ends, barHeight / 2, finHalf], [x, bottom + barHeight / 2, finZ]],
    [[post / 2, (top + post - bottom) / 2, finHalf], [x - slotHalf - post / 2, (top + post + bottom) / 2, finZ]],
    [[post / 2, (top + post - bottom) / 2, finHalf], [x + slotHalf + post / 2, (top + post + bottom) / 2, finZ]],
    [[ends, post / 2, finHalf], [x, top + post / 2, finZ]],
  ];
}

/** Aristas de la barra (y, z en el espacio del modelo): van a lo largo de X. */
const EDGES = [
  [LUG.barTop, LUG.finZ - LUG.finHalf],
  [LUG.barTop, LUG.finZ + LUG.finHalf],
  [LUG.barTop - LUG.barHeight, LUG.finZ - LUG.finHalf],
  [LUG.barTop - LUG.barHeight, LUG.finZ + LUG.finHalf],
];

/**
 * ¿Cabe la barra en el hueco de una anilla de eje n (marco de la consola)? Su corte por el plano
 * de la anilla es un paralelogramo; cabe en un círculo de radio `limit` si su diagonal mayor cabe.
 */
function fits(n, limit) {
  if (Math.abs(n.x) < 1e-3) return false;
  const cut = (k) => {
    const [y, z] = EDGES[k];
    return [(n.y * (LUG.barTop - y) + n.z * (LUG.finZ - z)) / n.x, y, z];
  };
  const diagonal = (i, j) => {
    const [s1, y1, z1] = cut(i);
    const [s2, y2, z2] = cut(j);
    return Math.hypot(s1 - s2, y1 - y2, z1 - z2);
  };
  return Math.max(diagonal(0, 3), diagonal(1, 2)) / 2 <= limit;
}

/**
 * Factor que frena un vector de módulo `speed` en `loss` (sin pasar de 0), con la pérdida
 * desvaneciéndose linealmente hasta anularse en `speed = fade`.
 */
export const slow = (speed, loss, fade) => {
  const l = loss * Math.max(0, 1 - speed / fade);
  return speed > l ? (speed - l) / speed : 0;
};

/** Pose { position: Vector3, quaternion: Quaternion }. */
const compose = (parent, localPos, localQuat) => ({
  position: localPos.clone().applyQuaternion(parent.quaternion).add(parent.position),
  quaternion: parent.quaternion.clone().multiply(localQuat),
});

const quatOf = (body) => {
  const r = body.rotation();
  return new Quaternion(r.x, r.y, r.z, r.w);
};

export class CharmPhysics {
  /**
   * @param {typeof import("@dimforge/rapier3d-compat")} RAPIER  ya inicializado
   * @param {object} o
   * @param {{ vertices: Float32Array, indices: Uint32Array }} o.collider  malla de la consola
   *   (espacio del modelo)
   * @param {{ position: Vector3, quaternion: Quaternion }} o.pose  pose inicial del pivote
   * @param {boolean} [o.settle]  simular unos segundos al crear para empezar en reposo
   */
  constructor(RAPIER, { collider, pose, settle = true }) {
    this.R = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
    this.world.lengthUnit = 0.1; // objetos de ~1 cm (umbrales de penetración y reposo)
    this.world.numSolverIterations = SOLVER.iterations;
    this.world.integrationParameters.contact_natural_frequency = SOLVER.contactFrequency;
    this.world.timestep = STEP;
    /** Pose de la consola en el último fotograma. */
    this.from = { position: pose.position.clone(), quaternion: pose.quaternion.clone() };
    /**
     * La simulación va en el marco de la consola: la consola se queda quieta en su pose inicial
     * (`base`) y su movimiento entra como aceleraciones de inercia. `motion`: velocidad del pivote
     * (mundo), velocidad y aceleración angular de la consola (en sus ejes) del último fotograma.
     */
    this.base = { position: pose.position.clone(), quaternion: pose.quaternion.clone() };
    this.motion = { velocity: new Vector3(), accel: new Vector3(), spin: new Vector3(), spinAccel: new Vector3() };
    /** Tiempo de los fotogramas y de la simulación (s); la simulación va como mucho un paso detrás. */
    this.clock = 0;
    this.time = 0;
    /** Fracción del paso en curso que ya ha pasado (para interpolar al dibujar). */
    this.alpha = 0;
    /** Piezas simuladas, en orden: { name, kind, part, body }. */
    this.items = [];
    /** Articulaciones con sus anclajes locales (para medir cuánto se separan en las pruebas). */
    this.joints = [];
    this.#build(collider, pose);
    /** Pose de cada pieza en el marco de la consola en los dos últimos pasos: xyz + xyzw. */
    this.prev = new Float64Array(this.items.length * 7);
    this.curr = new Float64Array(this.items.length * 7);
    if (settle) this.settle(SETTLE_SECONDS);
    this.#capture(this.curr);
    this.prev.set(this.curr);
  }

  // -------------------------------------------------------------------------------------------
  // Construcción
  // -------------------------------------------------------------------------------------------

  #shape(spec) {
    const R = this.R;
    let position = new Vector3(...(spec.at ?? [0, 0, 0]));
    let rotation = new Quaternion();
    let shape;
    switch (spec.type) {
      case "ball":
        shape = new R.Ball(spec.radius);
        break;
      case "roundCuboid":
        shape = new R.RoundCuboid(spec.half[0], spec.half[1], spec.half[2], spec.radius);
        break;
      case "hull":
        shape = new R.ConvexPolyhedron(new Float32Array(spec.points), null);
        break;
      case "segment": {
        const a = new Vector3(...spec.a);
        const b = new Vector3(...spec.b);
        const d = b.clone().sub(a);
        position = a.clone().add(b).multiplyScalar(0.5);
        rotation = new Quaternion().setFromUnitVectors(Y, d.clone().normalize());
        shape = new R.Capsule(d.length() / 2, spec.radius);
        break;
      }
      default:
        throw new Error(`Colisionador desconocido: ${spec.type}`);
    }
    return { shape, position, rotation };
  }

  /**
   * Cuerpo dinámico para `part` en `pose`: un colisionador por forma (densidad uniforme, así el
   * centro de masas y la inercia salen de la geometría) y la masa real de la pieza, con un mínimo.
   */
  #addBody(name, part, kind, pose, minMass = 0) {
    const R = this.R;
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(pose.position.x, pose.position.y, pose.position.z)
        .setRotation(pose.quaternion)
        .setLinearDamping(BODY.linearDamping)
        .setAngularDamping(BODY.angularDamping)
        .setSoftCcdPrediction(SOFT_CCD),
    );
    const colliders = part.colliders.map((spec) => {
      const { shape, position, rotation } = this.#shape(spec);
      return this.world.createCollider(
        new R.ColliderDesc(shape)
          .setTranslation(position.x, position.y, position.z)
          .setRotation(rotation)
          .setDensity(1)
          .setFriction(BODY.friction)
          .setRestitution(BODY.restitution)
          .setContactSkin(kind === "charm" ? CHARM_SKIN : name === "link:1" ? TOP_LINK_SKIN : 0)
          .setCollisionGroups(groups(kind)),
        body,
      );
    });
    const mass = Math.max(part.mass, minMass);
    const volume = colliders.reduce((sum, c) => sum + c.mass(), 0);
    for (const c of colliders) c.setDensity(mass / volume);
    const item = { name, kind, part, body };
    this.items.push(item);
    return item;
  }

  /**
   * Rótula entre `parent` y `child` por sus anclajes locales. `frame` es la orientación (mundo,
   * en la pose de creación) de los ejes de la articulación: en ellos se miden los topes
   * (`limits`: pares [eje, ángulo]).
   */
  #ball(parent, child, anchorP, anchorC, frame, limits = []) {
    const R = this.R;
    const joint = this.world.createImpulseJoint(R.JointData.spherical(anchorP, anchorC), parent.body, child.body, true);
    joint.setContactsEnabled(false);
    joint.setLocalFrame1(anchorP, quatOf(parent.body).invert().multiply(frame));
    joint.setLocalFrame2(anchorC, quatOf(child.body).invert().multiply(frame));
    for (const [axis, limit] of limits) joint.rawSet.jointSetLimits(joint.handle, axis, -limit, limit);
    this.joints.push({ joint, a: parent.body, b: child.body, anchorA: anchorP.clone(), anchorB: anchorC.clone() });
    return joint;
  }

  #build(collider, pose) {
    const R = this.R;
    // Consola: cuerpo cinemático en la pose del pivote. La malla va orientada (sus normales miran
    // afuera) para que un charm que la atraviese en un golpe fuerte salga por fuera.
    this.console = this.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(pose.position.x, pose.position.y, pose.position.z)
        .setRotation(pose.quaternion),
    );
    const meshFlags =
      R.TriMeshFlags.FIX_INTERNAL_EDGES |
      R.TriMeshFlags.ORIENTED |
      R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES |
      R.TriMeshFlags.DELETE_DUPLICATE_TRIANGLES;
    this.world.createCollider(
      R.ColliderDesc.trimesh(collider.vertices, collider.indices, meshFlags)
        .setFriction(0.45)
        .setRestitution(0)
        .setCollisionGroups(groups("body")),
      this.console,
    );

    // Contorno de la ranura del agujero de la correa (la barra de abajo, los dos extremos y el
    // techo), que es lo único que toca la anilla: cajas de cantos redondeados.
    for (const [box, at] of lugFrame()) {
      this.world.createCollider(
        R.ColliderDesc.roundCuboid(box[0] - LUG_EDGE, box[1] - LUG_EDGE, box[2] - LUG_EDGE, LUG_EDGE)
          .setTranslation(...at)
          .setFriction(0.45)
          .setRestitution(0)
          .setCollisionGroups(groups("bar")),
        this.console,
      );
    }

    // Anilla partida: suelta, enhebrada en la barra del agujero, sin articulación. Cuelga apoyada
    // por contacto en las dos aristas de arriba de la barra (6 mm de una a otra, así no gira sobre
    // sí misma sin más), gira, se desliza por la ranura, se balancea y se inclina. Si los
    // contactos fallan, #contain() la devuelve a la barra.
    const center = new Vector3(...ringCenter());
    const ringPose = compose(pose, center, new Quaternion());
    const ring = this.#addBody("splitRing", createSplitRing(SPLIT_RING), "ring", ringPose, MIN_MASS.ring);
    this.lug = new Vector3(...barCenter());
    this.ring = ring;
    this.frame = ringPose;

    // Cadena: anilla de salto abajo de la anilla y los eslabones, cada uno a 90° del de arriba:
    // los pares dan la cara a la cámara (plano XY de la anilla) y los impares quedan de canto.
    // Orientaciones en el marco de la anilla.
    const turn = (k) => (k % 2 ? TURN.clone() : new Quaternion());
    const chain = [
      this.#hang(ring, new Vector3(0, -ringInnerRadius(), 0), {
        name: "jump:chain",
        part: createJumpRing(),
        kind: "jump",
        q: turn(0),
        limits: [[R.JointAxis.AngY, LIMITS.jump.twist]],
        minMass: MIN_MASS.chain,
      }),
    ];
    for (let k = 1; k <= CHAIN_LINKS; k++) {
      const prev = chain[k - 1];
      const link = this.#hang(prev, new Vector3(0, prev.part.bottom, 0), {
        name: `link:${k}`,
        part: createChainLink(),
        kind: "link",
        q: turn(k),
        limits: [
          [R.JointAxis.AngY, LIMITS.link.twist],
          [R.JointAxis.AngZ, LIMITS.link.tilt],
        ],
        minMass: MIN_MASS.chain,
      });
      chain.push(link);
    }

    // Charms: cada uno con su anilla de salto, en el arco de abajo de un eslabón de canto, junto
    // al siguiente. El alambre ahí va según Z (de delante atrás): el charm se balancea libre a
    // izquierda y derecha y da la cara a la cámara. Empiezan inclinados hacia su lado.
    const charmLimits = [
      [R.JointAxis.AngX, LIMITS.charm.swing],
      [R.JointAxis.AngY, LIMITS.charm.twist],
    ];
    for (const d of DANGLES) {
      if (d.loop % 2 === 0) throw new Error(`charms: ${d.charm} tiene que colgar de un eslabón de canto (impar)`);
      const loop = chain[d.loop];
      this.#hang(loop, new Vector3(...loop.part.hang(d.side * SIDE_OFFSET)), {
        name: d.charm,
        part: createCharm(d.charm),
        kind: "charm",
        q: new Quaternion().setFromAxisAngle(Z, d.side * FAN),
        frame: this.frame.quaternion,
        limits: charmLimits,
        minMass: MIN_MASS.charm,
      });
    }
  }

  /**
   * Cuelga `part` de `parent` por `anchor` (marco de `parent`), con orientación `q` en el marco de
   * la anilla, en una rótula con topes. Los ejes de los topes son los de `frame` (mundo; por
   * defecto, los de `parent`).
   */
  #hang(parent, anchor, { name, part, kind, q, frame, limits, minMass }) {
    const parentQuat = quatOf(parent.body);
    const t = parent.body.translation();
    const anchorWorld = anchor.clone().applyQuaternion(parentQuat).add(new Vector3(t.x, t.y, t.z));
    const quaternion = this.frame.quaternion.clone().multiply(q);
    const top = new Vector3(0, part.top, 0);
    const position = anchorWorld.sub(top.clone().applyQuaternion(quaternion));
    const item = this.#addBody(name, part, kind, { position, quaternion }, minMass);
    this.#ball(parent, item, anchor, top, frame ?? parentQuat, limits);
    return item;
  }

  // -------------------------------------------------------------------------------------------
  // Simulación
  // -------------------------------------------------------------------------------------------

  /** Simula `seconds` con la consola quieta en su pose actual y mucho rozamiento, y lo para. */
  settle(seconds) {
    const bodies = this.items.map((i) => i.body);
    for (const b of bodies) {
      b.setLinearDamping(SETTLE_DAMPING);
      b.setAngularDamping(SETTLE_DAMPING);
    }
    this.world.timestep = STEP;
    const steps = Math.round(seconds / STEP);
    for (let i = 0; i < steps; i++) {
      this.#gravityAt(this.base.quaternion);
      this.#damp(STEP);
      this.world.step();
      this.#contain();
    }
    for (const b of bodies) {
      b.setLinearDamping(BODY.linearDamping);
      b.setAngularDamping(BODY.angularDamping);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  /**
   * La anilla no se sale de la barra aunque fallen los contactos: en un giro brusco la cadena tira
   * de ella con varias veces su peso y el alambre (0,75 mm) atravesaba la barra en un paso, o la
   * anilla se escapaba por un extremo de la ranura. Después de cada paso, en el marco de la
   * consola: si la anilla se inclina más de lo que deja la barra, si se pasa de los extremos de
   * la ranura o si alguna arista de la barra queda fuera del hueco de la anilla (con RING_SLACK de
   * tolerancia), se la lleva a la posición válida más cercana y se le quita la
   * velocidad con la que salía. En reposo y con movimientos normales no hace nada.
   *
   * Lo que no funcionó (giros de ~20 rad/s): articulaciones con topes entre la consola y la
   * anilla. Los topes de inclinación de Rapier se miden con el giro relativo entero (la anilla da
   * vueltas sobre la barra) y, con topes de posición, ni unos ni otros se cumplen bajo carga; con
   * un soporte intermedio sin giro, tampoco con 4-8 g de soporte ni 12-32 iteraciones.
   */
  #contain() {
    const body = this.ring.body;
    const ct = this.console.translation();
    const cr = this.console.rotation();
    const inv = _c.set(cr.x, cr.y, cr.z, cr.w).invert();
    const t = body.translation();
    const r = body.rotation();
    const p = _o.set(t.x - ct.x, t.y - ct.y, t.z - ct.z).applyQuaternion(inv);
    const start = _s.copy(p);
    const q = _d.set(r.x, r.y, r.z, r.w).premultiply(inv);
    const n = _n.copy(X).applyQuaternion(q);
    let turned = false;

    // inclinación: cortada por un plano inclinado, la sección de la barra (2 x 6 mm) se alarga;
    // pasada cierta inclinación (unos 42° hacia delante o atrás, 69° hacia los lados) ya no cabe
    // en el hueco de la anilla, así que esa inclinación es imposible. Se busca la mayor que quepa
    // girando el eje de la anilla hacia la barra.
    const limit = ringInnerRadius() + RING_SLACK;
    if (!fits(n, limit)) {
      const sign = n.x < 0 ? -1 : 1;
      const tilt = Math.acos(Math.min(1, Math.abs(n.x)));
      _u.copy(n).cross(X).multiplyScalar(sign).normalize();
      let lo = 0;
      let hi = tilt;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        _v.copy(n).applyAxisAngle(_u, tilt - mid);
        if (fits(_v, limit)) lo = mid;
        else hi = mid;
      }
      q.premultiply(_e.setFromAxisAngle(_u, tilt - lo));
      n.copy(X).applyQuaternion(q);
      turned = true;
    }

    // ranura: donde el alambre pasa por encima de la barra, dentro del grosor de la pieza, tiene
    // que ir por el hueco (ni en los postes de los extremos ni en el techo). Con la anilla girada
    // sobre la vertical el alambre ocupa varios milímetros a lo largo de la barra: no basta con
    // mirar su centro.
    const lug = this.lug;
    const u = _j.set(0, 1, 0).applyQuaternion(q);
    const k = _k.set(0, 0, 1).applyQuaternion(q);
    const half = SPLIT_RING.radial / 2;
    const reach = LUG.slotHalf - half + RING_SLACK;
    const ceiling = LUG.barTop + LUG.slotHeight - half + RING_SLACK;
    let side = 0;
    let up = 0;
    for (let i = 0; i < RING_SAMPLES; i++) {
      const a = (i / RING_SAMPLES) * Math.PI * 2;
      const c = Math.cos(a) * SPLIT_RING.R;
      const d = Math.sin(a) * SPLIT_RING.R;
      const x = p.x + u.x * c + k.x * d;
      const y = p.y + u.y * c + k.y * d;
      const z = p.z + u.z * c + k.z * d;
      if (y < lug.y || Math.abs(z - LUG.finZ) > LUG.finHalf + half) continue;
      const out = Math.abs(x - lug.x) - reach;
      if (out > Math.abs(side)) side = Math.sign(x - lug.x) * out;
      up = Math.max(up, y - ceiling);
    }
    p.x -= side;
    p.y -= up;

    // hueco: las cuatro aristas de la barra, donde cruzan el plano de la anilla, dentro del hueco.
    // Moviendo la anilla dentro de su plano, esos puntos se mueven lo mismo: se la acerca a la
    // arista que más sobresale hasta que no sobresale ninguna (cabe, por la inclinación de antes).
    for (let pass = 0; pass < 12; pass++) {
      let worst = 0;
      for (const [y, z] of EDGES) {
        const s = (n.x * (p.x - lug.x) + n.y * (p.y - y) + n.z * (p.z - z)) / n.x;
        _v.set(lug.x + s - p.x, y - p.y, z - p.z);
        const out = _v.length() - limit;
        if (out > worst) {
          worst = out;
          _w.copy(_v).multiplyScalar((out + 1e-6) / _v.length());
        }
      }
      if (worst === 0) break;
      p.add(_w);
    }

    if (!turned && p.distanceToSquared(start) === 0) return;
    // devolver la anilla y quitarle la velocidad (respecto a la consola) que la sacaba
    const rot = _c.invert();
    const moved = _w.subVectors(p, start).applyQuaternion(rot);
    p.applyQuaternion(rot).add(_v.set(ct.x, ct.y, ct.z));
    q.premultiply(rot);
    body.setTranslation(p, true);
    body.setRotation(q, true);
    const com = this.console.worldCom?.() ?? ct;
    const cv = this.console.linvel();
    const cw = this.console.angvel();
    _a.set(cw.x, cw.y, cw.z);
    const base = _b.set(p.x - com.x, p.y - com.y, p.z - com.z).cross(_a).negate().add(_v.set(cv.x, cv.y, cv.z));
    const lv = body.linvel();
    const rel = _v.set(lv.x, lv.y, lv.z).sub(base);
    const len = moved.length();
    if (len > 0) {
      moved.divideScalar(len);
      const out = rel.dot(moved);
      if (out < 0) body.setLinvel(_v.set(lv.x, lv.y, lv.z).addScaledVector(moved, -out), true);
    }
    if (turned) {
      _u.applyQuaternion(rot);
      const av = body.angvel();
      const spin = (av.x - cw.x) * _u.x + (av.y - cw.y) * _u.y + (av.z - cw.z) * _u.z;
      if (spin < 0) body.setAngvel({ x: av.x - spin * _u.x, y: av.y - spin * _u.y, z: av.z - spin * _u.z }, true);
    }
  }

  /** Velocidad y aceleración (lineal y angular) de la consola en este fotograma. */
  #measure(dt, pose) {
    const m = this.motion;
    if (dt > MAX_FRAME) {
      // pestaña en segundo plano o atasco: sin aceleraciones inventadas
      m.velocity.set(0, 0, 0);
      m.accel.set(0, 0, 0);
      m.spin.set(0, 0, 0);
      m.spinAccel.set(0, 0, 0);
      return;
    }
    _o.subVectors(pose.position, this.from.position).divideScalar(dt);
    m.accel.subVectors(_o, m.velocity).divideScalar(dt);
    m.velocity.copy(_o);
    // giro del fotograma en los ejes de la consola
    _c.copy(this.from.quaternion).invert().multiply(pose.quaternion);
    if (_c.w < 0) _c.set(-_c.x, -_c.y, -_c.z, -_c.w);
    const sin = Math.hypot(_c.x, _c.y, _c.z);
    const angle = 2 * Math.atan2(sin, _c.w);
    if (sin > 1e-9) _o.set(_c.x, _c.y, _c.z).multiplyScalar(angle / sin / dt);
    else _o.set(0, 0, 0);
    m.spinAccel.subVectors(_o, m.spin).divideScalar(dt);
    m.spin.copy(_o);
  }

  /**
   * Gravedad del mundo de la simulación con la consola en `q`: la real menos la aceleración del
   * pivote, llevadas a los ejes de la consola y de ahí a su pose fija.
   */
  #gravityAt(q) {
    _e.copy(q).invert().premultiply(this.base.quaternion);
    _o.set(0, -GRAVITY, 0).sub(this.motion.accel).applyQuaternion(_e);
    if (_o.length() > MAX_LOAD) _o.setLength(MAX_LOAD);
    this.world.gravity = { x: _o.x, y: _o.y, z: _o.z };
  }

  /**
   * Aplica a cada pieza las aceleraciones de inercia del giro de la consola (cambio de giro,
   * Coriolis y centrífuga, con la gravedad de #gravityAt sumando como mucho MAX_LOAD) y después
   * amortigua su velocidad respecto a la consola (en este marco, quieta) a razón de DAMPING, más un rozamiento seco (STICTION) que quita una cantidad fija
   * por segundo: el balanceo se apaga y acaba parándose, pero el llavero sigue a la consola sin
   * retraso cuando esta gira o se desplaza. Sin el seco, la anilla apoyada en la barra podía
   * quedarse meciéndose despacio (2-3 rad/s) tras la intro: la amortiguación proporcional nunca
   * llega a pararla y los contactos le devuelven un poco de energía.
   *
   * Lo que no funcionó:
   * - Rozamiento por articulación (frenar el giro relativo de las dos piezas de cada rótula). Tras
   *   un tirón, todo el llavero se balancea casi rígido colgado de la anilla: en las rótulas apenas
   *   hay giro relativo y en la anilla el freno, calculado con su inercia, lo devolvía la cadena.
   *   Ni con 50/s se apagaba.
   * - Los motores de las articulaciones de Rapier (velocidad 0 como rozamiento): en estas piezas de
   *   milímetros meten energía en vez de quitarla, y el llavero temblaba en reposo (3-5° por
   *   fotograma con la consola quieta; sin ellos, 0,03°).
   */
  #damp(h) {
    const keep = Math.exp(-DAMPING * h);
    // giro de la consola en los ejes de la simulación
    _k.copy(this.motion.spin).applyQuaternion(this.base.quaternion);
    _j.copy(this.motion.spinAccel).applyQuaternion(this.base.quaternion);
    const t = this.console.translation();
    for (const { body } of this.items) {
      // inercia en el marco que gira: Euler, Coriolis y centrífuga
      const com = body.worldCom();
      _n.set(com.x - t.x, com.y - t.y, com.z - t.z);
      const lv = body.linvel();
      _v.set(lv.x, lv.y, lv.z);
      _s.crossVectors(_j, _n);
      _u.crossVectors(_k, _v).multiplyScalar(2);
      _s.add(_u);
      _u.crossVectors(_k, _n);
      _w.crossVectors(_k, _u);
      _s.add(_w);
      // tope de la aceleración total (gravedad efectiva + giro) que siente la pieza
      _u.set(this.world.gravity.x, this.world.gravity.y, this.world.gravity.z).sub(_s);
      if (_u.length() > MAX_LOAD) { _u.setLength(MAX_LOAD); _s.set(this.world.gravity.x, this.world.gravity.y, this.world.gravity.z).sub(_u); }
      _v.addScaledVector(_s, -h);
      const lw = body.angvel();
      _w.set(lw.x, lw.y, lw.z);
      _u.crossVectors(_k, _w).add(_j);
      if (_u.length() > MAX_SPIN_LOAD) _u.setLength(MAX_SPIN_LOAD);
      _w.addScaledVector(_u, -h);
      // amortiguación y rozamiento seco: en este marco la consola está quieta
      _v.multiplyScalar(slow(_v.length() * keep, STICTION.linear * h, STICTION.linearFade) * keep);
      body.setLinvel(_v, false);
      _w.multiplyScalar(slow(_w.length() * keep, STICTION.angular * h, STICTION.angularFade) * keep);
      body.setAngvel(_w, false);
    }
  }

  /** Guarda la pose de cada pieza en el marco de la consola. */
  #capture(out) {
    const c = this.console.translation();
    const r = this.console.rotation();
    _r.set(r.x, r.y, r.z, r.w).invert();
    this.items.forEach(({ body }, k) => {
      const t = body.translation();
      const q = body.rotation();
      _p.set(t.x - c.x, t.y - c.y, t.z - c.z).applyQuaternion(_r);
      _q.set(q.x, q.y, q.z, q.w).premultiply(_r);
      out.set([_p.x, _p.y, _p.z, _q.x, _q.y, _q.z, _q.w], k * 7);
    });
  }

  /**
   * Avanza hasta el fotograma de `dt` segundos, con la consola llevada a `pose` (la del pivote en
   * este fotograma). Da pasos fijos mientras quepan; la consola se interpola entre su pose del
   * fotograma anterior y esta para cada paso, y la parte que sobra queda para el siguiente.
   */
  step(dt, pose) {
    if (!(dt > 0)) return;
    const start = this.clock;
    this.clock += dt;
    // Si la consola gira deprisa, cada paso se parte en subpasos para que el agujero no avance
    // más de LUG_STEP en cada uno.
    _a.copy(this.lug).applyQuaternion(this.from.quaternion).add(this.from.position);
    _b.copy(this.lug).applyQuaternion(pose.quaternion).add(pose.position);
    const perStep = (_a.distanceTo(_b) * STEP) / dt;
    const needed = Math.ceil(perStep / LUG_STEP);
    const pending = Math.min(MAX_STEPS, Math.floor((this.clock - this.time) / STEP + 1e-9));
    const sub = Math.max(1, Math.min(MAX_SUBSTEPS, needed, Math.floor(MAX_WORLD_STEPS / Math.max(1, pending))));
    this.world.timestep = STEP / sub;
    this.#measure(dt, pose);
    let steps = 0;
    while (this.time + STEP <= this.clock + 1e-9) {
      if (steps++ === MAX_STEPS) {
        this.time = this.clock; // fotograma atascado: se pierde el resto, no se acelera la consola
        break;
      }
      for (let s = 1; s <= sub; s++) {
        const u = Math.min(1, (this.time + (STEP * s) / sub - start) / dt);
        _q.slerpQuaternions(this.from.quaternion, pose.quaternion, u);
        this.#gravityAt(_q);
        this.#damp(STEP / sub);
        this.world.step();
        this.#contain();
      }
      this.time += STEP;
      const swap = this.prev;
      this.prev = this.curr;
      this.curr = swap;
      this.#capture(this.curr);
    }
    this.alpha = Math.min(1, (this.clock - this.time) / STEP);
    this.from.position.copy(pose.position);
    this.from.quaternion.copy(pose.quaternion);
  }

  /**
   * Pose para dibujar la pieza `k` con la consola en `pose`: la de la simulación interpolada entre
   * los dos últimos pasos en el marco de la consola (va un paso por detrás, ~4 ms, solo en el
   * movimiento relativo).
   */
  poseOf(k, pose, position, quaternion) {
    const a = this.prev;
    const b = this.curr;
    const i = k * 7;
    const t = this.alpha;
    position.set(a[i] + (b[i] - a[i]) * t, a[i + 1] + (b[i + 1] - a[i + 1]) * t, a[i + 2] + (b[i + 2] - a[i + 2]) * t);
    _q.set(a[i + 3], a[i + 4], a[i + 5], a[i + 6]);
    _r.set(b[i + 3], b[i + 4], b[i + 5], b[i + 6]);
    quaternion.slerpQuaternions(_q, _r, t).premultiply(pose.quaternion);
    position.applyQuaternion(pose.quaternion).add(pose.position);
  }

  /** Separación máxima (unidades) entre los dos anclajes de cada articulación. */
  jointError() {
    let worst = 0;
    const pa = new Vector3();
    const pb = new Vector3();
    for (const { a, b, anchorA, anchorB } of this.joints) {
      pa.copy(anchorA).applyQuaternion(a.rotation()).add(a.translation());
      pb.copy(anchorB).applyQuaternion(b.rotation()).add(b.translation());
      worst = Math.max(worst, pa.distanceTo(pb));
    }
    return worst;
  }

  dispose() {
    this.world.free();
    this.items = [];
    this.joints = [];
  }
}
