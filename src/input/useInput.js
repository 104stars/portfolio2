// Teclado y mando conectados a los botones del PSP mientras el componente esté montado. El mando
// se sondea una vez por fotograma (FRAME.input).
import { useEffect, useRef } from "react";
import { FRAME, useTick } from "../scene/frame.js";
import { Input } from "./input.js";

/**
 * @param {import("../scene/psp/buttons.js").ButtonRig} buttons
 * @param {() => void} onFirstInteraction  desbloquea el audio
 */
export function useInput(buttons, onFirstInteraction) {
  const input = useRef(null);

  useEffect(() => {
    const current = new Input(buttons, { onFirstInteraction });
    input.current = current;
    return () => {
      current.dispose();
      input.current = null;
    };
  }, [buttons, onFirstInteraction]);

  useTick(() => input.current?.update(), FRAME.input);
}
