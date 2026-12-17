import os, json, math, struct, bpy, bmesh

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT_DIR, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m, do_unlink=True)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat, do_unlink=True)


def link_obj(name, mesh, mat, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0)):
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler = loc, rot
    if mat:
        obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def make_mat(name, rgba, metallic=0.0, roughness=0.78):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def add_box(name, size, loc, mat, bevel=0.015, rot=(0.0, 0.0, 0.0)):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    if bevel > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            offset_type="OFFSET",
            segments=1,
            profile=0.5,
            affect="EDGES",
        )
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return link_obj(name, mesh, mat, loc=loc, rot=rot)


def add_gable_roof(name, width, depth, height, z_base, mat, x_off=0.0, y_off=0.0):
    # Ridge runs along X; triangular gable profile in YZ plane
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm = bmesh.new()
    hw, hd = width * 0.5, depth * 0.5
    v0 = bm.verts.new((-hw, -hd, 0.0))
    v1 = bm.verts.new((hw, -hd, 0.0))
    v2 = bm.verts.new((hw, hd, 0.0))
    v3 = bm.verts.new((-hw, hd, 0.0))
    v4 = bm.verts.new((-hw, 0.0, height))
    v5 = bm.verts.new((hw, 0.0, height))

    bm.faces.new((v0, v1, v5, v4))  # Front slope
    bm.faces.new((v2, v3, v4, v5))  # Back slope
    bm.faces.new((v0, v4, v3))      # Left gable
    bm.faces.new((v1, v2, v5))      # Right gable
    bm.faces.new((v3, v2, v1, v0))  # Bottom cap
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return link_obj(name, mesh, mat, loc=(x_off, y_off, z_base))


def add_hip_roof(name, w, d, h, z_base, mat, x_off=0.0, y_off=0.0):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=4,
        radius1=0.7071,
        radius2=0.06,
        depth=1.0,
    )
    ca, sa = math.cos(math.pi / 4.0), math.sin(math.pi / 4.0)
    for v in bm.verts:
        x0, y0, z0 = v.co.x, v.co.y, v.co.z
        v.co.x = (x0 * ca - y0 * sa) * w
        v.co.y = (x0 * sa + y0 * ca) * d
        v.co.z = z0 * h
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return link_obj(name, mesh, mat, loc=(x_off, y_off, z_base + h * 0.5))


def add_cyl(name, r1, r2, depth, loc, mat, segs=20, rot=(0.0, 0.0, 0.0)):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=depth,
    )
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return link_obj(name, mesh, mat, loc=loc, rot=rot)


def _z2y(v):
    return (float(v[0]), float(v[2]), float(-v[1]))


