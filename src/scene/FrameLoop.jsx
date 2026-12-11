// Bucle de fotogramas: da el reloj a la escena y lo avanza el primero en cada fotograma (ver el
// orden en frame.js). Si el equipo no llega, baja la resolución del lienzo.
import { addEffect, useFrame } from "@react-three/fiber";
import { useEffect, useState } from "react";
import { useAppState } from "../state/app.js";
import { ClockContext, FRAME, FrameClock } from "./frame.js";

/** Paso con el que baja la resolución (hasta 1x); el <Canvas> la recibe del store y R3F la aplica. */
const DPR_STEP = 0.25;

export function FrameLoop({ children }) {
  const [clock] = useState(() => new FrameClock());

  useEffect(() => addEffect((timestamp) => (clock.timestamp = timestamp)), [clock]);

  useFrame(() => {
    clock.tick();
    if (!clock.measure()) return;
    const { dpr, setDpr } = useAppState.getState();
    if (dpr > 1) setDpr(Math.max(1, dpr - DPR_STEP));
  }, FRAME.clock);

  return <ClockContext value={clock}>{children}</ClockContext>;
}
