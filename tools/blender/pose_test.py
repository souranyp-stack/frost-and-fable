# Pose the rigged skater with rotations given in character space (X = her left, Y = forward, Z = up,
# Blender axes) and render views, to check the skin weights deform cleanly.
# Usage: Blender -b --factory-startup -P pose_test.py -- <rigged.glb> <out_prefix> <pose_name>
import bpy, sys, math, mathutils
from mathutils import Euler, Matrix, Vector
args = sys.argv[sys.argv.index("--") + 1:]
path, out, pose_name = args
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
sc = bpy.context.scene
rig = next(o for o in sc.objects if o.type == "ARMATURE")
D = math.radians
POSES = {
    # degrees about armature X (her left), Y (back, since she faces -Y), Z (up)
    "stress": {
        "LeftArm": (0, -45, 0), "RightArm": (0, 45, 0),           # raise both arms
        "LeftForeArm": (0, 0, -60), "RightForeArm": (0, 0, 60),   # bend elbows forward
        "LeftUpLeg": (-70, 0, 0), "LeftLeg": (90, 0, 0),          # lift left knee
        "RightUpLeg": (20, 0, 0),
        "Spine1": (15, 0, 0), "Head": (0, 0, 35),
    },
    "crouch": {
        "LeftUpLeg": (-60, 0, 0), "RightUpLeg": (-60, 0, 0),
        "LeftLeg": (90, 0, 0), "RightLeg": (90, 0, 0), "LeftFoot": (-30, 0, 0), "RightFoot": (-30, 0, 0),
        "Spine": (25, 0, 0), "Spine1": (10, 0, 0), "LeftArm": (0, 20, 0), "RightArm": (0, -20, 0),
        "Ponytail": (-25, 0, 0),
    },
}
pose = POSES[pose_name]
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="POSE")
# process parents first; delta applied in armature space at rest orientation
def depth(b):
    d = 0
    while b.parent: b = b.parent; d += 1
    return d
for pb in sorted(rig.pose.bones, key=lambda p: depth(p.bone)):
    if pb.name not in pose: continue
    x, y, z = pose[pb.name]
    R = Euler((D(x), D(y), D(z)), "XYZ").to_matrix()
    Rest = pb.bone.matrix_local.to_3x3()
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = (Rest.inverted() @ R @ Rest).to_quaternion()
bpy.ops.object.mode_set(mode="OBJECT")
bpy.context.view_layer.update()
sys.argv = [sys.argv[0], "--", path, out]
lo = Vector((-0.6, -0.6, 0)); hi = Vector((0.6, 0.6, 1.6)); c = (lo + hi) / 2
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"; sc.display.shading.color_type = "TEXTURE"
sc.render.resolution_x = sc.render.resolution_y = 640
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam)
cam.data.type = "ORTHO"; cam.data.ortho_scale = 1.8; sc.camera = cam
for name, d in {"front": (0, -1, 0.1), "side": (1, 0, 0.1), "q": (-0.7, -0.7, 0.35)}.items():
    d = Vector(d).normalized(); cam.location = Vector((0, 0, 0.8)) + d * 5
    cam.rotation_euler = (Vector((0, 0, 0.8)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = f"{out}_{pose_name}_{name}.png"
    bpy.ops.render.render(write_still=True)
