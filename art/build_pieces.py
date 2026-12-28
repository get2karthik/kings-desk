"""Model and render the King's Desk chess set.

  Blender -b --python art/build_pieces.py -- [--out DIR] [--samples N] [--size PX] [--only wn,bk] [--blend FILE]

Every piece is generated here: turned pieces are lathed from a profile, the
knight is carved from a signed distance field. No third-party models.
"""
import argparse
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
import openvdb
from mathutils import Vector

args = argparse.ArgumentParser()
args.add_argument("--out", default="public/pieces")
args.add_argument("--samples", type=int, default=160)
args.add_argument("--size", type=int, default=320)
args.add_argument("--only", default="")
args.add_argument("--blend", default="")
opt = args.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


# ---------- materials ----------
def material(name, color, rough, metallic=0.0, coat=0.0, sss=0.0, grain=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.16
    bsdf.inputs["Subsurface Weight"].default_value = sss
    bsdf.inputs["Subsurface Radius"].default_value = (0.12, 0.07, 0.04)
    if grain:
        coord = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (7, 7, 0.8)
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 2.4
        noise.inputs["Detail"].default_value = 6
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.35
        ramp.color_ramp.elements[0].color = (*color, 1)
        ramp.color_ramp.elements[1].position = 0.7
        ramp.color_ramp.elements[1].color = (*grain, 1)
        links.new(coord.outputs["Object"], mapping.inputs["Vector"])
        links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
        links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


BODY = {
    "w": material("Boxwood", (0.80, 0.62, 0.37), 0.34, coat=0.35, sss=0.08, grain=(0.70, 0.50, 0.27)),
    "b": material("Ebony", (0.026, 0.017, 0.013), 0.30, coat=0.55, grain=(0.075, 0.040, 0.024)),
}
BRASS = material("Brass", (0.83, 0.52, 0.17), 0.24, metallic=1.0)
EYE = {"w": material("Eye dark", (0.05, 0.03, 0.02), 0.2), "b": BRASS}


# ---------- geometry ----------
def finish(obj, mat, smooth_angle=50):
    scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def lathe(name, profile, mat, steps=128):
    """Spin a list of (radius, height) points, rounding it with Catmull-Rom.
    Repeat a point to keep a crisp edge there."""
    pts = []
    for i in range(len(profile) - 1):
        p0, p1 = profile[max(i - 1, 0)], profile[i]
        p2, p3 = profile[i + 1], profile[min(i + 2, len(profile) - 1)]
        if p1 == p2:
            continue
        for s in range(8):
            t = s / 8
            pts.append(
                tuple(
                    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3)
                    for a, b, c, d in zip(p0, p1, p2, p3)
                )
            )
    pts.append(profile[-1])
    verts, faces = [], []
    for r, z in pts:
        r = max(r, 0.0004)
        verts += [(r * math.cos(2 * math.pi * k / steps), r * math.sin(2 * math.pi * k / steps), z) for k in range(steps)]
    for i in range(len(pts) - 1):
        for k in range(steps):
            n = (k + 1) % steps
            faces.append((i * steps + k, i * steps + n, (i + 1) * steps + n, (i + 1) * steps + k))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    return finish(bpy.data.objects.new(name, mesh), mat)


def ball(name, radius, loc, mat, scale=(1, 1, 1)):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=radius)
    bm.to_mesh(mesh)
    bm.free()
    obj = finish(bpy.data.objects.new(name, mesh), mat)
    obj.location, obj.scale = loc, scale
    return obj


def block(name, size, loc, mat, rot=(0, 0, 0), bevel=0.02):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj = finish(bpy.data.objects.new(name, mesh), mat)
    obj.location, obj.rotation_euler = loc, rot
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width, mod.segments = bevel, 4
    return obj


def cut(obj, cutter):
    mod = obj.modifiers.new("Cut", "BOOLEAN")
    mod.operation, mod.object, mod.solver = "DIFFERENCE", cutter, "EXACT"
    cutter.hide_render = True
    cutter.display_type = "WIRE"


def ring(name, r, z, h, mat):
    """A slim turned collar."""
    return lathe(name, [(r * 0.6, z), (r * 0.6, z), (r * 0.94, z), (r, z + h * 0.5), (r * 0.94, z + h), (r * 0.6, z + h), (r * 0.6, z + h)], mat)


