"""
Prepara el modelo "Sony PSP" (Ilya Ostrovsky, CC-BY 4.0) para la web.

Uso (desde la raiz del proyecto):
    npm run model:prepare            -> assets/build/psp_prepared.glb + reporte
    npm run model:inspect            -> solo reporte + render de verificacion

Que hace:
  1. Importa el GLB de Sketchfab y elimina el plano "ground".
  2. Endereza el PSP (en el original esta recostado ~45 grados): pantalla mirando a +Z en
     three.js, arriba = +Y, centrado en el origen y en una escala de 1 unidad = 10 cm.
  3. Une las 4 piezas de la carcasa en "Body" (un solo draw call).
  4. Clasifica los 15 botones por su posicion y les da nombres estables:
        DPad_Up / DPad_Down / DPad_Left / DPad_Right
        Btn_Triangle / Btn_Circle / Btn_Cross / Btn_Square
        Btn_Home / Btn_VolDown / Btn_VolUp / Btn_Display / Btn_Sound / Btn_Select / Btn_Start
     Cada boton queda con su pivote en el centro, para poder hundirlo en su eje local -Z.
  5. "Screen": nuevo material PSP_Screen y UVs re-proyectados en 0..1 exactamente sobre el
     area activa del display (la que el artista uso para la captura del XMB), u -> derecha,
     v -> arriba. En three.js ese material se reemplaza por un NodeMaterial TSL.
     Las UV originales del atlas se conservan como segundo juego ("AtlasUV" -> TEXCOORD_1) para
     que el vidrio lea las huellas y manchas del mapa de rugosidad original.
  6. Quita la textura emisiva del material del cuerpo (solo contenia la captura de pantalla).
"""

import bpy
import bmesh
import json
import math
import os
import sys

import numpy as np
from mathutils import Matrix, Vector

# --------------------------------------------------------------------------------------
# Argumentos
# --------------------------------------------------------------------------------------
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODE = argv[0] if len(argv) > 0 else "prepare"
SRC = os.path.abspath(argv[1]) if len(argv) > 1 else os.path.abspath("assets/source/psp.glb")
OUT = os.path.abspath(argv[2]) if len(argv) > 2 else os.path.abspath("assets/build/psp_prepared.glb")
REPORT_DIR = os.path.dirname(OUT)
os.makedirs(REPORT_DIR, exist_ok=True)

SCALE = 0.1  # el original esta en "cm como metros": 16.8 m de ancho -> 1.68 unidades

report = {"source": SRC, "output": OUT, "mode": MODE}


def log(*a):
    print("[prepare_psp]", *a, flush=True)


# --------------------------------------------------------------------------------------
# Utilidades
# --------------------------------------------------------------------------------------
def world_bounds(objs):
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for o in objs:
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    return lo, hi


def center_of(o):
    lo, hi = world_bounds([o])
    return (lo + hi) * 0.5


def select_only(objs, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objs[0] if objs else None)


def apply_transforms(objs):
    select_only(objs)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


# --------------------------------------------------------------------------------------
# 1. Importar
# --------------------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

for o in list(bpy.data.objects):
    if o.name.lower().startswith("ground"):
        bpy.data.objects.remove(o, do_unlink=True)

meshes = [o for o in bpy.data.objects if o.type == "MESH"]
# Desparentar conservando la transformacion y borrar los empties de la jerarquia FBX.
for o in meshes:
    mw = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = mw
for o in list(bpy.data.objects):
    if o.type == "EMPTY":
        bpy.data.objects.remove(o, do_unlink=True)
apply_transforms(meshes)


def short(o):
    # "button12_low_sony_psp_0" -> "button12"
    return o.name.split("_low")[0].split(".")[0]


by_short = {short(o): o for o in meshes}
log("piezas:", sorted(by_short))
screen = by_short["screen"]
body_parts = [by_short[k] for k in ("toppart", "middlepart", "bottompart", "cap") if k in by_short]
buttons = [o for k, o in by_short.items() if k.startswith("button")]

