// La página: la escena 3D a pantalla completa y, encima, los overlays del DOM (carga, marca,
// controles y créditos) más el contenido para lectores de pantalla.
import { SoundProvider } from "./audio/SoundProvider.jsx";
import { AccessibleContent } from "./components/AccessibleContent.jsx";
import { Announcer } from "./components/Announcer.jsx";
import { Brand } from "./components/Brand.jsx";
import { CreditsMenu } from "./components/CreditsMenu.jsx";
import { Loader } from "./components/Loader.jsx";
import { ControlsMenu } from "./components/controls/ControlsMenu.jsx";
import { useBodyClasses } from "./hooks/useBodyClasses.js";
import { Scene } from "./scene/Scene.jsx";

export function App() {
  useBodyClasses();

  return (
    <SoundProvider>
      <Scene />
      <Loader />
      <Brand />
      <ControlsMenu />
      <CreditsMenu />
      <Announcer />
      <AccessibleContent />
    </SoundProvider>
  );
}
