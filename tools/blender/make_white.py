"""
Crea la variante blanca ("blanco cerámico") del PSP a partir del modelo preparado.

Uso (desde la raíz del proyecto):
    npm run model:white   -> assets/build/psp_white_prepared.glb
                             + psp_white_basecolor.png y psp_white_preview_{front,back}.png

Trabaja sobre una copia: importa assets/build/psp_prepared.glb (de prepare_psp.py), repinta el
atlas de color del cuerpo y exporta el modelo completo con ese color. Después
tools/optimize-model.mjs toma de aquí solo la textura nueva, porque la geometría es idéntica.

Cómo se repinta el atlas (PSP_Body, compartido por la carcasa y todos los botones):
  - Pintura negra -> blanco cerámico. Conserva la variación del original, invertida: lo que en
    negro era un poco más claro (las teclas) queda un poco más gris, como en el PSP blanco real.
  - Serigrafías claras (SONY, POWER/HOLD, símbolos, HOME/START, el logo PSP del UMD...) -> gris
    medio. El disco del UMD (negro en el original) queda blanco con el logo en gris, como en el
    PSP blanco real.
  - Se dejan como estaban:
      * lo metálico (canal B del mapa metal/rugosidad: el anillo plateado del UMD),
      * el marco negro alrededor del LCD (en el PSP blanco la ventana de la pantalla es negra),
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
# Ventana negra alrededor del LCD: margen sobre el área activa (fracción de su ancho/alto).
WINDOW_MARGIN = (0.04, 0.065)
WINDOW_RADIUS = 0.035  # radio de las esquinas, fracción del ancho del área activa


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
# Marco negro del LCD: texeles del cuerpo que caen en la ventana alrededor del área activa
# --------------------------------------------------------------------------------------
sv = np.array([(screen.matrix_world @ v.co)[:] for v in screen.data.vertices])
dw = sv[:, 0].max() - sv[:, 0].min()
dh = sv[:, 2].max() - sv[:, 2].min()
cx3 = (sv[:, 0].max() + sv[:, 0].min()) / 2
cz3 = (sv[:, 2].max() + sv[:, 2].min()) / 2
front_y = sv[:, 1].min()  # el frente mira a -Y
hx = dw / 2 + WINDOW_MARGIN[0] * dw
hz = dh / 2 + WINDOW_MARGIN[1] * dh
rad = WINDOW_RADIUS * dw


def window_sdf(x, z):
    qx = np.abs(x - cx3) - (hx - rad)
    qz = np.abs(z - cz3) - (hz - rad)
    outside = np.hypot(np.maximum(qx, 0), np.maximum(qz, 0))
    return outside + np.minimum(np.maximum(qx, qz), 0) - rad


me = body.data
me.calc_loop_triangles()
n_tri = len(me.loop_triangles)
tri_v = np.empty(n_tri * 3, np.int32)
tri_l = np.empty(n_tri * 3, np.int32)
tri_n = np.empty(n_tri * 3, np.float32)
me.loop_triangles.foreach_get("vertices", tri_v)
me.loop_triangles.foreach_get("loops", tri_l)
me.loop_triangles.foreach_get("normal", tri_n)
co = np.empty(len(me.vertices) * 3, np.float32)
me.vertices.foreach_get("co", co)
M = np.array(body.matrix_world)
co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
uvs = np.empty(len(me.loops) * 2, np.float32)
me.uv_layers.active.data.foreach_get("uv", uvs)
uvs = uvs.reshape(-1, 2)
tri_v, tri_l = tri_v.reshape(-1, 3), tri_l.reshape(-1, 3)
normals = tri_n.reshape(-1, 3) @ np.linalg.inv(M[:3, :3])
normals /= np.linalg.norm(normals, axis=1, keepdims=True) + 1e-9
cent = co[tri_v].mean(axis=1)
cand = np.nonzero(
    (normals[:, 1] < -0.5)
    & (np.abs(cent[:, 1] - front_y) < 0.06)
    & (np.abs(cent[:, 0] - cx3) < hx + 0.06)
    & (np.abs(cent[:, 2] - cz3) < hz + 0.06)
)[0]

window = np.zeros((H, W), np.float32)
for t in cand:
    P = co[tri_v[t]]
    U = uvs[tri_l[t]]
    px = U[:, 0] * W - 0.5
    py = U[:, 1] * H - 0.5
    d = (py[1] - py[2]) * (px[0] - px[2]) + (px[2] - px[1]) * (py[0] - py[2])
    if abs(d) < 1e-9:
        continue
    x0, x1 = max(int(px.min()) - 2, 0), min(int(px.max()) + 3, W)
    y0, y1 = max(int(py.min()) - 2, 0), min(int(py.max()) + 3, H)
    if x0 >= x1 or y0 >= y1:
        continue
    gx, gy = np.meshgrid(np.arange(x0, x1, dtype=np.float32), np.arange(y0, y1, dtype=np.float32))
    b0 = ((py[1] - py[2]) * (gx - px[2]) + (px[2] - px[1]) * (gy - py[2])) / d
    b1 = ((py[2] - py[0]) * (gx - px[2]) + (px[0] - px[2]) * (gy - py[2])) / d
    b2 = 1 - b0 - b1
    eps = 1.5 / math.sqrt(abs(d))  # ~1.5 texeles de margen para que no queden costuras
    inside = (b0 > -eps) & (b1 > -eps) & (b2 > -eps)
    if not inside.any():
        continue
    X = b0 * P[0, 0] + b1 * P[1, 0] + b2 * P[2, 0]
    Z = b0 * P[0, 2] + b1 * P[1, 2] + b2 * P[2, 2]
    area3 = np.linalg.norm(np.cross(P[1] - P[0], P[2] - P[0])) / 2
    texel = math.sqrt(area3 / (abs(d) / 2))  # tamaño de un texel en el mundo (antialias del borde)
    alpha = np.clip(0.5 - window_sdf(X, Z) / max(texel, 1e-6), 0, 1)
    sub = window[y0:y1, x0:x1]
    np.maximum(sub, np.where(inside, alpha, 0), out=sub)

log(f"marco del LCD: {len(cand)} triángulos, {int((window > 0.5).sum())} texeles")
np.maximum(keep, window, out=keep)
del window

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
