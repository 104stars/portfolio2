// Optimiza el GLB preparado por Blender para servirlo en la web.
//   node tools/optimize-model.mjs [in.glb] [out.glb] [--size 2048] [--white psp_white_prepared.glb]
//
// - Geometria: dedup + prune + Meshopt (EXT_meshopt_compression + KHR_mesh_quantization).
// - Texturas: WebP redimensionadas (por defecto 2048). Mapa de normales casi sin perdida.
// - ORM del cuerpo: se separa en dos texturas para no perder el desgaste (huellas, manchas, rayas)
//   que el artista pinto en el canal de rugosidad. Ese detalle tiene muy poca amplitud (rugosidad
//   ~0.06-0.19, unos 11 niveles de 8 bits) y el WebP con perdida + submuestreo de croma 4:2:0 lo
//   convertia en manchas cuadradas. Ahora:
//     * occlusionTexture         -> AO en escala de grises (solo luma: sin perdida por croma).
//     * metallicRoughnessTexture -> R = G = rugosidad x k (contraste estirado), B = metal;
//                                   roughnessFactor = 1/k, asi que sigue siendo glTF valido.
//   El estiramiento reparte el ruido de compresion entre k veces mas niveles.
// - Vidrio de la pantalla: recorte en resolucion nativa (4k) de la rugosidad del atlas bajo
//   la pantalla (sus UV originales llegan como TEXCOORD_1 desde Blender). Se guarda en el material
//   PSP_Screen como metallicRoughnessTexture (texCoord 1 + KHR_texture_transform, metallicFactor 0)
//   y la AO del cuerpo como occlusionTexture (texCoord 1). La app (src/scene/psp/loadPsp.js) los pasa al
//   material TSL de la pantalla.
// - Variante blanca (tools/blender/make_white.py): su geometría es idéntica, así que no se duplica.
//   Solo se toma su atlas de color y se añade como material PSP_Body_White (misma AO, rugosidad y
//   normales que PSP_Body) declarado con KHR_materials_variants: "Negro" (por defecto) / "Blanco".
//   La app carga las dos texturas al inicio y las mezcla en el shader (src/scene/psp/loadPsp.js).
// Los nombres de nodos (Body, Screen, DPad_*, Btn_*) se conservan: la app depende de ellos.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP, KHRMaterialsVariants, KHRTextureTransform } from "@gltf-transform/extensions";
import { dedup, meshopt, prune } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const positional = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const src = path.resolve(positional[0] ?? "assets/build/psp_prepared.glb");
const out = path.resolve(positional[1] ?? "public/models/psp.glb");
const size = Number(flag("--size", 2048));
const whiteSrc = path.resolve(flag("--white", "assets/build/psp_white_prepared.glb"));

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

const doc = await io.read(src);
const root = doc.getRoot();

// Decodificar a pixeles crudos primero evita el error de interpretacion de color de libvips
// ("colourspace: parameter space not set") que aparece en algunas builds de Windows.
const decode = (buffer) => sharp(buffer).raw().toBuffer({ resolveWithObject: true });
const fromRaw = (data, width, height, channels) => sharp(data, { raw: { width, height, channels } });
const resizeRaw = async (data, w, h, channels, target) => {
  if (Math.max(w, h) <= target) return { data, info: { width: w, height: h, channels } };
  return fromRaw(data, w, h, channels)
    .resize(target, target, { fit: "inside", kernel: "lanczos3" })
    .raw()
    .toBuffer({ resolveWithObject: true });
};
const webpLossy = (img, quality = 90) => img.webp({ quality, smartSubsample: true }).toBuffer();

/**
 * Factor de estiramiento: el percentil q de la rugosidad pasa a ~250 (k entre 1 y kMax). Lo que
 * queda por encima satura en 255 (en el cuerpo: rejilla del altavoz y ranuras, rugosidad ~1; la
 * app trata el valor saturado como rugosidad 1).
 */
function stretchFactor(data, channels, channel, kMax, q) {
  const hist = new Uint32Array(256);
  const n = data.length / channels;
  for (let i = 0; i < n; i++) hist[data[i * channels + channel]]++;
  let acc = 0;
  let p999 = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= n * q) {
      p999 = Math.max(v, 1);
      break;
    }
  }
  return Math.max(1, Math.min(kMax, Math.floor((250 / p999) * 4) / 4));
}

// Ranuras de material que usan la textura (sin la arista "textures" de la raiz).
const materialSlots = (tex) =>
  doc
    .getGraph()
    .listParentEdges(tex)
    .map((e) => e.getName())
    .filter((n) => n !== "textures");

