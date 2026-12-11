// Física del llavero con Rapier. La consola es un cuerpo cinemático que sigue al pivote del rig
// (con su malla real como colisionador); de ella cuelga la anilla partida, de la anilla una anilla
// de salto con una cadena y, a lo largo de la cadena, cada charm con su anilla de salto.
//
// Articulaciones, como en un llavero de verdad:
// - consola → anilla: bisagra sobre el eje de la anilla, por su centro. La anilla rodea la barra
//   del agujero y gira libre en su plano (así la cadena se va siempre abajo), pero no se sale de su
//   sitio ni atraviesa la pestaña.
// - aro → aro (anilla → anilla de salto → eslabones, eslabón → anilla de salto de un charm):
//   bisagra sobre el alambre de abajo del de arriba. Cada aro va a 90° del anterior, así dos
//   bisagras seguidas dejan balancearse en cualquier dirección sin que un aro gire dentro de otro.
// - anilla de salto → charm: rótula en el punto de apoyo.
// Cada articulación tiene un motor de velocidad 0 que hace de rozamiento del metal.
//
// Escala: 1 unidad = 10 cm, así que la gravedad real es 98,1 unidades/s².
//
// Ajustes medidos con una prueba sin navegador (giros, sacudidas y fotogramas de 100 ms):
// - Sin CCD completo: Rapier lleva cada cuerpo al instante del impacto sin mirar las
//   articulaciones, y las cadenas se estiraban hasta 14 mm. El CCD suave (predicción) basta.
// - Contactos más rígidos (240 Hz): los de serie (30 Hz) están pensados para objetos de un metro;
//   en piezas de 7 mm dejaban 0,3-1 mm de solape en reposo.
// - Pasos de 360 Hz: con 240 Hz la cadena (eslabones ligeros que cargan con todos los charms)
//   dejaba eslabones metidos 0,3 mm en los charms de al lado en reposo; con 360 Hz, 0,02 mm.
// - Un colisionador por forma (no compuestos) y la malla de la consola orientada: lo que entra en
//   la carcasa sale por fuera, no se queda dentro.
import { Quaternion, Vector3 } from "three";
import { CHAIN_LINKS, DANGLES, SPLIT_RING, ringCenter, ringInnerRadius } from "./bundle.js";
import { mm } from "./geometry.js";
import { CHAIN_LINK, CHARMS, JUMP_RING, createChainLink, createJumpRing, createSplitRing } from "./parts.js";

export const GRAVITY = 98.1;
/** Paso de la simulación (s): 360 Hz; cada fotograma se divide en pasos iguales cerca de este. */
const SUBSTEP = 1 / 360;
/** Tope de subpasos por fotograma: cubre fotogramas de 44 ms sin alargar el paso. */
const MAX_SUBSTEPS = 16;
/** Segundos que se simula al crear el llavero, para que empiece ya colgando en reposo. */
const SETTLE_SECONDS = 2.5;

/** Radio alrededor del centro de la anilla en el que se recorta la malla de la consola. */
export const COLLIDER_RADIUS = 0.3;

const SOLVER = { iterations: 8, contactFrequency: 240 };
/**
 * Masa mínima de cada pieza (g). Anillas y eslabones reales pesan 0,01-0,016 g, 25 veces menos que
 * un dado, y una pieza tan ligera entre dos pesadas hace que el solver no converja: la cadena se
 * estiraba hasta 1,8 mm en los giros y los charms más ligeros (la estrella, 0,08 g) se quedaban
 * aplastados entre la cadena y los vecinos. Con estas masas la diferencia no se ve.
 */
const MIN_MASS = { chain: 0.2, jump: 0.06, charm: 0.15 };
/** Distancia de predicción del CCD suave (unidades): ~2 mm por subpaso. */
const SOFT_CCD = 0.02;

/**
 * Grupos de colisión: miembros (16 bits altos) y con quién chocan (16 bits bajos). Las anillas de
 * salto solo chocan con la consola: van pegadas a su punto de enganche, junto al eslabón siguiente,
 * y el alfiler de las cuentas se enganchaba en ellas y trababa el llavero. Los eslabones sí chocan
 * con los charms (la cadena cuelga entre ellos y no puede atravesarlos).
 */
const G = { body: 1, ring: 2, jump: 4, link: 8, charm: 16 };
const FILTER = {
  body: G.jump | G.link | G.charm,
  ring: G.link | G.charm,
  jump: G.body,
  link: G.body | G.ring | G.charm,
  charm: G.body | G.ring | G.link | G.charm,
};
const groups = (kind) => (G[kind] << 16) | FILTER[kind];

