// Escena: fondo TSL, estudio de luces (PMREM), luces directas, sombra de contacto, cámara y
// post-proceso (bloom solo de lo emisivo + viñeta + grano).
import * as THREE from "three/webgpu";
import {
  Fn,
  abs,
  emissive,
  exp,
  interleavedGradientNoise,
  length,
  max,
  min,
  mix,
  mrt,
  output,
  pass,
  renderOutput,
  screenCoordinate,
  screenUV,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { filmGrain, vignette } from "../shaders/post-grade.js";
import { STUDIO, bakeStudio } from "./lighting-studio.js";

export class Stage {
  constructor(renderer) {
    this.renderer = renderer;
    // Tono y exposición viven aquí (la iluminación es responsabilidad de Stage).
    // Neutral (Khronos PBR Neutral) respeta el color de la pantalla; AgX/ACES la desaturan.
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    this.bloomStrength = 0.17; // main.js lo multiplica por el encendido de la pantalla
    this.shadowBase = 0.65; // opacidad base de la sombra de contacto (rig.js la modula)
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.05, 60);
    this.camera.position.set(0, 0.08, 4);

    // Color del tema de la pantalla: tiñe levemente el fondo para que todo se sienta conectado.
    this.themeColor = uniform(new THREE.Color("#3fa6e0"));
    this.fxEnabled = true;

    this.studio = STUDIO; // editable en vivo + rebakeEnvironment()
    this.#background();
    this.rebakeEnvironment();
    // Multiplica todo el IBL (cuerpo y vidrio de la pantalla); la luz emisiva no se ve afectada.
    this.scene.environmentIntensity = 1.35;
    this.#lights();
    this.#contactShadow();
    this.#pipeline();
  }

  #background() {
    const theme = this.themeColor;
    this.scene.backgroundNode = Fn(() => {
      // Fondo de estudio: halo suave detrás del PSP (separa la silueta) que cae a casi negro.
      const p = screenUV.sub(vec2(0.5, 0.47)).mul(vec2(1.0, 1.3));
      const d2 = p.dot(p);
      const halo = mix(vec3(0.034, 0.037, 0.046), theme.mul(0.1), 0.3).mul(exp(d2.mul(-5.5)));
      const col = vec3(0.0032, 0.0036, 0.005).add(halo);
      // Dither (1 código sRGB aprox.): sin bandeado aunque los efectos estén apagados.
      const n = interleavedGradientNoise(screenCoordinate.xy).sub(0.5);
      return col.mul(n.mul(0.09).add(1.0));
    })();
  }

  /** Estudio fotográfico (cajas de luz emisivas) -> mapa de entorno prefiltrado. */
  rebakeEnvironment() {
    const previous = this.envTarget;
    this.envTarget = bakeStudio(this.renderer, this.studio);
    this.scene.environment = this.envTarget.texture;
    previous?.dispose();
  }

  #lights() {
    // Luz general (hemisférica): solo difusa, sin punto de brillo. Da lectura pareja a serigrafías,
    // gomas y bordes desde cualquier ángulo sin crear destellos en el plástico ni en el vidrio.
    this.ambient = new THREE.HemisphereLight(0xeef2ff, 0x2a2622, 1.3);
    // Principal cálida y alta, suave: un toque de modelado y brillo en las cúpulas de los botones.
    // El vidrio de la pantalla no la recibe (screenMaterial.js), así que no vela la interfaz.
    this.key = new THREE.DirectionalLight(0xfff3e6, 1.2);
    this.key.position.set(1.4, 2.4, 3.2);
    // Relleno frío: abre las sombras del lado izquierdo.
    this.fill = new THREE.DirectionalLight(0xdbe6ff, 0.3);
    this.fill.position.set(-2.6, 0.5, 2.0);
    this.scene.add(this.ambient, this.key, this.fill);
  }

  #contactShadow() {
    // Dos capas: núcleo con la forma del PSP visto desde arriba + penumbra ancha (luz cenital grande).
    this.shadowStrength = uniform(0.55);
    const W = 3.6;
    const D = 2.2;
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    mat.colorNode = vec3(0);
    mat.opacityNode = Fn(() => {
      const q = uv().sub(0.5).mul(vec2(W, D));
      const e = abs(q).sub(vec2(0.62, 0.02));
      const sdf = max(length(max(e, 0.0)).add(min(max(e.x, e.y), 0.0)).sub(0.1), 0.0);
      const core = exp(sdf.mul(sdf).mul(-55.0));
      const soft = exp(sdf.mul(sdf).mul(-5.0));
      const a = abs(uv().sub(0.5));
      const edge = smoothstep(0.4, 0.5, max(a.x, a.y)).oneMinus(); // sin cortes en el borde del plano
      return core.mul(0.6).add(soft.mul(0.4)).mul(edge).mul(this.shadowStrength);
    })();
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = -0.62;
    this.shadow.renderOrder = -1;
    this.scene.add(this.shadow);

    // Charco de luz en el suelo (luz cenital + derrame de la pantalla, teñido por el tema): hace
    // visible la sombra sobre el fondo oscuro. Hijo de la sombra -> sigue su escala; su fuerza sigue
    // a shadowStrength para entrar con la intro.
    const theme = this.themeColor;
    const poolMat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.floorGlow = uniform(0.11);
    poolMat.colorNode = Fn(() => {
      const q = uv().sub(vec2(0.5, 0.48)).mul(vec2(W / 1.3, D / 0.42));
      const fall = exp(q.dot(q).mul(-1.0));
      const a = abs(uv().sub(0.5));
      const edge = smoothstep(0.4, 0.5, max(a.x, a.y)).oneMinus();
      const tint = mix(vec3(0.85, 0.88, 0.95), theme, 0.35);
      return tint.mul(fall.mul(edge).mul(this.floorGlow).mul(this.shadowStrength.mul(2.0).min(1.0)));
    })();
    const pool = new THREE.Mesh(this.shadow.geometry, poolMat);
    pool.renderOrder = -2;
    this.shadow.add(pool);
  }

  /** Post-proceso: MRT con la salida emisiva -> bloom solo de lo que emite luz (la pantalla). */
  #pipeline() {
    const scenePass = pass(this.scene, this.camera);
    scenePass.setMRT(mrt({ output, emissive }));
    const color = scenePass.getTextureNode("output");
    const glow = scenePass.getTextureNode("emissive");
    this.bloom = bloom(glow, this.bloomStrength, 0.45, 0.22);
    this.vignetteStrength = uniform(0.2);
    this.grainAmount = uniform(0.016);
    const hdr = vignette(color.add(this.bloom), this.vignetteStrength);
    // Tone mapping + sRGB explícitos para aplicar el grano en espacio de pantalla.
    const ldr = filmGrain(renderOutput(hdr), this.grainAmount);
    this.pipeline = new THREE.RenderPipeline(this.renderer, ldr);
    this.pipeline.outputColorTransform = false;
  }

  setFx(enabled) {
    this.fxEnabled = enabled;
  }

  add(object) {
    this.scene.add(object);
  }

  /** Distancias de cámara para encuadrar el PSP completo o solo la pantalla. */
  resize(width, height) {
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const v = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const portrait = aspect < 1;
    this.fitDistance = Math.max(0.98 / v, (portrait ? 1.82 : 2.05) / (v * aspect));
    this.closeDistance = Math.max(0.62 / v, 1.06 / (v * aspect));
  }

  render() {
    if (this.fxEnabled) this.pipeline.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