def base(c, r, brass_z=0.235):
    """Shared foot. Returns the height where the stem starts."""
    s = r / 0.5
    lathe(
        "Base",
        [(0, 0), (0, 0), (r * 0.97, 0), (r * 0.97, 0), (r, 0.03), (r, 0.10), (r * 0.965, 0.14), (r * 0.88, 0.165), (r * 0.88, 0.165),
         (r * 0.90, 0.19), (r * 0.86, 0.235), (r * 0.74, 0.27), (r * 0.60, 0.33), (0, 0.33), (0, 0.33)],
        BODY[c],
    )
    ring("Base ring", r * 0.905, 0.150, 0.034 * s, BRASS)


# ---------- pieces ----------
def pawn(c):
    base(c, 0.40)
    lathe("Stem", [(0.30, 0.27), (0.235, 0.34), (0.165, 0.47), (0.135, 0.62), (0.14, 0.70), (0.14, 0.70)], BODY[c])
    ring("Collar", 0.235, 0.685, 0.06, BRASS)
    ball("Head", 0.215, (0, 0, 0.925), BODY[c])


def rook(c):
    base(c, 0.45)
    tower = lathe(
        "Tower",
        [(0.34, 0.27), (0.29, 0.36), (0.25, 0.52), (0.235, 0.72), (0.245, 0.82), (0.33, 0.90), (0.33, 0.90), (0.345, 0.93),
         (0.345, 1.16), (0.345, 1.16), (0.235, 1.16), (0.235, 1.16), (0.235, 1.02), (0.235, 1.02), (0, 1.02), (0, 1.02)],
        BODY[c],
    )
    ring("Collar", 0.30, 0.80, 0.055, BRASS)
    for i in range(3):
        cut(tower, block(f"Notch {i}", (1.2, 0.125, 0.26), (0, 0, 1.18), BODY[c], (0, 0, math.radians(30 + 60 * i)), 0.001))


def bishop(c):
    base(c, 0.43)
    lathe("Stem", [(0.32, 0.27), (0.25, 0.36), (0.165, 0.54), (0.125, 0.76), (0.135, 0.88), (0.135, 0.88)], BODY[c])
    ring("Collar", 0.25, 0.86, 0.06, BRASS)
    ring("Upper collar", 0.185, 0.935, 0.045, BODY[c])
    mitre = lathe("Mitre", [(0.12, 0.96), (0.175, 1.01), (0.218, 1.11), (0.205, 1.22), (0.145, 1.34), (0.075, 1.425), (0, 1.45)], BODY[c])
    cut(mitre, block("Slit", (0.32, 0.9, 0.042), (0.165, 0, 1.30), BODY[c], (0, math.radians(-52), 0), 0.001))
    ball("Finial", 0.062, (0, 0, 1.485), BRASS)


def queen(c):
    base(c, 0.48)
    lathe("Stem", [(0.36, 0.27), (0.275, 0.38), (0.185, 0.60), (0.145, 0.88), (0.155, 1.04), (0.155, 1.04)], BODY[c])
    ring("Collar", 0.285, 1.02, 0.065, BRASS)
    ring("Upper collar", 0.21, 1.10, 0.05, BODY[c])
    crown = lathe(
        "Crown",
        [(0.15, 1.13), (0.165, 1.20), (0.215, 1.36), (0.305, 1.52), (0.305, 1.52), (0.275, 1.535), (0.235, 1.46), (0.235, 1.46), (0, 1.45), (0, 1.45)],
        BODY[c],
    )
    for i in range(8):
        a = math.radians(22.5 + 45 * i)
        ball(f"Pearl {i}", 0.046, (0.29 * math.cos(a), 0.29 * math.sin(a), 1.555), BRASS)
    lathe("Dome", [(0.235, 1.45), (0.20, 1.53), (0.11, 1.60), (0, 1.625)], BODY[c])
    ball("Finial", 0.066, (0, 0, 1.665), BRASS)
    return crown


def king(c):
    base(c, 0.50)
    lathe("Stem", [(0.375, 0.27), (0.29, 0.38), (0.20, 0.62), (0.16, 0.92), (0.17, 1.10), (0.17, 1.10)], BODY[c])
    ring("Collar", 0.305, 1.08, 0.07, BRASS)
    ring("Upper collar", 0.225, 1.165, 0.05, BODY[c])
    lathe("Crown", [(0.165, 1.20), (0.18, 1.27), (0.225, 1.42), (0.285, 1.56), (0.285, 1.56), (0.27, 1.59), (0.18, 1.635), (0, 1.665)], BODY[c])
    ring("Crown band", 0.290, 1.535, 0.04, BRASS)
    block("Cross post", (0.078, 0.066, 0.30), (0, 0, 1.79), BRASS, bevel=0.014)
    block("Cross arm", (0.235, 0.054, 0.075), (0, 0, 1.815), BRASS, bevel=0.014)


