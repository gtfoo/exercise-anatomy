"""Close the figure's hands round a handle: the finger and thumb joints of each grip the site's figures use.

Reads tools/blender/out/figure-mixamo.glb and mixamo-rig.json (the hand jointed by build_mixamo_rig.py) and, for
each grip below, finds where the handle lies in the palm and how far each joint flexes so that every phalanx, and
the palm, rests on the handle's surface, with the thumb closed round the other way over the fingers. Fitted on the
right hand; the left is its mirror. Writes src/lib/grips.json, for each grip its radius and

- `design`: a point on the handle's axis from the wrist, and the axis toward the thumb, in the right hand's rest
  frame as designed_clip.py turns it (x across the palm, y up toward the wrist, z out of the palm);
- `Left`, `Right`: the same in that hand bone's own frame, where grip.ts draws the handle, and the local rotation
  of each finger bone, which it sets.

A closed hand is one pose whatever the arm does, so no clip carries it: a captured clip's own fingers, which close
on nothing in particular, are replaced too.

usage: tools/myo/.venv/bin/python tools/myo/fit_grip.py
"""
import json, math, os
import numpy as np
from scipy.optimize import minimize

from measure_torso import HERE, RIG, read_skinned

# handle radius (m), its slant across the palm (degrees, toward the fingers on the thumb's side) and its tilt out of
# the palm there (the hand is cupped: held flat across it, a handle met the little finger too early to be wrapped)
GRIPS = {"handle": (0.016, 26.0, 16.0)}
OUT = os.path.join(HERE, "..", "..", "src", "lib", "grips.json")
FINGERS = ("Index", "Middle", "Ring", "Pinky")
FLEX_MAX = (90.0, 110.0, 75.0)  # knuckle, middle joint, end joint
FIST, FIST_PULL = (70.0, 75.0), 0.6  # a closing finger's knuckle and middle joint, and how much the fit keeps to them
GAP = 0.002  # how near a bone counts as touching: tendon and sheath lie between
ROOT_GIVES = 0.004  # and the finger's root, where the palm's edge is folded between them and hides it
PALM_GIVES = 0.003  # the palm's muscle flattens under a handle by this much
THUMB_R = FINGER_R = 0.0065  # half a digit's thickness, to keep the thumb off the fingers it closes over


def quat_mat(w, x, y, z):
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def mat_quat(R):  # -> x, y, z, w
    K = np.array([[R[0, 0] - R[1, 1] - R[2, 2], 0, 0, 0], [R[0, 1] + R[1, 0], R[1, 1] - R[0, 0] - R[2, 2], 0, 0],
                  [R[0, 2] + R[2, 0], R[1, 2] + R[2, 1], R[2, 2] - R[0, 0] - R[1, 1], 0],
                  [R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1], np.trace(R)]]) / 3
    q = np.linalg.eigh(K, UPLO="L")[1][:, -1]
    return q if q[3] >= 0 else -q


def turn(axis, rad):
    a = np.asarray(axis, float) / max(float(np.linalg.norm(axis)), 1e-12)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + math.sin(rad) * K + (1 - math.cos(rad)) * K @ K


def seg_gap(p0, p1, q0, q1, n=9):
    """Nearest distance between two short segments, sampled."""
    s = np.linspace(0, 1, n)[:, None]
    a, b = p0 + (p1 - p0) * s, q0 + (q1 - q0) * s
    return float(np.linalg.norm(a[:, None] - b[None], axis=2).min())


def load_hand():
    """The right hand in its rest frame: its joints, each bone's points (from its own joint), the palm's points,
    and REL, the turn from the hand's rest frame to the fingers' that the bind pose took out."""
    rigj = json.load(open(os.path.join(HERE, "..", "blender", "out", "mixamo-rig.json")))
    A = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)  # Blender (z up, -y ahead) -> app
    cb = {k: A @ quat_mat(*rigj["cb"][k + ".R"]) @ A.T for k in ("hand", "fingers")}
    wrist = A @ np.array(rigj["bones"]["mixamorig:RightHand"]["head"])
    to_rest = lambda v: (v - wrist) @ cb["hand"]
    J = {n.split("RightHand", 1)[1]: to_rest(A @ np.array(b["head"])) for n, b in rigj["bones"].items() if "RightHand" in n}
    names, _, meshes = read_skinned(RIG)
    pts = {}
    for name, P, JJ, W in meshes:
        if name.startswith("nerve"):
            continue
        dom = JJ[np.arange(len(JJ)), W.argmax(axis=1)]
        for k in np.unique(dom):
            if "RightHand" in names[k]:
                b = names[k].split("RightHand", 1)[1]
                if b and not name.startswith("bone-"):
                    continue  # a digit rests on its bones: the slips of muscle at its root are soft
                sel = (dom == k) & ((W.max(axis=1) > 0.95) | (b == ""))
                pts.setdefault(b, []).append(to_rest(P[sel]))
    return J, {b: np.concatenate(p) - J[b] for b, p in pts.items()}, cb


