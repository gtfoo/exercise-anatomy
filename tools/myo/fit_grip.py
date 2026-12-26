"""Close the figure's hands round a handle: the finger and thumb joints of each grip the site's figures use.

Reads tools/blender/out/figure-mixamo.glb and mixamo-rig.json (the hand jointed by build_mixamo_rig.py) and, for
each grip below, finds where the handle lies in the palm and how far each joint flexes so that every phalanx, and
the palm, rests on the handle's surface, with the thumb closed round the other way over the fingers. Fitted on the
right hand; the left is its mirror. Writes src/lib/grips.json, for each grip its radius and

- `design`: a point on the handle's axis from the wrist, and the axis toward the thumb, in the right hand's rest
  frame as designed_clip.py turns it (x across the palm, y up toward the wrist, z out of the palm);
- `Left`, `Right`: the same in that hand bone's own frame, where grip.ts draws the handle, and the local rotation
  of each finger bone, which it sets.

The shapes in SHAPES hold no handle: a palm flat on a surface, and a climber's hand on an edge, a pinch or a sloper. An
edge is met by the pads of the fingers, all on one line, each finger's joints as near the shape's own angles as that
allows. Theirs have in `design` and for each hand also `into`, the way the fingertips point, and `press`, the way the pads
press; their `point` is where the pads press (on a flat hand the floor under the wrist, in a pinch the middle of the hold,
on a sloper the middle of the ball, on a hand draped over a bar the bar's axis,
on a cupped one the middle of the dumbbell's end its lower edge lies in).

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
# a barbell is held squarer: at a handle's slant even arms hanging straight bent the wrists 41 degrees to the side
GRIPS = {"handle": (0.016, 26.0, 16.0), "bar": (0.016, 8.0, 12.0)}
# knuckle, middle and end joint (degrees; below zero, bent back), and where the thumb goes
SHAPES = {
    "flat": None,
    "open-hand": ((12, 38, 32), "aside"),
    "half-crimp": ((22, 92, -8), "aside"),
    "full-crimp": ((62, 104, -28), "over"),
    "undercling": ((12, 20, 12), "aside"),
    "pinch": ((48, 28, 14), "against"),
    "sloper": None,
    "draped": None,
    "cup": None,
}
PINCH = 0.045  # how thick
LINE = 0.8  # how much of the fingertips' own slant an edge is met at
BALL = 0.115  # a sloper's radius
BAR = 0.014  # a barbell's, under a hand laid over it
HEAD, TILT, ROLL = (0.075, 0.045), 35.0, 40.0  # a dumbbell's end, radius and height, held in two hands; how far each points out from upright, and then ahead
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


unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)


class Hand:
    """The right hand in its rest frame, posed by angles."""

    def __init__(self, J, pts):
        self.J, self.pts = J, pts
        self.rest = {f: math.atan2(*(J[f + "2"] - J[f + "1"])[[2, 1]] * [1, -1]) for f in FINGERS}
        way = J["Thumb4"] - J["Thumb2"]
        self.hinge = np.cross(way, np.array([0.8, 0.0, 0.6]))

    def finger(self, f, a):
        p, tot, out = self.J[f + "1"], -self.rest[f], []
        for k in range(3):
            tot += math.radians(a[k])
            R = turn((1, 0, 0), -tot)
            out.append((p, R))
            p = p + R @ (self.J["%s%d" % (f, k + 2)] - self.J["%s%d" % (f, k + 1)])
        return out, p

    def thumb(self, y):
        R = turn(y[:3], float(np.linalg.norm(y[:3])))
        p, out = self.J["Thumb1"], []
        for k in range(3):
            if k:
                R = R @ turn(self.hinge, math.radians(y[2 + k] * 10))
            out.append((p, R))
            p = p + R @ (self.J["Thumb%d" % (k + 2)] - self.J["Thumb%d" % (k + 1)])
        return out, p

    def skin(self, bones, name):
        return [p + self.pts["%s%d" % (name, k + 1)] @ R.T for k, (p, R) in enumerate(bones)]

    def pad(self, f, a):
        """The middle of the end bone's palmar side, the way it points and the way it presses."""
        bones, tip = self.finger(f, a)
        p, R = bones[2]
        tot = math.radians(sum(a))
        into, press = np.array([0, -math.cos(tot), math.sin(tot)]), np.array([0, math.sin(tot), math.cos(tot)])
        P = p + self.pts[f + "3"] @ R.T
        mid = (p + tip) / 2
        return mid + press * (float(((P - mid) @ press).max()) + GAP), into, press

    def fit_thumb(self, cost, still=1.0):
        best = None
        for s in ((0, 0, 0), (0.4, 0.2, 0), (0, 0.6, 0.2), (0.3, 0.6, -0.2), (-0.3, 0.6, 0.3), (0, -0.4, 0)):
            full = lambda y: still * (3 * float(y[:3] @ y[:3]) + 0.1 * (y[3] - 1) ** 2 + 0.1 * (y[4] - 1) ** 2) + cost(self.thumb(y))
            m = minimize(full, np.array(s + (1.0, 1.0)), method="Powell", bounds=[(-1.1, 1.1)] * 3 + [(-1, 6), (-1, 7.5)], options={"maxiter": 60})
            best = m if best is None or m.fun < best.fun else best
        return self.thumb(best.x)[0], best.fun

    def clear(self, bones, tip, segs):
        """A cost for a thumb inside the fingers."""
        j = [p for p, _ in bones] + [tip]
        return sum(min(seg_gap(j[k], j[k + 1], a, b) - THUMB_R - FINGER_R, 0) ** 2 / 0.0005 ** 2 for k in (1, 2) for a, b in segs)