const encoded = new Set(); // texturas ya codificadas aqui (el bucle general las salta)
const newTexture = (name, webp) => {
  const tex = doc.createTexture(name).setImage(new Uint8Array(webp)).setMimeType("image/webp").setURI(`${name}.webp`);
  encoded.add(tex);
  return tex;
};

const bodyMat = root.listMaterials().find((m) => m.getName() === "PSP_Body");
const screenMat = root.listMaterials().find((m) => m.getName() === "PSP_Screen");
const screenPrim = root
  .listNodes()
  .find((n) => n.getName() === "Screen")
  ?.getMesh()
  ?.listPrimitives()[0];
const ormTex = bodyMat?.getMetallicRoughnessTexture();
const report = [];

if (bodyMat && ormTex) {
  const orm = await decode(ormTex.getImage());
  const { width: W, height: H, channels: C } = orm.info;
  const N = W * H;

  // --- AO en escala de grises ---------------------------------------------------------------
  const aoRaw = Buffer.alloc(N);
  for (let i = 0; i < N; i++) aoRaw[i] = orm.data[i * C];
  const ao = await resizeRaw(aoRaw, W, H, 1, size);
  const aoTex = newTexture("PSP_Body_AO", await webpLossy(fromRaw(ao.data, ao.info.width, ao.info.height, ao.info.channels), 85));
  const aoStrength = bodyMat.getOcclusionStrength();
  bodyMat.setOcclusionTexture(aoTex).setOcclusionStrength(aoStrength);
  bodyMat.getOcclusionTextureInfo().setTexCoord(0);

  // --- Metal/rugosidad con contraste estirado ------------------------------------------------
  const k = stretchFactor(orm.data, C, 1, 4, 0.997);
  const mrRaw = Buffer.alloc(N * 3);
  for (let i = 0; i < N; i++) {
    const r = Math.min(255, Math.round(orm.data[i * C + 1] * k));
    mrRaw[i * 3] = r;
    mrRaw[i * 3 + 1] = r;
    mrRaw[i * 3 + 2] = orm.data[i * C + 2];
  }
  const mr = await resizeRaw(mrRaw, W, H, 3, size);
  const mrTex = newTexture("PSP_Body_MR", await webpLossy(fromRaw(mr.data, mr.info.width, mr.info.height, mr.info.channels), 90));
  bodyMat.setMetallicRoughnessTexture(mrTex).setRoughnessFactor(bodyMat.getRoughnessFactor() / k);
  bodyMat.getMetallicRoughnessTextureInfo().setTexCoord(0);
  report.push(`ORM separado: AO gris + rugosidad x${k} (roughnessFactor ${(1 / k).toFixed(4)})`);

  // --- Vidrio de la pantalla: recorte nativo de la rugosidad bajo TEXCOORD_1 -----------------
  const atlasUV = screenPrim?.getAttribute("TEXCOORD_1");
  if (screenMat && atlasUV) {
    const lo = [Infinity, Infinity];
    const hi = [-Infinity, -Infinity];
    for (let i = 0, el = [0, 0]; i < atlasUV.getCount(); i++) {
      atlasUV.getElement(i, el);
      for (let c = 0; c < 2; c++) {
        lo[c] = Math.min(lo[c], el[c]);
        hi[c] = Math.max(hi[c], el[c]);
      }
    }
    const pad = 4; // texeles de margen para el filtrado
    const x0 = Math.max(0, Math.floor(lo[0] * W) - pad);
    const y0 = Math.max(0, Math.floor(lo[1] * H) - pad);
    const x1 = Math.min(W, Math.ceil(hi[0] * W) + pad);
    const y1 = Math.min(H, Math.ceil(hi[1] * H) + pad);
    const cw = x1 - x0;
    const ch = y1 - y0;
    const crop = Buffer.alloc(cw * ch);
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) crop[y * cw + x] = orm.data[((y0 + y) * W + x0 + x) * C + 1];
    const kg = stretchFactor(crop, 1, 0, 6, 0.9995);
    for (let i = 0; i < crop.length; i++) crop[i] = Math.min(255, Math.round(crop[i] * kg));
    // Escala de grises (R = G = B): G = rugosidad, B ignorado porque metallicFactor = 0.
    const glassTex = newTexture("PSP_Screen_Glass", await webpLossy(fromRaw(crop, cw, ch, 1), 92));
    screenMat.setMetallicRoughnessTexture(glassTex).setMetallicFactor(0).setRoughnessFactor(1 / kg);
    const transform = doc
      .createExtension(KHRTextureTransform)
      .createTransform()
      .setScale([W / cw, H / ch])
      .setOffset([-x0 / cw, -y0 / ch]);
    screenMat.getMetallicRoughnessTextureInfo().setTexCoord(1).setExtension("KHR_texture_transform", transform);
    screenMat.setOcclusionTexture(aoTex);
    screenMat.getOcclusionTextureInfo().setTexCoord(1);
    report.push(`Vidrio: recorte ${cw}x${ch}px del atlas (${x0},${y0}), rugosidad x${kg}`);
  } else {
    console.warn("AVISO: Screen sin TEXCOORD_1 (UV del atlas): el vidrio no tendra huellas. Ejecuta model:prepare.");
  }
}

