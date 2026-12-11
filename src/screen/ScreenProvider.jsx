// Crea la pantalla del PSP (interfaz + textura + material) en cuanto hay renderer, sin esperar al
// modelo: así las imágenes de la interfaz se cargan mientras llega el GLB. La comparte por
// contexto y la anima cada fotograma (encendido, uniforms, redibujo de la interfaz).
import { useThree } from "@react-three/fiber";
import { createContext, use, useState } from "react";
import { useSound } from "../audio/SoundProvider.jsx";
import { FRAME, useClock, useTick } from "../scene/frame.js";
import { useStage } from "../scene/stage/context.js";
import { createScreenLabels } from "./labels.js";
import { Screen, uiScaleFor } from "./screen.js";

const ScreenContext = createContext(null);

/** @returns {Screen} */
export const useScreen = () => use(ScreenContext);

export function ScreenProvider({ children }) {
  const gl = useThree((s) => s.gl);
  const stage = useStage();
  const clock = useClock();
  const { sfx, music } = useSound();

  const [screen] = useState(() => {
    const scale = uiScaleFor(innerWidth);
    const labels = createScreenLabels({ renderer: gl, clock, uiScale: scale });
    return new Screen({ renderer: gl, stage, music, sfx, labels, scale });
  });

  useTick(() => screen.checkPowerOn(clock.elapsed), FRAME.power);
  useTick((dt) => screen.update(dt), FRAME.screen);

  return <ScreenContext value={screen}>{children}</ScreenContext>;
}