def shape(hand, name):
    """One of SHAPES: the turns of its bones and its design frame."""
    J, pts, palm = hand.J, hand.pts, hand.pts[""]
    turns, note, axis = {}, "", np.array([-1.0, 0, 0])
    segments = lambda flex: [(a, b) for f in FINGERS for out, tip in [hand.finger(f, flex[f])] for j in [[p for p, _ in out] + [tip]] for a, b in zip(j, j[1:])]

    def rest_on(depth, start, most=90):
        """Each finger's joints, turned until its end bone lies on a surface and the others are clear of it: depth(points)
        is how far they are outside it."""
        flex = {}
        for f in FINGERS:
            def cost(x):
                a = x * 10
                gaps = [float(depth(P).min()) for P in hand.skin(hand.finger(f, a)[0], f)]
                return sum(min(g + (ROOT_GIVES if k == 0 else 0), 0) ** 2 / 0.0007 ** 2 for k, g in enumerate(gaps)) + (max(gaps[2] - GAP, 0) / 0.002) ** 2 + (max(gaps[1] - GAP, 0) / 0.008) ** 2 + 0.5 * float(((a - start) / 10) @ ((a - start) / 10)) + 0.5 * ((a[2] - a[1]) / 10) ** 2
            flex[f] = min((minimize(cost, (np.array(start) + d) / 10, method="Nelder-Mead", options={"xatol": 1e-2, "fatol": 1e-4, "maxiter": 600}) for d in (-15.0, 0.0, 15.0)), key=lambda m: m.fun).x * 10
        return flex

    if name == "flat":
        # between the plane the heel of the hand and the knuckles both rest on and one square to the palm: on the first
        # alone the wrist was so low that the forearm's muscles went into the floor
        Y, Z = palm[:, 1], palm[:, 2]
        heel, front = Y > -0.05, Y < -0.065
        slope = min(np.linspace(-0.4, 0.4, 161), key=lambda b: abs((Z - b * Y)[heel].max() - (Z - b * Y)[front].max())) * 0.4
        press = np.array([0, -slope, 1.0]) / math.hypot(slope, 1)
        off = float((palm @ press).max()) - PALM_GIVES
        depth = lambda P: off - P @ press
        flex = rest_on(depth, np.array([12.0, 2.0, 2.0]))
        # the thumb on it too, out to its side
        def cost(t):
            gaps = [float(depth(P).min()) for P in hand.skin(t[0], "Thumb")]
            return sum(min(g, 0) ** 2 / 0.0005 ** 2 for g in gaps) + (max(gaps[2] - GAP, 0) / 0.004) ** 2 + hand.clear(*t, segments(flex))
        th, fun = hand.fit_thumb(cost)
        into = np.cross(np.array([1.0, 0, 0]), press)
        into = into if into[1] < 0 else -into
        point = press * off
        note = "wrist %.3f above it" % off
    elif name in ("sloper", "draped"):  # a hand laid over a bar is as open as one on a ball
        front = palm[(palm[:, 1] < -0.06) & (palm[:, 1] > -0.09)]
        top = float(front[:, 2].max()) - PALM_GIVES
        point = np.array([float(J["Middle1"][0]), -0.07, top + BALL])
        depth = lambda P: np.linalg.norm(P - point, axis=1) - BALL
        flex = rest_on(depth, np.array([15.0, 20.0, 12.0]))
        def cost(t):
            gaps = [float(depth(P).min()) for P in hand.skin(t[0], "Thumb")]
            return sum(min(g, 0) ** 2 / 0.0005 ** 2 for g in gaps) + (max(gaps[2] - GAP, 0) / 0.004) ** 2 + hand.clear(*t, segments(flex))
        th, fun = hand.fit_thumb(cost)
        into, press = np.array([0, -1.0, 0]), np.array([0, 0, 1.0])
        if name == "draped":
            point = np.array([point[0], -0.082, top + BAR + 0.007])  # clear of the nerves and tendons in the palm
    elif name == "cup":
        # the end's lower edge across the roots of the fingers, which go up its side and over the top
        a = math.radians(TILT)
        ahead = turn((0, 0, 1), -math.radians(ROLL))
        up, inward = ahead @ np.array([0, -math.cos(a), math.sin(a)]), ahead @ np.array([0, math.sin(a), math.cos(a)])
        front = palm[(palm[:, 1] < -0.06) & (palm[:, 1] > -0.085)]
        edge = np.array([float(J["Middle1"][0]), -0.072, float(front[:, 2].max()) - PALM_GIVES])
        r, h = HEAD
        point = edge + inward * r + up * h / 2
        def depth(P):
            v = P - point
            y = v @ up
            out = np.stack([np.linalg.norm(v - np.outer(y, up), axis=1) - r, np.abs(y) - h / 2], 1)
            return np.where(out.max(1) < 0, out.max(1), np.linalg.norm(np.maximum(out, 0), axis=1))
        flex = rest_on(depth, np.array([25.0, 45.0, 35.0]))
        def cost(t):
            gaps = [float(depth(P).min()) for P in hand.skin(t[0], "Thumb")]
            return sum(min(g, 0) ** 2 / 0.0005 ** 2 for g in gaps) + (max(gaps[2] - GAP, 0) / 0.004) ** 2 + hand.clear(*t, segments(flex))
        th, fun = hand.fit_thumb(cost)
        into, press = np.array([0, -1.0, 0]), np.array([0, 0, 1.0])
        note = "gaps %s mm" % [round(1000 * float(depth(P).min())) for f in FINGERS for P in hand.skin(hand.finger(f, flex[f])[0], f)]
    else:
        (want, thumb) = SHAPES[name]
        want = np.array(want, float)
        # the line the pads lie on: across the hand as the fingers' own lengths have it, or each would bend differently
        three = np.array([hand.pad(f, want)[0] for f in ("Index", "Middle", "Ring")])
        place = three.mean(0)
        place[0] = np.mean([J[f + "1"][0] for f in ("Index", "Middle", "Ring")])
        axis = np.array([-1.0, *(-np.polyfit(three[:, 0], three[:, 1:], 1)[0] * LINE)])
        axis /= np.linalg.norm(axis)
        _, into, press = hand.pad("Middle", want)
        into = unit(into - axis * (into @ axis))
        press = unit(press - axis * (press @ axis) - into * (press @ into))
        line = lambda p: place + axis * (p[0] - place[0]) / axis[0]
        flex = {}
        for f in FINGERS:
            loose = 0.25 if f == "Pinky" else 1.0
            def cost(x):
                a = x * 10
                p, _, _ = hand.pad(f, a)
                e = (p - line(p))[1:]
                over = np.maximum(a - [90, 115, 75], 0) + np.maximum([-20, 0, -30] - a, 0)
                return loose * float(e @ e) / 0.0015 ** 2 + ((a.sum() - want.sum()) / 6) ** 2 + 0.3 * float(((a - want) / 15) @ ((a - want) / 15)) + float(over @ over)
            flex[f] = minimize(cost, want / 10, method="Nelder-Mead", options={"xatol": 1e-2, "fatol": 1e-4, "maxiter": 900}).x * 10
        point = place.copy()
        segs = segments(flex)
        (p1, _), (p2, R2), (p3, _) = hand.finger("Index", flex["Index"])[0]
        tip = hand.finger("Index", flex["Index"])[1]
        pad3 = lambda t: (t[0][2][0] + t[1] * (4 if thumb == "over" else 1)) / (5 if thumb == "over" else 2)  # only its tip gets over the index
        if thumb == "over":  # on the back of the index's end bone, at its near corner: the thumb goes round the side of the finger and reaches no further
            goal, tight = (3 * p3 + tip) / 4 - hand.pad("Index", flex["Index"])[2] * (FINGER_R + THUMB_R - 0.003) - np.array([0.008, 0, 0]), 0.002
        elif thumb == "against":  # on the other side of the hold from the first two fingers' pads
            goal = np.mean([hand.pad(f, flex[f])[0] for f in ("Index", "Middle")], axis=0) + press * (PINCH + THUMB_R)
            point, tight = point + press * PINCH / 2, 0.002
        else:  # beside the index finger, taking no part
            goal, tight = (p1 + p2) / 2 + np.array([-(FINGER_R + THUMB_R + 0.006), 0, 0]), 0.012
        th, fun = hand.fit_thumb(lambda t: float(np.sum((pad3(t) - goal) ** 2)) / tight ** 2 + hand.clear(*t, segs), 0.3 if thumb == "aside" else 0.05)
        note = "thumb %.1f mm from its place" % (1000 * np.linalg.norm(pad3((th, th[2][0] + th[2][1] @ (J["Thumb4"] - J["Thumb3"]))) - goal))
        for f in FINGERS:
            note += "; %s %.1f mm" % (f, 1000 * np.linalg.norm((lambda p: p - line(p))(hand.pad(f, flex[f])[0])))
    for f in FINGERS:
        for k, (_, R) in enumerate(hand.finger(f, flex[f])[0]):
            turns["%s%d" % (f, k + 1)] = R
    for k, (_, R) in enumerate(th):
        turns["Thumb%d" % (k + 1)] = R
    print("%s: %s | thumb fit %.2f | %s" % (name, ", ".join("%s %s" % (f, np.round(flex[f]).astype(int)) for f in FINGERS), fun, note))
    return turns, {"point": point, "axis": axis, "into": into, "press": press}