def _pbr(mat):
    if mat and mat.use_nodes and mat.node_tree:
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bc = bsdf.inputs["Base Color"].default_value
            return {
                "baseColorFactor": [float(bc[0]), float(bc[1]), float(bc[2]), float(bc[3])],
                "metallicFactor": float(bsdf.inputs["Metallic"].default_value),
                "roughnessFactor": float(bsdf.inputs["Roughness"].default_value),
            }
    return {"baseColorFactor": [0.80, 0.77, 0.72, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.78}


def export_glb(filename):
    bpy.context.view_layer.update()
    bin_parts, bvs, accs, prims, mats, mmap = [], [], [], [], [], {}

    def put(data, target=None):
        pad = (4 - (len(data) % 4)) % 4
        if pad:
            data += b"\x00" * pad
        off = sum(len(p) for p in bin_parts)
        bin_parts.append(data)
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        bvs.append(bv)
        return len(bvs) - 1

    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.normal_update()
        mobj = obj.data.materials[0] if obj.data.materials else None
        mk = mobj.name if mobj else "__def__"
        if mk not in mmap:
            mmap[mk] = len(mats)
            mats.append({"pbrMetallicRoughness": _pbr(mobj)})
        pos, nrm, idx, vc = [], [], [], 0
        for f in bm.faces:
            for l in f.loops:
                px, py, pz = _z2y(l.vert.co)
                nx, ny, nz = _z2y(f.normal)
                ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
                pos.extend([px, py, pz])
                nrm.extend([nx / ln, ny / ln, nz / ln])
                idx.append(vc)
                vc += 1
        bm.free()
        if not idx:
            continue
        pbv = put(struct.pack(f"<{len(pos)}f", *pos), 34962)
        nbv = put(struct.pack(f"<{len(nrm)}f", *nrm), 34962)
        ibv = put(struct.pack(f"<{len(idx)}I", *idx), 34963)
        accs.append({
            "bufferView": pbv,
            "componentType": 5126,
            "count": vc,
            "type": "VEC3",
            "min": [min(pos[0::3]), min(pos[1::3]), min(pos[2::3])],
            "max": [max(pos[0::3]), max(pos[1::3]), max(pos[2::3])],
        })
        accs.append({"bufferView": nbv, "componentType": 5126, "count": vc, "type": "VEC3"})
        accs.append({"bufferView": ibv, "componentType": 5125, "count": len(idx), "type": "SCALAR"})
        prims.append({
            "attributes": {"POSITION": len(accs) - 3, "NORMAL": len(accs) - 2},
            "indices": len(accs) - 1,
            "material": mmap[mk],
        })

    blob = b"".join(bin_parts)
    doc = {
        "asset": {"version": "2.0", "generator": "generate_town_glbs.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": prims}],
        "materials": mats,
        "buffers": [{"byteLength": len(blob)}],
        "bufferViews": bvs,
        "accessors": accs,
    }
    jb = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    if len(jb) % 4:
        jb += b" " * (4 - (len(jb) % 4))
    with open(os.path.join(OUT_DIR, filename), "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(blob)))
        f.write(struct.pack("<II", len(jb), 0x4E4F534A) + jb)
        f.write(struct.pack("<II", len(blob), 0x004E4942) + blob)


def add_windows(w, d, floors, trim_mat, win_mat):
    cols = [-w * 0.28, 0.0, w * 0.28] if w >= 3.2 else [-w * 0.24, w * 0.24]
    for fl in range(floors):
        zh = 1.05 + fl * 1.65
        for xp in cols:
            add_box(f"Fr_{fl}_{xp:.2f}", (0.46, 0.07, 0.56), (xp, -d * 0.5 - 0.02, zh), trim_mat, 0.008)
            add_box(f"Pn_{fl}_{xp:.2f}", (0.34, 0.08, 0.44), (xp, -d * 0.5 - 0.03, zh), win_mat, 0.0)


def build_building(fn, w, d, h, floors, wall_rgba, roof_rgba, roof_style="gable", awning=False, wing=True):
    clear_scene()
    wmat = make_mat("Wall", wall_rgba, 0.0, 0.80)
    tmat = make_mat("Trim", (0.86, 0.82, 0.74, 1.0), 0.0, 0.76)
    gmat = make_mat("Win", (0.28, 0.36, 0.42, 1.0), 0.12, 0.30)
    rmat = make_mat("Roof", roof_rgba, 0.0, 0.78)
    dmat = make_mat("Door", (0.38, 0.24, 0.16, 1.0), 0.0, 0.80)

    add_box("Main", (w, d, h), (0.0, 0.0, h * 0.5), wmat)
    add_box("Cornice", (w + 0.22, d + 0.22, 0.12), (0.0, 0.0, h + 0.06), tmat)
    add_box("Door", (0.58, 0.10, 1.15), (0.0, -d * 0.5 - 0.02, 0.575), dmat, 0.01)
    add_windows(w, d, floors, tmat, gmat)

    if wing:
        ww, wd, wh = w * 0.52, d * 0.68, h * 0.72
        wx, wy = w * 0.5 + ww * 0.44, 0.12
        add_box("Wing", (ww, wd, wh), (wx, wy, wh * 0.5), wmat)
        if roof_style == "gable":
            add_gable_roof("WingRoof", ww + 0.22, wd + 0.22, 0.85, wh, rmat, wx, wy)
        elif roof_style == "hip":
            add_hip_roof("WingRoof", ww + 0.22, wd + 0.22, 0.85, wh, rmat, wx, wy)
        else:
            add_box("WingCap", (ww + 0.14, wd + 0.14, 0.14), (wx, wy, wh + 0.07), tmat)

    if roof_style == "gable":
        add_gable_roof("Roof", w + 0.30, d + 0.30, 1.25, h + 0.12, rmat)
    elif roof_style == "hip":
        add_hip_roof("Roof", w + 0.30, d + 0.30, 1.20, h + 0.12, rmat)
    else:
        add_box("Parapet", (w + 0.18, d + 0.18, 0.22), (0.0, 0.0, h + 0.23), tmat)

    if awning:
        add_box("Awning", (min(2.6, w * 0.78), 0.85, 0.10), (0.0, -d * 0.5 - 0.42, 1.55), rmat, 0.015)

    export_glb(fn)


def build_fountain():
    clear_scene()
    st = make_mat("Stone", (0.78, 0.76, 0.72, 1.0), 0.0, 0.80)
    wa = make_mat("Water", (0.38, 0.58, 0.64, 1.0), 0.08, 0.25)
    add_cyl("OuterRim", 2.3, 2.3, 0.38, (0.0, 0.0, 0.19), st, 28)
    add_cyl("Water", 1.95, 1.95, 0.10, (0.0, 0.0, 0.34), wa, 28)
    add_cyl("CenterSpire", 0.24, 0.12, 0.95, (0.0, 0.0, 0.78), st, 18)
    add_cyl("UpperBowl", 0.68, 0.32, 0.20, (0.0, 0.0, 1.25), st, 22)
    export_glb("plaza_fountain.glb")


def build_tree():
    clear_scene()
    from mathutils import Vector

    bark = make_mat("WarmBark", (0.25, 0.15, 0.08, 1.0), 0.0, 0.94)
    deep = make_mat("DeepForestLeaves", (0.16, 0.34, 0.14, 1.0), 0.0, 0.92)
    mid = make_mat("MidGreenLeaves", (0.24, 0.46, 0.17, 1.0), 0.0, 0.90)
    sun = make_mat("SunlitLeaves", (0.39, 0.55, 0.20, 1.0), 0.0, 0.90)

    # Blender uses Z-up here; export_glb converts the model to glTF Y-up.
    def add_branch(name, start, end, radius_base, radius_tip, segments=10):
        direction = Vector(end) - Vector(start)
        length = direction.length
        center = (Vector(start) + Vector(end)) * 0.5
        obj = add_cyl(
            name,
            radius_base,
            radius_tip,
            length,
            tuple(center),
            bark,
            segments,
        )
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = Vector((0.0, 0.0, 1.0)).rotation_difference(direction.normalized())

    def add_leaf_cluster(name, center, scale, material, seed):
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=2,
            radius=1.0,
            location=center,
        )
        obj = bpy.context.object
        obj.name = name
        obj.scale = scale
        obj.data.materials.append(material)
        # Tiny deterministic vertex offsets break the perfect-sphere silhouette.
        for index, vertex in enumerate(obj.data.vertices):
            variation = 1.0 + 0.035 * math.sin(seed * 1.7 + index * 2.31)
            variation += 0.018 * math.cos(seed + index * 0.77)
            vertex.co *= variation
        obj.data.update()
        for polygon in obj.data.polygons:
            polygon.use_smooth = False

    # Tapered trunk and five structural branches keep the crown connected.
    add_branch("MainTrunk", (0.0, 0.0, 0.0), (0.02, 0.0, 2.55), 0.24, 0.105, 12)
    add_branch("LeftBranch", (0.0, 0.0, 1.25), (-0.72, -0.12, 2.18), 0.125, 0.065, 9)
    add_branch("RightBranch", (0.0, 0.0, 1.52), (0.76, 0.16, 2.22), 0.12, 0.062, 9)
    add_branch("RearBranch", (0.01, 0.0, 1.72), (0.06, 0.62, 2.80), 0.105, 0.052, 8)
    add_branch("FrontBranch", (0.0, 0.0, 1.65), (0.12, -0.57, 2.72), 0.10, 0.05, 8)

    # Overlapping low-poly leaf masses produce a rounded, layered canopy.
    add_leaf_cluster("CanopyCore", (0.00, 0.00, 2.72), (0.93, 0.90, 0.96), deep, 11)
    add_leaf_cluster("CanopyLeft", (-0.78, -0.10, 2.36), (0.73, 0.72, 0.78), mid, 23)
    add_leaf_cluster("CanopyRight", (0.76, 0.13, 2.39), (0.75, 0.72, 0.80), deep, 37)
    add_leaf_cluster("CanopyRear", (0.02, 0.68, 2.37), (0.72, 0.70, 0.73), mid, 41)
    add_leaf_cluster("CanopyFront", (0.08, -0.61, 2.34), (0.69, 0.68, 0.73), sun, 53)
    add_leaf_cluster("CanopyTop", (0.05, 0.05, 3.55), (0.56, 0.56, 0.62), sun, 67)

    export_glb("tree_canopy.glb")


