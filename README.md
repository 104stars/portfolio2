# Portafolio PSP — Alejandro Lasso

Portafolio dentro de una PSP 3D. **React** + **React Three Fiber** sobre Three.js r187 con
**WebGPU** (respaldo WebGL 2 automático) y materiales de nodos **TSL**. La pantalla es interactiva
y tiene una interfaz de barra cruzada (categorías en horizontal, elementos en vertical).

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # dist/
```

## Controles

| Acción | Teclado | Mando | Ratón / táctil |
| --- | --- | --- | --- |
| Navegar | Flechas | Cruceta / stick | Clic en la cruceta 3D o en la pantalla |
| Abrir (✕) | Enter, Espacio, X | ✕ / A | Clic en ✕ o en el elemento |
| Volver (○) | Esc, Retroceso, C | ○ / B | Clic en ○ |
| Acercar a la pantalla (△) | T | △ / Y | Rueda / pellizco |
| Color del tema (□) | Q | □ / X | — |
| HOME / SELECT / START | H / S / P | Home / Select / Start | Botones inferiores |
| Volumen, sonido, brillo | + / − / M / B | — | VOL−, VOL+, ♪, □ (display) |

Arrastrar fuera de los botones gira el PSP; al soltar vuelve al frente con un muelle.

## Estructura

```
src/
  main.jsx, App.jsx        ← entrada y composición de la página (escena + overlays del DOM)
  content/                 ← contenido editable
    portfolio.js           ← perfil, proyectos, habilidades y créditos. Edítalo aquí.
    music.json             ← canciones de la sección Música (con esquema para el IDE)
    tracks.js, parse-start.js ← lectura de music.json (también la usa tools/music-clips.mjs)
    controls.js            ← chuleta del menú «Controles»
  config/                  ← constantes ajustables: temas y brillo (screen.js), teclas y mando (input.js)
  state/                   ← stores de zustand
    settings.js            ← ajustes persistentes (localStorage)
    app.js                 ← carga, arranque, interfaz oculta, cursor, anuncios, resolución
  components/              ← overlays del DOM: Loader, Brand, controls/ (ControlsMenu), CreditsMenu,
                             Announcer, AccessibleContent
  hooks/                   ← useDisclosure (desplegables), useBodyClasses
  audio/                   ← SoundProvider (contexto), sfx.js (Web Audio), music.js (reproductor),
                             MusicPlayback (lo avanza cada fotograma)
  input/                   ← input.js (teclado y Gamepad API) + useInput
  utils/                   ← animación (anim.js), color, movimiento reducido, recursos para Suspense
  scene/                   ← escena 3D (React Three Fiber)
    Scene.jsx              ← <Canvas> con WebGPURenderer
    Experience.jsx         ← contenido del lienzo
    frame.js, FrameLoop.jsx ← orden de los sistemas en cada fotograma (FRAME), reloj y rendimiento
    SceneWarmup.jsx        ← compila los shaders antes de quitar la carga
    stage/                 ← escenario: tono, encuadre de cámara, fondo, estudio de luces
                             (lighting-studio.js, PMREM), luces, sombra de contacto y post-proceso
                             (bloom MRT emisivo); context.js reúne lo que comparten
    psp/                   ← el PSP: Psp.jsx (monta sus sistemas), loadPsp.js (GLB + materiales TSL),
                             rig.js (intro, flotación, arrastre, zoom), buttons.js (muelles y
                             repetición), colorway.js (negro / blanco), actions.js (qué hace cada
                             botón), usePointerControls.js (ratón y táctil), useDevHandle.js
  screen/                  ← la pantalla del PSP
    screen.js              ← interfaz + textura + material; anima sus uniforms
    ScreenProvider.jsx     ← la crea y la comparte dentro del lienzo
    labels.js              ← textos de Ajustes e Información del sistema
    material.js            ← material TSL (fondo + ondas + UI + LCD + vidrio)
    ui/xmb.js              ← controlador de la interfaz (canvas 2D 480x272 lógicos)
    ui/categories.js       ← secciones y elementos del menú
    ui/views/              ← una función de dibujo por vista (menú, detalle, reproductor…)
    ui/painter.js, layout.js, format.js, images.js, icons.js, glyphs.js ← primitivas, medidas,
                             formatos, imágenes e iconos
  shaders/                 ← funciones TSL reutilizables. Agrega aquí las nuevas.
    xmb.js, lcd.js         ← fondo/ondas del menú y rejilla LCD
    wear-plastic.js        ← plástico lacado con desgaste (huellas, grasa, rayas en el barniz)
    material-glass.js      ← vidrio de la pantalla (huellas, polvo, paralaje, Fresnel)
    post-grade.js          ← viñeta y grano
  styles/                  ← CSS por partes (index.css las importa en orden)
tools/
  blender/prepare_psp.py ← prepara el modelo en Blender (modo background)
  blender/make_white.py  ← copia blanca del modelo (repinta el atlas de color)
  optimize-model.mjs     ← Meshopt + WebP
