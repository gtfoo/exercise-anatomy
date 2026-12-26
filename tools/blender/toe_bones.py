"""Five toe bones in each foot, so that the toes bend where they meet it.

usage: tools/myo/.venv/bin/python tools/blender/toe_bones.py

Rewrites tools/blender/out/figure-mixamo.glb, after build_mixamo_rig.py and before it is shipped (no Blender needed;
before or after knee_bones.py). Mixamo's one toe bone stands where its own character's toes are, 20 cm ahead of this
figure's, and moved none of its skin: the foot was one piece to the tips, and tipped up onto them like a dancer's
(owner, 2026-12-24: "start with the bending toes"). It is left alone, for the captures turn it and the scripts measure
the foot's slope by it. The toes are a bone each because their joints do not lie in a line across the foot: the little
toe's is over 2 cm behind the big one's, and one hinge for all would have pulled its bones apart.

LeftToes1 is the big toe. At rest each is turned as the foot is. tools/myo/toe_clip.py bends them, in the clips that
stand on them; with no track they lie as they were modelled.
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
HALF = 0.008  # the soft tissue bends over this far each side of the joint
HEAD = 0.009  # a metatarsal's round end, whose middle is the joint


def pieces(P, tris):
    """The separate bones of a mesh: a label for each vertex, seams and all."""
    _, same = np.unique(P.round(5), axis=0, return_inverse=True)
    same = same.ravel()
    to = np.arange(same.max() + 1)

    def root(x):
        while to[x] != x:
            to[x] = to[to[x]]
            x = to[x]
        return x
    for a, b, c in same[tris]:
        r = root(a)
        to[root(b)] = r
        to[root(c)] = r
    return np.array([root(x) for x in range(len(to))])[same]


def main():
    g, b = load(PATH)
    if g["asset"].get("extras", {}).get("toes"):
        sys.exit("figure-mixamo.glb has them already")
    skin = g["skins"][0]
    ibm = read(g, b, skin["inverseBindMatrices"])
    names = [g["nodes"][j]["name"] for j in skin["joints"]]
    prims = {n["name"]: g["meshes"][n["mesh"]]["primitives"] for n in g["nodes"] if "mesh" in n}

    def bones(name):
        (p,) = prims[name]
        P = read(g, b, p["attributes"]["POSITION"])
        lab = pieces(P, read(g, b, p["indices"]).reshape(-1, 3).astype(int))
        return P, lab, {k: P[lab == k] for k in np.unique(lab)}
    count = 0
    for S in ("Left", "Right"):
        foot = names.index("mixamorig:%sFoot" % S)
        out = 1 if S == "Left" else -1  # from the big toe to the little one
        _, _, M = bones("bone-metatarsals_" + S[0])
        long = sorted((q for q in M.values() if np.ptp(q[:, 2]) > 0.04), key=lambda q: out * q[q[:, 2] > q[:, 2].max() - HEAD].mean(0)[0])
        assert len(long) == 5, len(long)
        C = np.array([(lambda e: (e.min(0) + e.max(0)) / 2)(q[q[:, 2] > q[:, 2].max() - HEAD]) for q in long])
        P, lab, T = bones("bone-toe-phalanges_" + S[0])
        # a phalanx belongs to the toe whose line it lies on, from the joint on outward: the first of each toe is the piece
        # nearest its joint, and each further one is the nearest to the end of the one before
        toe, left = {}, dict(T)
        for i in range(5):
            end = C[i]
            for _ in range(2 if i == 0 else 3):
                k = min(left, key=lambda k: np.linalg.norm(left[k] - end, axis=1).min())
                q = left.pop(k)
                toe[k] = i
                end = q[q[:, 2] > q[:, 2].max() - 0.004].mean(0)
        assert not left, len(left)
        mine = np.array([toe[k] for k in lab])
        ahead = np.array([(lambda v: v / np.linalg.norm(v))((P[mine == i][P[mine == i][:, 2].argmax()] - C[i]) * [1, 0, 1]) for i in range(5)])
        near = [cKDTree(P[mine == i]) for i in range(5)]
        first = len(names)
        mat = ibm.reshape(-1, 4, 4).transpose(0, 2, 1)[foot]
        for i in range(5):
            at = mat @ [*C[i], 1]
            g["nodes"].append({"name": "mixamorig:%sToes%d" % (S, i + 1), "translation": [float(v) for v in at[:3]]})
            g["nodes"][skin["joints"][foot]].setdefault("children", []).append(len(g["nodes"]) - 1)
            skin["joints"].append(len(g["nodes"]) - 1)
            names.append(g["nodes"][-1]["name"])
            m = mat.copy()
            m[:3, 3] -= at[:3]
            ibm = np.concatenate([ibm, m.T.reshape(1, 16)])
            print("%sToes%d at %s" % (S, i + 1, C[i].round(4)))
        count += 5
        for name, ps in prims.items():
            for p in ps:
                a = p["attributes"]
                if "JOINTS_0" not in a or name.startswith("bone-metatarsals"):
                    continue
                J, W = read(g, b, a["JOINTS_0"]).astype(int), read(g, b, a["WEIGHTS_0"]).astype(float)
                V = read(g, b, a["POSITION"])
                on = np.flatnonzero(((W * (J == foot)).sum(1) > 0) & (V[:, 2] > C[:, 2].min() - 2 * HALF))
                if not len(on):
                    continue
                W /= W.sum(1, keepdims=True)
                full = np.zeros((len(on), len(names)))
                np.add.at(full, (np.arange(len(on))[:, None], J[on]), W[on])
                if name.startswith("bone-toe-phalanges"):
                    share = np.eye(5)[mine[on]]
                else:
                    d = np.array([t.query(V[on])[0] for t in near]).T + 1e-4
                    share = d ** -4.0 / (d ** -4.0).sum(1, keepdims=True)
                    past = np.array([(V[on] - C[i]) @ ahead[i] for i in range(5)]).T
                    share *= smooth((past + HALF) / (2 * HALF))
                full[:, first:first + 5] = full[:, foot:foot + 1] * share
                full[:, foot] *= 1 - share.sum(1)
                top = np.argsort(-full, axis=1)[:, :4]
                w = np.take_along_axis(full, top, 1)
                w /= w.sum(1, keepdims=True)
                J, W = np.pad(J, ((0, 0), (0, 4 - J.shape[1]))), np.pad(W, ((0, 0), (0, 4 - W.shape[1])))
                J[on], W[on] = np.where(w > 0, top, 0), w
                a["JOINTS_0"], a["WEIGHTS_0"] = joints(g, b, J), add(g, b, W.astype(np.float32), "VEC4")
                print("  %-32s %5d of %5d vertices" % (name, (share.sum(1) > 0.01).sum(), len(V)))
    skin["inverseBindMatrices"] = add(g, b, ibm.astype(np.float32), "MAT4")
    g["asset"].setdefault("extras", {})["toes"] = True
    save(PATH, g, b)


if __name__ == "__main__":
    main()