def bind_turns(side):
    """Each hand and finger bone's own axes in the bind pose, from the figure's inverse bind matrices."""
    names, _, _, ibm = read_skinned(RIG, bind=True)
    return {n.split("%sHand" % side, 1)[1]: ibm[k][:3, :3].T for k, n in enumerate(names) if "%sHand" % side in n}


def fit(J, pts, r, slant, tilt):
    t = math.radians(slant)
    ax = np.array([-math.cos(t), -math.sin(t), -math.tan(math.radians(tilt))])  # toward the thumb's side
    ax /= np.linalg.norm(ax)
    gap = lambda P, c: float((np.linalg.norm(np.cross(P - c, ax), axis=1)).min()) - r
    palm = pts[""]
    xs = [J[f + "1"][0] for f in FINGERS]
    palm = palm[(palm[:, 0] > min(xs) - 0.005) & (palm[:, 0] < max(xs) + 0.005) & (palm[:, 2] > 0) & (palm[:, 1] < -0.03)]

    # The fingers were not modelled straight: the little finger rests 35 degrees more bent at its knuckle than the
    # index. Flexions count from straight in line with the hand, so each finger may also open from how it rests.
    rest = {f: math.degrees(math.atan2(*(J[f + "2"] - J[f + "1"])[[2, 1]] * [1, -1])) for f in FINGERS}

    def finger(f, a):
        """A finger's joints and its bones' turns for flexions a (degrees)."""
        p, tot, out = J[f + "1"], -math.radians(rest[f]), []
        for k in range(3):
            tot += math.radians(a[k])
            R = turn((1, 0, 0), -tot)
            out.append((p, R))
            p = p + R @ (J["%s%d" % (f, k + 2)] - J["%s%d" % (f, k + 1)])
        return out, p

    grid = [np.radians(np.arange(0.0, m + 1, 5.0)) for m in FLEX_MAX]
    thin = {b: P[:: max(1, len(P) // 60)] for b, P in pts.items()}

    def spin(P, tot):
        """Points turned about x by each of -tot (any shape): (..., points, 3)."""
        cs, sn = np.cos(tot)[..., None], np.sin(tot)[..., None]
        return np.stack([np.broadcast_to(P[:, 0], tot.shape + (len(P),)), P[:, 1] * cs + P[:, 2] * sn, -P[:, 1] * sn + P[:, 2] * cs], -1)

    def close(f, c):
        """The finger closed on the handle at c: each bone as near its surface as it gets and not in it, the end
        joint bending with the middle one as a finger's does. Every combination of joints 5 degrees apart, then
        refined from the best: a search from one start stopped with fingers half closed."""
        beyond = lambda q: c[1] + (q[..., 0] - c[0]) * ax[1] / ax[0] - q[..., 1]  # how far toward the fingertips of the handle

        def score(gaps, past, a1, a2, a3):
            e = 0.3 * ((a3 - 0.65 * a2) / 15.0) ** 2 + FIST_PULL * (((a1 - FIST[0]) / 20.0) ** 2 + ((a2 - FIST[1]) / 20.0) ** 2)
            e = e + (np.maximum(0.7 * r - past, 0) / 0.001) ** 2  # round the far side of the handle, not folded behind it
            for k, g in enumerate(gaps):
                e = e + (np.minimum(g + (ROOT_GIVES if k == 0 else 0), 0) / 0.0007) ** 2 + (np.maximum(g - GAP, 0) / (0.012 if f == "Pinky" else 0.004)) ** 2  # the short finger may hang off it
            return e

        a1, a2, a3 = np.meshgrid(*grid, indexing="ij")
        at = np.broadcast_to(J[f + "1"], a1.shape + (3,))
        gaps, past, tot = [], None, -math.radians(rest[f])
        for k, a in enumerate((a1, a2, a3)):
            tot = tot + a
            Q = at[..., None, :] + spin(thin["%s%d" % (f, k + 1)], tot)
            gaps.append(np.linalg.norm(np.cross(Q - c, ax), axis=-1).min(-1) - r)
            at = at + spin((J["%s%d" % (f, k + 2)] - J["%s%d" % (f, k + 1)])[None], tot)[..., 0, :]
            past = beyond(at) if past is None else past  # the middle joint
        e = score(gaps, past, np.degrees(a1), np.degrees(a2), np.degrees(a3))
        i = np.unravel_index(int(np.argmin(e)), e.shape)
        exact = lambda a: [gap(q + pts["%s%d" % (f, k + 1)] @ R.T, c) for k, (q, R) in enumerate(finger(f, a)[0])]
        m = minimize(lambda x: float(score(exact(x * 10), beyond(finger(f, x * 10)[0][1][0]), *(x * 10))), np.degrees([a1[i], a2[i], a3[i]]) / 10, method="Nelder-Mead",
                     bounds=[(0, v / 10) for v in FLEX_MAX], options={"xatol": 1e-2, "fatol": 1e-3})
        return m.x * 10, exact(m.x * 10), m.fun

    # the handle lies on the palm; how far down it, by how well the fingers then close
    best = None
    for y in np.arange(-0.09, -0.048, 0.004):
        lo, hi = 0.0, 0.08  # out from the palm until it just touches
        for _ in range(16):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if gap(palm, np.array([0.0, y, m])) < -PALM_GIVES else (lo, m)
        c = np.array([0.0, y, hi])
        shut = [close(f, c) for f in FINGERS]
        e = sum(r[2] for r in shut)
        if best is None or e < best[0]:
            best = (e, c, shut)
    fun, c, shut = best
    flex = np.array([a for a, _, _ in shut])
    segs = []
    for f, a in zip(FINGERS, flex):
        out, tip = finger(f, a)
        j = [p for p, _ in out] + [tip]
        segs += list(zip(j, j[1:]))
    # the thumb: turned at its root, then flexed at its two joints toward its pad (which faces the fingers)
    way = J["Thumb4"] - J["Thumb2"]
    axis = np.cross(way, np.array([0.8, 0.0, 0.6]))
    axis /= np.linalg.norm(axis)
    index = finger("Index", flex[0])[0]
    over = (index[1][0] + index[2][0]) / 2  # the index's middle bone, which the thumb's pad closes on

    def thumb(y):
        R = turn(y[:3], float(np.linalg.norm(y[:3])))
        p, out = J["Thumb1"], []
        for k in range(3):
            if k:
                R = R @ turn(axis, math.radians(y[2 + k] * 10))
            out.append((p, R))
            p = p + R @ (J["Thumb%d" % (k + 2)] - J["Thumb%d" % (k + 1)])
        return out, p

    def tcost(y):
        out, tip = thumb(y)
        j = [p for p, _ in out] + [tip]
        e = 3 * float(y[:3] @ y[:3]) + 0.1 * (y[3] - 2.5) ** 2 + 0.1 * (y[4] - 2.5) ** 2
        for k in (1, 2):
            g = gap(out[k][0] + pts["Thumb%d" % (k + 1)] @ out[k][1].T, c)
            e += min(g, 0) ** 2 / 0.0004 ** 2 + (max(g, 0) / 0.01) ** 2
            for a, b in segs:
                d = seg_gap(j[k], j[k + 1], a, b) - THUMB_R - FINGER_R
                e += min(d, 0) ** 2 / 0.0005 ** 2
        return e + (max(float(np.linalg.norm((j[2] + tip) / 2 - over)) - THUMB_R - FINGER_R, 0) / 0.004) ** 2

    tb = None
    for s in ((0, 0, 0), (0.4, 0.2, 0), (0, 0.6, 0.2), (0.3, 0.6, -0.2), (-0.3, 0.6, 0.3)):
        m = minimize(tcost, np.array(s + (2.5, 2.5)), method="Powell", bounds=[(-0.9, 0.9)] * 3 + [(0, 6), (0, 7.5)], options={"maxiter": 60})
        if tb is None or m.fun < tb.fun:
            tb = m
    return c, ax, flex, finger, thumb(tb.x)[0], tb, fun, gap, palm


def main():
    J, pts, cb = load_hand()
    MIRROR = np.diag([-1.0, 1.0, 1.0])
    vec = lambda v: [round(float(x), 5) for x in v]
    grips = {}
    for name, (r, slant, tilt) in GRIPS.items():
        c, ax, flex, finger, th, tb, fun, gap, palm = fit(J, pts, r, slant, tilt)
        turns = {}  # each bone's turn from where the bind pose has it, in the hand's rest frame
        print("%s: axis %s from the wrist, fit %.2f, palm gap %.1f mm" % (name, np.round(c, 3), fun, 1000 * gap(palm, c)))
        for f, a in zip(FINGERS, flex):
            gaps = []
            for k, (p, R) in enumerate(finger(f, a)[0]):
                turns["%s%d" % (f, k + 1)] = R
                gaps.append(1000 * gap(p + pts["%s%d" % (f, k + 1)] @ R.T, c))
            print("  %-6s flexed %s, gaps %s mm" % (f, np.round(a), np.round(gaps, 1)))
        for k, (p, R) in enumerate(th):
            turns["Thumb%d" % (k + 1)] = R
        print("  Thumb  root %.0f deg, then %s, fit %.2f" % (math.degrees(np.linalg.norm(tb.x[:3])), np.round(tb.x[3:] * 10), tb.fun))
        grips[name] = {"radius": r, "design": {"point": vec(c), "axis": vec(ax)}}
        for side, M in (("Right", np.eye(3)), ("Left", MIRROR)):
            B = bind_turns(side)
            cbs = M @ cb["hand"] @ M  # the hand's rest frame -> the bind pose
            world = {"": B[""]}
            local = {}
            for n, R in turns.items():
                world[n] = cbs @ (M @ R @ M) @ cbs.T @ B[n]
                parent = "" if n[-1] == "1" else n[:-1] + str(int(n[-1]) - 1)
                local[n] = vec(mat_quat(world[parent].T @ world[n]))
            grips[name][side] = {"point": vec(B[""].T @ cbs @ M @ c), "axis": vec(B[""].T @ cbs @ M @ ax), "fingers": local}
    json.dump(grips, open(OUT, "w"), indent=1)
    print("wrote", os.path.normpath(OUT))


if __name__ == "__main__":
    main()
