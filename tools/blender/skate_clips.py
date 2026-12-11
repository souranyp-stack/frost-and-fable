# Generates the skating and on-foot animation clips for the main skater's rig in Blender, and exports
# them as an animation-only GLB (the armature and its actions, no mesh, no materials), so
# the character file itself is never touched.
#
# Usage:
#   Blender -b --factory-startup -P tools/blender/skate_clips.py -- \
#       public/assets/characters/main-skater.glb public/assets/characters/main-skater-anims.glb \
#       [--variants src/character/variants.js] [--sheet out_dir]
#
# How a clip is made:
#   - The legs are driven by IK. Each foot has a target (the ankle position and the blade's
#     orientation) and each knee a pole, so a planted blade stays exactly where it is put on
#     the ice and the knees bend to suit, instead of the feet drifting as they would with
#     hand-set thigh and shin angles.
#   - The hips, spine, arms, head and ponytail are posed with rotations given in the
#     character's own axes (she faces +Z, +X is her left, +Y is up), the same convention as
#     src/character/SkaterClips.js:
#        spine  +X leans forward, +Y turns to her left, -Z leans to her left
#        arms   left +Z raises, -Y swings forward; right side mirrored [x, -y, -z]
#        feet   +X toes down, +Y turns the toe to her left, +Z rolls the boot top to her right
#   - Every frame is evaluated with the constraints, read back as plain bone rotations
#     ("visual" keys) and written into one action per clip. The constraints and targets are
#     removed before export, so the GLB holds ordinary rotation tracks on the original bones.
#
# Blades: with a foot flat at its rest orientation and the ankle at its rest height
# (0.205 m), the blade edge touches the ice, so `lift` 0 means "on the ice".
import bpy, sys, math, re, os
from mathutils import Vector, Quaternion

argv = sys.argv[sys.argv.index("--") + 1:]
SRC, DST = argv[0], argv[1]
opt = {argv[i]: argv[i + 1] for i in range(2, len(argv) - 1, 2)}
FPS = 30
TAU = math.tau

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
scene = bpy.context.scene
scene.render.fps = FPS
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
bones = arm.data.bones
REST = {b.name: b.matrix_local.to_quaternion() for b in bones}
HEAD = {b.name: b.head_local.copy() for b in bones}


# --- character space <-> Blender armature space -------------------------------------------
def c2b(v):  # character (x left, y up, z forward) -> Blender (x, -z, y)
    return Vector((v[0], -v[2], v[1]))


def b2c(v):
    return Vector((v[0], v[2], -v[1]))


def cq(deg):
    """Character-space rotation from [x, y, z] degrees, Euler order YXZ (as three.js)."""
    x, y, z = (math.radians(a) for a in deg)
    return Quaternion((0, 0, 1), y) @ Quaternion((1, 0, 0), x) @ Quaternion((0, -1, 0), z)


def local(name, q):
    """Bone-local pose rotation that applies the character-space rotation q at the bone."""
    r = REST[name]
    return r.inverted() @ q @ r


def rot_y(v, deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return Vector((v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c))


ANKLE = {s: b2c(HEAD[p + "Foot"]) for s, p in (("L", "Left"), ("R", "Right"))}
KNEE = {s: b2c(HEAD[p + "Leg"]) for s, p in (("L", "Left"), ("R", "Right"))}
HIPS0 = b2c(HEAD["Hips"])

# --- IK rig ---------------------------------------------------------------------------------
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="POSE")
for pb in arm.pose.bones:
    pb.rotation_mode = "QUATERNION"
IK = {}
for side, pre in (("L", "Left"), ("R", "Right")):
    tgt = bpy.data.objects.new(f"IK_{side}", None)
    pole = bpy.data.objects.new(f"Pole_{side}", None)
    for o in (tgt, pole):
        scene.collection.objects.link(o)
        o.rotation_mode = "QUATERNION"
    tgt.location = HEAD[pre + "Foot"]
    tgt.rotation_quaternion = REST[pre + "Foot"]
    pole.location = c2b(KNEE[side] + Vector((0, 0, 0.6)))
    leg = arm.pose.bones[pre + "Leg"]
    ik = leg.constraints.new("IK")
    ik.target, ik.pole_target, ik.chain_count, ik.use_tail = tgt, pole, 2, True
    foot = arm.pose.bones[pre + "Foot"]
    cr = foot.constraints.new("COPY_ROTATION")
    cr.target, cr.target_space, cr.owner_space = tgt, "WORLD", "WORLD"
    IK[side] = (tgt, pole, ik)