// --- Variante blanca ----------------------------------------------------------------------------
if (bodyMat && existsSync(whiteSrc)) {
  const whiteDoc = await io.read(whiteSrc);
  const whiteImage = whiteDoc
    .getRoot()
    .listMaterials()
    .find((m) => m.getName() === "PSP_Body_White")
    ?.getBaseColorTexture()
    ?.getImage();
  if (!whiteImage) throw new Error(`${whiteSrc} no tiene el material PSP_Body_White con textura`);
  const { data, info } = await decode(whiteImage);
  const r = await resizeRaw(data, info.width, info.height, info.channels, size);
  const whiteTex = newTexture("PSP_Body_White", await webpLossy(fromRaw(r.data, r.info.width, r.info.height, r.info.channels), 90));
  // clone() conserva las referencias a la AO, la rugosidad y las normales ya procesadas arriba.
  const whiteMat = bodyMat.clone().setName("PSP_Body_White").setBaseColorTexture(whiteTex);

  const variants = doc.createExtension(KHRMaterialsVariants);
  const black = variants.createMapping().addVariant(variants.createVariant("Negro")).setMaterial(bodyMat);
  const white = variants.createMapping().addVariant(variants.createVariant("Blanco")).setMaterial(whiteMat);
  let prims = 0;
  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMaterial() !== bodyMat) continue;
      prim.setExtension("KHR_materials_variants", variants.createMappingList().addMapping(black).addMapping(white));
      prims++;
    }
  report.push(`Variante blanca: atlas de ${path.basename(whiteSrc)}, ${prims} primitivas con KHR_materials_variants`);
} else if (bodyMat) {
  console.warn(`AVISO: no existe ${whiteSrc}: el GLB saldrá sin variante blanca (npm run model:white).`);
}

// Resto de texturas (base color, normales): una a una con sharp directo. (textureCompress de
// gltf-transform procesa en paralelo y algunas builds de libvips en Windows fallan).
for (const tex of root.listTextures()) {
  if (encoded.has(tex)) continue;
  const slots = materialSlots(tex);
  if (!slots.length) continue; // la ORM original ya no se usa: prune() la elimina
  const isNormal = slots.includes("normalTexture");
  const { data, info } = await decode(tex.getImage());
  const r = await resizeRaw(data, info.width, info.height, info.channels, size);
  const img = fromRaw(r.data, r.info.width, r.info.height, r.info.channels);
  const webp = isNormal ? await img.webp({ nearLossless: true, quality: 80 }).toBuffer() : await webpLossy(img, 90);
  tex.setImage(new Uint8Array(webp)).setMimeType("image/webp");
  tex.setURI((tex.getURI() || tex.getName() || "texture").replace(/\.(png|jpe?g)$/i, "") + ".webp");
}
doc.createExtension(EXTTextureWebP).setRequired(true);

// keepAttributes: la UV 0 de "Screen" no la usa ninguna textura del GLB, pero el shader TSL si.
await doc.transform(dedup(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));

mkdirSync(path.dirname(out), { recursive: true });
await io.write(out, doc);

const kb = (f) => (statSync(f).size / 1024).toFixed(0) + " KB";
console.log(`Entrada : ${src} (${kb(src)})`);
console.log(`Salida  : ${out} (${kb(out)})`);
for (const line of report) console.log("  " + line);
for (const tex of root.listTextures()) {
  const slots = [...new Set(materialSlots(tex))];
  const [w, h] = tex.getSize() ?? [0, 0];
  console.log(
    `  textura ${tex.getName() || "?"} [${slots.join("/")}]: ${w}x${h} ${tex.getMimeType()} ${(tex.getImage().byteLength / 1024).toFixed(0)} KB`,
  );
}
console.log("Nodos:", root.listNodes().map((n) => n.getName()).join(", "));
