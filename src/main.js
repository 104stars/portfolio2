// style.css se enlaza desde index.html (bloquea el render y evita el flash sin estilos).
import * as THREE from "three/webgpu";
import { MusicPlayer, loadTracks } from "./audio/music.js";
import { Sfx } from "./audio/sfx.js";
import { profile, projects, skills } from "./content/portfolio.js";
import { Input } from "./input/input.js";
import { ButtonRig } from "./scene/buttons.js";
import { loadPSP } from "./scene/psp.js";
import { COLORWAYS } from "./scene/colorway.js";
import { ModelRig } from "./scene/rig.js";
import { Stage } from "./scene/stage.js";
import { LCD_RES, createScreenMaterial } from "./screen/screenMaterial.js";
import { XMB } from "./screen/ui/xmb.js";
import { BRIGHTNESS, Settings, THEMES } from "./settings.js";
import { initControlsMenu, initCreditsMenu } from "./ui/controlsMenu.js";
import { clamp, damp } from "./utils/anim.js";

const $ = (id) => document.getElementById(id);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const POWER_ON_AT = reducedMotion ? 0.3 : 1.2;

async function main() {
  const tracks = loadTracks();
  buildAccessibleContent(tracks);
  initControlsMenu();
  initCreditsMenu();

  // ---------------------------------------------------------------- renderer
  const canvas = $("scene");
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  const maxDpr = Math.min(window.devicePixelRatio || 1, 2);
  let dpr = maxDpr;
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight);
  await renderer.init();
  const backend = renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL 2";

  await Promise.all([
    document.fonts.load('600 12px "Manrope Variable"'),
    document.fonts.load('750 12px "Manrope Variable"'),
  ]).catch(() => {});

  // ---------------------------------------------------------------- estado
  const settings = new Settings();
  const sfx = new Sfx({ volume: settings.volume / 10, muted: settings.muted });
  const music = new MusicPlayer(sfx, tracks);
  const stage = new Stage(renderer);
  stage.setFx(settings.fx);
  const perf = { fps: 60, frames: 0, acc: 0, slow: 0 };

  const uiScale = innerWidth >= 1700 ? 3 : innerWidth >= 900 ? 2.5 : 2;
  const xmb = new XMB({
    scale: uiScale,
    emit: onUiEvent,
    music,
    settings: {
      themeLabel: () => THEMES[settings.theme].name,
      colorwayLabel: () => COLORWAYS[settings.colorway],
      soundLabel: () => (settings.muted ? "Desactivado" : `Activado · volumen ${settings.volume}`),
      brightnessLabel: () => `Nivel ${settings.brightness} de ${BRIGHTNESS.length}`,
      fxLabel: () => (settings.fx ? "Activados" : "Desactivados"),
      system: () => ({
        backend,
        revision: `r${THREE.REVISION}`,
        fps: perf.fps,
        resolution: `${Math.round(innerWidth * dpr)}×${Math.round(innerHeight * dpr)} (${dpr.toFixed(2)}x)`,
        model: "58,2 k triángulos · 2,2 MB",
        screen: `${LCD_RES.x}×${LCD_RES.y} → ${xmb.canvas.width}×${xmb.canvas.height}`,
      }),
    },
  });

  const uiTexture = new THREE.CanvasTexture(xmb.canvas);
  uiTexture.colorSpace = THREE.SRGBColorSpace;
  uiTexture.flipY = false; // las UV del GLB tienen v=0 arriba
  uiTexture.premultiplyAlpha = true;
  uiTexture.anisotropy = renderer.getMaxAnisotropy();
  uiTexture.minFilter = THREE.LinearMipmapLinearFilter;
  const screen = createScreenMaterial(uiTexture);
  const theme = { top: new THREE.Color(), bottom: new THREE.Color() };
  let accent = null; // color de la canción abierta en el reproductor (sustituye al tema mientras tanto)
  setThemeTargets();
  screen.uniforms.top.value.copy(theme.top);
  screen.uniforms.bottom.value.copy(theme.bottom);
  screen.uniforms.brightness.value = BRIGHTNESS[settings.brightness - 1];

  // ---------------------------------------------------------------- modelo
  const psp = await loadPSP("/models/psp.glb", {
    renderer,
    onProgress: (p) => setProgress(p * 0.9),
    colorway: { index: settings.colorway, reducedMotion, tint: stage.themeColor },
  });
  psp.screen.material = screen.material;
  const rig = new ModelRig(stage, psp.root, { screenCenter: psp.screenCenter, reducedMotion });
  const buttons = new ButtonRig(psp.buttons, onAction, {
    onPress: () => sfx.play("press"),
    onRelease: () => sfx.play("release"),
  });
  const input = new Input(buttons, { onFirstInteraction: unlockAudio });
  stage.resize(innerWidth, innerHeight);
  rig.update(0);

  setProgress(0.95, "Preparando");
  const t0 = performance.now();
  await renderer.compileAsync(stage.scene, stage.camera);
  stage.render(); // compila también los pases de post-proceso antes de mostrar nada
  if (import.meta.env.DEV) console.info(`[psp] shaders listos en ${Math.round(performance.now() - t0)} ms`);
  setProgress(1);
  $("loader").classList.add("is-done");

  setupPointer();
  window.addEventListener("resize", onResize);

  // ---------------------------------------------------------------- bucle
  let last = performance.now();
  let elapsed = 0;
  let powered = false;
  let flash = 0;
  let power = 0;

  renderer.setAnimationLoop(frame);

  // Solo en desarrollo: acceso para depurar y avanzar fotogramas a mano (p. ej. si la pestaña
  // está en segundo plano y el navegador no entrega requestAnimationFrame).
  if (import.meta.env.DEV) {
    window.__psp = { renderer, stage, rig, xmb, screen, settings, perf, uiTexture, psp, buttons, music };
    window.__psp.step = (seconds = 1, fps = 60) => {
      for (let i = 0; i < Math.round(seconds * fps); i++) frame(last + 1000 / fps);
    };
  }

  function frame(now) {
    const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
    last = now;
    elapsed += dt;
    trackPerformance(dt);

    if (!powered && elapsed >= POWER_ON_AT) {
      powered = true;
      flash = 1;
      xmb.boot();
      sfx.play("boot");
    }

    input.update();
    buttons.update(dt);
    psp.colorway.update(dt);
    rig.update(dt);
    psp.colorway.sync(); // después de mover la consola
    music.update(dt);

    // Uniforms de la pantalla
    const u = screen.uniforms;
    u.time.value += dt;
    power = damp(power, powered ? 1 : 0, 14, dt);
    flash *= Math.exp(-dt * 6);
    u.power.value = power;
    u.flash.value = flash * 0.55;
    u.waves.value = damp(u.waves.value, xmb.wavesTarget, 2.4, dt);
    u.brightness.value = damp(u.brightness.value, BRIGHTNESS[settings.brightness - 1], 8, dt);
    u.pulse.value = damp(u.pulse.value, music.bass, 14, dt);
    if (xmb.accent !== accent) {
      accent = xmb.accent;
      setThemeTargets();
    }
    const t = 1 - Math.exp(-dt * 4);
    u.top.value.lerp(theme.top, t);
    u.bottom.value.lerp(theme.bottom, t);
    stage.themeColor.value.copy(u.top.value);
    stage.bloom.strength.value = (stage.bloomStrength ?? 0.14) * power;

    if (xmb.update(dt)) {
      xmb.draw();
      uiTexture.needsUpdate = true;
    }

    stage.render();
  }

  // ---------------------------------------------------------------- acciones
  function onAction(action) {
    unlockAudio();
    switch (action) {
      case "up":
      case "down":
      case "left":
      case "right":
        xmb.nav(action);
        break;
      case "confirm":
      case "start":
        xmb.confirm();
        break;
      case "back":
        xmb.back();
        break;
      case "home":
        xmb.home();
        break;
      case "zoom":
        rig.toggleZoom();
        break;
      case "theme":
        cycleTheme();
        break;
      case "select":
        document.body.classList.toggle("is-clean");
        break;
      case "volUp":
        changeVolume(1);
        break;
      case "volDown":
        changeVolume(-1);
        break;
      case "sound":
        toggleMute();
        break;
      case "display":
        cycleBrightness();
        break;
    }
  }

  function onUiEvent(type, payload) {
    switch (type) {
      case "sfx":
        sfx.play(payload);
        break;
      case "setting":
        ({ theme: cycleTheme, colorway: toggleColorway, sound: toggleMute, brightness: cycleBrightness, fx: toggleFx })[
          payload
        ]?.();
        break;
      case "open":
        window.open(payload, "_blank", "noopener");
        break;
      case "announce":
        $("announcer").textContent = payload;
        break;
      case "ready":
        document.body.classList.add("is-ready");
        break;
    }
  }

  function setThemeTargets() {
    if (accent) {
      // Degradado a partir del color de la portada (claro arriba, profundo abajo), en sRGB.
      const hsl = {};
      new THREE.Color(accent).getHSL(hsl, THREE.SRGBColorSpace);
      theme.top.setHSL(hsl.h, clamp(hsl.s, 0.35, 0.8), 0.52, THREE.SRGBColorSpace);
      theme.bottom.setHSL(hsl.h, clamp(hsl.s * 1.1, 0.45, 0.9), 0.12, THREE.SRGBColorSpace);
      return;
    }
    const th = THEMES[settings.theme];
    theme.top.set(th.top);
    theme.bottom.set(th.bottom);
  }

  function cycleTheme() {
    settings.theme = (settings.theme + 1) % THEMES.length;
    settings.save();
    setThemeTargets();
    xmb.showOverlay("palette", `Color: ${THEMES[settings.theme].name}`);
  }

  function toggleColorway() {
    const { colorway } = psp;
    const fresh = !colorway.animating;
    colorway.toggle();
    settings.colorway = colorway.index;
    settings.save();
    if (fresh) flash = Math.max(flash, 0.32); // la pantalla "suelta" la pintura
    xmb.showOverlay("shell", `Consola: ${colorway.name}`);
  }

  function changeVolume(d) {
    settings.volume = clamp(settings.volume + d, 0, 10);
    if (d > 0 && settings.muted) settings.muted = false;
    sfx.setMuted(settings.muted);
    sfx.setVolume(settings.volume / 10);
    settings.save();
    xmb.showOverlay("speaker", "Volumen", settings.volume / 10, 10);
    sfx.play("move");
  }

  function toggleMute() {
    settings.muted = !settings.muted;
    sfx.setMuted(settings.muted);
    settings.save();
    xmb.showOverlay("speaker", settings.muted ? "Sonido desactivado" : "Sonido activado");
  }

  function cycleBrightness() {
    settings.brightness = (settings.brightness % BRIGHTNESS.length) + 1;
    settings.save();
    xmb.showOverlay("sun", "Brillo", settings.brightness / BRIGHTNESS.length, BRIGHTNESS.length);
  }

  function toggleFx() {
    settings.fx = !settings.fx;
    stage.setFx(settings.fx);
    settings.save();
    xmb.showOverlay("sparkle", settings.fx ? "Efectos de luz activados" : "Efectos de luz desactivados");
  }

  function unlockAudio() {
    sfx.unlock();
  }

  // ---------------------------------------------------------------- puntero
  function setupPointer() {
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const targets = [...buttons.meshes, psp.screen];
    const active = new Map(); // pointerId -> { kind, name?, x, y, sx, sy, uv? }
    let pinch = null;

    const pick = (e) => {
      ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, stage.camera);
      return raycaster.intersectObjects(targets, false)[0] ?? null;
    };

    const draggers = () => [...active.values()].filter((p) => p.kind === "drag");

    canvas.addEventListener("pointerdown", (e) => {
      unlockAudio();
      canvas.setPointerCapture(e.pointerId);
      const hit = pick(e);
      const entry = { kind: "drag", x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
      if (hit && buttons.isButton(hit.object.name)) {
        entry.kind = "button";
        entry.name = hit.object.name;
        buttons.press(entry.name, `ptr:${e.pointerId}`);
      } else if (hit && hit.object === psp.screen && hit.uv) {
        entry.uv = hit.uv.clone();
      }
      active.set(e.pointerId, entry);
      const d = draggers();
      if (entry.kind === "drag") {
        if (d.length === 2) {
          rig.dragEnd();
          pinch = Math.hypot(d[0].x - d[1].x, d[0].y - d[1].y);
        } else if (d.length === 1) rig.dragStart();
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      const entry = active.get(e.pointerId);
      if (!entry) {
        // Hover (solo ratón): cursor de mano sobre botones y zonas interactivas de la pantalla.
        if (e.pointerType === "mouse") {
          rig.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
          const hit = pick(e);
          const over =
            !!hit && (buttons.isButton(hit.object.name) || (hit.object === psp.screen && !!xmb.hitTest(hit.uv.x, hit.uv.y)));
          document.body.classList.toggle("is-hover", over);
        }
        return;
      }
      entry.x = e.clientX;
      entry.y = e.clientY;
      if (entry.kind !== "drag") return;
      const d = draggers();
      if (d.length === 2 && pinch) {
        const dist = Math.hypot(d[0].x - d[1].x, d[0].y - d[1].y);
        rig.addZoom((dist - pinch) * 0.004);
        pinch = dist;
      } else if (d.length === 1) {
        if (Math.hypot(e.clientX - entry.sx, e.clientY - entry.sy) > 5) document.body.classList.add("is-dragging");
        rig.drag(e.clientX - entry.sx, e.clientY - entry.sy);
      }
    });

    const end = (e) => {
      const entry = active.get(e.pointerId);
      if (!entry) return;
      active.delete(e.pointerId);
      if (entry.kind === "button") buttons.release(entry.name, `ptr:${e.pointerId}`);
      else {
        const moved = Math.hypot(e.clientX - entry.sx, e.clientY - entry.sy);
        if (entry.uv && moved < 6 && e.type === "pointerup") xmb.tap(entry.uv.x, entry.uv.y);
        const d = draggers();
        if (d.length < 2) pinch = null;
        if (d.length === 0) rig.dragEnd();
        else if (d.length === 1) {
          d[0].sx = d[0].x;
          d[0].sy = d[0].y;
          rig.dragStart();
        }
      }
      document.body.classList.remove("is-dragging");
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") rig.setPointer(0, 0);
    });
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        rig.addZoom(-e.deltaY * 0.0016);
      },
      { passive: false },
    );
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  // ---------------------------------------------------------------- util
  function onResize() {
    renderer.setSize(innerWidth, innerHeight);
    stage.resize(innerWidth, innerHeight);
  }

  /** FPS para la vista de sistema + bajada de resolución si el equipo no llega. */
  function trackPerformance(dt) {
    perf.frames++;
    perf.acc += dt;
    if (perf.acc < 1) return;
    perf.fps = Math.round(perf.frames / perf.acc);
    perf.frames = 0;
    perf.acc = 0;
    perf.slow = perf.fps < 45 ? perf.slow + 1 : 0;
    if (perf.slow >= 2 && dpr > 1) {
      dpr = Math.max(1, dpr - 0.25);
      renderer.setPixelRatio(dpr);
      perf.slow = 0;
    }
  }
}

