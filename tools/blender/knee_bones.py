"""Three helper bones in each knee, so that the kneecap and the tendon it lies in ride over the joint.

usage: tools/myo/.venv/bin/python tools/blender/knee_bones.py

Rewrites tools/blender/out/figure-mixamo.glb, after build_mixamo_rig.py and before it is shipped (no Blender needed).
The rig bent the front of the knee as every other joint, half with the thigh and half with the shin: at a deep bend
that caves in, and the patella, fixed to the shin, was left hanging clear of the thigh bone (owner, 2026-12-24). Now
KneeCap, on the shin, carries the patella and the tendon round it, and KneeUpper and KneeLower, on the thigh, carry the
quadriceps above it, which slides down the thigh as the patella goes round the end of the bone and follows it over.

No clip moves them. The page does, from the knee's bend (src/components/kneecap.ts, which has the same stations).
"""
import os, sys
import numpy as np
from scipy.spatial.transform import Rotation

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "myo"))
from floor_clip import load, read
from settle_clip import add, save

PATH = os.path.join(HERE, "out", "figure-mixamo.glb")
SOFT = ("rectus-femoris", "vastus-lateralis", "vastus-medialis", "vastus-intermedius", "tendon-patellar-retinacula", "lig-knee-capsule", "nerve-femoral")
# metres in the shin bone's own frame: y down the shin from the knee, z ahead
ABOVE, UPPER, LOWER, TOP = -0.22, -0.10, -0.06, -0.028  # the thigh's own; the two that slide; the patella's top
FOOT, SHIN = 0.015, 0.075  # the patella's foot; the shin's own
FRONT = (0.012, 0.030)  # from here on ahead the tissue is the tendon's
smooth = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


def main():
    g, b = load(PATH)
    if g["asset"].get("extras", {}).get("knees"):
        sys.exit("figure-mixamo.glb has them already")
    skin = g["skins"][0]
    ibm = read(g, b, skin["inverseBindMatrices"])
    names = [g["nodes"][j]["name"] for j in skin["joints"]]
    new = {}
    for S in ("Left", "Right"):
        leg = names.index("mixamorig:%sLeg" % S)
        for name, parent in (("KneeCap", leg), ("KneeUpper", names.index("mixamorig:%sUpLeg" % S)), ("KneeLower", names.index("mixamorig:%sUpLeg" % S))):
            # both made in the shin's own place
            mats = ibm.reshape(-1, 4, 4).transpose(0, 2, 1)
            local = mats[parent] @ np.linalg.inv(mats[leg])
            g["nodes"].append({"name": "mixamorig:%s%s" % (S, name), "translation": [float(v) for v in local[:3, 3]], "rotation": [float(v) for v in Rotation.from_matrix(local[:3, :3]).as_quat()]})
            i = len(g["nodes"]) - 1
            g["nodes"][skin["joints"][parent]].setdefault("children", []).append(i)
            skin["joints"].append(i)
            new[S, name] = len(names)
            names.append(name)
            ibm = np.concatenate([ibm, ibm[leg : leg + 1]])
    skin["inverseBindMatrices"] = add(g, b, ibm.astype(np.float32), "MAT4")
    mats = ibm.reshape(-1, 4, 4).transpose(0, 2, 1)
    for n in g["nodes"]:
        name = n.get("name", "")
        S = "Left" if name.endswith("_L") else "Right" if name.endswith("_R") else None
        bone = name.startswith("bone-patella_")
        if "mesh" not in n or not S or not (bone or name[:-2] in SOFT):
            continue
        thigh, shin = names.index("mixamorig:%sUpLeg" % S), names.index("mixamorig:%sLeg" % S)
        cap, upper, lower = (new[S, k] for k in ("KneeCap", "KneeUpper", "KneeLower"))
        for p in g["meshes"][n["mesh"]]["primitives"]:
            a = p["attributes"]
            P, J, W = read(g, b, a["POSITION"]), read(g, b, a["JOINTS_0"]).astype(int), read(g, b, a["WEIGHTS_0"]).astype(float)
            W /= W.sum(1, keepdims=True)
            full = np.zeros((len(P), len(names)))
            np.add.at(full, (np.arange(len(P))[:, None], J), W)
            y, z = (np.c_[P, np.ones(len(P))] @ mats[shin].T)[:, 1:3].T
            want = np.zeros_like(full)
            if bone:
                want[:, cap] = 1
                f = np.ones(len(P))
            else:
                up, lo, on, off = (smooth((y - p) / (q - p)) for p, q in ((ABOVE, UPPER), (UPPER, LOWER), (LOWER, TOP), (FOOT, SHIN)))
                want[:, thigh], want[:, upper], want[:, lower], want[:, cap], want[:, shin] = 1 - up, up - lo, lo - on, on - off, off
                f = smooth((z - FRONT[0]) / (FRONT[1] - FRONT[0])) * (y > ABOVE) * (y < 0.12)
            full = full * (1 - f[:, None]) + want * f[:, None]
            top = np.argsort(-full, axis=1)[:, :4]
            w = np.take_along_axis(full, top, 1)
            w /= w.sum(1, keepdims=True)
            a["JOINTS_0"], a["WEIGHTS_0"] = joints(g, b, np.where(w > 0, top, 0)), add(g, b, w.astype(np.float32), "VEC4")
            print("%-32s %5d of %5d vertices" % (name, (f > 0.01).sum(), len(P)))
    g["asset"].setdefault("extras", {})["knees"] = True
    save(PATH, g, b)


def joints(g, b, v):
    """An accessor of unsigned shorts."""
    i = add(g, b, np.zeros((1, 4), np.float32), "VEC4")
    while len(b) % 4:
        b.append(0)
    raw = v.astype("<u2").tobytes()
    g["bufferViews"].append({"buffer": 0, "byteOffset": len(b), "byteLength": len(raw)})
    b.extend(raw)
    g["accessors"][i] = {"bufferView": len(g["bufferViews"]) - 1, "componentType": 5123, "count": len(v), "type": "VEC4"}
    return i


if __name__ == "__main__":
    main()