def calibrate_pole(side, pre):
    """Pick the pole angle that makes the knee bend straight forward."""
    tgt, pole, ik = IK[side]
    tgt.location = HEAD[pre + "Foot"] + Vector((0, 0, 0.12))
    best = None
    for a in range(-180, 180, 5):
        ik.pole_angle = math.radians(a)
        bpy.context.view_layer.update()
        k = b2c(arm.pose.bones[pre + "Leg"].head)
        score = k.z - 3 * abs(k.x - KNEE[side].x)  # forward, and not splayed
        if best is None or score > best[0]:
            best = (score, a)
    ik.pole_angle = math.radians(best[1])
    tgt.location = HEAD[pre + "Foot"]
    print(f"pole angle {side}: {best[1]} deg")


calibrate_pole("L", "Left")
calibrate_pole("R", "Right")


# --- applying a pose ------------------------------------------------------------------------
# A pose is a dict:
#   hips: (offset [x, y, z] metres, rotation [x, y, z] degrees)
#   feet: {"L"|"R": (x, lift, z, [pitch, yaw, roll], tilt)}  x/z absolute, lift above the ice,
#         tilt (optional) an extra rotation about her left-right axis applied after the yaw
#   fk:   {bone name: [x, y, z] degrees}
#   yaw / pivot: turn the whole body (hips and feet) about a vertical axis, for spins
def apply_pose(P):
    yaw = P.get("yaw", 0.0)
    pivot = Vector(P.get("pivot", (0, 0, 0)))
    turn = lambda v: rot_y(v - pivot, yaw) + pivot
    qyaw = cq((0, yaw, 0))
    for pb in arm.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    off, hrot = P.get("hips", ((0, 0, 0), (0, 0, 0)))
    hips = arm.pose.bones["Hips"]
    want = turn(HIPS0 + Vector(off))
    hips.location = REST["Hips"].inverted() @ (c2b(want) - HEAD["Hips"])
    hips.rotation_quaternion = local("Hips", qyaw @ cq(hrot))
    for name, deg in P.get("fk", {}).items():
        arm.pose.bones[name].rotation_quaternion = local(name, cq(deg))
    for side, pre in (("L", "Left"), ("R", "Right")):
        x, lift, z, deg, *rest = P["feet"][side]
        tilt = rest[0] if rest else 0.0
        tgt, pole, _ = IK[side]
        ankle = turn(Vector((x, ANKLE[side].y + lift, z)))
        tgt.location = c2b(ankle)
        tgt.rotation_quaternion = cq((tilt, 0, 0)) @ qyaw @ cq(deg) @ REST[pre + "Foot"]
        # the knee points the way the toe does
        knee = Vector((x, KNEE[side].y, z)) + rot_y(Vector((0, 0, 0.6)), deg[1])
        pole.location = c2b(turn(knee))


DEPTH = {}
for b in bones:
    d, p = 0, b.parent
    while p:
        d, p = d + 1, p.parent
    DEPTH[b.name] = d
ORDER = sorted((pb for pb in arm.pose.bones), key=lambda pb: DEPTH[pb.name])


def bake(name, fn, duration):
    """Sample fn(t) every frame, read back the solved pose, write an action."""
    n = max(1, round(duration * FPS))
    frames = []
    for i in range(n + 1):
        apply_pose(fn(min(duration, i / FPS)))
        bpy.context.view_layer.update()
        rec = {}
        for pb in ORDER:
            m = arm.convert_space(pose_bone=pb, matrix=pb.matrix, from_space="POSE", to_space="LOCAL")
            rec[pb.name] = (m.to_translation(), m.to_quaternion())
        frames.append(rec)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    for pb in ORDER:
        path = f'pose.bones["{pb.name}"]'
        curves = [act.fcurves.new(path + ".rotation_quaternion", index=k, action_group=pb.name) for k in range(4)]
        prev = None
        for i, rec in enumerate(frames):
            q = rec[pb.name][1]
            if prev is not None and prev.dot(q) < 0:
                q = -q
            prev = q
            for k in range(4):
                curves[k].keyframe_points.insert(i, q[k], options={"FAST"})
        if pb.name == "Hips":
            for k in range(3):
                c = act.fcurves.new(path + ".location", index=k, action_group=pb.name)
                for i, rec in enumerate(frames):
                    c.keyframe_points.insert(i, rec[pb.name][0][k], options={"FAST"})
    for c in act.fcurves:
        for kp in c.keyframe_points:
            kp.interpolation = "LINEAR"
    act.frame_range = (0, n)
    print(f"baked {name}: {duration:.2f}s, {n + 1} frames")
    return act


# --- helpers for writing poses ----------------------------------------------------------------
def clamp01(x):
    return max(0.0, min(1.0, x))


def smooth(x):
    x = clamp01(x)
    return x * x * (3 - 2 * x)


def seg(u, a, b):
    return clamp01((u - a) / (b - a))


def lerp(a, b, k):
    return a + (b - a) * k


def sym(fk, part, deg):
    fk["Left" + part] = list(deg)
    fk["Right" + part] = [deg[0], -deg[1], -deg[2]]


