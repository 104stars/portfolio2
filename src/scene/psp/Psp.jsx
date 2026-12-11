// El PSP: carga el modelo y monta sus sistemas (movimiento, botones, teclado y mando, puntero y
// cambio de color), conectados a la pantalla y al sonido, y el llavero de charms que cuelga de
// él. Se suspende hasta tener el modelo, las fuentes de la interfaz y la física (Rapier).
import { useThree } from "@react-three/fiber";
import { use, useEffect, useLayoutEffect, useState } from "react";
import { useSound } from "../../audio/SoundProvider.jsx";
import { useInput } from "../../input/useInput.js";
import { useScreen } from "../../screen/ScreenProvider.jsx";
import { useAppState } from "../../state/app.js";
import { useSettings } from "../../state/settings.js";
import { REDUCED_MOTION } from "../../utils/motion.js";
import { fontsReady, resource } from "../../utils/resource.js";
import { Charms, loadRapier } from "../charms/Charms.jsx";
import { FRAME, useTick } from "../frame.js";
import { useStage } from "../stage/context.js";
import { createConsoleActions } from "./actions.js";
import { ButtonRig } from "./buttons.js";
import { loadPSP } from "./loadPsp.js";
import { ModelRig } from "./rig.js";
import { useDevHandle } from "./useDevHandle.js";
import { usePointerControls } from "./usePointerControls.js";

/** Modelo preparado con `npm run model` (index.html lo precarga). */
const MODEL_URL = "/models/psp.glb";

/** Parte del progreso de la carga que corresponde a descargar el modelo (el resto es compilar). */
const MODEL_PROGRESS = 0.9;

export function Psp() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const stage = useStage();
  const screen = useScreen();
  const { sfx } = useSound();
  const loaded = useAppState((s) => s.loaded);

  // Fuentes y modelo se piden a la vez; el componente espera a los dos.
  const fonts = fontsReady();
  const model = resource(MODEL_URL, () =>
    loadPSP(MODEL_URL, {
      renderer: gl,
      onProgress: (p) => useAppState.getState().setProgress(p * MODEL_PROGRESS),
      colorway: { index: useSettings.getState().colorway, reducedMotion: REDUCED_MOTION, tint: stage.themeColor },
    }),
  );
  loadRapier(); // física de los charms: se descarga a la vez que el modelo
  use(fonts);
  const psp = use(model);

  const [systems] = useState(() => {
    const rig = new ModelRig({ camera, stage, screenCenter: psp.screenCenter, reducedMotion: REDUCED_MOTION });
    rig.update(0); // primera pose (la de la intro): los charms cuelgan desde ella
    const actions = createConsoleActions({ screen, rig, colorway: psp.colorway, sfx });
    // Los botones también son las teclas de DOOM mientras se juega (Doom ignora los que no usa y
    // suelta todo al salir; ver src/game/doom.js).
    const { doom } = screen;
    const buttons = new ButtonRig(psp.buttons, actions.onAction, {
      onPress: (name) => {
        sfx.play("press");
        if (useAppState.getState().game === "doom") doom.press(name);
      },
      onRelease: (name) => {
        sfx.play("release");
        doom.release(name);
      },
    });
    const unlockAudio = () => sfx.unlock();
    return { rig, actions, buttons, unlockAudio };
  });
  const { rig, actions, buttons, unlockAudio } = systems;

  // Abrir un juego acerca la cámara a la pantalla; al cerrarlo, vuelve al encuadre completo.
  useEffect(
    () =>
      useAppState.subscribe((s, prev) => {
        if (!!s.game !== !!prev.game) rig.zoomTarget = s.game ? 1 : 0;
      }),
    [rig],
  );

  useLayoutEffect(() => {
    psp.screen.material = screen.material;
    screen.setEventHandler(actions.onUiEvent);
  }, [psp, screen, actions]);

  useInput(buttons, unlockAudio);
  usePointerControls(
    { canvas: gl.domElement, camera, buttons, screenMesh: psp.screen, xmb: screen.xmb, rig, onFirstInteraction: unlockAudio },
    loaded,
  );
  useDevHandle({ psp, rig, buttons, screen });

  useTick((dt) => buttons.update(dt), FRAME.buttons);
  useTick((dt) => psp.colorway.update(dt), FRAME.colorway);
  useTick((dt) => rig.update(dt), FRAME.rig);
  // Después de mover la consola, para que la pintura no vaya un fotograma por detrás.
  useTick(() => psp.colorway.sync(), FRAME.colorwaySync);

  return (
    <>
      <primitive object={rig.pivot}>
        <primitive object={psp.root} />
      </primitive>
      <Charms psp={psp} rig={rig} />
    </>
  );
}