/** Rozamiento de las articulaciones (amortiguación de su velocidad relativa, 1/s). */
const JOINT_FRICTION = { ring: 1.2, jump: 2.5, link: 2.0, charm: 1.6 };
/** Arrastre del aire y rozamiento de contacto. */
const BODY = { linearDamping: 0.35, angularDamping: 0.5, friction: 0.35, restitution: 0.12 };
/**
 * Inclinación inicial (rad) de anillas de salto y charms hacia su lado, antes de asentarse, para
 * que no empiecen unos dentro de otros ni dentro de la cadena.
 */
const FAN = { jump: 0.5, charm: 0.9 };
/** Distancia al centro del arco donde cuelga una anilla de salto: al lado del aro siguiente. */
const SIDE_OFFSET = (CHAIN_LINK.wire + JUMP_RING.wire) / 2 + mm(0.06);
/**
 * Topes de la rótula de cada charm (rad, ejes de su anilla de salto): hacia delante y atrás (X)
 * y girando sobre sí mismo (Y). Hacia los lados queda libre. Así dos charms del mismo eslabón no
 * caben uno delante del otro y se reparten a los lados de la cadena, como en una foto del
 * llavero, en vez de taparse; la cadena entera sí se balancea hacia delante y atrás.
 */
const CHARM_LIMITS = { swing: 0.15, twist: 0.6 };

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
/** Giro de 90° sobre Y: cada aro cuelga perpendicular al de arriba. */
const TURN = new Quaternion().setFromAxisAngle(Y, Math.PI / 2);
const _p = new Vector3();
const _q = new Quaternion();

