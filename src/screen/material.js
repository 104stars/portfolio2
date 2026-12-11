// Material de nodos (TSL) de la pantalla del PSP.
//
//  emisivo = (fondo del tema + ondas) compuesto con la UI del canvas (alfa premultiplicado)
//            -> panel TFT (nivel de negro, ángulo TN, subpíxeles RGB; src/shaders/lcd.js)
//            x retroiluminación x brillo x encendido  + destello de arranque
//            x transmisión del vidrio (Fresnel) — todo leído con paralaje: el LCD está bajo el vidrio.
//  base    = panel LCD apagado (gris casi negro, semimate)
//  barniz  = vidrio protector (clearcoat): reflejo nítido con huellas, grasa y polvo
//            (src/shaders/material-glass.js). Solo afecta al reflejo, nunca emborrona la imagen.
//
// Al ser emisivo, entra en el MRT "emissive" del pipeline y es lo único que hace bloom.
// Lo crea src/screen/screen.js, que anima sus uniforms en cada fotograma.
import * as THREE from "three/webgpu";
import { Fn, float, mix, texture, uniform, uv, vec2, vec3 } from "three/tsl";
import { backlight, blackLevel, insideDisplay, screenViewDir, tftSubpixels, tnViewingAngle } from "../shaders/lcd.js";
import { createGlassLayer } from "../shaders/material-glass.js";
import { waveTint, xmbBackground, xmbWaves } from "../shaders/xmb.js";
import { ROOM } from "./ui/layout.js";

/** Resolución del panel LCD (la interfaz se dibuja a esta resolución lógica). */
export const LCD_RES = { x: 480, y: 272 };

/** Recuadro del juego dentro del panel: DOOM (640x400, 16:10) a toda la altura y centrado. */
const GAME_RECT = (() => {
  const w = LCD_RES.y * (640 / 400);
  return { x: (LCD_RES.x - w) / 2, y: 0, w, h: LCD_RES.y };
})();

/**
 * `modelTexture`: render del modelo 3D (screen/room.js), que ocupa el recuadro ROOM.
 * `gameTexture`: fotograma del juego en marcha (game/doom.js); se ve en lugar del fondo cuando
 * `uniforms.game` vale 1 y pasa por el mismo panel TFT, retroiluminación y vidrio que la interfaz.
 */
export function createScreenMaterial(uiTexture, modelTexture, gameTexture) {
  const uniforms = {
    time: uniform(0),
    power: uniform(0), // 0 = apagada, 1 = encendida
    brightness: uniform(1),
    waves: uniform(0), // mezcla del fondo animado (0 durante el arranque)
    flash: uniform(0),
    top: uniform(new THREE.Color("#3fa6e0")),
    exposure: uniform(1.0),
    pulse: uniform(0), // energía de graves de la música (0..1): late con las ondas
    bottom: uniform(new THREE.Color("#0a2a8c")),
    model: uniform(0), // visibilidad del modelo 3D (0..1)
    game: uniform(0), // 1 = el juego sustituye al fondo (0..1)
  };

  const aspect = float(LCD_RES.x / LCD_RES.y);
  const glass = createGlassLayer();

  const screenColor = Fn(() => {
    const st = glass.parallax(uv()); // y hacia abajo (convención glTF)
    const p = vec2(st.x.mul(aspect), st.y.oneMinus());

    const bg = xmbBackground(p, aspect, uniforms.top, uniforms.bottom)
      .add(waveTint(uniforms.top).mul(xmbWaves(p, uniforms.time)).mul(uniforms.pulse.mul(0.45).add(1)))
      .mul(uniforms.waves);

    // Modelo 3D: va sobre el fondo y bajo la interfaz (color premultiplicado, fondo transparente).
    const modelUV = st.mul(vec2(LCD_RES.x, LCD_RES.y)).sub(vec2(ROOM.x, ROOM.y)).div(vec2(ROOM.w, ROOM.h));
    const model = texture(modelTexture, modelUV).mul(insideDisplay(modelUV)).mul(uniforms.model);
    const menu = bg.mul(model.a.oneMinus()).add(model.rgb);

    // Juego: letterbox negro alrededor del recuadro (insideDisplay vale 0 fuera de 0..1).
    const gameUV = st.mul(vec2(LCD_RES.x, LCD_RES.y)).sub(vec2(GAME_RECT.x, GAME_RECT.y)).div(vec2(GAME_RECT.w, GAME_RECT.h));
    const game = texture(gameTexture, gameUV).rgb.mul(insideDisplay(gameUV));
    const behind = mix(menu, game, uniforms.game);

    const ui = texture(uiTexture, st);
    const composed = behind.mul(ui.a.oneMinus()).add(ui.rgb);

    // Panel TFT: cada píxel deja pasar entre el nivel de negro y el blanco de la retroiluminación,
    // se ve distinto según el ángulo (TN) y, de cerca, se separa en subpíxeles RGB.
    const bl = blackLevel(st);
    const pixel = tnViewingAngle(composed.mul(bl.oneMinus()).add(bl), screenViewDir());

    const lit = pixel
      .mul(tftSubpixels(st, vec2(LCD_RES.x, LCD_RES.y)))
      .mul(backlight(st))
      .mul(uniforms.brightness)
      .mul(uniforms.exposure)
      .mul(uniforms.power);

    return lit
      .add(vec3(uniforms.flash.mul(0.9), uniforms.flash.mul(0.95), uniforms.flash))
      .mul(insideDisplay(st))
      .mul(glass.transmission());
  });

  const material = new THREE.MeshPhysicalNodeMaterial({ name: "PSP_Screen_TSL", ior: 1.5 });
  const dust = glass.dust(uv());

  // Panel LCD apagado: gris muy oscuro algo frío; fuera del área activa, negro del marco.
  // Las motas de polvo son lo único claro (y diminuto) sobre el vidrio.
  const panel = mix(vec3(0.0022), vec3(0.0046, 0.0052, 0.006), insideDisplay(uv()));
  material.colorNode = mix(panel.add(glass.haze()), vec3(0.06), dust);
  material.roughnessNode = float(0.5); // polarizador semimate bajo el vidrio
  material.specularIntensityNode = float(0.15); // reflejo ancho y tenue del panel: no vela la imagen
  material.metalnessNode = float(0);
  // Vidrio protector
  material.clearcoatNode = glass.wear.reflection;
  material.clearcoatRoughnessNode = glass.roughness(dust);
  material.aoNode = glass.occlusion;
  // El vidrio solo refleja el estudio (cajas de luz grandes del entorno), no las luces directas:
  // una luz puntual sobre las huellas se abre en una mancha blanca que tapa la interfaz.
  material.lightsNode = new THREE.LightsNode();

  material.emissiveNode = screenColor();

  // Mapas del vidrio (huellas del atlas + AO): llegan con el GLB. src/scene/psp/loadPsp.js los entrega
  // desde onBeforeRender de la malla Screen; aquí solo se exponen para eso y para depurar.
  material.userData.useGlassMaps = glass.setMaps;
  material.userData.glass = glass;

  return { material, uniforms };
}
