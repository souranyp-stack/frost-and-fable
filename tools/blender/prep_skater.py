# Turn the raw Tripo GLB into the game-ready main skater:
#   face -Y in Blender (+Z in glTF / three.js), scale to human size with the blade bottoms at z = 0,
#   decimate for the web, shrink the 4K textures, build a humanoid skeleton (Mixamo-style names,
#   plus a two-bone ponytail) and skin the mesh with automatic weights.
# Usage: Blender -b --factory-startup -P prep_skater.py -- <raw.glb> <out.glb> [height_m=1.55] [tris=50000]
import bpy, bmesh, sys, math, mathutils
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[0], args[1]
HEIGHT = float(args[2]) if len(args) > 2 else 1.55
TRIS = int(args[3]) if len(args) > 3 else 50000

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
obj = next(o for o in bpy.context.scene.objects if o.type == "MESH")
obj.name = "Skater"; obj.data.name = "SkaterMesh"
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# --- orientation and scale -------------------------------------------------------------
me = obj.data
zs = [v.co.z for v in me.vertices]
zmin, zmax = min(zs), max(zs)
raw_h = zmax - zmin
s = HEIGHT / raw_h
# raw model faces +X with its left on +Y; turn -90 deg about Z so it faces -Y (glTF +Z)
R = Matrix.Rotation(-math.pi / 2, 4, "Z")
M = Matrix.Scale(s, 4) @ Matrix.Translation((0, 0, -zmin)) @ R
me.transform(M)
me.update()
print(f"raw height {raw_h:.4f} -> scale {s:.4f}")

def raw(p):
    """Landmark measured on the raw model (X forward, Y = character's left, Z up) -> final space."""
    return (M @ Vector(p).to_4d()).to_3d()

# --- decimate ----------------------------------------------------------------------------
me.calc_loop_triangles()
n0 = len(me.loop_triangles)
dec = obj.modifiers.new("Decimate", "DECIMATE")
dec.ratio = min(1.0, TRIS / n0)
dec.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier=dec.name)
me.calc_loop_triangles()
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
bm.to_mesh(me); bm.free()
print("mesh fixed by validate:", me.validate(verbose=False))
me.calc_loop_triangles()
print(f"triangles {n0} -> {len(me.loop_triangles)}")
bpy.ops.object.shade_smooth()

# --- textures: 4K -> web sizes -----------------------------------------------------------
for img in bpy.data.images:
    target = 1024 if img.name.startswith("ORM") else 2048
    if img.size[0] > target:
        img.scale(target, target)
        print("resized", img.name, "->", target)
for mat in bpy.data.materials:
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Emission Strength"].default_value = 0.0
        bsdf.inputs["Emission Color"].default_value = (0, 0, 0, 1)

# --- skeleton ----------------------------------------------------------------------------
# Joint positions measured from orthographic renders of the raw model (units: raw, height 1.0).
J = {
    "Hips": (0.0, 0.0, -0.075), "Spine": (0.0, 0.0, -0.015), "Spine1": (0.0, 0.0, 0.06),
    "Neck": (0.0, 0.0, 0.165), "Head": (0.0, 0.0, 0.205), "HeadTop": (0.0, 0.0, 0.46),
    "Ponytail": (-0.065, 0.06, 0.245), "Ponytail1": (-0.115, 0.135, 0.215), "PonytailEnd": (-0.155, 0.205, 0.175),
}
SIDE = {  # left side; the right side mirrors Y
    "Shoulder": (0.0, 0.022, 0.15), "Arm": (0.0, 0.078, 0.135), "ForeArm": (0.004, 0.18, 0.056),
    "Hand": (0.01, 0.245, -0.002), "HandEnd": (0.02, 0.335, -0.07),
    "UpLeg": (0.0, 0.056, -0.1), "Leg": (0.012, 0.066, -0.255), "Foot": (0.022, 0.094, -0.368),
    "ToeEnd": (0.11, 0.094, -0.44),
}
for side, sy in (("Left", 1), ("Right", -1)):
    for k, (x, y, z) in SIDE.items():
        J[side + k] = (x, y * sy, z)

arm_data = bpy.data.armatures.new("SkaterRig")
rig = bpy.data.objects.new("SkaterRig", arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.ops.object.select_all(action="DESELECT")
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones
def bone(name, head, tail, parent=None, connect=False, deform=True):
    b = eb.new(name)
    b.head, b.tail = raw(J[head]), raw(J[tail])
    if parent: b.parent = eb[parent]; b.use_connect = connect
    b.use_deform = deform
    return b
bone("Hips", "Hips", "Spine")
bone("Spine", "Spine", "Spine1", "Hips", True)
bone("Spine1", "Spine1", "Neck", "Spine", True)
bone("Neck", "Neck", "Head", "Spine1", True)
bone("Head", "Head", "HeadTop", "Neck", True)
bone("Ponytail", "Ponytail", "Ponytail1", "Head")
bone("Ponytail1", "Ponytail1", "PonytailEnd", "Ponytail", True)
for S in ("Left", "Right"):
    bone(S + "Shoulder", S + "Shoulder", S + "Arm", "Spine1")
    bone(S + "Arm", S + "Arm", S + "ForeArm", S + "Shoulder", True)
    bone(S + "ForeArm", S + "ForeArm", S + "Hand", S + "Arm", True)
    bone(S + "Hand", S + "Hand", S + "HandEnd", S + "ForeArm", True)
    bone(S + "UpLeg", S + "UpLeg", S + "Leg", "Hips")
    bone(S + "Leg", S + "Leg", S + "Foot", S + "UpLeg", True)
    bone(S + "Foot", S + "Foot", S + "ToeEnd", S + "Leg", True)
# consistent rolls: every bone's local Z points forward (-Y)
for b in eb:
    b.align_roll(Vector((0, -1, 0)))
bpy.ops.object.mode_set(mode="OBJECT")

# --- skin ----------------------------------------------------------------------------------
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True); rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
bpy.context.view_layer.objects.active = obj
bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
groups = {g.index: g.name for g in obj.vertex_groups}
unweighted = sum(1 for v in obj.data.vertices if not any(g.weight > 1e-4 for g in v.groups))
print("vertex groups:", len(groups), "unweighted verts:", unweighted, "of", len(obj.data.vertices))

bpy.ops.export_scene.gltf(
    filepath=dst, export_format="GLB", export_yup=True, export_apply=False,
    export_image_format="WEBP", export_image_quality=88,
    export_skins=True, export_animations=False, export_morph=False,
    export_texcoords=True, export_normals=True, export_tangents=False,
)
print("exported", dst)
