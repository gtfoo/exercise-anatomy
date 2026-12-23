"""Rebind the écorché to a Mixamo skeleton: the one rigged figure every clip plays on.

    blender --background --python build_mixamo_rig.py -- out "../mocap/in/Air Squat.fbx" [norender]

Steps:
1. import out/figure.glb (our rig, anatomical rest) and pose it into an exact
   palms-down T-pose through its own weights, then bake that pose into every mesh;
2. import a Mixamo FBX (any; only its skeleton is read) and build a new
   armature with Mixamo's bone names, hierarchy and REST ORIENTATIONS, placed
   at OUR joints (proportions differ, rotations do not), so a Mixamo clip's
   local rotations apply unchanged;
3. remap the vertex groups (our 18 bones -> Mixamo names; the single spine
   split over Spine/Spine1/Spine2 by height; the one fingers flap split over
   each finger's three joints, and the thumb taken out of the hand);
4. write out/mixamo-rig.json (bone heads, tails, rolls; the per-bone rest
   alignment; joints) for convert_clip.py, and export out/figure-mixamo.glb
   with NO animation. Clips are separate files, one per exercise.

Run once per figure rebuild. The raw FBX never leaves tools/mocap/in.
"""

import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = os.path.abspath(argv[0])
FBX = os.path.abspath(argv[1])
NORENDER = "norender" in argv

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def armature_with(bone):
    return next(o for o in bpy.data.objects if o.type == "ARMATURE" and bone in o.data.bones)


def ensure_object_mode():
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")