def main():
    J, pts, cb = load_hand()
    MIRROR = np.diag([-1.0, 1.0, 1.0])
    vec = lambda v: [round(float(x), 5) for x in v]
    grips = {}

    def put(name, turns, design, more):
        grips[name] = {**more, "design": {k: vec(v) for k, v in design.items()}}
        for side, M in (("Right", np.eye(3)), ("Left", MIRROR)):
            B = bind[side]
            cbs = M @ cb["hand"] @ M  # the hand's rest frame -> the bind pose
            world = {"": B[""]}
            local = {}
            for n, R in turns.items():
                world[n] = cbs @ (M @ R @ M) @ cbs.T @ B[n]
                parent = "" if n[-1] == "1" else n[:-1] + str(int(n[-1]) - 1)
                local[n] = vec(mat_quat(world[parent].T @ world[n]))
            grips[name][side] = {**{k: vec(B[""].T @ cbs @ M @ v) for k, v in design.items()}, "fingers": local}

    bind = {side: bind_turns(side) for side in ("Right", "Left")}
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
        put(name, turns, {"point": c, "axis": ax}, {"radius": r})
    hand = Hand(J, pts)
    for name in SHAPES:
        turns, design = shape(hand, name)
        put(name, turns, design, {"radius": BALL} if name == "sloper" else {"width": PINCH} if name == "pinch" else {})
    json.dump(grips, open(OUT, "w"), indent=1)
    print("wrote", os.path.normpath(OUT))


if __name__ == "__main__":
    main()