```

Nombres de archivo: `PascalCase.jsx` para los componentes de React; el resto de módulos (clases,
hooks, utilidades) en minúsculas o camelCase.

En desarrollo, `window.__psp` da acceso a la escena desde la consola: `renderer`, `scene`,
`camera`, `stage` (con `stage.fx` para bloom, viñeta y grano y `stage.lights`), `rig`, `xmb`,
`screen`, `psp`, `buttons`, `music` y `settings` (el store de zustand: `settings.getState()`).
`__psp.step(segundos, fps)` avanza fotogramas a mano.

## Sección Música

Edita `src/content/music.json` (VS Code y otros IDE autocompletan y validan los campos gracias a
`music.schema.json`). Copia los archivos en `public/music/`:

```json
{
  "$schema": "./music.schema.json",
  "tracks": [
    {
      "title": "Nombre de la canción",
      "artist": "Artista",
      "album": "Álbum",
      "year": 2021,
      "cover": "/music/covers/mi-cancion.webp",
      "audio": "/music/previews/mi-cancion.mp3",
      "start": 42,
      "duration": 30,
      "note": "Por qué me gusta (opcional)",
      "color": "#d9468a"
    }
  ]
}
```

- Obligatorios: `title`, `artist`, `cover`, `audio`.
- **Elegir el fragmento:** copia la canción completa en `assets/music/` (esa carpeta no se publica)
  y pon en `start` el segundo donde empieza (`73` o `"1:13"`). `npm run dev` y `npm run build` sacan
  solo esos `duration` segundos (30 por defecto), igualan el volumen y guardan el recorte en
  `public/music/clips/`, que es lo único que se publica. Se rehace al guardar el JSON.
  - El archivo se reconoce si su nombre lleva artista y título (`A Beacon School - It's Late.mp3`);
    si no, indícalo con `"source": "archivo.mp3"`.
  - Sin canción completa suena `audio` (el preview de 30 s) entero y se ignora `start`, que cuenta
    desde el inicio de la canción y no del preview. En otro equipo sin `assets/music/` se
    usan los recortes ya generados; para volver al preview, borra su recorte de `clips/`.
  - Requiere `ffmpeg` en el PATH.
- `color` es opcional: si falta, la pantalla toma el color de la portada mientras el reproductor
  está abierto.
- Portadas cuadradas (~512 px, webp/jpg/png). Audio en mp3 (o m4a/ogg). Usa archivos propios en
  `public/`: las URL externas necesitan CORS para el visualizador.
- Reproductor con el layout de PSPMAN: portada grande a la izquierda con el formato del audio
  debajo; a la derecha título, artista y álbum (tal como se escriben), velocidad, tiempos y barra
  de progreso, corazón, y abajo repetir · anterior · reproducir/pausa · siguiente · orden. El fondo
  es un velo oscuro translúcido sobre el color del tema, que mientras suena toma el de la portada,
  igual que el aro del botón de reproducir. `note` no se dibuja: se lee en el anuncio de
  accesibilidad al abrir la canción.
- Controles: ✕ abre la canción y pausa/continúa, ← → cambia de canción, ○ vuelve (también tocando
  la cabecera; la música sigue sonando y aparece en la barra de estado). Tocando la pantalla:
  barra de progreso para saltar, `1.0×` cambia la velocidad (1 / 1,25 / 1,5 / 0,75), repetir
  (lista → canción → no; empieza en lista), orden (seguido / aleatorio) y corazón.
- Los recortes se igualan a −12 LUFS (una canción tranquila sube como mucho 3 dB, para no aplastar
  su dinámica) para que el volumen no salte entre canciones.
- `public/music/previews/` guarda las vistas previas oficiales de 30 s (Deezer; *Citrus* de Apple
  Music) como respaldo para las canciones que no estén en `assets/music/`. Los `start` iniciales
  (0:48, y 0:30 en *Thursday*) son el punto de la canción donde empiezan esos previews.
- Portadas y audio pertenecen a sus artistas y sellos; se usan solo como muestra de gustos.
  Si la lista queda vacía, la sección muestra cómo agregar canciones.

## Pipeline del modelo

Fuente: `assets/source/psp.glb` (Sketchfab, GLB con texturas 4k).

```bash
npm run model           # = model:prepare + model:white + model:optimize
npm run model:inspect   # solo reporte + render de verificación (assets/build/)
```

1. **`model:prepare`** (Blender 4.2, sin interfaz): endereza el PSP (venía inclinado 45°), lo centra
   y lo escala (1 unidad = 10 cm), une la carcasa en `Body`, clasifica los 15 botones por posición,
   pone el pivote de cada uno en su centro, crea el material `PSP_Screen` y reproyecta las UV de la
   pantalla a 0..1 exactamente sobre el área activa del display (las UV originales del atlas se
   conservan como `TEXCOORD_1` para leer las huellas del vidrio). Genera
   `assets/build/psp_prepared.glb`, `psp_report.json` y `psp_preview.png`.