function setProgress(p, label) {
  $("loader-progress").style.width = `${Math.round(p * 100)}%`;
  if (label) $("loader-text").textContent = label;
}

/** Copia semántica del contenido para lectores de pantalla y buscadores. */
function buildAccessibleContent(tracks) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  $("sr-content").innerHTML = `
    <h1>${esc(profile.name)}</h1>
    <section><h2>Sobre mí</h2><p>${esc(profile.bio)}</p></section>
    <section><h2>Proyectos</h2><ul>${projects
      .map(
        (p) =>
          `<li><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p><p>${esc(p.stack.join(", "))}</p>${
            p.url ? `<a href="${esc(p.url)}">Repositorio</a>` : ""
          }</li>`,
      )
      .join("")}</ul></section>
    <section><h2>Habilidades</h2><ul>${skills.map((s) => `<li>${esc(s.name)}</li>`).join("")}</ul></section>
    ${tracks.length ? `<section><h2>Música</h2><ul>${tracks
      .map((t) => `<li>${esc(t.title)}, de ${esc(t.artist)}${t.note ? `. ${esc(t.note)}` : ""}</li>`)
      .join("")}</ul></section>` : ""}`;
}

main().catch((err) => {
  console.error(err);
  $("loader-text").textContent = "No se pudo iniciar el visor 3D";
});