# Side view of the horse, facing left (x, z).
HORSE = [
    (-0.19, 0.24), (-0.235, 0.40), (-0.20, 0.50), (-0.125, 0.60), (-0.075, 0.70), (-0.085, 0.765), (-0.15, 0.785), (-0.235, 0.765),
    (-0.315, 0.735), (-0.375, 0.735), (-0.415, 0.775), (-0.425, 0.835), (-0.395, 0.895), (-0.325, 0.965), (-0.265, 1.045),
    (-0.215, 1.125), (-0.150, 1.185), (-0.105, 1.215), (-0.090, 1.335), (-0.035, 1.255), (0.02, 1.225), (0.12, 1.170), (0.205, 1.075),
    (0.262, 0.945), (0.290, 0.80), (0.298, 0.64), (0.290, 0.48), (0.265, 0.36), (0.25, 0.24),
]


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def capsule(X, Z, a, b):
    ax, az, bx, bz = *a, *b
    t = np.clip(((X - ax) * (bx - ax) + (Z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1)
    return np.hypot(X - ax - t * (bx - ax), Z - az - t * (bz - az))


def knight(c):
    base(c, 0.45)
    h = 0.0055
    xs, ys, zs = np.arange(-0.50, 0.38, h), np.arange(-0.30, 0.30, h), np.arange(0.18, 1.42, h)
    X, Z = np.meshgrid(xs, zs, indexing="ij")
    # Round the outline, then take its 2D signed distance.
    pts = HORSE
    for _ in range(2):
        pts = [q for i in range(len(pts)) for a, b in [(pts[i], pts[(i + 1) % len(pts)])]
               for q in ((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]), (0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))]
    d2, inside = np.full(X.shape, 9.0), np.zeros(X.shape, bool)
    for i, (ax, az) in enumerate(pts):
        bx, bz = pts[(i + 1) % len(pts)]
        d2 = np.minimum(d2, capsule(X, Z, (ax, az), (bx, bz)))
        if az != bz:
            inside ^= ((az > Z) != (bz > Z)) & (X < (bx - ax) * (Z - az) / (bz - az) + ax)
    depth = np.where(inside, d2, -d2)

    # Half thickness: full at the chest, slimmer at the muzzle and ears.
    muzzle = smoothstep(-0.12, -0.40, X) * smoothstep(0.62, 0.75, Z)
    half = 0.225 - 0.075 * smoothstep(0.45, 1.05, Z) - 0.045 * muzzle - 0.07 * smoothstep(1.17, 1.30, Z)
    round_r = np.minimum(half * 0.95, 0.15)
    t = np.clip(depth / round_r, 0, 1)
    face = half * np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1))

    def groove(dist, width, amount):
        return amount * np.exp(-((dist / width) ** 2))

    # Carving: cheek, jaw line, mouth, nostril, eye socket, mane.
    face += groove(np.hypot((X + 0.125) / 1.1, Z - 0.885), 0.095, 0.030)
    face -= groove(np.abs(np.hypot((X + 0.115) / 1.05, Z - 0.88) - 0.135) + 9 * (X < -0.13), 0.014, 0.022)
    face -= groove(capsule(X, Z, (-0.43, 0.795), (-0.295, 0.815)), 0.010, 0.030)
    face -= groove(np.hypot((X + 0.372), (Z - 0.862) / 0.8), 0.017, 0.034)
    face -= groove(np.hypot((X + 0.195) / 1.35, Z - 1.035), 0.030, 0.026)
    face -= groove(capsule(X, Z, (-0.088, 1.29), (-0.062, 1.215)), 0.014, 0.030)
    crest = np.hypot((X + 0.10) / 0.92, (Z - 0.62) / 1.32)  # sweeps along the neck
    mane = smoothstep(0.285, 0.315, crest) * smoothstep(0.42, 0.50, Z) * smoothstep(1.25, 1.17, Z) * (X > -0.06)
    angle = np.arctan2(Z - 0.62, X + 0.10)
    face += mane * (0.012 + 0.016 * np.cos(angle * 30 + crest * 26))
    face = np.where(inside, np.maximum(face, 0.004), 0)

    Y = np.abs(ys)[None, :, None]
    body = np.where(inside[:, None, :], Y - face[:, None, :], np.hypot(d2[:, None, :], Y) + 0.002)
    grid = openvdb.FloatGrid(background=0.1)
    grid.copyFromArray(np.clip(body, -0.1, 0.1).astype(np.float32))
    verts, quads = grid.convertToQuads(isovalue=0.001)
    verts = verts * h + np.array([xs[0], ys[0], zs[0]])
    mesh = bpy.data.meshes.new("Horse")
    mesh.from_pydata(verts.tolist(), [], [tuple(int(i) for i in reversed(q)) for q in quads])
    mesh.validate()
    horse = finish(bpy.data.objects.new("Horse", mesh), BODY[c])
    smooth = horse.modifiers.new("Smooth", "SMOOTH")
    smooth.factor, smooth.iterations = 0.5, 7
    ring("Collar", 0.315, 0.300, 0.05, BRASS)
    for side in (-1, 1):
        ball("Eye", 0.021, (-0.195, side * 0.121, 1.035), EYE[c])


