// Laboratorio de resinas para la estrella puffy: cuatro copias de la estrella del llavero (misma
// pieza de parts.js: malla, anilla de salto, colisionador y masa) colgadas de una barra, cada una
// con una resina distinta. Mismo estudio de luces que el portafolio. Se gira con la cámara orbital y
// las estrellas se pueden agarrar y soltar con el ratón.
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import * as THREE from "three/webgpu";
import { emissive, mrt, output, pass, renderOutput } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { loopGeometry, mm } from "../scene/charms/geometry.js";
import { createCharmMaterials } from "../scene/charms/materials.js";
import { JUMP_RING, PUFFY_STAR, createCharm } from "../scene/charms/parts.js";
import { BODY, DAMPING, GRAVITY, LIMITS, MIN_MASS, STICTION, slow } from "../scene/charms/physics.js";
import { Background } from "../scene/stage/Background.jsx";
import { Lights } from "../scene/stage/Lights.jsx";
import { StudioEnvironment } from "../scene/stage/StudioEnvironment.jsx";
import { ToneMapping } from "../scene/stage/ToneMapping.jsx";
import { StageContext, createStage } from "../scene/stage/context.js";
import { createResin } from "./resins.js";

export const VARIANTS = [
  { id: "glitter", name: "Purpurina" },
  { id: "galaxy", name: "Galaxia" },
  { id: "liquid", name: "Líquido" },
  { id: "nebula", name: "Nebulosa" },
];
const SPACING = mm(16);
const BAR_Y = 0.02;
const BAR_R = mm(0.6);
const STEP = 1 / 240;
/** Tope del balanceo a los lados (rad): 60°, 1 mm antes de tocar la barra. */
const SIDE_SWING = 1.05;

/** Puente entre la interfaz (HTML) y la escena. */
export const lab = { focus: () => {}, shake: () => {}, home: () => {} };

/** Forma de Rapier para un colisionador de parts.js. */
function shapeDesc(R, spec) {
  switch (spec.type) {
    case "ball":
      return R.ColliderDesc.ball(spec.radius);
    case "roundCuboid":
      return R.ColliderDesc.roundCuboid(...spec.half, spec.radius);
    case "hull":
      return R.ColliderDesc.convexHull(new Float32Array(spec.points));
    default:
      throw new Error(`laboratorio: colisionador ${spec.type} no soportado`);
  }
}