def mirror(P):
    """Swap left and right (TurnRight from TurnLeft)."""
    out = {}
    off, r = P["hips"]
    out["hips"] = ([-off[0], off[1], off[2]], [r[0], -r[1], -r[2]])
    out["feet"] = {}
    for s, o in (("L", "R"), ("R", "L")):
        x, lift, z, d, *rest = P["feet"][s]
        out["feet"][o] = (-x, lift, z, [d[0], -d[1], -d[2]], *rest)
    fk = {}
    for k, d in P["fk"].items():
        k2 = k.replace("Left", "#").replace("Right", "Left").replace("#", "Right")
        fk[k2] = [d[0], -d[1], -d[2]]
    out["fk"] = fk
    return out


def pony(fk, a, b):
    fk["Ponytail"] = a
    fk["Ponytail1"] = b


# --- the clips --------------------------------------------------------------------------------
IDLE_DEFAULT = dict(period=4.0, flex=9, hipShift=0.0, lean=3, armY=-6, armZ=-30, fore=-14, headTilt=0, headTurn=0, weight=0)


def idle(t, s=IDLE_DEFAULT):
    w = TAU * t / s["period"]
    drop = 0.0022 * s["flex"]
    fk = {}
    P = {
        "hips": ([s["hipShift"] + 0.012 * math.sin(w) + 0.02 * s["weight"], -drop - 0.004 * math.sin(2 * w), 0],
                 [0, s["weight"] * 4, 1.4 * math.sin(w) + s["weight"] * 3]),
        "feet": {"L": (0.105, 0, 0.025, [0, 7, 0]), "R": (-0.105, 0, -0.005, [0, -7, 0])},
        "fk": fk,
    }
    fk["Spine"] = [s["lean"] + 1.2 * math.sin(2 * w), 0, -1.4 * math.sin(w) - 2 * s["weight"]]
    fk["Spine1"] = [2 + 1.5 * math.sin(2 * w + 0.4), 0, 0]
    fk["Head"] = [-3 + 2 * math.sin(2 * w + 1), s["headTurn"] + 8 * math.sin(w + 1), s["headTilt"] + 2 * math.sin(w)]
    sym(fk, "Arm", [0, s["armY"], s["armZ"] + 2 * math.sin(2 * w)])
    sym(fk, "ForeArm", [0, s["fore"], 0])
    sym(fk, "Hand", [0, 0, 4])
    pony(fk, [4 * math.sin(2 * w + 0.6), 0, 3 * math.sin(w + 0.3)], [3 * math.sin(2 * w + 1.2), 0, 3 * math.sin(w + 0.9)])
    return P


def stroke(w):
    """One leg's forward-skating cycle, w in [0, 1): push out and back on the inside edge,
    lift, swing back under the hip, set down, then glide on it while the other leg pushes.
    Returns (x, lift, z, [pitch, yaw, roll]) for the LEFT leg."""
    if w < 0.30:  # push: the blade stays on the ice and runs out diagonally, toe turned out
        e = smooth(w / 0.30)
        return (lerp(0.095, 0.245, e), 0.0, lerp(0.03, -0.085, e), [0, lerp(8, 34, e), lerp(0, 16, e)])
    if w < 0.38:  # release: the extended blade peels off the ice, toe last
        k = smooth(seg(w, 0.30, 0.38))
        return (0.245, 0.035 * k, -0.085 + 0.01 * k, [14 * k, 34, lerp(16, 6, k)])
    if w < 0.48:  # recovery: swing back under the hip, low over the ice
        k = smooth(seg(w, 0.38, 0.48))
        lift = lerp(0.035, 0.012, k) + 0.015 * math.sin(math.pi * k)
        return (lerp(0.245, 0.105, k), lift, lerp(-0.075, 0.07, k), [lerp(14, 0, k), lerp(34, 6, k), lerp(6, 0, k)])
    if w < 0.52:  # set down, a little ahead
        k = smooth(seg(w, 0.48, 0.52))
        return (0.105, 0.012 * (1 - k), 0.07, [0, 6, 0])
    k = seg(w, 0.52, 1.0)  # glide on it while the other leg pushes, slightly on the outside edge
    return (lerp(0.105, 0.095, k), 0.0, lerp(0.07, 0.03, k), [0, lerp(6, 8, k), -3 * math.sin(math.pi * k)])