def build_pickup():
    clear_scene()
    bd = make_mat("Body", (0.76, 0.43, 0.24, 1.0), 0.0, 0.62)
    cb = make_mat("Cab", (0.66, 0.35, 0.20, 1.0), 0.0, 0.60)
    gl = make_mat("Glass", (0.25, 0.34, 0.40, 1.0), 0.15, 0.28)
    tr = make_mat("Tire", (0.20, 0.21, 0.23, 1.0), 0.0, 0.88)
    add_box("Chassis", (1.62, 3.45, 0.44), (0.0, 0.0, 0.52), bd, 0.03)
    add_box("Cab", (1.52, 1.28, 0.68), (0.0, 0.42, 1.06), cb, 0.03)
    add_box("Glass", (1.38, 0.12, 0.38), (0.0, 1.04, 1.08), gl, 0.01)
    for xs in [-0.76, 0.76]:
        for yp in [-1.05, 1.05]:
            add_cyl(f"W_{xs}_{yp}", 0.32, 0.32, 0.22, (xs, yp, 0.32), tr, 16, rot=(0.0, math.pi / 2.0, 0.0))
    export_glb("vehicle_pickup.glb")


def build_lamp():
    clear_scene()
    post = make_mat("LampMetal", (0.24, 0.25, 0.27, 1.0), 0.25, 0.65)
    glow = make_mat("LampHead", (0.86, 0.80, 0.64, 1.0), 0.0, 0.45)
    add_cyl("Base", 0.14, 0.10, 0.45, (0.0, 0.0, 0.225), post, 12)
    add_cyl("Pole", 0.05, 0.04, 2.35, (0.0, 0.0, 1.55), post, 10)
    add_box("Lantern", (0.26, 0.26, 0.30), (0.0, 0.0, 2.82), glow, 0.02)
    export_glb("street_lamp.glb")


