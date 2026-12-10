# Portafolio PSP — Alejandro Lasso

Portafolio dentro de una PSP 3D. Three.js r187 con **WebGPU** (respaldo WebGL 2 automático) y
materiales de nodos **TSL**. La pantalla es interactiva y tiene una interfaz de barra cruzada
(categorías en horizontal, elementos en vertical).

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
  content/portfolio.js   ← contenido (perfil, proyectos, habilidades). Edítalo aquí.
  content/music.json     ← canciones de la sección Música (con esquema para el IDE)
  audio/music.js         ← reproductor de fragmentos + visualizador (Web Audio)
  screen/ui/xmb.js       ← interfaz de la pantalla (canvas 2D 480x272 lógicos)
  screen/ui/icons.js     ← iconos vectoriales propios
  screen/screenMaterial.js ← material TSL de la pantalla (fondo + ondas + UI + LCD + vidrio)
  shaders/               ← funciones TSL reutilizables. Agrega aquí las nuevas.
    xmb.js, lcd.js       ← fondo/ondas del menú y rejilla LCD
    wear-plastic.js      ← plástico lacado con desgaste (huellas, grasa, rayas en el barniz)
    material-glass.js    ← vidrio de la pantalla (huellas, polvo, paralaje, Fresnel)
    post-grade.js        ← viñeta y grano
  scene/stage.js         ← escena, cámara, sombra de contacto, post-proceso (bloom MRT emisivo)
  scene/lighting-studio.js ← estudio de cajas de luz horneado a PMREM (STUDIO + bakeStudio)
  scene/psp.js           ← carga del GLB + materiales TSL del cuerpo y del vidrio
  ui/controlsMenu.js     ← menú desplegable de controles (tecla ?)
  scene/buttons.js       ← botones que se hunden (muelles) + auto-repetición
  scene/rig.js           ← intro, flotación, paralaje, arrastre y zoom
  input/input.js         ← teclado y Gamepad API
  audio/sfx.js           ← sonidos sintetizados con Web Audio
tools/
  blender/prepare_psp.py ← prepara el modelo en Blender (modo background)
  optimize-model.mjs     ← Meshopt + WebP
```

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
- Reproductor: portada, título/artista/álbum, progreso y controles (aleatorio, anterior,
  reproducir/pausa, siguiente, repetir lista o canción). El acento toma el color de la portada.
- Controles: ✕ abre la canción y pausa/continúa, ← → cambia de canción, ○ vuelve (la música sigue
  sonando y aparece en la barra de estado). Clic en la barra de progreso para saltar; aleatorio y
  repetir se activan tocándolos en la pantalla.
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
npm run model           # = model:prepare + model:optimize
npm run model:inspect   # solo reporte + render de verificación (assets/build/)
```

1. **`model:prepare`** (Blender 4.2, sin interfaz): endereza el PSP (venía inclinado 45°), lo centra
   y lo escala (1 unidad = 10 cm), une la carcasa en `Body`, clasifica los 15 botones por posición,
   pone el pivote de cada uno en su centro, crea el material `PSP_Screen` y reproyecta las UV de la
   pantalla a 0..1 exactamente sobre el área activa del display (las UV originales del atlas se
   conservan como `TEXCOORD_1` para leer las huellas del vidrio). Genera
   `assets/build/psp_prepared.glb`, `psp_report.json` y `psp_preview.png`.
2. **`model:optimize`**: texturas a WebP 2048 (normal casi sin pérdida) + Meshopt con cuantización.
   El ORM se separa en `PSP_Body_AO` y `PSP_Body_MR` (rugosidad con el contraste estirado y
   `roughnessFactor` = 1/k, para que el WebP no borre las huellas) y se recorta en 4k la zona del
   vidrio (`PSP_Screen_Glass`). Resultado: `public/models/psp.glb` (≈2,2 MB, de 12 MB). Usa `--size 4096` si quieres más detalle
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
- El cuerpo es un `MeshPhysicalNodeMaterial` (`PSP_Body_TSL` en `scene/psp.js`) construido con
  `plasticSurface()` de `shaders/wear-plastic.js`: pintura negra bajo un barniz cuya rugosidad sale
  del mapa de desgaste. Ajustes en caliente: `material.userData.wear` (`smudge`, `polish`, `edge`…).
- El vidrio de la pantalla es el clearcoat del material de la pantalla
  (`shaders/material-glass.js`); su fuerza de reflejo es el uniform `wear.reflection`
  (`envMapIntensity` no afecta a `scene.environment` en NodeMaterial).
- La iluminación se ajusta en `scene/lighting-studio.js` (`STUDIO`); en caliente:
  modifica `stage.studio` y llama a `stage.rebakeEnvironment()`.
- Post-proceso en `scene/stage.js`: `RenderPipeline` + `pass()` con MRT (`output`, `emissive`);
  el bloom solo toma lo emisivo.

## Créditos

Modelo «Sony PSP» de [Ilya Ostrovsky](https://sketchfab.com/strov), licencia
[CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). El crédito aparece en el pie de página y
en *Sobre mí → Créditos*. La interfaz, los iconos y los sonidos son propios.