def skate(t, period=1.2):
    u = (t / period) % 1.0
    c = math.cos(TAU * (u - 0.15))  # +1 mid left push (weight on the right), -1 mid right push
    fk = {}
    xl, ll, zl, dl = stroke(u)
    xr, lr, zr, dr = stroke((u + 0.5) % 1.0)
    P = {
        # weight moves over the gliding leg; deepest knee bend in the middle of each push
        "hips": ([-0.045 * c, -0.055 - 0.015 * (0.5 + 0.5 * math.cos(2 * TAU * (u - 0.15))), 0], [5, 5 * c, 4 * c]),
        "feet": {"L": (xl, ll, zl, dl), "R": (-xr, lr, zr, [dr[0], -dr[1], -dr[2]])},
        "fk": fk,
    }
    # leaning forward, shoulders turning against the hips, head steady
    fk["Spine"] = [16, -4 * c, -2 * c]
    fk["Spine1"] = [10, -5 * c, 0]
    fk["Neck"] = [-8, 0, 0]
    fk["Head"] = [-12, 3 * c, 1.5 * c]
    # arms swing forward and back (about her left-right axis, +X = back) opposite the pushing
    # leg, a little across the body; elbows bend more on the forward swing
    fk["LeftArm"] = [36 * c, 10 * c, -34 + 4 * abs(c)]
    fk["RightArm"] = [-36 * c, 10 * c, 34 - 4 * abs(c)]
    fk["LeftForeArm"] = [-14 - 22 * max(0, -c), 0, 0]
    fk["RightForeArm"] = [-14 - 22 * max(0, c), 0, 0]
    sym(fk, "Hand", [0, 0, 6])
    pony(fk, [-16 + 4 * math.sin(2 * TAU * u + 1), 0, 6 * math.sin(TAU * (u - 0.15) - 0.9)],
         [-10 + 5 * math.sin(2 * TAU * u + 1.8), 0, 7 * math.sin(TAU * (u - 0.15) - 1.5)])
    return P


def glide(t, period=3.0):
    w = TAU * t / period
    fk = {}
    P = {
        "hips": ([0.01 * math.sin(w), -0.04, 0], [4, 0, 2 * math.sin(w)]),
        "feet": {
            "L": (0.09, 0, 0.035 + 0.02 * math.sin(w), [0, 5, -1.5 * math.sin(w)]),
            "R": (-0.09, 0, -0.01 - 0.02 * math.sin(w), [0, -5, -1.5 * math.sin(w)]),
        },
        "fk": fk,
    }
    fk["Spine"] = [12, 0, -2 * math.sin(w)]
    fk["Spine1"] = [5, 0, -math.sin(w)]
    fk["Neck"] = [-4, 0, 0]
    fk["Head"] = [-8, 4 * math.sin(w + 0.5), 0]
    fk["LeftArm"] = [0, -10, 20 + 3 * math.sin(w)]
    fk["RightArm"] = [0, 10, -20 + 3 * math.sin(w)]
    sym(fk, "ForeArm", [0, -12, 0])
    sym(fk, "Hand", [0, 0, -6])
    pony(fk, [-12 + 3 * math.sin(2 * w), 0, 3 * math.sin(w)], [-8 + 3 * math.sin(2 * w + 0.7), 0, 3 * math.sin(w + 0.6)])
    return P


def turn_left(t, period=2.0):
    """Carving to her left: blades on their left edges out to the right of the hips, so the
    whole body leans into the curve; shoulders and head turned into it."""
    w = TAU * t / period
    fk = {}
    P = {
        "hips": ([0.055, -0.065, 0], [4, 8, -14 + 1.5 * math.sin(w)]),
        "feet": {"L": (0.08, 0, 0.085, [0, 10, -15]), "R": (-0.1, 0, -0.04, [0, 6, -15])},
        "fk": fk,
    }
    fk["Spine"] = [10, 6, 4]
    fk["Spine1"] = [4, 8, 2]
    fk["Head"] = [-6, 14 + 2 * math.sin(w), 5]
    fk["LeftArm"] = [0, 10, -8]  # inside arm low and back
    fk["RightArm"] = [0, 32, -16 + 3 * math.sin(w)]  # outside arm reaches forward
    fk["LeftForeArm"] = [0, -10, 0]
    fk["RightForeArm"] = [0, 18, 0]
    sym(fk, "Hand", [0, 0, -4])
    pony(fk, [-10, 0, 10], [-6, 0, 12 + 2 * math.sin(2 * w)])
    return P