# ---------- 1. our figure, T-posed and baked ----------
bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, "figure.glb"))
ours = armature_with("pelvis")
meshes = [o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" and m.object == ours for m in o.modifiers)]
print("figure: %d meshes, bones %s" % (len(meshes), [b.name for b in ours.data.bones]))


def let_go(o, arm, full=0.95, power=3):
    """Loosen a trunk muscle's hold on the arm away from its tendon. The figure's weights blend by distance, so the
    latissimus 10-15 cm below the armpit followed a raised arm at half strength and the back stood out in a kite
    (owner, 2026-12-23). Of a muscle strung between the arm and the waist only the tendon goes with the arm: the hold
    falls off by `power` from where it is `full`. With no power it lets go altogether: the serratus runs from the ribs
    to the shoulder blade, which stays with the trunk here, and its tips had come out past the latissimus's edge."""
    g = o.vertex_groups.get(arm)
    for v in o.data.vertices:
        mine = [(e.group, e.weight) for e in v.groups]
        w = next((w for i, w in mine if i == g.index), 0.0)
        rest = sum(w for i, w in mine if i != g.index)
        if w <= 0 or rest <= 0:
            continue
        new_w = min(w / (w + rest) / full, 1.0) ** power if power else 0.0
        for i, x in mine:
            o.vertex_groups[i].add([v.index], new_w if i == g.index else x * (1 - new_w) / rest, "REPLACE")


def own_side(o):
    """Take the other side's limbs off a one-sided mesh. The inner thighs all but touch at rest, so weights by distance
    tied up to a third of each gracilis to the opposite thigh: with the legs apart both pulled at it and it opened
    from 4 cm wide to 10 (owner, 2026-12-23: "the Gracilis is enlarged too much")."""
    other = {"L": ".R", "R": ".L"}[o.name[-1]]
    theirs = {g.index for g in o.vertex_groups if g.name.endswith(other)}
    for v in o.data.vertices:
        mine = [(e.group, e.weight) for e in v.groups]
        rest = sum(w for i, w in mine if i not in theirs)
        if rest <= 0 or not any(i in theirs and w > 0 for i, w in mine):
            continue
        for i, w in mine:
            o.vertex_groups[i].add([v.index], 0.0 if i in theirs else w / rest, "REPLACE")


def strap(o, length=0.16):
    """A long strap from the pubic bone, the gracilis: it leaves the pelvis for the thigh evenly over its first
    `length`, each level as one, so it stays as wide as it is."""
    side = o.name[-1]
    pelvis = o.vertex_groups.get("pelvis") or o.vertex_groups.new(name="pelvis")
    thigh = o.vertex_groups.get("thigh." + side)
    high = [(o.matrix_world @ v.co).z for v in o.data.vertices]
    top = max(high)
    for v, z in zip(o.data.vertices, high):
        both = sum(e.weight for e in v.groups if e.group in (pelvis.index, thigh.index))
        held = max(0.0, 1 - (top - z) / length)
        if both > 0:
            pelvis.add([v.index], both * held, "REPLACE")
            thigh.add([v.index], both * (1 - held), "REPLACE")


for o in meshes:
    if o.name[-2:] in ("_L", "_R", ".L", ".R"):
        own_side(o)
    if o.name.startswith("gracilis"):
        strap(o)
for o in meshes:
    if o.name.startswith(("latissimus-dorsi", "nerve-thoracodorsal")):
        let_go(o, "upper_arm." + o.name[-1])
    if o.name.startswith(("serratus-anterior", "nerve-long-thoracic")):
        let_go(o, "upper_arm." + o.name[-1], power=0)


def world_q(pb):
    return (ours.matrix_world @ pb.matrix).to_3x3().to_quaternion()


def set_world_rotation(pb, q_world):
    """World-frame rotation q_world applied on top of the bone's rest, like the app's setWorldAbsolute."""
    rest = (ours.matrix_world @ pb.bone.matrix_local).to_3x3().to_quaternion()
    desired = q_world @ rest
    local_rest = pb.bone.matrix_local.to_3x3().to_quaternion()
    if pb.parent:
        local_rest = pb.parent.bone.matrix_local.to_3x3().to_quaternion().inverted() @ local_rest
        parent_now = world_q(pb.parent)
    else:
        parent_now = ours.matrix_world.to_3x3().to_quaternion()
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = local_rest.inverted() @ (parent_now.inverted() @ desired)
    bpy.context.view_layer.update()


def head_w(pb):
    return ours.matrix_world @ pb.head


def tail_w(pb):
    return ours.matrix_world @ pb.tail


# Blender Z-up after the glTF import: forward is -Y. Rest palms face forward (-Y); Mixamo's T-pose palms face down (-Z).
TWIST = Quaternion((1, 0, 0), math.radians(90))  # about world X: -Y -> -Z, for both arms
CB = {b.name: Quaternion() for b in ours.data.bones}  # world rotation from our rest to the bind pose, per bone
for side, sign in (("L", 1), ("R", -1)):
    target = Vector((sign, 0, 0))
    for bone, twist in (("upper_arm", False), ("forearm", True), ("hand", True), ("fingers", True)):
        name = "%s.%s" % (bone, side)
        if name not in ours.pose.bones:
            continue
        pb = ours.pose.bones[name]
        # From the REST direction: set_world_rotation composes on top of the rest orientation, not the current one.
        d = ((ours.matrix_world @ pb.bone.tail_local) - (ours.matrix_world @ pb.bone.head_local)).normalized()
        q = d.rotation_difference(target)  # shortest arc: the arm swings up about the forward axis, palm stays forward
        CB[name] = (TWIST @ q) if twist else q
        set_world_rotation(pb, CB[name])
for side in ("L", "R"):
    pb = ours.pose.bones["hand." + side]
    print("T-pose %s: shoulder %s elbow %s wrist %s" % (side, [round(v, 3) for v in head_w(ours.pose.bones["upper_arm." + side])], [round(v, 3) for v in head_w(ours.pose.bones["forearm." + side])], [round(v, 3) for v in head_w(pb)]))

# Joint positions in the T-pose, world, before the modifiers are baked (the armature keeps this pose).
J = {}
J["pelvis"], J["l5"] = head_w(ours.pose.bones["pelvis"]), tail_w(ours.pose.bones["pelvis"])
J["t1"], J["c7"], J["skull"] = tail_w(ours.pose.bones["spine"]), tail_w(ours.pose.bones["neck"]), tail_w(ours.pose.bones["head"])
for side, s in (("L", "l"), ("R", "r")):
    J["hip." + s], J["knee." + s], J["ankle." + s], J["toe." + s] = head_w(ours.pose.bones["thigh." + side]), head_w(ours.pose.bones["shin." + side]), head_w(ours.pose.bones["foot." + side]), tail_w(ours.pose.bones["foot." + side])
    J["shoulder." + s], J["elbow." + s], J["wrist." + s] = head_w(ours.pose.bones["upper_arm." + side]), head_w(ours.pose.bones["forearm." + side]), head_w(ours.pose.bones["hand." + side])
    J["mcp." + s] = tail_w(ours.pose.bones["hand." + side])
    J["fingertip." + s] = tail_w(ours.pose.bones["fingers." + side]) if "fingers." + side in ours.pose.bones else J["mcp." + s] + Vector((0.08 if s == "l" else -0.08, 0, 0))

ensure_object_mode()
for o in meshes:
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    for m in [m for m in o.modifiers if m.type == "ARMATURE"]:
        bpy.ops.object.modifier_apply(modifier=m.name)
    o.parent = None
    o.matrix_world = Matrix.Identity(4) @ o.matrix_world  # keep world placement
print("T-pose baked into %d meshes" % len(meshes))

# ---------- 1b. the hand's own joints ----------
# Our rig moves fingers 2-5 as one flap and the thumb with the hand, so no hand could close round a handle (owner,
# 2026-12-23: the ab roller's grips). Mixamo's skeleton has every finger joint; here they are found on the figure's
# own bones: each phalanx and metacarpal is a separate piece of its mesh, and a joint sits in the head of the bone
# before it.
FINGERS = ("Index", "Middle", "Ring", "Pinky")


def world_co(o):
    n = len(o.data.vertices)
    co = np.empty(n * 3)
    o.data.vertices.foreach_get("co", co)
    M = np.array(o.matrix_world)
    return co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]


