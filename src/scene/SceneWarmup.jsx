// Prepara el primer fotograma: compila los shaders de toda la escena (y los pases de post-proceso
// dibujando una vez) y espera a que la GPU acabe ese fotograma antes de quitar la pantalla de
// carga y arrancar el bucle. Se monta junto al PSP, cuando ya está todo en la escena.
import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { useAppState } from "../state/app.js";
import { useClock } from "./frame.js";
import { useStage } from "./stage/context.js";

export function SceneWarmup() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const stage = useStage();
  const clock = useClock();

  useEffect(() => {
    const { setProgress, setLoaded, fail } = useAppState.getState();
    let cancelled = false;
    setProgress(0.95, "Preparando");
    const t0 = performance.now();
    gl.compileAsync(scene, camera)
      .then(() => {
        if (cancelled) return;
        stage.render(); // compila también los pases de post-proceso antes de mostrar nada
        // El render solo se ENVÍA: la GPU tarda aún ~2 s en acabarlo (el driver termina de preparar
        // shaders y texturas al usarlos por primera vez). Sin esperar, ese trabajo caía sobre los
        // primeros fotogramas de la intro (uno de ~2 s y la animación a trompicones).
        return gl.backend.device?.queue.onSubmittedWorkDone();
      })
      .then(() => {
        if (cancelled) return;
        if (import.meta.env.DEV) console.info(`[psp] shaders listos en ${Math.round(performance.now() - t0)} ms`);
        clock.reset();
        setLoaded();
      })
      .catch(fail);
    return () => {
      cancelled = true;
    };
  }, [gl, scene, camera, stage, clock]);

  return null;
}