def brake(t, duration=1.1):
    """Hockey stop: blades swing across the direction of travel and scrape, knees drop, the
    hips sit back against the momentum, the upper body stays facing forward."""
    e = 1 - (1 - clamp01(t / 0.3)) ** 3
    settle = math.sin(math.pi * (t - 0.3) / (duration - 0.3)) * 0.15 if t > 0.3 else 0.0
    a = 70 * e
    fk = {}
    feet = {}
    for side, sx in (("L", 1), ("R", -1)):
        p = rot_y(Vector((0.115 * sx, 0, 0)), a)
        feet[side] = (p.x, 0, p.z + 0.1 * e, [0, a + 4 * sx, 0], -14 * e)
    P = {
        "hips": ([0, lerp(-0.02, -0.12, e) + 0.03 * settle, -0.07 * e], [lerp(0, -4, e), 65 * e, 6 * e]),
        "feet": feet,
        "fk": fk,
    }
    fk["Spine"] = [lerp(3, 10, e), -38 * e, -4 * e]
    fk["Spine1"] = [lerp(2, 6, e), -26 * e, 0]
    fk["Neck"] = [0, -4 * e, 0]
    fk["Head"] = [lerp(-3, -6, e), -2 * e, 0]
    fk["LeftArm"] = [0, lerp(-6, -36, e), lerp(-30, 6, e)]
    fk["RightArm"] = [0, lerp(6, 30, e), lerp(30, -16, e)]
    sym(fk, "ForeArm", [0, lerp(-14, -26, e), 0])
    pony(fk, [lerp(0, -16, e) + 8 * settle, 0, lerp(0, 18, e)], [lerp(0, -10, e), 0, lerp(0, 22, e) - 10 * settle])
    return P


def spin(t, period=0.8):
    """Upright scratch spin on the left blade: free leg crossed in front of the shin, arms
    drawn in. The whole body turns about the supporting blade."""
    fk = {}
    P = {
        "yaw": 360 * t / period,
        "pivot": (0.03, 0, 0.0),
        "hips": ([0.0, -0.01, 0], [0, 0, 2]),
        "feet": {"L": (0.03, 0, 0.0, [0, 0, 0]), "R": (0.0, 0.16, 0.07, [35, -25, 0])},
        "fk": fk,
    }
    fk["Spine"] = [-3, 0, 0]
    fk["Spine1"] = [-3, 0, 0]
    fk["Head"] = [-5, 0, 0]
    sym(fk, "Arm", [0, -60, -10])
    sym(fk, "ForeArm", [0, -80, 0])
    pony(fk, [-30, 0, 24], [-22, 0, 28])
    return P


def backward(t, period=1.4):
    """Backward sculling ("C-cuts"): each blade in turn presses out and forward on its inside
    edge and draws back in, while the other rides; upright, looking over the shoulder."""
    u = (t / period) % 1.0
    s = math.sin(TAU * u)

    def ccut(w):
        if w < 0.5:
            c = math.sin(math.pi * w / 0.5)
            return (0.095 + 0.1 * c, 0.0, 0.02 + 0.085 * c, [0, -18 * c, 12 * c])
        return (0.095, 0.0, 0.02, [0, 0, 0])

    xl, ll, zl, dl = ccut(u)
    xr, lr, zr, dr = ccut((u + 0.5) % 1.0)
    fk = {}
    P = {
        "hips": ([-0.03 * s, -0.05 - 0.01 * (0.5 - 0.5 * math.cos(2 * TAU * u)), 0], [6, 4 * s, 3 * s]),
        "feet": {"L": (xl, ll, zl, dl), "R": (-xr, lr, zr, [dr[0], -dr[1], -dr[2]])},
        "fk": fk,
    }
    fk["Spine"] = [10, -3 * s, 0]
    fk["Spine1"] = [4, 0, 0]
    fk["Head"] = [-4, 20 * s, 0]
    fk["LeftArm"] = [0, -4, 14]
    fk["RightArm"] = [0, 4, -14]
    sym(fk, "ForeArm", [0, -14, 0])
    sym(fk, "Hand", [0, 0, -4])
    pony(fk, [-6, 0, 6 * math.sin(TAU * u - 0.8)], [-4, 0, 7 * math.sin(TAU * u - 1.4)])
    return P


def jump(t):
    """Crouch (0-0.2 s), spring up through the toes (0.2-0.32 s, take-off at 0.3 s), then a
    tuck in the air with knees up and arms out, held until the landing."""
    k1 = smooth(seg(t, 0.0, 0.2))
    k2 = smooth(seg(t, 0.2, 0.32))
    k3 = smooth(seg(t, 0.32, 0.5))
    fk = {}
    y = lerp(-0.12 * k1, 0.02, k2)
    lift = 0.13 * k3
    pitch = lerp(lerp(0, 25, k2), 18, k3)
    x = lerp(0.095, 0.07, k3)
    P = {
        "hips": ([0, y, 0], [lerp(3 * k1, 0, k2), 0, 0]),
        "feet": {"L": (x, lift, 0.02 + 0.04 * k3, [pitch, 4, 0]), "R": (-x, lift, 0.02 + 0.04 * k3, [pitch, -4, 0])},
        "fk": fk,
    }
    fk["Spine"] = [lerp(lerp(8, 26, k1), 6, k2) + 4 * k3, 0, 0]
    fk["Spine1"] = [lerp(lerp(3, 8, k1), 0, k2), 0, 0]
    fk["Head"] = [lerp(lerp(-6, -14, k1), 2, k2) - 6 * k3, 0, 0]
    ay = lerp(lerp(lerp(-6, 40, k1), -35, k2), -10, k3)
    az = lerp(lerp(lerp(-30, -36, k1), 35, k2), 48, k3)
    sym(fk, "Arm", [0, ay, az])
    sym(fk, "ForeArm", [0, lerp(-14, -24, k1), 0])
    pony(fk, [lerp(-10, 20, k2) - 10 * k3, 0, 0], [lerp(-6, 16, k2) - 8 * k3, 0, 0])
    return P