def pieces(o, co):
    """Each vertex's connected piece (vertices at one place count as one: the glTF import splits them at normals)."""
    _, inv = np.unique(np.round(co / 2e-5).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.ravel()
    root = list(range(inv.max() + 1))

    def find(a):
        while root[a] != a:
            root[a] = root[root[a]]
            a = root[a]
        return a

    for e in o.data.edges:
        a, b = find(inv[e.vertices[0]]), find(inv[e.vertices[1]])
        if a != b:
            root[a] = b
    return np.unique([find(i) for i in inv], return_inverse=True)[1].ravel()


def bone_mesh(prefix, S):
    return next(o for o in meshes if o.name.replace(".", "_").startswith("%s_%s" % (prefix, S)))


def along(P, a, b):
    """Distance of each point from segment a-b, and how far along it (metres from a, unclamped)."""
    d = b - a
    L = np.linalg.norm(d)
    u = (P - a) @ (d / L)
    return np.linalg.norm(P - a - np.clip(u, 0, L)[:, None] * (d / L), axis=1), u


HAND = {}  # side -> {"Index": [mcp, pip, dip, tip], ..., "Thumb": [cmc, mcp, ip, tip], "meta": [(base, head) x4]}
HARD = {}  # (mesh name) -> per vertex, the Mixamo bone a phalanx or thumb metacarpal belongs to whole ("" elsewhere)
for S, side in (("L", "Left"), ("R", "Right")):
    out = 1.0 if S == "L" else -1.0  # the arm points along this x
    ph, mc = bone_mesh("bone-finger-phalanges", S), bone_mesh("bone-metacarpals", S)
    Pp, Pm = world_co(ph), world_co(mc)
    Lp, Lm = pieces(ph, Pp), pieces(mc, Pm)
    if Lp.max() + 1 != 14 or Lm.max() + 1 != 5:
        raise SystemExit("hand %s: %d phalanges and %d metacarpals, expected 14 and 5" % (S, Lp.max() + 1, Lm.max() + 1))

    def ends(P):
        x = P[:, 0] * out
        return P[x < x.min() + 0.006].mean(0), P[x > x.max() - 0.006].mean(0)  # near end, far end

    E = {i: ends(Pp[Lp == i]) for i in range(14)}
    M = sorted((ends(Pm[Lm == i]) + (i,) for i in range(5)), key=lambda e: e[1][1])  # thumb side (-Y, ahead) first
    hard_p, hard_m = np.full(len(Pp), "", object), np.full(len(Pm), "", object)
    h = {"meta": [(e[0], e[1]) for e in M[1:]]}
    left = set(range(14))
    for f, m in zip(("Thumb",) + FINGERS, M):
        chain, at = [m[1]], m[1]
        for k in range(2 if f == "Thumb" else 3):
            i = min(left, key=lambda i: np.linalg.norm(E[i][0] - at))  # the piece whose near end meets this one's far end
            left.discard(i)
            at = E[i][1]
            chain.append(at)
            hard_p[Lp == i] = "mixamorig:%sHand%s%d" % (side, f, k + (2 if f == "Thumb" else 1))
        if f == "Thumb":
            chain = [m[0]] + chain
            hard_m[Lm == m[2]] = "mixamorig:%sHandThumb1" % side
        h[f] = chain
        print("hand %s %s: segments %s mm" % (S, f, [round(1000 * float(np.linalg.norm(b - a))) for a, b in zip(chain, chain[1:])]))
    HAND[side] = h
    HARD[ph.name], HARD[mc.name] = hard_p, hard_m

# ---------- 2. Mixamo armature at our joints ----------
bpy.ops.import_scene.fbx(filepath=FBX, use_anim=True, automatic_bone_orientation=False)
mx = armature_with("mixamorig:Hips")
mx_frames = None
if mx.animation_data and mx.animation_data.action:
    f0, f1 = mx.animation_data.action.frame_range
    mx_frames = list(range(int(f0), int(math.ceil(f1)) + 1))
print("mixamo: %d bones, %d frames" % (len(mx.data.bones), len(mx_frames or [])))


def mx_rest(b):
    return (mx.matrix_world @ b.matrix_local).to_3x3().normalized()


def mx_head(b):
    return mx.matrix_world @ b.head_local


# Explicit placements; every other Mixamo bone sits at its parent's placement plus Mixamo's own offset, scaled per segment.
PLACE = {
    "mixamorig:Hips": J["pelvis"],
    "mixamorig:Spine": J["l5"],
    "mixamorig:Spine1": J["l5"] + (J["t1"] - J["l5"]) / 3,
    "mixamorig:Spine2": J["l5"] + (J["t1"] - J["l5"]) * 2 / 3,
    "mixamorig:Neck": J["t1"],
    "mixamorig:Head": J["c7"],
    "mixamorig:HeadTop_End": J["skull"],
}
for S, s in (("Left", "l"), ("Right", "r")):
    PLACE.update(
        {
            "mixamorig:%sShoulder" % S: J["t1"] + (J["shoulder." + s] - J["t1"]) * 0.35,
            "mixamorig:%sArm" % S: J["shoulder." + s],
            "mixamorig:%sForeArm" % S: J["elbow." + s],
            "mixamorig:%sHand" % S: J["wrist." + s],
            "mixamorig:%sUpLeg" % S: J["hip." + s],
            "mixamorig:%sLeg" % S: J["knee." + s],
            "mixamorig:%sFoot" % S: J["ankle." + s],
            "mixamorig:%sToeBase" % S: J["toe." + s],
        }
    )
    for f in ("Thumb",) + FINGERS:
        for k, pos in enumerate(HAND[S][f]):
            PLACE["mixamorig:%sHand%s%d" % (S, f, k + 1)] = Vector(pos)
hand_scale = {s: (J["fingertip." + s] - J["wrist." + s]).length / (mx_head(mx.data.bones["mixamorig:%sHandMiddle3" % S]) - mx_head(mx.data.bones["mixamorig:%sHand" % S])).length for S, s in (("Left", "l"), ("Right", "r"))}
leg_scale = (J["hip.l"] - J["ankle.l"]).length / (mx_head(mx.data.bones["mixamorig:LeftUpLeg"]) - mx_head(mx.data.bones["mixamorig:LeftFoot"])).length
print("scales: hand l %.2f r %.2f, leg %.3f" % (hand_scale["l"], hand_scale["r"], leg_scale))

new_data = bpy.data.armatures.new("MixamoArmature")
new = bpy.data.objects.new("Armature", new_data)
scene.collection.objects.link(new)
bpy.ops.object.select_all(action="DESELECT")
new.select_set(True)
bpy.context.view_layer.objects.active = new
bpy.ops.object.mode_set(mode="EDIT")
placed = {}
order = [b for b in mx.data.bones]  # parents come before children in Blender's bone order
for b in order:
    if b.name in PLACE:
        pos = PLACE[b.name]
    else:
        parent = b.parent
        sc = hand_scale["l"] if "Left" in b.name else hand_scale["r"] if "Right" in b.name else leg_scale
        pos = placed[parent.name] + (mx_head(b) - mx_head(parent)) * sc
    placed[b.name] = pos
    R = mx_rest(b)
    # Length: to the first explicitly placed child if any, else Mixamo's own length scaled.
    child = next((c for c in b.children if c.name in PLACE), None)
    L = (PLACE[child.name] - pos).length if child else max(b.length * (mx.matrix_world.to_scale().x) * leg_scale, 0.02)
    eb = new_data.edit_bones.new(b.name)
    eb.head = pos
    eb.tail = pos + R @ Vector((0, L, 0))
    eb.matrix = Matrix.Translation(pos) @ R.to_4x4()  # sets the roll so local axes equal Mixamo's
    eb.length = L
for b in order:
    if b.parent:
        new_data.edit_bones[b.name].parent = new_data.edit_bones[b.parent.name]
        new_data.edit_bones[b.name].use_connect = False
bpy.ops.object.mode_set(mode="OBJECT")
# Verify the orientations really match.
worst = 0
for b in new.data.bones:
    d = (b.matrix_local.to_3x3() @ mx_rest(mx.data.bones[b.name]).inverted()).to_quaternion().angle
    worst = max(worst, d)
print("armature: %d bones, largest rest-orientation mismatch %.3f deg" % (len(new.data.bones), math.degrees(worst)))

# ---------- 3. weights ----------
RENAME = {"pelvis": "mixamorig:Hips", "neck": "mixamorig:Neck", "head": "mixamorig:Head"}
for side, S in (("L", "Left"), ("R", "Right")):
    RENAME.update({"thigh." + side: "mixamorig:%sUpLeg" % S, "shin." + side: "mixamorig:%sLeg" % S, "foot." + side: "mixamorig:%sFoot" % S, "upper_arm." + side: "mixamorig:%sArm" % S, "forearm." + side: "mixamorig:%sForeArm" % S, "hand." + side: "mixamorig:%sHand" % S})
z_l5, z_t1 = J["l5"].z, J["t1"].z


def split_spine(obj):
    vg = obj.vertex_groups.get("spine")
    if vg is None:
        return
    gi = vg.index
    n = len(obj.data.vertices)
    w = np.zeros(n)
    for v in obj.data.vertices:
        for g in v.groups:
            if g.group == gi:
                w[v.index] = g.weight
    idx = np.where(w > 0)[0]
    if not len(idx):
        obj.vertex_groups.remove(vg)
        return
    co = np.array([obj.data.vertices[i].co for i in idx])
    zw = (obj.matrix_world @ Matrix.Identity(4)).to_3x3()
    z = np.array([(obj.matrix_world @ obj.data.vertices[i].co).z for i in idx])
    u = np.clip((z - z_l5) / (z_t1 - z_l5), 0, 1)
    # Piecewise-linear split with bone centres at 1/6, 1/2, 5/6 of the trunk.
    a = np.clip((u - 1 / 6) / (1 / 3), 0, 1)  # Spine -> Spine1
    b = np.clip((u - 1 / 2) / (1 / 3), 0, 1)  # Spine1 -> Spine2
    parts = {"mixamorig:Spine": (1 - a), "mixamorig:Spine1": a * (1 - b), "mixamorig:Spine2": b}
    obj.vertex_groups.remove(vg)
    for name, frac in parts.items():
        g = obj.vertex_groups.new(name=name)
        ww = np.round(w[idx] * frac * 100).astype(int)
        for qv in np.unique(ww):
            if qv == 0:
                continue
            sel = idx[ww == qv]
            g.add(sel.tolist(), float(qv) / 100, "REPLACE")


def split_hand(obj):
    """The fingers' weight over the finger each vertex lies on and that finger's three joints; and out of the hand's
    weight, the thumb's share. A bone goes whole with its own joint; everything else bends over 10 mm at each."""
    groups = [(S, side, obj.vertex_groups.get("fingers." + S), obj.vertex_groups.get("hand." + S)) for S, side in (("L", "Left"), ("R", "Right"))]
    if not any(f or h for _, _, f, h in groups):
        return
    P = world_co(obj)
    hard = HARD.get(obj.name)
    ramp = lambda x: (lambda c: c * c * (3 - 2 * c))(np.clip(x, 0, 1))
    BEND = 0.005
    for S, side, gf, gh in groups:
        wf, wh = np.zeros(len(P)), np.zeros(len(P))
        for v in obj.data.vertices:
            for g in v.groups:
                if gf and g.group == gf.index:
                    wf[v.index] = g.weight
                elif gh and g.group == gh.index:
                    wh[v.index] = g.weight
        share = {}
        name = lambda f, k: "mixamorig:%sHand%s%d" % (side, f, k)
        H = HAND[side]
        idx = np.where(wf > 0)[0]
        if len(idx):
            p = P[idx]
            dist = np.stack([np.min([along(p, a, b)[0] for a, b in zip(H[f], H[f][1:])], axis=0) for f in FINGERS], 1)
            near = dist.argmin(1)
            for fi, f in enumerate(FINGERS):
                c = H[f]
                # past a joint: how far the point is along the bone beyond it, or back along the one before
                past = lambda k: ramp(0.5 + (along(p, c[k], c[k + 1])[1] + along(p, c[k - 1], c[k])[1] - np.linalg.norm(c[k] - c[k - 1])) / 2 / (2 * BEND))
                a, b = past(1), past(2)
                on = near == fi
                for k, fr in ((1, 1 - a), (2, a * (1 - b)), (3, a * b)):
                    share[name(f, k)] = (idx, wf[idx] * np.where(on, fr, 0))
        idx = np.where(wh > 0)[0]
        if len(idx):
            p = P[idx]
            c = H["Thumb"]
            dt, dp = along(p, c[0], c[1])[0], np.min([along(p, a, b)[0] for a, b in zip(c[1:], c[2:])], axis=0)
            dh = np.min([along(p, a, b)[0] for a, b in H["meta"]], axis=0)
            on = ramp((dh / np.maximum(dh + np.minimum(dt, dp), 1e-6) - 0.35) / 0.35)  # nearer the thumb than the palm's bones
            on = on * ramp(along(p, c[0], c[1])[1] / (0.5 * np.linalg.norm(c[1] - c[0])))  # none at the wrist
            past = lambda k: ramp(0.5 + (along(p, c[k], c[k + 1])[1] + along(p, c[k - 1], c[k])[1] - np.linalg.norm(c[k] - c[k - 1])) / 2 / (2 * BEND))
            a, b = past(1), past(2)
            for k, fr in ((1, 1 - a), (2, a * (1 - b)), (3, a * b)):
                share[name("Thumb", k)] = (idx, wh[idx] * on * fr)
            share["hand." + S] = (idx, wh[idx] * (1 - on))
        if hard is not None:
            whole = wf + wh
            for n in set(share) | {h for h in hard if h}:
                i = np.arange(len(P))
                w = np.zeros(len(P))
                if n in share:
                    w[share[n][0]] = share[n][1]
                w[hard == n] = whole[hard == n]
                w[(hard != "") & (hard != n)] = 0
                share[n] = (i, w)
        if gf:
            obj.vertex_groups.remove(gf)
            gh = obj.vertex_groups.get("hand." + S)
        if gh:
            obj.vertex_groups.remove(gh)
        for n, (i, w) in share.items():
            ww = np.round(w * 100).astype(int)
            if not ww.any():
                continue
            g = obj.vertex_groups.new(name=n)
            for qv in np.unique(ww[ww > 0]):
                g.add(i[ww == qv].tolist(), float(qv) / 100, "REPLACE")


for o in meshes:
    split_hand(o)
    split_spine(o)
    for vg in o.vertex_groups:
        if vg.name in RENAME:
            vg.name = RENAME[vg.name]
    o.parent = new
    mod = o.modifiers.new("Armature", "ARMATURE")
    mod.object = new
print("weights remapped")

# ---------- 4. the rig description for convert_clip.py, and the figure ----------
mx_scale = mx.matrix_world.to_scale().x
bpy.data.objects.remove(mx, do_unlink=True)
bpy.data.objects.remove(ours, do_unlink=True)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)  # the FBX's clip must not ride along
new.name = "Armature"  # the app treats "Armature" (and "Scene") as non-owner nodes when it names a mesh's muscle
bpy.context.view_layer.objects.active = new
bpy.ops.object.mode_set(mode="EDIT")
rig_out = {"bones": {}, "cb": {}, "joints": {k: [round(c, 5) for c in v] for k, v in J.items()}, "leg_scale": leg_scale, "mx_scale": mx_scale}
for eb in new_data.edit_bones:
    rig_out["bones"][eb.name] = {"head": [round(c, 5) for c in eb.head], "tail": [round(c, 5) for c in eb.tail], "roll": round(eb.roll, 6), "parent": eb.parent.name if eb.parent else None}