def build_pedestrian():
    clear_scene()
    coat = make_mat("Coat", (0.45, 0.48, 0.42, 1.0), 0.0, 0.82)
    head = make_mat("Head", (0.78, 0.66, 0.56, 1.0), 0.0, 0.75)
    add_box("Torso", (0.34, 0.24, 0.68), (0.0, 0.0, 0.82), coat, 0.02)
    add_cyl("Head", 0.13, 0.12, 0.24, (0.0, 0.0, 1.28), head, 14)
    export_glb("pedestrian_small.glb")


if __name__ == "__main__":
    # Building Type A: 2-storey traditional houses (warm beige plaster & muted brick, gabled/hipped terracotta roofs)
    build_building("town_house_brick.glb", 3.3, 2.8, 3.2, 2, (0.66, 0.34, 0.24, 1.0), (0.64, 0.31, 0.21, 1.0), "gable", False, True)
    build_building("town_house_stucco.glb", 3.4, 2.9, 3.1, 2, (0.82, 0.76, 0.65, 1.0), (0.66, 0.33, 0.22, 1.0), "hip", False, True)

    # Building Type B: Taller 3-storey brick building for skyline/massing contrast
    build_building("town_brick_tall.glb", 4.1, 3.4, 4.7, 3, (0.58, 0.29, 0.21, 1.0), (0.56, 0.28, 0.20, 1.0), "hip", False, False)

    # Building Type C: Low-rise flat-roofed concrete/plaster building
    build_building("town_flat_block.glb", 3.8, 3.1, 2.5, 1, (0.68, 0.66, 0.61, 1.0), (0.62, 0.60, 0.56, 1.0), "flat", False, False)

    # Building Type D: Small traditional shop with awning
    build_building("town_shop_awning.glb", 3.1, 2.7, 2.6, 1, (0.78, 0.71, 0.59, 1.0), (0.65, 0.32, 0.21, 1.0), "gable", True, False)

    # Plaza & living-world props
    build_fountain()
    build_tree()
    build_pickup()
    build_lamp()
    build_pedestrian()
    print("DONE:", OUT_DIR)