def land(t):
    """Touch down, absorb through the knees (0-0.12 s), rise into a glide (to 0.6 s). The
    last pose is the glide pose, so the hand-off to Glide is seamless."""
    k1 = smooth(seg(t, 0.0, 0.12))
    k2 = smooth(seg(t, 0.12, 0.6))
    fk = {}
    P = {
        "hips": ([0, lerp(lerp(0.0, -0.13, k1), -0.04, k2), 0], [lerp(lerp(0, 6, k1), 4, k2), 0, 0]),
        "feet": {
            "L": (0.09, 0, lerp(0.04, 0.035, k2), [lerp(12, 0, k1), 5, 0]),
            "R": (-0.09, 0, lerp(-0.03, -0.01, k2), [lerp(12, 0, k1), -5, 0]),
        },
        "fk": fk,
    }
    fk["Spine"] = [lerp(lerp(8, 24, k1), 12, k2), 0, 0]
    fk["Spine1"] = [lerp(lerp(3, 8, k1), 5, k2), 0, 0]
    fk["Neck"] = [lerp(0, -4, k2), 0, 0]
    fk["Head"] = [lerp(lerp(-6, -12, k1), -8, k2), 0, 0]
    fk["LeftArm"] = [0, lerp(lerp(-10, -25, k1), -10, k2), lerp(lerp(48, 30, k1), 20, k2)]
    fk["RightArm"] = [0, lerp(lerp(10, 25, k1), 10, k2), lerp(lerp(-48, -30, k1), -20, k2)]
    sym(fk, "ForeArm", [0, lerp(lerp(-10, -20, k1), -12, k2), 0])
    sym(fk, "Hand", [0, 0, -6 * k2])
    pony(fk, [lerp(lerp(10, -20, k1), -12, k2), 0, 0], [lerp(lerp(8, -14, k1), -8, k2), 0, 0])
    return P


# --- on foot (Stage 05): the blades are hidden and boots stand on the snow ------------------------
def step_leg(w, stance, stride, swing_lift, heel=12, toe=18):
    """One leg's walking cycle for the LEFT leg, w in [0, 1). Heel strike at w = 0; the foot
    rolls heel to toe while the body passes over it (it slides back under the body at the walk
    speed, which the physics matches), then lifts and swings forward. Returns (lift, z, pitch)."""
    if w < stance:
        k = w / stance
        z = lerp(stride, -stride, k)
        pitch = -heel * (1 - smooth(k / 0.18)) if k < 0.18 else 0.0
        lift = 0.0
        if k > 0.7:  # heel rises, rolling onto the toe
            r = smooth((k - 0.7) / 0.3)
            pitch = toe * r
            lift = 0.03 * r
        return lift, z, pitch
    k = (w - stance) / (1 - stance)
    z = lerp(-stride, stride, smooth(k))
    lift = 0.03 * (1 - k) + swing_lift * math.sin(math.pi * k)
    pitch = lerp(toe, -heel, smooth(k))
    return lift, z, pitch


def walk(t, period=0.6):
    """Small quick steps that suit her short legs: heel strike, roll, push off; hips bob and
    sway over the standing leg, shoulders counter-rotate, arms swing opposite the legs."""
    u = (t / period) % 1.0
    c = math.cos(TAU * u)  # +1 when the left foot strikes
    fk = {}
    feet = {}
    for side, w, sx in (("L", u, 1), ("R", (u + 0.5) % 1.0, -1)):
        lift, z, pitch = step_leg(w, 0.6, 0.16, 0.055)
        feet[side] = (0.085 * sx, lift, z, [pitch, 4 * sx, 0])
    P = {
        "hips": ([0.018 * math.cos(TAU * (u - 0.3)), -0.025 + 0.012 * math.cos(2 * TAU * (u - 0.3)), 0], [3, -6 * c, 3 * math.cos(TAU * (u - 0.3))]),
        "feet": feet,
        "fk": fk,
    }
    fk["Spine"] = [4, 4 * c, 0]
    fk["Spine1"] = [2, 3 * c, 0]
    fk["Head"] = [-3, -1 * c, -1.5 * math.cos(TAU * (u - 0.3))]
    fk["LeftArm"] = [22 * c, 4, -38]
    fk["RightArm"] = [-22 * c, -4, 38]
    fk["LeftForeArm"] = [-16 - 12 * max(0, -c), 0, 0]
    fk["RightForeArm"] = [-16 - 12 * max(0, c), 0, 0]
    sym(fk, "Hand", [0, 0, 4])
    pony(fk, [-6 + 5 * math.sin(2 * TAU * u - 1.0), 0, 4 * math.sin(TAU * u - 0.8)], [-4 + 6 * math.sin(2 * TAU * u - 1.6), 0, 5 * math.sin(TAU * u - 1.4)])
    return P


