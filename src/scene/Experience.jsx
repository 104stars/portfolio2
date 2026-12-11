// Contenido del <Canvas>: reloj y orden del fotograma, escenario, reproductor de música, pantalla
// del PSP, el propio PSP (se suspende mientras carga) y el post-proceso, que dibuja cada fotograma
// al final.
import { Suspense, memo } from "react";
import { MusicPlayback } from "../audio/MusicPlayback.jsx";
import { ScreenProvider } from "../screen/ScreenProvider.jsx";
import { FrameLoop } from "./FrameLoop.jsx";
import { Psp } from "./psp/Psp.jsx";
import { SceneWarmup } from "./SceneWarmup.jsx";
import { PostProcessing } from "./stage/PostProcessing.jsx";
import { Stage } from "./stage/Stage.jsx";

export const Experience = memo(function Experience() {
  return (
    <FrameLoop>
      <MusicPlayback />
      <Stage>
        <ScreenProvider>
          <Suspense fallback={null}>
            <Psp />
            <SceneWarmup />
          </Suspense>
        </ScreenProvider>
        <PostProcessing />
      </Stage>
    </FrameLoop>
  );
});