function createLab(R, scene) {
  const world = new R.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = STEP;
  const materials = createCharmMaterials(scene.environment);
  const group = new THREE.Group();

  // Barra de acero y, en cada puesto, una anilla de salto (plano YZ) de la que cuelga la del charm
  // (plano XY), como en el llavero. La barra es un cuerpo cinemático: se puede agarrar y mover, y
  // "Sacudir" la agita (como sacudir el llavero desde arriba; con la barra quieta las estrellas
  // solo pueden balancearse).
  const span = SPACING * (VARIANTS.length - 1) + mm(14);
  const rigGroup = new THREE.Group();
  group.add(rigGroup);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(BAR_R, BAR_R, span, 24).rotateZ(Math.PI / 2), materials.steel);
  bar.position.y = BAR_Y;
  rigGroup.add(bar);
  const rigBody = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
  // la barra también choca: al lanzar una estrella hacia arriba no la atraviesa
  world.createCollider(
    R.ColliderDesc.capsule(span / 2, BAR_R)
      .setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 })
      .setTranslation(0, BAR_Y, 0),
    rigBody,
  );
  const ringCenterY = BAR_Y - JUMP_RING.innerW / 2 + BAR_R;
  const anchorY = ringCenterY - JUMP_RING.innerW / 2;

  const stations = VARIANTS.map((variant, i) => {
    const x = (i - (VARIANTS.length - 1) / 2) * SPACING;
    const ring = new THREE.Mesh(loopGeometry({ ...JUMP_RING, samples: 40, sides: 12 }).rotateY(Math.PI / 2), materials.steel);
    ring.position.set(x, ringCenterY, 0);
    rigGroup.add(ring);

    const part = createCharm("puffyStar");
    const resin = createResin(variant.id, PUFFY_STAR);
    const object = part.build({ ...materials, jelly: resin.material });
    object.add(resin.extras);
    // la carcasa transparente se dibuja después de lo que lleva dentro
    object.traverse((o) => {
      if (o.material === resin.material && resin.material.transparent) o.renderOrder = 2;
    });
    group.add(object);

    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(x, anchorY - part.top, 0)
        .setLinearDamping(BODY.linearDamping)
        .setAngularDamping(BODY.angularDamping)
        .setCcdEnabled(true),
    );
    const mass = Math.max(part.mass, MIN_MASS.charm) / part.colliders.length;
    for (const spec of part.colliders) {
      world.createCollider(shapeDesc(R, spec).setMass(mass).setFriction(BODY.friction).setRestitution(BODY.restitution), body);
    }
    // Rótula con los mismos topes que en el llavero (physics.js): casi nada hacia delante y atrás
    // (X) y medio radián de giro sobre sí misma (Y). A izquierda y derecha (Z) en el llavero es
    // libre; aquí la rótula está justo debajo de la barra y a 68° la estrella ya la toca: el contacto
    // y la rótula se peleaban junto al eje y la estrella salía girando a cientos de rad/s.
    const joint = world.createImpulseJoint(R.JointData.spherical({ x, y: anchorY, z: 0 }, { x: 0, y: part.top, z: 0 }), rigBody, body, true);
    joint.setContactsEnabled(false);
    joint.rawSet.jointSetLimits(joint.handle, R.JointAxis.AngX, -LIMITS.charm.swing, LIMITS.charm.swing);
    joint.rawSet.jointSetLimits(joint.handle, R.JointAxis.AngY, -LIMITS.charm.twist, LIMITS.charm.twist);
    joint.rawSet.jointSetLimits(joint.handle, R.JointAxis.AngZ, -SIDE_SWING, SIDE_SWING);
    const pivotLocal = new THREE.Vector3(x, anchorY, 0);
    return { variant, object, body, resin, x, pivot: pivotLocal.clone(), pivotLocal, joint, part };
  });

  // Movimiento de la barra: sigue al puntero con un muelle crítico (aceleraciones finitas aunque
  // el ratón salte) y, al sacudir, se le suma una sacudida de forma conocida.
  const RIG = { frequency: 5 };
  const SHAKE = { duration: 0.9, amplitude: mm(2.5), frequency: 7 };
  const rig = {
    target: new THREE.Vector3(),
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    at: new THREE.Vector3(),
    prev: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    shake: -1,
  };
  const rigW = 2 * Math.PI * RIG.frequency;
  const moveRig = (h) => {
    rig.vel.addScaledVector(rig.target.clone().sub(rig.pos), rigW * rigW * h).multiplyScalar(1 / (1 + 2 * rigW * h));
    rig.pos.addScaledVector(rig.vel, h);
    rig.prev.copy(rig.at);
    rig.at.copy(rig.pos);
    if (rig.shake >= 0) {
      const t = rig.shake;
      const env = Math.sin((Math.PI * t) / SHAKE.duration) ** 2;
      const w = 2 * Math.PI * SHAKE.frequency;
      const A = SHAKE.amplitude * env;
      rig.at.x += A * Math.sin(w * t);
      rig.at.y += A * Math.sin(1.5 * w * t + 1);
      rig.at.z += A * 0.3 * Math.sin(1.3 * w * t);
      rig.shake += h;
      if (rig.shake > SHAKE.duration) rig.shake = -1;
    }
    rig.velocity.copy(rig.at).sub(rig.prev).divideScalar(h);
    rigBody.setNextKinematicTranslation(rig.at);
    for (const s of stations) s.pivot.copy(s.pivotLocal).add(rig.at);
  };

  // Agarre con el ratón: un muelle blando implícito (como el "mouse joint" de Box2D) del punto
  // agarrado al puntero.
  // - Implícito y con la masa efectiva del punto (masa + inercia de giro con su brazo): estable
  //   con cualquier rigidez. Con un muelle explícito calculado con la masa entera, en un punto
  //   alejado del centro la masa que se nota es ~4 veces menor, la amortiguación quedaba en el
  //   límite de estabilidad y metía energía: la estrella salía girando a cientos de rad/s.
  // - El punto agarrado solo puede estar a su distancia de la rótula: el puntero se proyecta sobre
  //   esa esfera, así el muelle no tira contra la rótula.
  // - Fuerza con tope (GRIP.max veces su peso) y algo de freno al giro: unos dedos que la sujetan.
  const GRIP = { frequency: 6, damping: 1, max: 8, spinDamping: 8 };
  const grab = { station: null, local: new THREE.Vector3(), target: new THREE.Vector3() };
  const p = new THREE.Vector3();
  const arm = new THREE.Vector3();
  const vp = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const J = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const K = new THREE.Matrix3();
  const Iinv = new THREE.Matrix3();
  const rx = new THREE.Matrix3();
  const omega = 2 * Math.PI * GRIP.frequency;
  const a = STEP * omega * (2 * GRIP.damping + STEP * omega);
  const biasRate = omega / (2 * GRIP.damping + STEP * omega);
  const massScale = a / (1 + a);
  const spinKeep = Math.exp(-GRIP.spinDamping * STEP);
  const pull = (s) => {
    const b = s.body;
    const t = b.translation();
    const r = b.rotation();
    const c = b.worldCom();
    q.set(r.x, r.y, r.z, r.w);
    p.copy(grab.local).applyQuaternion(q).add(J.set(t.x, t.y, t.z));
    arm.set(p.x - c.x, p.y - c.y, p.z - c.z);
    goal.copy(grab.target).sub(s.pivot).setLength(p.distanceTo(s.pivot)).add(s.pivot);
    const lv = b.linvel();
    const av = b.angvel();
    vp.set(av.x, av.y, av.z).cross(arm).add(J.set(lv.x, lv.y, lv.z));
    // K = 1/m · I - [r]x · I⁻¹ · [r]x : cuánto cambia la velocidad del punto por unidad de impulso
    const e = b.effectiveWorldInvInertia().elements; // m11 m12 m13 m22 m23 m33
    Iinv.set(e[0], e[1], e[2], e[1], e[3], e[4], e[2], e[4], e[5]);
    rx.set(0, -arm.z, arm.y, arm.z, 0, -arm.x, -arm.y, arm.x, 0);
    K.multiplyMatrices(rx, Iinv).multiply(rx);
    const im = 1 / b.mass();
    const k = K.elements;
    for (let i = 0; i < 9; i++) k[i] = -k[i];
    k[0] += im;
    k[4] += im;
    k[8] += im;
    K.invert();
    // impulso = -escala · K⁻¹ · (velocidad del punto + bias · error)
    J.copy(p).sub(goal).multiplyScalar(biasRate).add(vp).applyMatrix3(K).multiplyScalar(-massScale);
    J.clampLength(0, b.mass() * GRAVITY * GRIP.max * STEP);
    b.applyImpulseAtPoint({ x: J.x, y: J.y, z: J.z }, { x: p.x, y: p.y, z: p.z }, true);
    const w = b.angvel();
    b.setAngvel({ x: w.x * spinKeep, y: w.y * spinKeep, z: w.z * spinKeep }, true);
  };

  // Amortiguación como #damp en physics.js, respecto a la barra (que solo se traslada):
  // proporcional (DAMPING) más rozamiento seco (STICTION); el balanceo se apaga y acaba parándose.
  // La barra sí arrastra a las estrellas.
  const lin = new THREE.Vector3();
  const ang = new THREE.Vector3();
  const damp = (b, h) => {
    const keep = Math.exp(-DAMPING * h);
    const lv = b.linvel();
    const av = b.angvel();
    lin.set(lv.x, lv.y, lv.z).sub(rig.velocity);
    ang.set(av.x, av.y, av.z);
    lin.multiplyScalar(slow(lin.length() * keep, STICTION.linear * h, STICTION.linearFade) * keep);
    ang.multiplyScalar(slow(ang.length() * keep, STICTION.angular * h, STICTION.angularFade) * keep);
    b.setLinvel(lin.add(rig.velocity), false);
    b.setAngvel(ang, false);
  };

  let acc = 0;
  let disposed = false;
  return {
    world,
    group,
    rigGroup,
    rig,
    stations,
    grab,
    shake() {
      rig.shake = 0;
    },
    step(dt) {
      // tras liberar el mundo (recarga en caliente) aún puede llegar un fotograma
      if (disposed) return;
      acc = Math.min(acc + dt, 0.1);
      while (acc >= STEP) {
        moveRig(STEP);
        for (const s of stations) damp(s.body, STEP);
        if (grab.station) pull(grab.station);
        world.step();
        acc -= STEP;
      }
      rigGroup.position.copy(rig.at);
      for (const s of stations) {
        const t = s.body.translation();
        const r = s.body.rotation();
        s.object.position.set(t.x, t.y, t.z);
        s.object.quaternion.set(r.x, r.y, r.z, r.w);
        s.resin.update(dt, s.body);
      }
    },
    dispose() {
      disposed = true;
      world.free();
      materials.dispose();
      group.traverse((o) => o.geometry?.dispose());
    },
  };
}