# Stout proportions (width, height): a slim Staunton set disappears on a phone.
BUILD = {"p": (1.36, 1.24), "r": (1.27, 1.16), "n": (1.32, 1.24), "b": (1.32, 1.10), "q": (1.27, 1.03), "k": (1.24, 0.97)}
PIECES = {"p": pawn, "r": rook, "n": knight, "b": bishop, "q": queen, "k": king}

# ---------- studio ----------
TILT = math.radians(20)
cam_data = bpy.data.cameras.new("Camera")
cam_data.type = "ORTHO"
cam = bpy.data.objects.new("Camera", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def light(name, loc, power, size, color=(1, 1, 1)):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.size, data.color = power, size, color
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = loc
    aim(obj, (0, 0, 0.8))


light("Key", (-3.0, -3.2, 4.6), 330, 2.0, (1, 0.96, 0.90))
light("Fill", (3.6, -3.0, 2.0), 90, 3.0, (0.90, 0.95, 1))
light("Rim left", (-3.0, 2.8, 2.6), 300, 1.6, (1, 0.93, 0.82))
light("Rim right", (3.0, 2.6, 3.0), 380, 1.6, (1, 0.95, 0.88))
world = bpy.data.worlds.new("World")
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.75, 0.80, 0.85, 1)
bg.inputs[1].default_value = 0.32
scene.world = world

scene.render.engine = "CYCLES"
scene.cycles.samples = opt.samples
scene.cycles.use_denoising = True
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for dev in prefs.devices:
        dev.use = True
    scene.cycles.device = "GPU"
except Exception as err:  # CPU is slower but gives the same picture
    print("GPU unavailable:", err)
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = opt.size
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 92
scene.view_settings.view_transform = "Standard"

# Same scale for every piece, feet on a common line near the bottom of the tile.
SPAN = 2.06
cam_data.ortho_scale = SPAN
mid = SPAN / 2 - 0.21
centre = Vector((0, 0, mid / math.cos(TILT)))
cam.location = centre + Vector((0, -8 * math.cos(TILT), 8 * math.sin(TILT)))
aim(cam, centre)

out = Path(opt.out).resolve()
out.mkdir(parents=True, exist_ok=True)
only = set(filter(None, opt.only.split(",")))
sets = []
for color in "wb":
    for kind, build in PIECES.items():
        if only and color + kind not in only:
            continue
        before = set(scene.collection.objects)
        build(color)
        made = [o for o in scene.collection.objects if o not in before]
        holder = bpy.data.objects.new(f"{color}{kind}", None)
        scene.collection.objects.link(holder)
        for o in made:
            o.parent = holder
        wide, tall = BUILD[kind]
        holder.scale = (wide, wide, tall)
        made.append(holder)
        scene.render.filepath = str(out / f"{color}{kind}.webp")
        bpy.ops.render.render(write_still=True)
        group = bpy.data.collections.new(color + kind)
        scene.collection.children.link(group)
        for o in made:
            scene.collection.objects.unlink(o)
            group.objects.link(o)
        group.hide_render = True
        sets.append(group)

if opt.blend:
    # Lay the whole set out in two rows so the file opens as a display.
    for group in sets:
        group.hide_render = False
        i = "prnbqk".index(group.name[1])
        holder = next(o for o in group.objects if o.type == "EMPTY")
        holder.location = (i * 1.5 - 3.75, 0 if group.name[0] == "w" else 2.0, 0)
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(opt.blend).resolve()), compress=True)