/** Pose { position: Vector3, quaternion: Quaternion }. */
const compose = (parent, localPos, localQuat) => ({
  position: localPos.clone().applyQuaternion(parent.quaternion).add(parent.position),
  quaternion: parent.quaternion.clone().multiply(localQuat),
});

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
    this.prev = { position: pose.position.clone(), quaternion: pose.quaternion.clone() };
    /** Piezas simuladas, en orden: { name, kind, part, body }. */
    this.items = [];
    /** Articulaciones con sus anclajes locales (para medir cuánto se separan en las pruebas). */
    this.joints = [];
    this.#build(collider, pose);
    if (settle) this.settle(SETTLE_SECONDS);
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
        .setSoftCcdPrediction(kind === "ring" ? 0 : SOFT_CCD),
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

  #joint(data, a, b, anchorA, anchorB, friction, type, limits) {
    const R = this.R;
    const joint = this.world.createImpulseJoint(data, a, b, true);
    joint.setContactsEnabled(false);
    // Rapier devuelve las rótulas como articulación genérica (sin métodos de motor), así que el
    // motor se configura en el conjunto crudo, como hacen sus propias clases. En una bisagra, el
    // eje libre es AngX del marco de la articulación.
    const axes = type === "spherical" ? [R.JointAxis.AngX, R.JointAxis.AngY, R.JointAxis.AngZ] : [R.JointAxis.AngX];
    for (const axis of axes) {
      joint.rawSet.jointConfigureMotorModel(joint.handle, axis, R.MotorModel.AccelerationBased);
      joint.rawSet.jointConfigureMotorVelocity(joint.handle, axis, 0, friction);
    }
    for (const [axis, limit] of limits ?? []) joint.rawSet.jointSetLimits(joint.handle, axis, -limit, limit);
    this.joints.push({ joint, a, b, anchorA: anchorA.clone(), anchorB: anchorB.clone() });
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
        .setRestitution(0.1)
        .setCollisionGroups(groups("body")),
      this.console,
    );

    // Anilla partida: centro fijo respecto a la consola, gira libre sobre su eje (X).
    const center = new Vector3(...ringCenter());
    const ringPose = compose(pose, center, new Quaternion());
    const ring = this.#addBody("splitRing", createSplitRing(SPLIT_RING), "ring", ringPose);
    this.#joint(R.JointData.revolute(center, { x: 0, y: 0, z: 0 }, X), this.console, ring.body, center, new Vector3(), JOINT_FRICTION.ring, "revolute");
    this.ring = ring;
    this.frame = ringPose;

    // Cadena: anilla de salto abajo de la anilla (bisagra sobre su alambre, que ahí va según Z) y
    // los eslabones, cada uno a 90° del de arriba: los pares dan la cara a la cámara (plano XY de
    // la anilla) y los impares quedan de canto. Orientaciones en el marco de la anilla.
    const turn = (k) => (k % 2 ? TURN.clone() : new Quaternion());
    const chain = [
      this.#hang(ring, new Vector3(0, -ringInnerRadius(), 0), {
        name: "jump:chain",
        part: createJumpRing(),
        kind: "jump",
        q: turn(0),
        axis: Z,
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
        axis: X,
        minMass: MIN_MASS.chain,
      });
      chain.push(link);
    }

    // Charms: cada uno con su anilla de salto, en el arco de abajo de un eslabón de canto, junto
    // al siguiente. Así la anilla de salto queda de cara a la cámara y se balancea a izquierda y
    // derecha sobre el alambre (X del eslabón), y el charm, en rótula y perpendicular a ella,
    // también da la cara. Empiezan inclinados hacia su lado.
    const limits = [
      [R.JointAxis.AngX, CHARM_LIMITS.swing],
      [R.JointAxis.AngY, CHARM_LIMITS.twist],
    ];
    for (const d of DANGLES) {
      if (d.loop % 2 === 0) throw new Error(`charms: ${d.charm} tiene que colgar de un eslabón de canto (impar)`);
      const loop = chain[d.loop];
      const swing = (angle) => new Quaternion().setFromAxisAngle(Z, d.side * angle);
      const jump = this.#hang(loop, new Vector3(...loop.part.hang(d.side * SIDE_OFFSET)), {
        name: `jump:${d.charm}`,
        part: createJumpRing(),
        kind: "jump",
        q: swing(FAN.jump),
        axis: X,
        minMass: MIN_MASS.jump,
      });
      this.#hang(jump, new Vector3(0, jump.part.bottom, 0), {
        name: d.charm,
        part: CHARMS[d.charm](),
        kind: "charm",
        q: swing(FAN.charm),
        limits,
        minMass: MIN_MASS.charm,
      });
    }
  }

  /**
   * Cuelga `part` de `parent` por `anchor` (marco de `parent`), con orientación `q` en el marco de
   * la anilla. Con `axis` (marco de `parent`) la unión es una bisagra sobre ese eje; sin él, rótula
   * con topes opcionales (`limits`: pares [eje, ángulo]).
   */
  #hang(parent, anchor, { name, part, kind, q, axis, limits, minMass }) {
    const R = this.R;
    const t = parent.body.translation();
    const r = parent.body.rotation();
    const parentQuat = new Quaternion(r.x, r.y, r.z, r.w);
    const anchorWorld = anchor.clone().applyQuaternion(parentQuat).add(new Vector3(t.x, t.y, t.z));
    const quaternion = this.frame.quaternion.clone().multiply(q);
    const top = new Vector3(0, part.top, 0);
    const position = anchorWorld.sub(top.clone().applyQuaternion(quaternion));
    const item = this.#addBody(name, part, kind, { position, quaternion }, minMass);
    const friction = JOINT_FRICTION[kind];
    if (axis) {
      // el mismo eje visto desde la pieza nueva (las dos tienen que coincidir al crear la bisagra)
      const own = axis.clone().applyQuaternion(parentQuat).applyQuaternion(quaternion.clone().invert());
      const data = R.JointData.revoluteWithAxes(anchor, top, axis, own);
      this.#joint(data, parent.body, item.body, anchor, top, friction, "revolute");
    } else {
      this.#joint(R.JointData.spherical(anchor, top), parent.body, item.body, anchor, top, friction, "spherical", limits);
    }
    return item;
  }

  // -------------------------------------------------------------------------------------------
  // Simulación
  // -------------------------------------------------------------------------------------------

  /** Simula `seconds` con la consola quieta en su pose actual. */
  settle(seconds) {
    this.world.timestep = SUBSTEP;
    const steps = Math.round(seconds / SUBSTEP);
    for (let i = 0; i < steps; i++) {
      this.console.setNextKinematicTranslation(this.prev.position);
      this.console.setNextKinematicRotation(this.prev.quaternion);
      this.world.step();
    }
  }

  /**
   * Avanza `dt` segundos llevando la consola a `pose` (la del pivote en este fotograma). La
   * trayectoria se interpola en subpasos iguales para que la consola empuje a los charms de forma
   * continua aunque el fotograma sea largo.
   */
  step(dt, pose) {
    if (!(dt > 0)) return;
    const n = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(dt / SUBSTEP - 1e-6)));
    this.world.timestep = dt / n;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      _p.lerpVectors(this.prev.position, pose.position, t);
      _q.slerpQuaternions(this.prev.quaternion, pose.quaternion, t);
      this.console.setNextKinematicTranslation(_p);
      this.console.setNextKinematicRotation(_q);
      this.world.step();
    }
    this.prev.position.copy(pose.position);
    this.prev.quaternion.copy(pose.quaternion);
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
