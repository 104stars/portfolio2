"""
Crea la variante blanca ("blanco cerámico") del PSP a partir del modelo preparado.

Uso (desde la raíz del proyecto):
    npm run model:white   -> assets/build/psp_white_prepared.glb
                             + psp_white_basecolor.png y psp_white_preview_{front,back}.png

Trabaja sobre una copia: importa assets/build/psp_prepared.glb (de prepare_psp.py), repinta el
atlas de color del cuerpo y exporta el modelo completo con ese color. Después
tools/optimize-model.mjs toma de aquí solo la textura nueva, porque la geometría es idéntica.

Cómo se repinta el atlas (PSP_Body, compartido por la carcasa y todos los botones):
  - Pintura negra -> blanco cerámico (también el marco alrededor del LCD). Conserva la variación del original, invertida: lo que en
    negro era un poco más claro (las teclas) queda un poco más gris, como en el PSP blanco real.
  - Serigrafías claras (SONY, POWER/HOLD, símbolos, HOME/START, el logo PSP del UMD...) -> gris
    medio. El disco del UMD (negro en el original) queda blanco con el logo en gris, como en el
    PSP blanco real.
  - Se dejan como estaban:
      * lo metálico (canal B del mapa metal/rugosidad: el anillo plateado del UMD),
      * lo saturado (pilotos de color y la captura de pantalla que no usa la carcasa).
"""

import bpy
import math
import os
import sys

import numpy as np

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SRC = os.path.abspath(argv[0]) if len(argv) > 0 else os.path.abspath("assets/build/psp_prepared.glb")
OUT = os.path.abspath(argv[1]) if len(argv) > 1 else os.path.abspath("assets/build/psp_white_prepared.glb")
OUT_DIR = os.path.dirname(OUT)

# Colores (sRGB, 0..1). Referencia: PSP-1000 "Ceramic White".
WHITE = np.array([0.895, 0.9, 0.89], np.float32)
PRINT_GRAY = np.array([0.56, 0.565, 0.575], np.float32)
PAINT_LUMA = 0.1  # luma de la pintura negra en el atlas original


def log(*a):
    print("[make_white]", *a, flush=True)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def upstream_image(socket):
    """Nodo de imagen que alimenta (directa o indirectamente) una entrada del BSDF."""
    stack = [link.from_node for link in socket.links]
    seen = set()
    while stack:
        node = stack.pop()
        if node.name in seen:
            continue
        seen.add(node.name)
        if node.type == "TEX_IMAGE" and node.image:
            return node
        for inp in node.inputs:
            stack.extend(link.from_node for link in inp.links)
    return None


def read_pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)  # fila 0 = abajo (v = 0), como las UV de Blender


# --------------------------------------------------------------------------------------
# Cargar la copia
# --------------------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

body = bpy.data.objects.get("Body")
screen = bpy.data.objects.get("Screen")
mat = bpy.data.materials.get("PSP_Body")
if not (body and screen and mat):
    raise SystemExit("El modelo preparado no tiene Body/Screen/PSP_Body: ejecuta npm run model:prepare")

bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
base_node = upstream_image(bsdf.inputs["Base Color"])
mr_node = upstream_image(bsdf.inputs["Metallic"])
if not base_node:
    raise SystemExit("PSP_Body no tiene textura de color base")

base = read_pixels(base_node.image)
H, W = base.shape[:2]
log(f"atlas de color {W}x{H}, metal/rugosidad: {mr_node.image.name if mr_node else 'no'}")

keep = np.zeros((H, W), np.float32)  # 1 = se queda como en el negro

# --------------------------------------------------------------------------------------
# Metal (anillo del UMD)
# --------------------------------------------------------------------------------------
if mr_node:
    mr = read_pixels(mr_node.image)
    if mr.shape[:2] != (H, W):
        raise SystemExit("El mapa metal/rugosidad no tiene el tamaño del atlas")
    metal = smoothstep(0.3, 0.7, mr[..., 2])
    del mr
    np.maximum(keep, metal, out=keep)
    log(f"metal: {int((metal > 0.5).sum())} texeles")
    del metal

# --------------------------------------------------------------------------------------
# Repintar
# --------------------------------------------------------------------------------------
rgb = base[..., :3]
luma = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
chroma = rgb.max(axis=-1) - rgb.min(axis=-1)
np.maximum(keep, smoothstep(0.15, 0.3, chroma), out=keep)

printed = smoothstep(0.17, 0.6, luma)[..., None]  # 0 = pintura, 1 = serigrafía
paint = WHITE - (np.clip(luma - PAINT_LUMA, -0.05, 0.2) * 0.55)[..., None]
white = paint * (1 - printed) + PRINT_GRAY * printed
k = keep[..., None]
out = np.empty_like(base)
out[..., :3] = white * (1 - k) + rgb * k
out[..., 3] = base[..., 3]
del rgb, luma, chroma, printed, paint, white, k

img = bpy.data.images.new("PSP_Body_White", W, H, alpha=True)
img.pixels.foreach_set(out.ravel())
img.file_format = "PNG"
img.filepath_raw = os.path.join(OUT_DIR, "psp_white_basecolor.png")
img.save()
img.pack()
del out, base

base_node.image = img
mat.name = "PSP_Body_White"
mat.node_tree.nodes.active = base_node  # Workbench usa la imagen activa en el render de prueba
log("atlas blanco:", img.filepath_raw)

# --------------------------------------------------------------------------------------
# Render de verificación (frente y dorso, con texturas)
# --------------------------------------------------------------------------------------
scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "TEXTURE"
scene.display.shading.show_specular_highlight = True
scene.render.resolution_x = 1600
scene.render.resolution_y = 800
scene.world = bpy.data.worlds.new("w")
scene.world.color = (0.05, 0.05, 0.06)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type = "ORTHO"
cam.data.ortho_scale = 1.9
scene.collection.objects.link(cam)
scene.camera = cam
for side, y, rz in (("front", -5, 0), ("back", 5, math.pi)):
    cam.location = (0, y, 0)
    cam.rotation_euler = (math.radians(90), 0, rz)
    scene.render.filepath = os.path.join(OUT_DIR, f"psp_white_preview_{side}.png")
    bpy.ops.render.render(write_still=True)
bpy.data.objects.remove(cam, do_unlink=True)

# --------------------------------------------------------------------------------------
# Exportar la copia completa
# --------------------------------------------------------------------------------------
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_tangents=True,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_cameras=False,
    export_lights=False,
    export_extras=True,
)
log("exportado:", OUT)
