# Inspect a GLB in Blender (background mode) and print what Stage 02 needs to know:
# size, orientation, triangle count, materials and textures, skeleton and animation clips.
# Usage: Blender -b --factory-startup -P tools/blender/inspect_glb.py -- <file.glb>
import bpy, sys, mathutils

path = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
arms = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
print("\n=== GLB:", path)
print("objects:", [(o.name, o.type) for o in bpy.context.scene.objects])

lo = mathutils.Vector((1e9, 1e9, 1e9)); hi = -lo
tris = 0
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ mathutils.Vector(c)
        lo = mathutils.Vector(map(min, lo, w)); hi = mathutils.Vector(map(max, hi, w))
    m = o.data
    m.calc_loop_triangles()
    tris += len(m.loop_triangles)
    print(f"mesh {o.name}: verts {len(m.vertices)} tris {len(m.loop_triangles)} uv layers {[u.name for u in m.uv_layers]} color attrs {[a.name for a in m.color_attributes]} skinned {any(md.type=='ARMATURE' for md in o.modifiers)}")
size = hi - lo
print(f"bounds (Blender Z-up) min {tuple(round(v,4) for v in lo)} max {tuple(round(v,4) for v in hi)}")
print(f"size X {size.x:.4f}  Y(depth) {size.y:.4f}  Z(height) {size.z:.4f}   total tris {tris}")

for mat in bpy.data.materials:
    if not mat.use_nodes: continue
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    info = {}
    if bsdf:
        for k in ["Base Color", "Metallic", "Roughness", "Normal", "Emission Color", "Alpha"]:
            s = bsdf.inputs.get(k)
            if s is None: continue
            if s.is_linked:
                n = s.links[0].from_node
                while n.type != "TEX_IMAGE" and n.inputs and any(i.is_linked for i in n.inputs):
                    n = next(i for i in n.inputs if i.is_linked).links[0].from_node
                info[k] = f"texture {n.image.name} {tuple(n.image.size)}" if n.type == "TEX_IMAGE" and n.image else f"linked ({n.type})"
            else:
                v = s.default_value
                info[k] = tuple(round(x, 3) for x in v) if hasattr(v, "__len__") else round(v, 3)
    print("material", mat.name, info)

for img in bpy.data.images:
    print("image", img.name, tuple(img.size), img.colorspace_settings.name)

if arms:
    for a in arms:
        print(f"armature {a.name}: {len(a.data.bones)} bones")
        for b in a.data.bones:
            print("   ", b.name, "parent", b.parent.name if b.parent else None, "head", tuple(round(v, 3) for v in b.head_local))
else:
    print("armature: NONE (model is not rigged)")
print("actions:", [(ac.name, round(ac.frame_range[1] - ac.frame_range[0], 1)) for ac in bpy.data.actions] or "NONE")