2. **`model:white`** (Blender): copia del modelo preparado en blanco cerámico
   (`tools/blender/make_white.py`). Repinta el atlas de color: la pintura negra pasa a blanco y
   las serigrafías a gris (el disco del UMD queda blanco con el logo PSP en gris). Se quedan como
   estaban el anillo metálico, el marco negro del LCD (lo calcula proyectando el área de la
   pantalla sobre las UV del cuerpo) y los pilotos de color. Genera `assets/build/psp_white_prepared.glb`, `psp_white_basecolor.png` y
   renders de verificación (`psp_white_preview_front.png` y `psp_white_preview_back.png`).
3. **`model:optimize`**: texturas a WebP 2048 (normal casi sin pérdida) + Meshopt con cuantización.
   El ORM se separa en `PSP_Body_AO` y `PSP_Body_MR` (rugosidad con el contraste estirado y
   `roughnessFactor` = 1/k, para que el WebP no borre las huellas) y se recorta en 4k la zona del
   vidrio (`PSP_Screen_Glass`). De la copia blanca solo toma el atlas de color (la geometría es
   idéntica): material `PSP_Body_White` con la misma AO, rugosidad y normales, declarado con
   `KHR_materials_variants` («Negro» por defecto, «Blanco»), que añade unos 80 KB. Resultado: `public/models/psp.glb` (≈2,2 MB, de 12 MB). Usa `--size 4096` si quieres más detalle
   en las serigrafías.

Si Blender está en otra ruta: `BLENDER_PATH="C:/ruta/blender.exe" npm run model`.

### Contrato de nombres (lo usa la app)

`Body`, `Screen`, `DPad_Up`, `DPad_Down`, `DPad_Left`, `DPad_Right`, `Btn_Cross`, `Btn_Circle`,
`Btn_Triangle`, `Btn_Square`, `Btn_Home`, `Btn_VolDown`, `Btn_VolUp`, `Btn_Display`, `Btn_Sound`,
`Btn_Select`, `Btn_Start`. Las UV de `Screen` van de 0..1 con v = 0 arriba.

## Shaders TSL

- La pantalla (`createScreenMaterial`) expone uniforms: `time`, `power`, `brightness`, `waves`,
  `flash`, `top`, `bottom`, `exposure`. Para un efecto nuevo, crea una `Fn` en `src/shaders/` y
  compónla en `screenColor`.
- El cuerpo es un `MeshPhysicalNodeMaterial` (`PSP_Body_TSL` en `scene/psp/loadPsp.js`) construido con
  `plasticSurface()` de `shaders/wear-plastic.js`: pintura negra bajo un barniz cuya rugosidad sale
  del mapa de desgaste. Ajustes en caliente: `material.userData.wear` (`smudge`, `polish`, `edge`…).
- Color de la carcasa (*Ajustes → Color de la consola*): el shader muestrea los atlas negro y
  blanco y los mezcla con `whiteness` (`scene/psp/colorway.js`). Cambiar de color solo mueve
  uniforms: no hay cambio de material, ni compilación de pipelines, ni subida de texturas.
  La transición («pintura de luz», 1,5 s) es estática, la consola no se mueve:
  - La pintura nueva brota del marco de la pantalla, cubre el frente y termina doblando los
    cantos. Por detrás nace en el disco del UMD.
  - El frente es orgánico (ruido fractal 3D) y tiene un filo de luz emisivo con el color del tema,
    iridiscencia y destellos.
  - Detrás del frente la pintura se ve fresca (barniz de espejo, sin huellas) y se asienta enseguida.
  - Al empezar, la pantalla da un pequeño destello.

  Si vuelves a cambiar a mitad, la pintura vuelve hacia la pantalla desde donde está, sin saltos.
  Con «reducir movimiento» es un fundido de 0,45 s. En caliente: `psp.colorway.u` (`glow`,
  `whiteGain`) y `psp.colorway.duration`.
- El vidrio de la pantalla es el clearcoat del material de la pantalla
  (`shaders/material-glass.js`); su fuerza de reflejo es el uniform `wear.reflection`
  (`envMapIntensity` no afecta a `scene.environment` en NodeMaterial).
- La iluminación se ajusta en `scene/stage/lighting-studio.js` (`STUDIO`); en caliente:
  modifica `stage.studio` y llama a `stage.rebakeEnvironment()`.
- Post-proceso en `scene/stage/PostProcessing.jsx`: `RenderPipeline` + `pass()` con MRT (`output`, `emissive`);
  el bloom solo toma lo emisivo.

## Créditos

Modelo «Sony PSP» de [Ilya Ostrovsky](https://sketchfab.com/strov), licencia
[CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). El crédito aparece en el pie de página y
en *Sobre mí → Créditos*. La interfaz, los iconos y los sonidos son propios.
