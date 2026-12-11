// Luces directas. El grueso de la iluminación es el entorno horneado (StudioEnvironment); estas
// solo añaden lectura pareja y un poco de modelado. Quedan en `stage.lights` para ajustarlas en
// caliente.
import { useStage } from "./context.js";

export function Lights() {
  const { lights } = useStage();
  /** Ref que guarda la luz en stage.lights[name] mientras está montada. */
  const register = (name) => (light) => {
    lights[name] = light;
    return () => delete lights[name];
  };

  return (
    <>
      {/* Luz general (hemisférica): solo difusa, sin punto de brillo. Da lectura pareja a
          serigrafías, gomas y bordes desde cualquier ángulo sin crear destellos en el plástico ni
          en el vidrio. */}
      <hemisphereLight ref={register("ambient")} args={[0xeef2ff, 0x2a2622, 1.3]} />
      {/* Principal cálida y alta, suave: un toque de modelado y brillo en las cúpulas de los
          botones. El vidrio de la pantalla no la recibe (screen/material.js): no vela la interfaz. */}
      <directionalLight ref={register("key")} args={[0xfff3e6, 1.2]} position={[1.4, 2.4, 3.2]} />
      {/* Relleno frío: abre las sombras del lado izquierdo. */}
      <directionalLight ref={register("fill")} args={[0xdbe6ff, 0.3]} position={[-2.6, 0.5, 2.0]} />
    </>
  );
}
