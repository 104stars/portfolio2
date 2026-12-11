// Entorno IBL: el estudio fotográfico de lighting-studio.js horneado con PMREM (coste por
// fotograma: cero). Para ajustarlo en caliente: modifica `stage.studio` y llama a
// `stage.rebakeEnvironment()`.
import { useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import { STUDIO, bakeStudio } from "./lighting-studio.js";
import { useStage } from "./context.js";

/** Multiplica todo el IBL (cuerpo y vidrio de la pantalla); la luz emisiva no se ve afectada. */
const ENVIRONMENT_INTENSITY = 1.35;

export function StudioEnvironment({ studio = STUDIO, intensity = ENVIRONMENT_INTENSITY }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const stage = useStage();

  useLayoutEffect(() => {
    let target = null;
    const bake = () => {
      const previous = target;
      target = bakeStudio(gl, stage.studio);
      scene.environment = target.texture;
      previous?.dispose();
    };
    stage.studio = studio;
    stage.rebakeEnvironment = bake;
    scene.environmentIntensity = intensity;
    bake();
    return () => {
      scene.environment = null;
      target?.dispose();
    };
  }, [gl, scene, stage, studio, intensity]);

  return null;
}
