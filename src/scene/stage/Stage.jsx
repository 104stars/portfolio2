// Escenario del PSP: tono y exposición, encuadre de la cámara, fondo, estudio de luces (entorno IBL
// + luces directas) y sombra de contacto. Comparte sus servicios con el resto de la escena por
// StageContext (context.js).
import { useState } from "react";
import { Background } from "./Background.jsx";
import { CameraFraming } from "./CameraFraming.jsx";
import { ContactShadow } from "./ContactShadow.jsx";
import { StageContext, createStage } from "./context.js";
import { Lights } from "./Lights.jsx";
import { Particles } from "./Particles.jsx";
import { StudioEnvironment } from "./StudioEnvironment.jsx";
import { ToneMapping } from "./ToneMapping.jsx";

export function Stage({ children }) {
  const [stage] = useState(createStage);

  return (
    <StageContext value={stage}>
      <ToneMapping />
      <CameraFraming framing={stage.framing} />
      <Background />
      <Particles />
      <StudioEnvironment />
      <Lights />
      <ContactShadow />
      {children}
    </StageContext>
  );
}