function LabScene({ R }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const [labState, setLab] = useState(null);

  useEffect(() => {
    const created = createLab(R, scene);
    setLab(created);
    window.__starLab = created;
    return () => created.dispose();
  }, [R, scene]);

  // Post-proceso: bloom solo de lo que emite luz (la nebulosa), como en el portafolio.
  const pipeline = useMemo(() => {
    const scenePass = pass(scene, camera);
    scenePass.setMRT(mrt({ output, emissive }));
    const color = scenePass.getTextureNode("output");
    const glow = bloom(scenePass.getTextureNode("emissive"), 0.55, 0.4, 0.15);
    const p = new THREE.RenderPipeline(gl, renderOutput(color.add(glow)));
    p.outputColorTransform = false;
    return p;
  }, [gl, scene, camera]);
  useEffect(() => () => pipeline.dispose(), [pipeline]);

  // Cámara orbital y agarre.
  const controls = useMemo(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minDistance = 0.04;
    c.maxDistance = 1.5;
    c.target.set(0, -0.06, 0);
    return c;
  }, [camera, gl]);
  useEffect(() => () => controls.dispose(), [controls]);

  const fly = useMemo(() => ({ active: false, target: new THREE.Vector3(), position: new THREE.Vector3() }), []);

  useLayoutEffect(() => {
    if (!labState) return;
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const plane = new THREE.Plane();
    const setRay = (e) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
    };
    const rigDrag = { active: false, offset: new THREE.Vector3(), point: new THREE.Vector3() };
    const down = (e) => {
      if (e.button !== 0) return;
      setRay(e);
      const hits = ray.intersectObjects(
        labState.stations.map((s) => s.object),
        true,
      );
      if (!hits.length) {
        // la barra o sus anillas: mover el llavero entero
        const barHit = ray.intersectObject(labState.rigGroup, true)[0];
        if (!barHit) return;
        controls.enabled = false;
        fly.active = false;
        plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), barHit.point);
        rigDrag.offset.copy(labState.rig.target).sub(barHit.point);
        rigDrag.active = true;
        el.setPointerCapture(e.pointerId);
        e.stopImmediatePropagation();
        return;
      }
      const station = labState.stations.find((s) => {
        let o = hits[0].object;
        while (o && o !== s.object) o = o.parent;
        return o === s.object;
      });
      if (!station) return;
      controls.enabled = false;
      fly.active = false;
      const b = station.body;
      const t = b.translation();
      const r = b.rotation();
      const point = hits[0].point;
      labState.grab.local
        .copy(point)
        .sub(new THREE.Vector3(t.x, t.y, t.z))
        .applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w).invert());
      labState.grab.target.copy(point);
      plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), point);
      labState.grab.station = station;
      el.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation();
    };
    const move = (e) => {
      if (rigDrag.active) {
        setRay(e);
        if (ray.ray.intersectPlane(plane, rigDrag.point)) labState.rig.target.copy(rigDrag.point).add(rigDrag.offset);
        return;
      }
      if (!labState.grab.station) return;
      setRay(e);
      ray.ray.intersectPlane(plane, labState.grab.target);
    };
    const up = (e) => {
      if (!labState.grab.station && !rigDrag.active) return;
      labState.grab.station = null;
      rigDrag.active = false;
      controls.enabled = true;
      el.releasePointerCapture?.(e.pointerId);
    };
    // en captura, antes que OrbitControls
    el.addEventListener("pointerdown", down, { capture: true });
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);

    lab.focus = (index) => {
      fly.active = true;
      if (index === null) {
        // que quepan las cuatro a lo ancho, sea cual sea el aspecto de la ventana
        const half = (SPACING * (VARIANTS.length - 1)) / 2 + mm(9);
        const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const d = Math.max(half / (tanV * camera.aspect), mm(20) / tanV) * 1.1;
        fly.target.set(0, -0.06, 0);
        fly.position.set(0, -0.045, d);
        return;
      }
      const s = labState.stations[index];
      const t = s.body.translation();
      fly.target.set(t.x, t.y, t.z);
      fly.position.set(t.x + 0.03, t.y + 0.02, t.z + 0.16);
    };
    lab.shake = () => labState.shake();
    lab.home = () => labState.rig.target.set(0, 0, 0);
    lab.focus(null);
    camera.position.copy(fly.position);
    controls.target.copy(fly.target);
    return () => {
      el.removeEventListener("pointerdown", down, { capture: true });
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [labState, gl, camera, controls, fly]);

  useFrame((_, dt) => {
    if (fly.active) {
      const k = 1 - Math.exp(-dt * 5);
      controls.target.lerp(fly.target, k);
      camera.position.lerp(fly.position, k);
      if (camera.position.distanceTo(fly.position) < 1e-4) fly.active = false;
    }
    controls.update();
    labState?.step(dt);
    pipeline.render();
  }, 1);

  return labState && <primitive object={labState.group} />;
}

export function StarLab({ R }) {
  const [stage] = useState(createStage);
  return (
    <StageContext value={stage}>
      <ToneMapping />
      <Background />
      <StudioEnvironment />
      <Lights />
      <LabScene R={R} />
    </StageContext>
  );
}