def jog(t, period=0.5):
    """Brisk trot for Shift: shorter stance with a little float between steps, knees driving
    up, elbows bent, a forward lean."""
    u = (t / period) % 1.0
    c = math.cos(TAU * u)
    fk = {}
    feet = {}
    for side, w, sx in (("L", u, 1), ("R", (u + 0.5) % 1.0, -1)):
        lift, z, pitch = step_leg(w, 0.42, 0.16, 0.1, heel=8, toe=24)
        feet[side] = (0.08 * sx, lift, z, [pitch, 3 * sx, 0])
    P = {
        "hips": ([0.012 * math.cos(TAU * (u - 0.21)), -0.04 + 0.02 * math.cos(2 * TAU * (u - 0.21)), 0], [7, -8 * c, 2 * math.cos(TAU * (u - 0.21))]),
        "feet": feet,
        "fk": fk,
    }
    fk["Spine"] = [10, 6 * c, 0]
    fk["Spine1"] = [4, 4 * c, 0]
    fk["Head"] = [-10, -2 * c, 0]
    fk["LeftArm"] = [34 * c, 6, -34]
    fk["RightArm"] = [-34 * c, -6, 34]
    fk["LeftForeArm"] = [-62, 0, 0]
    fk["RightForeArm"] = [-62, 0, 0]
    sym(fk, "Hand", [0, 0, 6])
    pony(fk, [-12 + 8 * math.sin(2 * TAU * u - 1.0), 0, 6 * math.sin(TAU * u - 0.8)], [-8 + 9 * math.sin(2 * TAU * u - 1.6), 0, 7 * math.sin(TAU * u - 1.4)])
    return P


def warm_up(t, period=2.0):
    """Hands held out to the fire, rubbing slowly, leaning in a little."""
    w = TAU * t / period
    fk = {}
    P = {
        "hips": ([0.006 * math.sin(w), -0.02, 0], [2, 0, 1.0 * math.sin(w)]),
        "feet": {"L": (0.1, 0, 0.02, [0, 6, 0]), "R": (-0.1, 0, 0.0, [0, -6, 0])},
        "fk": fk,
    }
    fk["Spine"] = [8, 0, -1 * math.sin(w)]
    fk["Spine1"] = [3, 0, 0]
    fk["Head"] = [-6 + 1.5 * math.sin(2 * w), 3 * math.sin(w), 3]
    rub = 7 * math.sin(3 * w)
    fk["LeftArm"] = [0, -68, 30 + 2 * math.sin(w)]
    fk["RightArm"] = [0, 68, -30 - 2 * math.sin(w)]
    fk["LeftForeArm"] = [0, -28 + rub, 0]
    fk["RightForeArm"] = [0, 28 + rub, 0]
    sym(fk, "Hand", [0, 0, 12])
    pony(fk, [2 * math.sin(w), 0, 2 * math.sin(w + 0.5)], [2 * math.sin(w + 0.7), 0, 2 * math.sin(w + 1.1)])
    return P


def sit(t, period=3.0):
    """Sitting on a bench, hands on her knees, boots dangling, looking around. The game puts
    her hips on the seat, whatever its height."""
    w = TAU * t / period
    fk = {}
    swing = 6 * math.sin(w)
    P = {
        "hips": ([0, -0.25, -0.03], [-6, 0, 0.8 * math.sin(w)]),
        "feet": {"L": (0.1, 0.0, 0.22, [10 + swing, 6, 0]), "R": (-0.1, 0.0, 0.22, [10 - swing, -6, 0])},
        "fk": fk,
    }
    fk["Spine"] = [-2 + 1.2 * math.sin(2 * w), 0, 0]
    fk["Spine1"] = [3, 0, 0]
    fk["Head"] = [-2, 12 * math.sin(w + 1), 3 * math.sin(w)]
    fk["LeftArm"] = [-34, 0, -30]
    fk["RightArm"] = [-34, 0, 30]
    sym(fk, "ForeArm", [-42, 0, 0])
    sym(fk, "Hand", [0, 0, -6])
    pony(fk, [3 * math.sin(2 * w + 0.6), 0, 2 * math.sin(w)], [2 * math.sin(2 * w + 1.2), 0, 3 * math.sin(w + 0.6)])
    return P