bpy.ops.object.mode_set(mode="OBJECT")
# The world rotation that took each of OUR bones from its rest to the bind
# pose: identity except the arms. A clip written for our rig (a MotionClip3D,
# world deltas from our rest) maps onto a Mixamo bone as delta * cb^-1.
for our_bone, q in CB.items():
    rig_out["cb"][our_bone] = [round(q.w, 6), round(q.x, 6), round(q.y, 6), round(q.z, 6)]
json.dump(rig_out, open(os.path.join(OUT, "mixamo-rig.json"), "w"), indent=1)
print("wrote", os.path.join(OUT, "mixamo-rig.json"))

for o in bpy.data.objects:
    o.select_set(o in meshes or o == new)
glb = os.path.join(OUT, "figure-mixamo.glb")
kwargs = dict(filepath=glb, export_format="GLB", use_selection=True, export_apply=False, export_animations=False, export_skins=True, export_yup=True)
bpy.ops.export_scene.gltf(**kwargs)
print("exported", glb, os.path.getsize(glb) // 1024, "KB")

if NORENDER:
    sys.exit(0)
scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "MATERIAL"
scene.display.shading.show_object_outline = True
scene.render.resolution_x, scene.render.resolution_y = 900, 1100
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type = "ORTHO"
cam.data.ortho_scale = 2.1
scene.collection.objects.link(cam)
scene.camera = cam
for name, pos, rot in (("front", (0, -6, 0.95), (90, 0, 0)), ("side", (6, 0, 0.95), (90, 0, 90))):
    cam.location = pos
    cam.rotation_euler = tuple(math.radians(a) for a in rot)
    scene.render.filepath = os.path.join(OUT, "check-mixamo-rest-%s.png" % name)
    bpy.ops.render.render(write_still=True)
    print("wrote", scene.render.filepath)

