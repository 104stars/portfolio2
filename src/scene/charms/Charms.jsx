// Llavero de charms colgado del agujero de la correa del PSP, con física de Rapier: se balancea,
// choca y se enreda con el movimiento real de la consola (entrada, flotación, paralaje y giros).
// Se monta dentro de <Psp>, que pide Rapier a la vez que el modelo.
import { useThree } from "@react-three/fiber";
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

function createCharms(RAPIER, psp, pivot, scene) {
  const pose = readPose(pivot, { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3() });
  const collider = consoleCollider(psp.root, ringCenter(), COLLIDER_RADIUS);
  const physics = new CharmPhysics(RAPIER, { collider, pose });
  const materials = createCharmMaterials(scene.environment);
  const group = new THREE.Group();
  group.name = "Charms";
  const objects = physics.items.map(({ part }) => {
    const object = part.build(materials);
    object.name = part.name;
    group.add(object);
    return object;
  });

  // Cada pieza en la pose que da la física para la consola en su pose de este fotograma (paso fijo
  // interpolado): así el llavero va pegado al agujero aunque la simulación avance a otro ritmo.
  const sync = () => objects.forEach((object, k) => physics.poseOf(k, pose, object.position, object.quaternion));
  sync();

  return {
    group,
    physics,
    update(dt) {
      materials.update(scene.environment);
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
  const scene = useThree((s) => s.scene);
  // Se crea en el efecto (no en el estado) para que cada montaje tenga su propio mundo: al recargar
  // en caliente React desmonta y vuelve a montar, y un mundo ya liberado no se puede reutilizar.
  const [charms, setCharms] = useState(null);

  useTick((dt) => charms?.update(dt), FRAME.charms);

  useEffect(() => {
    const created = createCharms(RAPIER, psp, rig.pivot, scene);
    setCharms(created);
    if (import.meta.env.DEV) window.__pspCharms = created;
    return () => {
      created.dispose();
      if (import.meta.env.DEV && window.__pspCharms === created) delete window.__pspCharms;
    };
  }, [RAPIER, psp, rig, scene]);

  return charms && <primitive object={charms.group} />;
}