def hold_mug(t, period=3.0):
    """Both hands cupped round a mug in front of her chest, breathing in the warmth."""
    w = TAU * t / period
    fk = {}
    P = {
        "hips": ([0.008 * math.sin(w), -0.015, 0], [0, 0, 1.0 * math.sin(w)]),
        "feet": {"L": (0.1, 0, 0.02, [0, 6, 0]), "R": (-0.1, 0, 0.0, [0, -6, 0])},
        "fk": fk,
    }
    fk["Spine"] = [3 + 1.2 * math.sin(2 * w), 0, -1.0 * math.sin(w)]
    fk["Spine1"] = [2, 0, 0]
    fk["Head"] = [6 + 2 * math.sin(2 * w + 1), 4 * math.sin(w + 1), 2 * math.sin(w)]
    sym(fk, "Arm", [-22, -20, -44])
    sym(fk, "ForeArm", [-118, -52, 0])
    sym(fk, "Hand", [0, 0, 10])
    pony(fk, [3 * math.sin(2 * w + 0.6), 0, 2 * math.sin(w)], [2 * math.sin(2 * w + 1.2), 0, 3 * math.sin(w + 0.6)])
    return P


CLIPS = [
    ("Idle", idle, 4.0),
    ("Skate", skate, 1.2),
    ("Glide", glide, 3.0),
    ("TurnLeft", turn_left, 2.0),
    ("TurnRight", lambda t: mirror(turn_left(t)), 2.0),
    ("Brake", brake, 1.1),
    ("Spin", spin, 0.8),
    ("BackwardSkate", backward, 1.4),
    ("Jump", jump, 0.9),
    ("Land", land, 0.6),
    ("Walk", walk, 0.6),
    ("WalkFast", jog, 0.5),
    ("WarmUp", warm_up, 2.0),
    ("Sit", sit, 3.0),
    ("HoldMug", hold_mug, 3.0),
]

# personal idles for the secondary skaters, from the idle styles in variants.js
if "--variants" in opt:
    js = open(opt["--variants"]).read()
    for m in re.finditer(r"id: '([\w-]+)'.*?idle: \{([^}]*)\}", js, re.S):
        style = {k: float(v) for k, v in re.findall(r"(\w+): (-?[\d.]+)", m.group(2))}
        style = {**IDLE_DEFAULT, **style}
        CLIPS.append((f"Idle_{m.group(1)}", (lambda s: lambda t: idle(t, s))(style), style["period"]))

actions = [bake(name, fn, dur) for name, fn, dur in CLIPS]

# --- clean up: plain FK rig, every action on its own NLA track -------------------------------
for pb in arm.pose.bones:
    for c in list(pb.constraints):
        pb.constraints.remove(c)
for side in ("L", "R"):
    for o in IK[side][:2]:
        bpy.data.objects.remove(o)
bpy.ops.object.mode_set(mode="OBJECT")
ad = arm.animation_data or arm.animation_data_create()
ad.action = None
for act in actions:
    tr = ad.nla_tracks.new()
    tr.name = act.name
    tr.strips.new(act.name, 0, act)
    tr.mute = True

for o in bpy.data.objects:
    o.select_set(o == arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(
    filepath=DST, export_format="GLB", use_selection=True, export_yup=True,
    export_animations=True, export_animation_mode="ACTIONS", export_force_sampling=True,
    export_frame_step=1, export_anim_slide_to_zero=True, export_optimize_animation_size=False,
    export_skins=True, export_materials="NONE", export_morph=False, export_def_bones=False,
)
print("exported", DST, os.path.getsize(DST), "bytes")

# --- optional contact sheet renders for checking ------------------------------------------------
if "--sheet" in opt:
    out = opt["--sheet"]
    os.makedirs(out, exist_ok=True)
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "TEXTURE"
    scene.display.shading.show_shadows = True
    scene.render.resolution_x, scene.render.resolution_y = 360, 420
    bpy.ops.mesh.primitive_plane_add(size=3, location=(0, 0, 0))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 1.9
    scene.camera = cam
    views = {"side": Vector((3, 0, 0.75)), "front": Vector((0, -3, 0.75)), "q": Vector((2.2, -2.2, 1.3))}
    for act, (name, fn, dur) in zip(actions, CLIPS):
        ad.action = act
        n = round(dur * FPS)
        for fi, frac in enumerate((0, 0.25, 0.5, 0.75)):
            scene.frame_set(round(n * frac))
            for vn, pos in views.items():
                cam.location = pos
                cam.rotation_euler = (Vector((0, 0, 0.72)) - pos).to_track_quat("-Z", "Y").to_euler()
                scene.render.filepath = f"{out}/{name}_{vn}_{fi}.png"
                bpy.ops.render.render(write_still=True)
    print("sheet written to", out)