# --------------------------------------------------------------------------------------
# 2. Enderezar: normal de la pantalla -> frente, eje largo -> derecha
# --------------------------------------------------------------------------------------
n = Vector((0, 0, 0))
for p in screen.data.polygons:
    n += p.normal * p.area
n.normalize()
body_lo, body_hi = world_bounds(body_parts)
body_c = (body_lo + body_hi) * 0.5
screen_c = center_of(screen)
if n.dot(screen_c - body_c) < 0:
    n = -n

right = Vector((1, 0, 0))
right = (right - n * right.dot(n)).normalized()
up = n.cross(right).normalized()

# La fila inferior de botones (HOME, VOL, SELECT, START...) esta debajo de la pantalla.
row_c = sum((center_of(b) for b in buttons), Vector()) / max(1, len(buttons))
if up.dot(screen_c - row_c) < 0:
    # Estamos mirando el aparato desde atras: invertir el eje derecho.
    right = -right
    up = n.cross(right).normalized()

src = Matrix((right, up, n)).transposed()  # columnas: right, up, front
dst = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))  # columnas: +X, +Z(arriba), -Y(frente en Blender)
R = (dst @ src.transposed()).to_4x4()
tilt = math.degrees(math.acos(max(-1, min(1, n.dot(Vector((0, -1, 0)))))))
report["original_tilt_deg"] = round(tilt, 3)
log(f"normal de pantalla {tuple(round(x, 4) for x in n)}  inclinacion original {tilt:.2f} grados")

for o in meshes:
    o.matrix_world = R @ o.matrix_world
apply_transforms(meshes)

lo, hi = world_bounds(body_parts)
c = (lo + hi) * 0.5
T = Matrix.Scale(SCALE, 4) @ Matrix.Translation(-c)
for o in meshes:
    o.matrix_world = T @ o.matrix_world
apply_transforms(meshes)

# --------------------------------------------------------------------------------------
# 3. Unir la carcasa
# --------------------------------------------------------------------------------------
main = by_short.get("middlepart", body_parts[0])
select_only(body_parts, active=main)
bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
body.name = "Body"
body.data.name = "Body"

# --------------------------------------------------------------------------------------
# 4. Clasificar botones
# --------------------------------------------------------------------------------------
s_lo, s_hi = world_bounds([screen])
centers = {b: center_of(b) for b in buttons}
bottom_row = sorted([b for b in buttons if centers[b].z < s_lo.z], key=lambda b: centers[b].x)
left = [b for b in buttons if b not in bottom_row and centers[b].x < 0]
right_g = [b for b in buttons if b not in bottom_row and centers[b].x > 0]


def cross_names(group, names):
    """names = (arriba, abajo, izquierda, derecha)"""
    if len(group) != 4:
        log("AVISO: grupo con", len(group), "botones; se nombran genericamente")
        return {b: f"{names[0].split('_')[0]}_{i}" for i, b in enumerate(group)}
    mid = sum((centers[b] for b in group), Vector()) / 4
    out = {}
    for b in group:
        d = centers[b] - mid
        if abs(d.x) > abs(d.z):
            out[b] = names[3] if d.x > 0 else names[2]
        else:
            out[b] = names[0] if d.z > 0 else names[1]
    assert len(set(out.values())) == 4, f"clasificacion ambigua: {out}"
    return out


names = {}
names.update(cross_names(left, ("DPad_Up", "DPad_Down", "DPad_Left", "DPad_Right")))
names.update(cross_names(right_g, ("Btn_Triangle", "Btn_Cross", "Btn_Square", "Btn_Circle")))
ROW = ["Btn_Home", "Btn_VolDown", "Btn_VolUp", "Btn_Display", "Btn_Sound", "Btn_Select", "Btn_Start"]
for i, b in enumerate(bottom_row):
    names[b] = ROW[i] if len(bottom_row) == len(ROW) else f"Btn_Bottom{i}"

report["buttons"] = {}
for b, nm in names.items():
    report["buttons"][nm] = {"source": short(b)}
    b.name = nm
    b.data.name = nm
    select_only([b])
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    blo, bhi = world_bounds([b])
    report["buttons"][nm].update(
        center=[round(x, 5) for x in b.location],
        size=[round(x, 5) for x in (bhi - blo)],
    )

