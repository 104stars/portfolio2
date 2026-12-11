// Post-proceso y render del fotograma: MRT con la salida emisiva -> bloom solo de lo que emite luz
// (la pantalla) + viñeta + grano. Con los efectos apagados (ajuste "Efectos de luz") se dibuja la
// escena tal cual. Es el último sistema del fotograma (FRAME.render).
import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import { emissive, mrt, output, pass, renderOutput, uniform } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { filmGrain, vignette } from "../../shaders/post-grade.js";
import { useSettings } from "../../state/settings.js";
import { FRAME, useTick } from "../frame.js";
import { useStage } from "./context.js";

/** Bloom con la pantalla encendida del todo (se escala con su encendido, stage.screenPower). */
const BLOOM = { strength: 0.17, radius: 0.45, threshold: 0.22 };

function createPipeline(renderer, scene, camera, { vignetteStrength, grainAmount }) {
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, emissive }));
  const color = scenePass.getTextureNode("output");
  const glow = scenePass.getTextureNode("emissive");
  const bloomPass = bloom(glow, BLOOM.strength, BLOOM.radius, BLOOM.threshold);
  const hdr = vignette(color.add(bloomPass), vignetteStrength);
  // Tone mapping + sRGB explícitos para aplicar el grano en espacio de pantalla.
  const ldr = filmGrain(renderOutput(hdr), grainAmount);
  const pipeline = new THREE.RenderPipeline(renderer, ldr);
  pipeline.outputColorTransform = false;
  return { pipeline, bloom: bloomPass };
}

/**
 * @param {object} props
 * @param {number} [props.vignette] fuerza de la viñeta
 * @param {number} [props.grain] cantidad de grano
 */
export function PostProcessing({ vignette: vignetteValue = 0.2, grain = 0.016 }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const stage = useStage();

  const fx = useMemo(() => {
    const uniforms = { vignetteStrength: uniform(vignetteValue), grainAmount: uniform(grain) };
    return { ...uniforms, ...createPipeline(gl, scene, camera, uniforms) };
  }, [gl, scene, camera]); // viñeta y grano cambian abajo sin recrear el pipeline

  useEffect(() => {
    fx.vignetteStrength.value = vignetteValue;
    fx.grainAmount.value = grain;
  }, [fx, vignetteValue, grain]);

  useLayoutEffect(() => {
    stage.fx = fx;
    stage.render = () => {
      if (useSettings.getState().fx) fx.pipeline.render();
      else gl.render(scene, camera);
    };
    return () => {
      stage.render = () => {};
      stage.fx = null;
      fx.pipeline.dispose();
    };
  }, [fx, gl, scene, camera, stage]);

  useTick(() => {
    fx.bloom.strength.value = BLOOM.strength * stage.screenPower.value;
    stage.render();
  }, FRAME.render);

  return null;
}
