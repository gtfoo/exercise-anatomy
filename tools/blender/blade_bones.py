"""A shoulder blade that moves with the shoulder, and the collarbone and their muscles with it.

usage: tools/myo/.venv/bin/python tools/blender/blade_bones.py

Rewrites tools/blender/out/figure-mixamo.glb, after build_mixamo_rig.py (before or after knee_bones.py and toe_bones.py;
no Blender needed). The rig's shoulder bone carried the arm and nothing else: the collarbone and the shoulder blade were
part of the ribcage, so a shrug pulled the arm bones up out of their sockets (owner, 2026-12-26: "the shoulders look
dislocated"). Here the shoulder bone carries the collarbone, but for its inner end, which stays on the breastbone, and a
new bone where the two meet, LeftBlade, carries the blade. With no track of its own the blade goes with the collarbone;
gym_clip.py turns it back some way in a shrug. What lies between blade and ribs is shared out by how near it is to each.

It also puts two names right: Z-Anatomy calls the trapezius's lower part descending and its upper part ascending.
"""
import os, sys
import numpy as np
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "myo"))
from floor_clip import load, read
from settle_clip import add, save
from knee_bones import joints, smooth

PATH = os.path.join(HERE, "out", "figure-mixamo.glb")
INNER = (0.022, 0.060)  # the collarbone takes up the turn between these, from the midline: its joint with the breastbone, and the shoulder bone's pivot
NEAR = (0.30, 0.72)  # how much nearer the blade than the ribs before a vertex goes with it, not at all to wholly
TRUNK = ("Hips", "Spine", "Spine1", "Spine2", "Neck", "Head")
FIXED = ("bone-ribs", "bone-sternum", "bone-costal", "bone-cervical", "bone-thoracic", "bone-lumbar", "bone-skull", "bone-hyoid", "bone-laryngeal")


def main():
    g, b = load(PATH)
    if g["asset"].get("extras", {}).get("blades"):
        sys.exit("figure-mixamo.glb has them already")
    skin = g["skins"][0]
    ibm = read(g, b, skin["inverseBindMatrices"])
    names = [g["nodes"][j]["name"] for j in skin["joints"]]
    prims = {n["name"]: g["meshes"][n["mesh"]]["primitives"] for n in g["nodes"] if "mesh" in n}
    points = lambda name: np.concatenate([read(g, b, p["attributes"]["POSITION"]) for p in prims[name]])
    still = cKDTree(np.concatenate([points(n) for n in prims if n.startswith(FIXED)]))
    trunk = [names.index("mixamorig:" + n) for n in TRUNK]
    for S, sx in (("Left", 1.0), ("Right", -1.0)):
        shoulder = names.index("mixamorig:%sShoulder" % S)
        collar, blade = points("bone-clavicle_" + S[0]), points("bone-scapula_" + S[0])
        d, i = cKDTree(blade).query(collar)
        C = collar[d < d.min() + 0.004].mean(0)  # where they meet
        near_collar, near_blade = cKDTree(collar[sx * collar[:, 0] > sum(INNER) / 2]), cKDTree(blade)
        mat = ibm.reshape(-1, 4, 4).transpose(0, 2, 1)[shoulder]
        at = mat @ [*C, 1]
        g["nodes"].append({"name": "mixamorig:%sBlade" % S, "translation": [float(v) for v in at[:3]]})
        g["nodes"][skin["joints"][shoulder]].setdefault("children", []).append(len(g["nodes"]) - 1)
        skin["joints"].append(len(g["nodes"]) - 1)
        names.append(g["nodes"][-1]["name"])
        m = mat.copy()
        m[:3, 3] -= at[:3]
        ibm = np.concatenate([ibm, m.T.reshape(1, 16)])
        own = len(names) - 1
        print("%sBlade at %s" % (S, C.round(4)))
        for name, ps in prims.items():
            if (name.startswith("bone-") and name not in ("bone-clavicle_" + S[0], "bone-scapula_" + S[0])) or name.startswith("erector-spinae") or name.endswith("_L" if S == "Right" else "_R"):
                continue
            for p in ps:
                a = p["attributes"]
                if "JOINTS_0" not in a:
                    continue
                J, W, V = read(g, b, a["JOINTS_0"]).astype(int), read(g, b, a["WEIGHTS_0"]).astype(float), read(g, b, a["POSITION"])
                W /= W.sum(1, keepdims=True)
                on = np.flatnonzero((sx * V[:, 0] > 0) & (V[:, 1] > 1.0) & (V[:, 1] < 1.62) & (np.isin(J, trunk) * W > 1e-4).any(1))
                if not len(on):
                    continue
                Q = V[on]
                full = np.zeros((len(on), len(names)))
                np.add.at(full, (np.arange(len(on))[:, None], J[on]), W[on])
                if name.startswith("bone-scapula"):
                    share, to_blade = np.ones(len(on)), np.ones(len(on))
                elif name.startswith("bone-clavicle"):
                    share, to_blade = smooth((sx * Q[:, 0] - INNER[0]) / (INNER[1] - INNER[0])), np.zeros(len(on))
                else:
                    c, s = near_collar.query(Q)[0], near_blade.query(Q)[0]
                    rib, girdle = still.query(Q)[0], np.minimum(c, s)
                    share = smooth((rib / (rib + girdle + 1e-6) - NEAR[0]) / (NEAR[1] - NEAR[0]))
                    share *= 1 - smooth((girdle - 0.03) / 0.05)  # the neck and the chest's outer muscle are far from both
                    to_blade = smooth((c - s) / 0.03 + 0.5)
                taken = full[:, trunk].sum(1) * share
                if taken.max() < 0.01:
                    continue
                full[:, trunk] *= (1 - share)[:, None]
                full[:, shoulder] += taken * (1 - to_blade)
                full[:, own] += taken * to_blade
                top = np.argsort(-full, axis=1)[:, :4]
                w = np.take_along_axis(full, top, 1)
                w /= w.sum(1, keepdims=True)
                J, W = np.pad(J, ((0, 0), (0, 4 - J.shape[1]))), np.pad(W, ((0, 0), (0, 4 - W.shape[1])))
                J[on], W[on] = np.where(w > 0, top, 0), w
                a["JOINTS_0"], a["WEIGHTS_0"] = joints(g, b, J), add(g, b, W.astype(np.float32), "VEC4")
                print("  %-32s %5d of %5d vertices" % (name, (taken > 0.01).sum(), len(V)))
    if points("upper-trapezius_L")[:, 1].mean() < points("lower-trapezius_L")[:, 1].mean():
        swap = {"%s-trapezius_%s" % (x, s): "%s-trapezius_%s" % (y, s) for x, y in (("upper", "lower"), ("lower", "upper")) for s in "LR"}
        for n in g["nodes"] + g["meshes"]:
            if n.get("name") in swap:
                n["name"] = swap[n["name"]]
        print("the trapezius's upper and lower parts change names")
    skin["inverseBindMatrices"] = add(g, b, ibm.astype(np.float32), "MAT4")
    g["asset"].setdefault("extras", {})["blades"] = True
    save(PATH, g, b)


if __name__ == "__main__":
    main()