# --------------------------------------------------------------------------------------
# 5. Pantalla: material propio y UV 0..1 sobre el area activa
# --------------------------------------------------------------------------------------
body_mat = screen.data.materials[0] if screen.data.materials else None

# Rectangulo iluminado de la textura emisiva = area activa del display.
uv_rect = None
if body_mat and body_mat.use_nodes:
    em_img = None
    for node in body_mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image:
            for link in node.outputs["Color"].links:
                if "Emission" in link.to_socket.name:
                    em_img = node.image
    if em_img is None:
        bsdf = next((nd for nd in body_mat.node_tree.nodes if nd.type == "BSDF_PRINCIPLED"), None)
        sock = bsdf.inputs.get("Emission Color") if bsdf else None
        if sock and sock.links:
            src_node = sock.links[0].from_node
            em_img = getattr(src_node, "image", None)
    if em_img is not None:
        W, H = em_img.size
        px = np.empty(W * H * 4, dtype=np.float32)
        em_img.pixels.foreach_get(px)
        lum = px.reshape(H, W, 4)[:, :, :3].max(axis=2)
        ys, xs = np.nonzero(lum > 0.04)
        if len(xs):
            uv_rect = (
                (xs.min() + 0.5) / W,
                (ys.min() + 0.5) / H,
                (xs.max() + 0.5) / W,
                (ys.max() + 0.5) / H,
            )
            report["emissive_rect_uv"] = [round(v, 5) for v in uv_rect]
            log("area activa en la textura emisiva (UV Blender):", report["emissive_rect_uv"])

me = screen.data
uv_layer = me.uv_layers.active
loops_pos = []
loops_uv = []
for poly in me.polygons:
    for li in poly.loop_indices:
        v = me.vertices[me.loops[li].vertex_index].co
        loops_pos.append((v.x, v.z, v.y))
        uv = uv_layer.data[li].uv
        loops_uv.append((uv.x, uv.y))
P = np.array(loops_pos)
U = np.array(loops_uv)

report["screen_vertices"] = sorted({(round(p[0], 4), round(p[1], 4), round(p[2], 4)) for p in P})

if uv_rect is not None:
    # Ajuste afin UV -> posicion (x, z) del plano de la pantalla.
    A = np.c_[U, np.ones(len(U))]
    coef, *_ = np.linalg.lstsq(A, P[:, :2], rcond=None)
    resid = float(np.abs(A @ coef - P[:, :2]).max())
    corners = np.array([[uv_rect[0], uv_rect[1], 1], [uv_rect[2], uv_rect[1], 1],
                        [uv_rect[0], uv_rect[3], 1], [uv_rect[2], uv_rect[3], 1]]) @ coef
    x0, x1 = corners[:, 0].min(), corners[:, 0].max()
    z0, z1 = corners[:, 1].min(), corners[:, 1].max()
    report["uv_affine_residual"] = resid
    log(f"ajuste afin UV->pos residuo {resid:.5f}")
else:
    x0, x1 = P[:, 0].min(), P[:, 0].max()
    z0, z1 = P[:, 1].min(), P[:, 1].max()

report["display_rect"] = {"x0": x0, "x1": x1, "y0": z0, "y1": z1,
                          "width": x1 - x0, "height": z1 - z0, "aspect": (x1 - x0) / (z1 - z0)}
log("rectangulo del display (unidades):", {k: round(v, 5) for k, v in report["display_rect"].items()})

# Segundo juego de UV ("AtlasUV" -> TEXCOORD_1): las UV originales del atlas de Sketchfab. El
# vidrio de la pantalla las usa para leer las huellas, manchas y rayas que el artista pinto en el
# canal de rugosidad del ORM (y la oclusion del marco). tools/optimize-model.mjs recorta esa zona
# del ORM en alta resolucion. TEXCOORD_0 sigue siendo el mapeo 0..1 del display.
display_uv_name = uv_layer.name
atlas_uvs = [tuple(uv_layer.data[li].uv) for li in range(len(me.loops))]
me.uv_layers.new(name="AtlasUV", do_init=False)
# (crear una capa invalida las referencias previas: volver a buscarlas por nombre)
uv_layer = me.uv_layers[display_uv_name]
atlas_layer = me.uv_layers["AtlasUV"]
for li, uv in enumerate(atlas_uvs):
    atlas_layer.data[li].uv = uv
