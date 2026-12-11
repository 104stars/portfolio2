// Llavero de charms colgado del agujero de la correa del PSP, con física de Rapier: se balancea,
// choca y se enreda con el movimiento real de la consola (entrada, flotación, paralaje y giros).
// Se monta dentro de <Psp>, que pide Rapier a la vez que el modelo.
import { use, useEffect, useState } from "react";
import * as THREE from "three/webgpu";
import { resource } from "../../utils/resource.js";
import { FRAME, useTick } from "../frame.js";
import { ringCenter } from "./bundle.js";
import { consoleCollider } from "./consoleCollider.js";
import { createCharmMaterials } from "./materials.js";
import { COLLIDER_RADIUS, CharmPhysics } from "./physics.js";

/** Rapier (WASM, ~1,7 MB con gzip): una sola carga e inicialización. */
export const loadRapier = () =>
  resource("rapier", async () => {
    const mod = await import("@dimforge/rapier3d-compat");
    const RAPIER = mod.default ?? mod;
    await RAPIER.init();
    return RAPIER;
  });

/** Pose del pivote de la consola en el mundo. */
function readPose(pivot, out) {
  pivot.updateWorldMatrix(true, false);
  pivot.matrixWorld.decompose(out.position, out.quaternion, out.scale);
  return out;
}

function createCharms(RAPIER, psp, pivot) {
  const pose = readPose(pivot, { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3() });
  const collider = consoleCollider(psp.root, ringCenter(), COLLIDER_RADIUS);
  const physics = new CharmPhysics(RAPIER, { collider, pose });
  const materials = createCharmMaterials();
  const group = new THREE.Group();
  group.name = "Charms";
  const views = physics.items.map(({ part, body }) => {
    const object = part.build(materials);
    object.name = part.name;
    group.add(object);
    return { object, body };
  });

  const sync = () => {
    for (const { object, body } of views) {
      const t = body.translation();
      const r = body.rotation();
      object.position.set(t.x, t.y, t.z);
      object.quaternion.set(r.x, r.y, r.z, r.w);
    }
  };
  sync();

  return {
    group,
    physics,
    update(dt) {
      physics.step(dt, readPose(pivot, pose));
      sync();
    },
    dispose() {
      physics.dispose();
      materials.dispose();
      group.traverse((o) => o.geometry?.dispose());
    },
  };
}

/**
 * @param {object} props
 * @param {object} props.psp  partes del modelo (loadPsp)
 * @param {import("../psp/rig.js").ModelRig} props.rig  su pivote ya tiene la pose inicial
 */
export function Charms({ psp, rig }) {
  const RAPIER = use(loadRapier());
  const [charms] = useState(() => createCharms(RAPIER, psp, rig.pivot));

  useTick((dt) => charms.update(dt), FRAME.charms);

  useEffect(() => {
    if (import.meta.env.DEV) window.__pspCharms = charms;
    return () => {
      charms.dispose();
      if (import.meta.env.DEV) delete window.__pspCharms;
    };
  }, [charms]);

  return <primitive object={charms.group} />;
}
