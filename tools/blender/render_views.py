# Render orthographic turnaround views of a GLB (Workbench, textured) for checking.
# Usage: Blender -b --factory-startup -P render_views.py -- <file.glb> <out_prefix> [views=+x,-x,+y,-y] [action_name frame]
import bpy, sys, math, mathutils
args = sys.argv[sys.argv.index("--") + 1:]
path, out = args[0], args[1]
views = (args[2] if len(args) > 2 else "+x,-x,+y,-y").split(",")
action = args[3] if len(args) > 3 else None
frame = int(args[4]) if len(args) > 4 else 1
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
sc = bpy.context.scene
if action:
    arm = next(o for o in sc.objects if o.type == "ARMATURE")
    arm.animation_data.action = bpy.data.actions[action]
    sc.frame_set(frame)
lo = mathutils.Vector((1e9,) * 3); hi = -lo
dg = bpy.context.evaluated_depsgraph_get()
for o in sc.objects:
    if o.type != "MESH": continue
    ev = o.evaluated_get(dg); m = ev.to_mesh()
    for v in m.vertices:
        w = o.matrix_world @ v.co
        lo = mathutils.Vector(map(min, lo, w)); hi = mathutils.Vector(map(max, hi, w))
    ev.to_mesh_clear()
c = (lo + hi) / 2; size = max(hi - lo) * 1.1
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"; sc.display.shading.color_type = "TEXTURE"
sc.render.resolution_x = sc.render.resolution_y = 768
sc.render.film_transparent = False
sc.world = bpy.data.worlds.new("w") if not sc.world else sc.world
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam)
cam.data.type = "ORTHO"; cam.data.ortho_scale = size; sc.camera = cam
dirs = {"+x": (1,0,0), "-x": (-1,0,0), "+y": (0,1,0), "-y": (0,-1,0), "top": (0,0,1), "3q": (-0.7,-0.7,0.3)}
for v in views:
    d = mathutils.Vector(dirs[v]).normalized()
    cam.location = c + d * 5
    cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = f"{out}_{v.replace('+','p').replace('-','m')}.png"
    bpy.ops.render.render(write_still=True)
print("bounds", tuple(round(x,3) for x in lo), tuple(round(x,3) for x in hi))