me.uv_layers.active = uv_layer
uv_layer.active_render = True
report["screen_atlas_uv_rect"] = [round(float(v), 6) for v in (U[:, 0].min(), U[:, 1].min(), U[:, 0].max(), U[:, 1].max())]

for poly in me.polygons:
    for li in poly.loop_indices:
        v = me.vertices[me.loops[li].vertex_index].co
        uv_layer.data[li].uv = ((v.x - x0) / (x1 - x0), (v.z - z0) / (z1 - z0))

screen_mat = bpy.data.materials.new("PSP_Screen")
screen_mat.use_nodes = True
bsdf = screen_mat.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (0.0, 0.0, 0.0, 1)
bsdf.inputs["Roughness"].default_value = 0.08
me.materials.clear()
me.materials.append(screen_mat)
screen.name = "Screen"
me.name = "Screen"
select_only([screen])
bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")

# --------------------------------------------------------------------------------------
# 6. Material del cuerpo: sin emisivo
# --------------------------------------------------------------------------------------
if body_mat:
    body_mat.name = "PSP_Body"
    nt = body_mat.node_tree
    bsdf = next((nd for nd in nt.nodes if nd.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        sock = bsdf.inputs.get("Emission Color")
        for link in list(sock.links):
            nt.links.remove(link)
        sock.default_value = (0, 0, 0, 1)
        bsdf.inputs["Emission Strength"].default_value = 0.0
    for nd in list(nt.nodes):
        if nd.type == "TEX_IMAGE" and not nd.outputs["Color"].links and not nd.outputs["Alpha"].links:
            nt.nodes.remove(nd)

lo, hi = world_bounds([o for o in bpy.data.objects if o.type == "MESH"])
report["bounds"] = {"min": list(lo), "max": list(hi), "size": list(hi - lo)}
report["objects"] = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
report["triangles"] = sum(sum(len(p.vertices) - 2 for p in o.data.polygons)
                          for o in bpy.data.objects if o.type == "MESH")
log("tamano final (Blender XYZ):", [round(x, 4) for x in report["bounds"]["size"]])

# --------------------------------------------------------------------------------------
# Render de verificacion (frontal, colores por objeto)
# --------------------------------------------------------------------------------------
def render_preview(path):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "OBJECT"
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 800
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("w")
    scene.world = world
    palette = [(0.9, 0.3, 0.3, 1), (0.3, 0.8, 0.4, 1), (0.3, 0.5, 0.95, 1), (0.95, 0.8, 0.2, 1),
               (0.8, 0.4, 0.9, 1), (0.2, 0.85, 0.85, 1), (1, 0.55, 0.2, 1)]
    for i, o in enumerate(sorted((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: o.name)):
        o.color = (0.12, 0.12, 0.13, 1) if o.name == "Body" else (
            (0.15, 0.45, 0.9, 1) if o.name == "Screen" else palette[i % len(palette)])
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 1.9
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (0, -5, 0)
    cam.rotation_euler = (math.radians(90), 0, 0)
    scene.camera = cam
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


preview = os.path.join(REPORT_DIR, "psp_preview.png")
render_preview(preview)
report["preview"] = preview

with open(os.path.join(REPORT_DIR, "psp_report.json"), "w", encoding="utf-8") as f:
    json.dump(report, f, indent=2, default=float)
log("reporte:", os.path.join(REPORT_DIR, "psp_report.json"))

# --------------------------------------------------------------------------------------
# Exportar
# --------------------------------------------------------------------------------------
if MODE == "prepare":
    # Devolver colores de objeto neutros (no se exportan, pero por limpieza)
    for o in bpy.data.objects:
        o.color = (1, 1, 1, 1)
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
