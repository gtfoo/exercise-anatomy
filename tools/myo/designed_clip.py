"""Write a designed movement as a MotionClip3D for the figure.

    tools/myo/.venv/bin/python tools/myo/designed_clip.py pull-up|lunge|push-up out.json

Designed, not captured: textbook form for movements with no usable free
capture (Mixamo has no pull-up or lunge; CMU's lunge performer used a wide
stance and threw punches; nobody has a floor push-up). The pull-up mirrors
src/lib/kinematics/pull-up.ts; keep the constants in step, the TypeScript is
the source of truth for what the fallback shows.

Conventions, as in AnatomyFigure.tsx's sagittal path: every rotation is
about the world X axis, applied to the bone's rest orientation, and a
positive angle swings the bone's far end BACKWARD (-Z): hip extension,
knee flexion, ankle plantarflexion are positive; a thigh swung forward is
negative. The figure rests upright at the origin, facing +Z, feet at z = 0.
`root` is the pelvis displacement from rest in metres.
"""

import functools
import json
import math
import multiprocessing
import os
import sys

# The solvers' matrices are 3 by 3: numpy's own threads only get in each other's way (two strokes took 24 minutes of
# processor time in 2.5 minutes and had not finished).
for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(_v, "1")
import numpy as np
from scipy.interpolate import PchipInterpolator

import settle_arms

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rigfk import load_rig

DEG = math.pi / 180
N = 64


def rx(a):
    return [math.sin(a / 2), 0.0, 0.0, math.cos(a / 2)]


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]


def rot_x(a, v):
    """Rotate vector v about world X by a (radians)."""
    c, s = math.cos(a), math.sin(a)
    return np.array([v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c])


def smooth(t):
    return t * t * (3 - 2 * t)


def splined(keys, t):
    """Monotone cubic (Fritsch-Butland) through (t, value) keys: continuous velocity through every key, no
    overshoot, flat where the keys are flat. `keyed` stops dead at each key, which made a sequence with many keys
    (the muscle-up) look jerky (owner, 2026-09-11)."""
    ts = [k[0] for k in keys]
    vs = [k[1] for k in keys]
    n = len(keys)
    if t <= ts[0]:
        return vs[0]
    if t >= ts[-1]:
        return vs[-1]
    h = [ts[i + 1] - ts[i] for i in range(n - 1)]
    d = [(vs[i + 1] - vs[i]) / h[i] if h[i] > 0 else 0.0 for i in range(n - 1)]
    m = [0.0] * n
    for i in range(1, n - 1):
        if d[i - 1] * d[i] <= 0:
            m[i] = 0.0
        else:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    for i in range(n - 1):
        if t <= ts[i + 1]:
            u = (t - ts[i]) / h[i]
            h00, h10, h01, h11 = 2 * u**3 - 3 * u**2 + 1, u**3 - 2 * u**2 + u, -2 * u**3 + 3 * u**2, u**3 - u**2
            return h00 * vs[i] + h10 * m[i] * h[i] + h01 * vs[i + 1] + h11 * m[i + 1] * h[i]
    return vs[-1]


def keyed(keys, t):
    """Piecewise smoothstep through (t, value) keys."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0)) if t1 > t0 else v1
    return keys[-1][1]


IDENT = [0.0, 0.0, 0.0, 1.0]
# A half turn about the rest arm axis (vertical): palms forward -> palms back.
PRONATE = [0.0, 1.0, 0.0, 0.0]

# ---------- the rig ----------
rig = load_rig()  # app frame: Y-up, +Z forward, metres
L_THIGH = float(np.linalg.norm(rig["knee.l"] - rig["hip.l"]))
L_SHIN = float(np.linalg.norm(rig["ankle.l"] - rig["knee.l"]))
GRIP = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "lib", "grips.json")))  # fit_grip.py
FOOT = rig["toe.l"] - rig["ankle.l"]  # rest foot vector, ankle -> toe
L_UPPER = float(np.linalg.norm(rig["elbow.l"] - rig["shoulder.l"]))
L_FORE = float(np.linalg.norm(rig["wrist.l"] - rig["elbow.l"]))


def angle_of(v):
    """The rx angle that takes the rest 'down' vector (0,-1,0) to unit direction v (sagittal)."""
    return math.atan2(-v[2], -v[1])


def two_link(root, target, l1, l2, bend_forward):
    """Sagittal 2-link IK: angles (rx convention) of the first and second link from root to target.
    bend_forward: the joint bends toward +Z (a knee) or -Z (an elbow)."""
    d = target - root
    dist = float(np.linalg.norm(d))
    dist = min(dist, l1 + l2 - 1e-4)
    u = d / max(float(np.linalg.norm(d)), 1e-9)
    cos_a = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)
    alpha = math.acos(max(-1.0, min(1.0, cos_a)))  # between the first link and the root->target line
    # Rotating the root->target direction about X by -alpha moves its tip forward (+Z); +alpha backward.
    first = rot_x(-alpha if bend_forward else alpha, u)
    joint = root + first * l1
    second = (target - joint) / max(float(np.linalg.norm(target - joint)), 1e-9)
    return angle_of(first), angle_of(second), joint


# ---------- pull-up (mirrors src/lib/kinematics/pull-up.ts) ----------
HANG = {"armFwd": 175, "elbow": 5, "trunk": 2, "thigh": -2, "knee": 4}
TOP = {"armFwd": 38, "elbow": 138, "trunk": -6, "thigh": -8, "knee": 18}
POINT = 35
WRIST_FLEX = 45  # AnatomyFigure.tsx, hanging
FINGER_CURL = 105


def pull_up_sample(t):
    up = 0.5 - 0.5 * math.cos(2 * math.pi * t)
    mix = lambda k: (HANG[k] + (TOP[k] - HANG[k]) * up) * DEG
    thigh = mix("thigh")
    shin = thigh + mix("knee")
    foot = shin + POINT * DEG
    trunk, arm, elbow = mix("trunk"), -mix("armFwd"), mix("elbow")
    twist = lambda r: qmul(r, PRONATE)
    q = {"pelvis": rx(trunk), "spine": rx(trunk), "neck": rx(0.2 * trunk), "head": rx(0.2 * trunk)}
    for S in ("L", "R"):
        q["thigh." + S] = rx(thigh)
        q["shin." + S] = rx(shin)
        q["foot." + S] = rx(foot)
        q["upper_arm." + S] = rx(arm)
        q["forearm." + S] = twist(rx(arm - elbow))
        q["hand." + S] = twist(rx(arm - elbow + WRIST_FLEX * DEG))
        q["fingers." + S] = twist(rx(arm - elbow + (WRIST_FLEX + FINGER_CURL) * DEG))
    return {"root": [0, 0, 0], "q": q}


# ---------- forward lunge, left leg stepping ----------
# Back (right) leg by design, its toes planted; front (left) leg by IK to a
# planted foot; the pelvis follows the back leg. Bottom at t = 0.55: front
# thigh horizontal, front shin vertical, back knee a hand above the floor.
LUNGE = {
    # The back leg leans forward (heel rising) while the front foot is in the
    # air, so the hips travel with the step and the front knee lands bent
    # rather than reaching at full stretch. Same on the way back.
    # The descent begins as the front foot lands, and the foot leaves before
    # the drive is complete: standing tall on a foot 0.98 m ahead would need
    # a straight front leg, which is not how a lunge is done.
    # Back leg stays where it stands, knee slightly bent through the step and
    # the heel rising as the body comes forward; at the bottom the back thigh
    # is vertical and the shin horizontal (knee 90), like the front knee.
    "back_thigh": [(0, 0), (0.10, 0), (0.30, 10), (0.38, 14), (0.55, 0), (0.70, 14), (0.82, 10), (0.95, 0), (1, 0)],
    "back_knee": [(0, 0), (0.10, 0), (0.22, 20), (0.30, 36), (0.38, 60), (0.55, 90), (0.70, 60), (0.82, 24), (0.95, 0), (1, 0)],
    "back_foot": [(0, 0), (0.10, 0), (0.30, 28), (0.38, 42), (0.55, 65), (0.70, 42), (0.82, 25), (0.95, 0), (1, 0)],
    "front_z": [(0, 0), (0.10, 0), (0.24, 0.5), (0.36, 1.0), (0.70, 1.0), (0.84, 0.5), (0.95, 0), (1, 0)],  # fraction of the step
    "front_lift": [(0, 0), (0.10, 0), (0.22, 1.0), (0.36, 0), (0.70, 0), (0.82, 1.0), (0.95, 0), (1, 0)],
    "trunk": [(0, 0), (0.30, 3), (0.55, 6), (0.80, 3), (1, 0)],
}
LUNGE_LIFT = 0.10


def lunge_back_leg(t):
    """Back leg joints from its planted toe: (hip_r, knee_r, ankle_r, angles)."""
    th, kn, ft = (keyed(LUNGE[k], t) * DEG for k in ("back_thigh", "back_knee", "back_foot"))
    toe = rig["toe.r"]
    ankle = toe - rot_x(ft, FOOT)
    shin_dir = rot_x(th + kn, np.array([0.0, -1.0, 0.0]))
    knee = ankle - shin_dir * L_SHIN
    thigh_dir = rot_x(th, np.array([0.0, -1.0, 0.0]))
    hip = knee - thigh_dir * L_THIGH
    return hip, ankle, th, th + kn, ft


def lunge_step():
    """Step length that puts the front thigh horizontal with a vertical shin at the bottom."""
    hip_r, *_ = lunge_back_leg(0.55)
    hip_l = hip_r + (rig["hip.l"] - rig["hip.r"])
    return float(hip_l[2] + L_THIGH - rig["ankle.l"][2])


LUNGE_STEP = lunge_step()


def lunge_sample(t):
    hip_r, ankle_r, th_b, sh_b, ft_b = lunge_back_leg(t)
    hip_l = hip_r + (rig["hip.l"] - rig["hip.r"])
    target = rig["ankle.l"] + np.array([0.0, LUNGE_LIFT * keyed(LUNGE["front_lift"], t), LUNGE_STEP * keyed(LUNGE["front_z"], t)])
    th_f, sh_f, _ = two_link(hip_l, target, L_THIGH, L_SHIN, bend_forward=True)
    trunk = keyed(LUNGE["trunk"], t) * DEG
    q = {"pelvis": rx(trunk), "spine": rx(trunk), "neck": IDENT, "head": IDENT}
    q["thigh.L"], q["shin.L"], q["foot.L"] = rx(th_f), rx(sh_f), IDENT
    q["thigh.R"], q["shin.R"], q["foot.R"] = rx(th_b), rx(sh_b), rx(ft_b)
    for S in ("L", "R"):
        for b in ("upper_arm", "forearm", "hand", "fingers"):
            q["%s.%s" % (b, S)] = IDENT
    root = hip_r - rig["hip.r"]
    return {"root": [round(float(v), 4) for v in root], "q": q}


def mirror_sample(s):
    """Swap left and right. Every designed rotation here is about the world X
    axis, which is its own mirror image across the sagittal plane, so a swap
    of the .L/.R keys and a negated root x is the whole mirror."""
    q = {}
    for k, v in s["q"].items():
        k2 = k[:-2] + ".R" if k.endswith(".L") else k[:-2] + ".L" if k.endswith(".R") else k
        q[k2] = v
    r = s["root"]
    return {"root": [-r[0], r[1], r[2]], "q": q}


def lunge_alternating_sample(t):
    """One cycle: a lunge on the left leg, then the same on the right."""
    return lunge_sample(t * 2) if t < 0.5 else mirror_sample(lunge_sample((t - 0.5) * 2))


# ---------- push-up ----------
# The body is one straight line from the toes to the shoulders, pivoting on
# the planted toes; the hands stay where the straight arms put them at the
# top, and the arms are solved by IK as the shoulders drop. Elbows bend
# straight back (a close-grip push-up; the atlas has no anterior deltoid).
PUSHUP_TOP_SHOULDER = None  # set below from the arm length
PUSHUP_BOTTOM_SHOULDER = 0.20  # shoulder height at the bottom, metres: the chest a few centimetres off the floor


def pushup_sample(t):
    down = 0.5 - 0.5 * math.cos(2 * math.pi * t)  # 0 at the top, 1 at the bottom (t = 0.5)
    toe = rig["toe.r"]
    body_len = float(np.linalg.norm(rig["shoulder.r"] - rig["hip.r"]) + L_THIGH + L_SHIN)
    foot_angle = 88 * DEG
    ankle = toe - rot_x(foot_angle, FOOT)
    # Body line angle above the floor from the shoulder height wanted.
    h_top = L_UPPER + L_FORE
    h = h_top + (PUSHUP_BOTTOM_SHOULDER - h_top) * down
    beta = math.asin(max(-1.0, min(1.0, (h - ankle[1]) / body_len)))
    a = math.pi / 2 - beta  # rx angle of trunk, thighs and shins: the far end swings back
    body_dir = rot_x(a, np.array([0.0, -1.0, 0.0]))  # toward the feet
    knee = ankle - body_dir * L_SHIN
    hip = knee - body_dir * L_THIGH
    shoulder = hip - body_dir * float(np.linalg.norm(rig["shoulder.r"] - rig["hip.r"]))
    # Hands: on the floor under the top-of-rep shoulders (sagittal), fixed through the rep.
    if pushup_sample.hand is None:
        pushup_sample.hand = np.array([shoulder[0], 0.0, shoulder[2]])
    hand = pushup_sample.hand
    up_a, fore_a, _ = two_link(shoulder, hand, L_UPPER, L_FORE, bend_forward=False)
    trunk = a
    head = a - 25 * DEG  # lift the gaze a little off the floor
    palm_down = lambda r: qmul(r, PRONATE)
    q = {"pelvis": rx(trunk), "spine": rx(trunk), "neck": rx(head), "head": rx(head)}
    for S in ("L", "R"):
        q["thigh." + S], q["shin." + S], q["foot." + S] = rx(a), rx(a), rx(foot_angle)
        q["upper_arm." + S] = rx(up_a)
        q["forearm." + S] = palm_down(rx(fore_a))
        q["hand." + S] = palm_down(rx(-90 * DEG))  # flat on the floor, fingers forward
        q["fingers." + S] = palm_down(rx(-90 * DEG))
    root = hip - rig["hip.r"]
    return {"root": [round(float(v), 4) for v in root], "q": q}


pushup_sample.hand = None

# ---------- L-sit on parallel bars ----------
# Straight support (arms locked, body hanging vertical, feet off the floor)
# to an L-sit (legs horizontal, knees locked, toes pointed) and back. The
# hands hold the bars and stay put; as the legs come up in front the hips go
# back behind the hands and the trunk leans a little forward, so that the
# body's weight stays over them.
LSIT_BAR = 0.985  # src/lib/exercises/l-sit.ts
LSIT_UP = [(0, 0), (0.08, 0), (0.42, 1), (0.62, 1), (0.95, 0), (1, 0)]


def lsit_sample(t):
    f = keyed(LSIT_UP, t)
    lean, thigh = 2 + 8 * f, -92 * f
    ahead = 0.024 - 0.100 * f
    shoulders = np.array([0.0, LSIT_BAR + math.sqrt(0.609 ** 2 - ahead ** 2), ahead])  # as high as straight arms put them
    hips = shoulders - q_rot(rx(lean * DEG), np.array([0.0, L_TRUNK, 0.0]))
    arm = dict(point=(-0.27, LSIT_BAR, 0.0), axis=(0, 0, 1), elbow=(-0.45, 0.1, -1.0), grip="bar")
    return gym(tuple(hips), lean, {"R": dict(angles=(thigh, thigh, thigh + 10 + 30 * f))}, {"R": arm}, neck=lean * 0.4, head=0)


# ---------- planche and front lever ----------
def sequence(stages, t):
    """Blend through (t, sample) stages with a smoothstep between neighbours, held at the ends."""
    if t <= stages[0][0]:
        return stages[0][1]
    for (ta, a), (tb, b) in zip(stages, stages[1:]):
        if t <= tb:
            return blend_samples(a, b, smooth((t - ta) / (tb - ta)))
    return stages[-1][1]


def reach(shoulder, wrist, pole, S):
    """An arm from its shoulder to a wrist, the elbow toward `pole`: the upper arm's and the forearm's rotations
    (settle_arms.py turns them about their length)."""
    d = np.asarray(wrist, dtype=float) - shoulder
    dist = min(float(np.linalg.norm(d)), L_UPPER + L_FORE - 1e-4)
    u = d / float(np.linalg.norm(d))
    side = np.asarray(pole, dtype=float)
    side = side - np.dot(side, u) * u
    side = side / float(np.linalg.norm(side))
    c = (L_UPPER ** 2 + dist ** 2 - L_FORE ** 2) / (2 * L_UPPER * dist)
    elbow = shoulder + (u * c + side * math.sqrt(max(1 - c * c, 0.0))) * L_UPPER
    s = S.lower()
    return (qmul(aim(elbow - shoulder), rest_fix("shoulder." + s, "elbow." + s)),
            qmul(aim(shoulder + u * dist - elbow), rest_fix("elbow." + s, "wrist." + s)))


def flat_palm(yaw_deg):
    """A palm flat on the floor, the fingers ahead (+z) turned yaw_deg about the vertical, positive toward +x."""
    return qmul(q_axis([0, 1, 0], yaw_deg * DEG), qmul(rx(-90 * DEG), PRONATE))


PLANCHE_OUT = 120.0  # the fingers turned out and a little back: straight ahead, the lean bent the wrists back 120 degrees


PLANCHE_WIDE = 0.04  # the hands outside the shoulders, for the knees to come up between the arms


def planche_stage(shoulder_y, shoulder_z, trunk_deg, thigh_deg, shin_deg, spread_deg, gaze_deg, foot_deg=None):
    """Hands planted, the wrists at z = 0; the trunk hung from the shoulders, the legs by angle. The shoulders are over the
    hands, or ahead by `shoulder_z`, as high as locked arms put them: `shoulder_y` is None, or their height if lower."""
    q = all_ident()
    trunk = trunk_deg * DEG
    if shoulder_y is None:
        shoulder_y = PLANCHE_WRIST + math.sqrt(LOCKED_ARM ** 2 - PLANCHE_WIDE ** 2 - shoulder_z ** 2)
    shoulder_mid = np.array([0.0, shoulder_y, shoulder_z])
    hip_mid = shoulder_mid - np.array([0.0, math.cos(trunk), math.sin(trunk)]) * L_TRUNK
    root, pelvis_pos = root_for_hip(hip_mid, rx(trunk))
    q["pelvis"], q["spine"] = rx(trunk), rx(trunk)
    q["neck"], q["head"] = rx(trunk - gaze_deg * 0.5 * DEG), rx(trunk - gaze_deg * DEG)
    for S, sgn in (("L", 1), ("R", -1)):
        spread = q_axis([0, 0, 1], sgn * spread_deg * DEG)
        q["thigh." + S] = qmul(rx(thigh_deg * DEG), spread)
        q["shin." + S] = qmul(rx(shin_deg * DEG), spread)
        q["foot." + S] = qmul(rx((shin_deg + POINT if foot_deg is None else foot_deg) * DEG), spread)
    for S, side in (("L", "l"), ("R", "r")):
        shoulder = shoulder_from(pelvis_pos, rx(trunk), side)
        out = 1.0 if S == "L" else -1.0
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, [shoulder[0] + PLANCHE_WIDE * out, PLANCHE_WRIST, 0.0], [0.4 * out, 0.0, -1.0], S)
        q["hand." + S] = q["fingers." + S] = flat_palm(PLANCHE_OUT if S == "L" else -PLANCHE_OUT)
    return {"root": [round(float(v), 4) for v in root], "q": q}


PLANCHE_WRIST = 0.05
LOCKED_ARM = L_UPPER + L_FORE - 0.0008  # shoulder to wrist, the elbow all but straight


PLANCHE_LEAN = {"tuck": 0.23, "opening": 0.33, "full": 0.41}


def planche_sample(t):
    """A full planche: from a crouch with the hands planted, lean forward into a tuck planche (feet off the floor,
    knees to the chest), extend the legs to the full planche, hold, and back."""
    # the arms locked all through, and the shoulders as far ahead of the hands as the body's weight behind them asks
    crouch = planche_stage(None, 0.07, 67.5, -80, 72, 1, 45, foot_deg=40)
    tuck = planche_stage(None, PLANCHE_LEAN["tuck"], 80, -85, 72, 1, 60)
    opening = planche_stage(None, PLANCHE_LEAN["opening"], 100, 10, 115, 2, 70)  # hips high, for the legs to swing back clear of the floor
    full = planche_stage(None, PLANCHE_LEAN["full"], 90, 90, 90, 4, 60)
    return sequence([(0, crouch), (0.2, tuck), (0.32, opening), (0.45, full), (0.67, full), (0.78, opening), (0.88, tuck), (1, crouch)], t)


HANG_BAR = 2.3
WEIGHTS = {"head": 0.081, "trunk": 0.497, "upper": 0.056, "fore": 0.044, "thigh": 0.2, "shin": 0.093, "foot": 0.029}  # parts of the body's weight (Winter), a pair as one


def weight_at(s):
    """How far ahead (z) the body's weight is, of a pose the same on both sides."""
    q, at = s["q"], rig["pelvis"] + np.array(s["root"], float)
    link = lambda a, b, x: a + q_rot(q[x], rig[b[1]] - rig[b[0]])
    sh, hip = shoulder_from(at, q["spine"], "l"), at + q_rot(q["pelvis"], rig["hip.l"] - rig["pelvis"])
    elbow = link(sh, ("shoulder.l", "elbow.l"), "upper_arm.L")
    wrist = link(elbow, ("elbow.l", "wrist.l"), "forearm.L")
    knee = link(hip, ("hip.l", "knee.l"), "thigh.L")
    ankle = link(knee, ("knee.l", "ankle.l"), "shin.L")
    parts = {"head": sh + q_rot(q["neck"], np.array([0.0, 0.2, 0.0])), "trunk": 0.56 * sh + 0.44 * hip, "upper": (sh + elbow) / 2, "fore": (elbow + wrist) / 2,
             "thigh": 0.567 * hip + 0.433 * knee, "shin": 0.567 * knee + 0.433 * ankle, "foot": ankle}
    return sum(WEIGHTS[k] * v[2] for k, v in parts.items())


def hung(trunk, thigh, shin, foot, neck, head, elbow=None):
    """Hanging from the bar on locked arms, the body's parts at these angles, the shoulders where its weight hangs under the bar.
    `elbow`: which way the elbows are, by how far ahead of the bar the shoulders are."""
    def at(a):
        sh = np.array([0.0, HANG_BAR - HANG_ARM * math.cos(a), HANG_ARM * math.sin(a)])
        middle = (rig["shoulder.l"] + rig["shoulder.r"]) / 2 - (rig["hip.l"] + rig["hip.r"]) / 2
        hips = sh - q_rot(rx(trunk * DEG), middle)
        arm = dict(point=(-0.235, HANG_BAR, 0.0), axis=(1, 0, 0), elbow=elbow(a) if elbow else (-0.8, -0.3 + 0.3 * math.cos(a), 0.6 * math.cos(a) - 0.6 * math.sin(-a)), grip="bar")
        return gym(tuple(hips), trunk, {"R": dict(angles=(thigh, shin, foot))}, {"R": arm}, neck=neck, head=head)
    lo, hi = -1.4, 1.0
    for _ in range(18):
        a = (lo + hi) / 2
        lo, hi = (a, hi) if weight_at(at(a)) < 0 else (lo, a)
    return at((lo + hi) / 2)


HANG_ARM = 0.613  # the bar from the shoulders


def front_lever_sample(t):
    """A front lever: from a dead hang, the body pulled up into a tuck (face up, knees to the chest), the legs extended to the
    full lever, level, held, and back. The arms stay locked, slanting back over the hips to keep the weight under the bar."""
    k = lambda *v: sequence_of([(0, v[0]), (0.2, v[1]), (0.4, v[2]), (0.68, v[2]), (0.85, v[1]), (1, v[0])], t)
    return hung(k(2, -80, -90), k(-2, -165, -90), k(2, -70, -90), k(2, -70, -90) + POINT, k(2, -65, -75), k(2, -50, -60))


def sequence_of(stages, t):
    """Numbers blended as sequence() blends samples."""
    for (ta, a), (tb, b) in zip(stages, stages[1:]):
        if t <= tb:
            return a + (b - a) * smooth((t - ta) / (tb - ta))
    return stages[-1][1]


# ---------- foam rolling the glute ----------
# Sitting on a roller (axis along X at z = 0, radius ROLLER_R) with the right
# buttock on it: the trunk leant back on straight arms and tipped to the right,
# the right ankle crossed over the left knee so the right glute is on stretch
# under the roller, the left foot on the floor ahead. The body pushes itself
# back and forth over the roller; the roller stays, the left leg does the
# pushing. Scene.tsx draws the roller from these constants.
ROLLER_R = 0.075
ROLL_TRAVEL = 0.065
ROLL_LEAN = 46


def foam_roll_sample(t):
    q = all_ident()
    shift = ROLL_TRAVEL * math.sin(2 * math.pi * t)  # back and forth over the roller
    lean = rx(-ROLL_LEAN * DEG)  # leant back on the hands, no further than shoulders go
    tip = q_axis([0, 0, 1], 5 * DEG)  # tipped onto the right buttock
    trunk = qmul(tip, lean)
    hip_mid = np.array([0.0, 2 * ROLLER_R + 0.06, shift])
    root, pelvis_pos = root_for_hip(hip_mid, trunk)
    q["pelvis"], q["spine"] = trunk, trunk
    q["neck"], q["head"] = tip, tip  # looking ahead
    # Left leg: the foot flat on the floor and staying there, the knee bending and straightening with the roll.
    hip = pelvis_pos + q_rot(trunk, rig["hip.l"] - rig["pelvis"])
    ankle = np.array([0.10, 0.075, 0.50])
    way = np.array([0.1, 1.0, 0.0])
    knee = two_link_3d(hip, ankle, L_THIGH, L_SHIN, way)
    (q["thigh.L"], q["shin.L"]), q["foot.L"] = hinged(knee - hip, ankle - knee, way), IDENT
    # Right leg: the figure-4, the thigh turned out and the ankle resting on the left thigh, just short of the knee.
    hip_r = pelvis_pos + q_rot(trunk, rig["hip.r"] - rig["pelvis"])
    rest = hip + 0.78 * (knee - hip) + np.array([-0.02, 0.115, 0.0])
    out = np.array([-1.0, 0.25, 0.1])
    knee_r = two_link_3d(hip_r, rest, L_THIGH, L_SHIN, out)
    q["thigh.R"], q["shin.R"] = hinged(knee_r - hip_r, rest - knee_r, out)
    q["foot.R"] = q["shin.R"]
    for S, side in (("L", "l"), ("R", "r")):
        shoulder = shoulder_from(pelvis_pos, trunk, side)
        hand = np.array([shoulder[0] * 1.1, 0.055, shoulder[2] - shift + (0.03 if S == "L" else 0.10)])  # planted on the floor behind: the body rolls, they stay
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, hand, [0.8 if S == "L" else -0.8, 0.0, -0.6], S)
        q["hand." + S] = q["fingers." + S] = flat_palm(50 if S == "L" else -50)  # flat, the fingers ahead and out
    return {"root": [round(float(v), 4) for v in root], "q": q}


# ---------- standing leg raise (Utthita Hasta Padangusthasana without the toe hold) ----------
def leg_raise_stage(thigh_deg, knee_deg, arms_deg):
    """Standing on the left leg (the converter pins the left foot), the right leg by angle, arms out for balance."""
    q = all_ident()
    q["thigh.L"], q["shin.L"] = rx(3 * DEG), rx(3 * DEG)
    thigh = thigh_deg * DEG
    q["thigh.R"], q["shin.R"], q["foot.R"] = rx(thigh), rx(thigh + knee_deg * DEG), rx(thigh + knee_deg * DEG - 15 * DEG)  # the foot flexed
    for S, sgn in (("L", 1), ("R", -1)):
        for b in ("upper_arm", "forearm", "hand", "fingers"):
            q[b + "." + S] = q_axis([0, 0, 1], sgn * arms_deg * DEG)
    return {"root": [0, 0, 0], "q": q}


def leg_raise_sample(t):
    """From standing: the right knee lifts to the chest, the knee straightens to hold the leg out level, held,
    then the same way down. Arms out to the sides for balance, as in the hands-free variation."""
    stand = leg_raise_stage(0, 0, 0)
    knee_up = leg_raise_stage(-100, 100, 45)
    out = leg_raise_stage(-85, 0, 60)
    return sequence([(0, stand), (0.22, knee_up), (0.42, out), (0.68, out), (0.85, knee_up), (1, stand)], t)


# ---------- six more yoga holds ----------
def flat_foot_turned(deg):
    """A foot flat on the floor, its toes turned about the vertical by deg (positive toward +X, the left)."""
    return q_axis([0, 1, 0], deg * DEG)


STAND_HIP = float(rig["hip.l"][1])  # the hips over a straight standing leg; tipped, their middle is higher than that leg's own


BLOCK_H = 0.15  # yoga blocks on edge under the hands: on this figure the arms are no longer than the trunk, so
# with the hands on the floor the hips cannot rise at all (probed 2026-09-20); blocks are the usual answer
BLOCK_X, BLOCK_Z = 0.30, -0.075  # beside the hips and just behind the crossed thighs, which they stood in until 2026-12-24
SCALE_WRIST = np.array([BLOCK_X - 0.065, BLOCK_H + 0.085, BLOCK_Z])  # FLOOR_HAND over the block, the palm in its middle,
# the fingers out along it: pointing ahead, the wrists bent back 105 degrees under shoulders in front of them


def scale_stage(hip_y, trunk_deg):
    """Sitting cross-legged with the hands on blocks beside the hips; lifted when hip_y is above the floor.
    The hands stay where they are planted, so sitting with the trunk leant forward bends the elbows and the lift
    straightens them (owner, 2026-09-13)."""
    q = all_ident()
    trunk = rx(trunk_deg * DEG)
    root, pelvis_pos = root_for_hip(np.array([0.0, hip_y, 0.0]), trunk)
    q["pelvis"], q["spine"] = trunk, trunk
    for S, sgn in (("L", 1), ("R", -1)):
        q["thigh." + S] = qmul(rx(-100 * DEG), q_axis([0, 0, 1], sgn * 50 * DEG))  # knees out and forward
        q["shin." + S] = q["foot." + S] = qmul(rx(-30 * DEG), q_axis([0, 0, 1], -sgn * 75 * DEG))  # shins crossing in front
    for S, side, sgn in (("L", "l", 1), ("R", "r", -1)):
        shoulder = shoulder_from(pelvis_pos, trunk, side)
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, SCALE_WRIST * [sgn, 1, 1], [sgn * 0.35, 0.1, -1.0], S)
        q["hand." + S] = q["fingers." + S] = flat_palm(sgn * 80)
    return {"root": [round(float(v), 4) for v in root], "q": q}


def scale_lift_hip_y(trunk_deg):
    """The hip height at which straight arms from the shoulders reach the planted hands: the lift is only as
    high as that (owner, 2026-09-20: the body floated with the hands off the floor)."""
    trunk = rx(trunk_deg * DEG)
    _, pelvis_pos = root_for_hip(np.array([0.0, 0.0, 0.0]), trunk)
    d = SCALE_WRIST - shoulder_from(pelvis_pos, trunk, "l")  # at hip_y = 0: its y is the shoulder's offset above the hips
    return d[1] + math.sqrt(max((L_UPPER + L_FORE - 0.005) ** 2 - d[0] ** 2 - d[2] ** 2, 0.0))


def scale_sample(t):
    """Tolasana: sitting cross-legged with the elbows bent, press through the hands until the arms are straight
    and the whole body is off the floor, hold, and lower."""
    return entered(scale_stage(0.08, 25), scale_stage(scale_lift_hip_y(3), 3), t)


def headstand_stage(trunk_deg, thigh_deg, knee_deg, point):
    """Supported headstand: the crown on the floor, the forearms down in a triangle with the hands clasped behind
    the head (headstand_arms); the body placed from the shoulders, which stay put."""
    q = all_ident()
    trunk = trunk_deg * DEG
    shoulder_mid = np.array([0.0, 0.33, 0.0])
    hip_mid = shoulder_mid - np.array([0.0, math.cos(trunk), math.sin(trunk)]) * L_TRUNK
    root, _ = root_for_hip(hip_mid, rx(trunk))
    q["pelvis"], q["spine"] = rx(trunk), rx(trunk)
    q["neck"], q["head"] = rx(180 * DEG), rx(180 * DEG)  # crown down on the floor
    thigh = thigh_deg * DEG
    for S in ("L", "R"):
        q["thigh." + S], q["shin." + S] = rx(thigh), rx(thigh + knee_deg * DEG)
        q["foot." + S] = rx(thigh + knee_deg * DEG + (POINT * DEG if point else 0.0))
    return {"root": [round(float(v), 4) for v in root], "q": q}


def headstand_arms(out):
    """The forearms on the floor from the elbows under the shoulders to the hands, clasped behind the head: on the side
    away from the knees, the little fingers down and the thumbs up. They stay there while the body goes up over them."""
    q = out["q"]
    for S, sgn in (("L", 1.0), ("R", -1.0)):
        shoulder = shoulder_from(rig["pelvis"] + np.array(out["root"]), q["spine"], S.lower())
        elbow = np.array([sgn * HEADSTAND_ELBOW[0], *HEADSTAND_ELBOW[1:]])
        wrist = np.array([sgn * HEADSTAND_WRIST[0], *HEADSTAND_WRIST[1:]])
        wrist = elbow + (wrist - elbow) / np.linalg.norm(wrist - elbow) * L_FORE
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, wrist, elbow - shoulder, S)
        yaw = -sgn * HEADSTAND_CLASP * DEG
        q["hand." + S] = q["fingers." + S] = qmul(q_axis([math.sin(yaw), 0, math.cos(yaw)], -sgn * 90 * DEG), flat_palm(yaw / DEG))
    return out


HEADSTAND_ELBOW, HEADSTAND_WRIST, HEADSTAND_CLASP = (0.213, 0.06, -0.065), (0.06, 0.055, 0.13), 50  # the left arm's; the hand turned in
HEADSTAND_TOES = (-1.10, -0.70)  # the balls of the feet, kneeling and walked in


def headstand_feet(out, at):
    """The legs on their toes while the feet walk in, `at` 0 kneeling to 1 walked in: the left foot first."""
    q = out["q"]
    hip = rig["hip.l"] * [0, 1, 1] + out["root"] + (q_rot(q["pelvis"], (rig["hip.l"] - rig["pelvis"]) * [0, 1, 1]) - (rig["hip.l"] - rig["pelvis"]) * [0, 1, 1])
    for S, a, b in (("L", 0.08, 0.38), ("R", 0.38, 0.68)):
        u = min(max((at - a) / (b - a), 0.0), 1.0)
        pitch = (90 - 45 * smooth(u)) * DEG
        ball = np.array([0.0, rig["toe.l"][1] + 0.07 * math.sin(math.pi * u), HEADSTAND_TOES[0] + (HEADSTAND_TOES[1] - HEADSTAND_TOES[0]) * smooth(u)])
        thigh, shin, _ = two_link(hip, ball - rot_x(pitch, FOOT), L_THIGH, L_SHIN, bend_forward=True)
        q["thigh." + S], q["shin." + S], q["foot." + S] = rx(thigh), rx(shin), rx(pitch)
    return out


def headstand_sample(t):
    kneel = headstand_stage(106, 24, 66, False)  # kneeling, head down, shins along the floor
    low = headstand_stage(119, 25, 50, False)  # the hips no higher than the legs reach until both feet are in
    pike = headstand_feet(headstand_stage(142, 25, 20, False), 1.0)  # hips up over the shoulders, on the toes
    tuck = headstand_stage(172, 45, 125, True)  # knees drawn in, the hips bent 127 degrees (215 until 2026-12-24)
    full = headstand_stage(180, 180, 0, True)
    out = sequence([(0, kneel), (0.01, kneel), (0.10, low), (0.16, pike), (0.17, pike), (0.28, tuck), (0.41, full), (0.69, full), (0.80, tuck), (0.875, pike), (0.885, pike), (0.925, low), (0.99, kneel), (1, kneel)], t)
    # The feet walk in, one after the other, while the hips come up over the shoulders; and walk out again.
    at = t / 0.16 if t < 0.5 else (1 - t) / 0.115
    if at < 1:
        headstand_feet(out, at)
    return headstand_arms(out)


def two_link_3d(root, target, l1, l2, bend):
    """The middle joint of a two-link chain from root to target, bent toward the direction `bend` (its part
    perpendicular to the root-target line), in any plane."""
    d = target - root
    dist = min(float(np.linalg.norm(d)), l1 + l2 - 1e-4)
    u = d / max(float(np.linalg.norm(d)), 1e-9)
    a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(l1 * l1 - a * a, 0.0))
    b = np.asarray(bend, dtype=float)
    perp = b - np.dot(b, u) * u
    perp = perp / max(float(np.linalg.norm(perp)), 1e-9)
    return root + u * a + perp * h


# The pigeon's stages (owner, 2026-12-23: "is the movement order correct too? it looks off"; everything had moved
# at once). In: from all fours the left knee comes forward and lands behind the left wrist with the shin across;
# the right knee slides back and the hips sink with it; the hands come in one after the other onto their fingertips
# as the chest lifts. Out is the same the other way round. hz is the hips' z and rk the right knee's, on the floor:
# between them they give the hips' height. A hand is its wrist's height and z, and how far its heel is off the floor.
FLAT, TIPS_L, TIPS_R = (0.085, 0.42, 0.0), (0.185, 0.30, 48.0), (0.185, 0.28, 48.0)
KNEELING = 0.055  # the middle of a knee resting on the floor on its front


def pigeon_hip_y(hz, rk):
    return KNEELING + math.sqrt(max(L_THIGH ** 2 - (hz - rk) ** 2, 0.0))


def shin_across(hz, rk):
    """The left shin laid across, its ankle in front of the right hip: the way the knee bends so that it rests on the
    floor on its outer side, wherever the hips are."""
    hip = np.array([rig["hip.l"][0], pigeon_hip_y(hz, rk), hz])
    ankle = np.array([-0.09, 0.075, 0.13])
    ways = [np.array([math.sin(a), math.sin(b), math.cos(a)]) for a in np.radians(range(0, 90, 3)) for b in np.radians(range(-89, 90, 2))]
    off = lambda w: abs(two_link_3d(hip, ankle, L_THIGH, L_SHIN, w)[1] - 0.08) - 0.05 * two_link_3d(hip, ankle, L_THIGH, L_SHIN, w)[2]
    knee = two_link_3d(hip, ankle, L_THIGH, L_SHIN, min(ways, key=off))
    u = (ankle - hip) / float(np.linalg.norm(ankle - hip))
    way = (knee - hip) - np.dot(knee - hip, u) * u
    return dict(hz=hz, rk=rk, ankle=tuple(ankle), toward=tuple(way / float(np.linalg.norm(way))), point=55.0)


P_TABLE = dict(hz=-0.09, rk=-0.09, pelvis=78.0, trunk=78.0, neck=45.0, head=30.0,
               ankle=(0.09, 0.06, -0.467), toward=(0.0, -0.7, 0.7), point=50.0, lh=FLAT, rh=FLAT)
P_LIFT = dict(P_TABLE, hz=-0.04, rk=-0.12, pelvis=75.0, trunk=76.0, ankle=(0.115, 0.14, -0.17), toward=(0.2, -0.3, 0.93))
P_KNEE = dict(P_TABLE, pelvis=68.0, trunk=70.0, neck=40.0, head=26.0)
P_KNEE.update(shin_across(0.03, -0.245))
P_SLID = dict(P_KNEE, pelvis=54.0, trunk=52.0, neck=26.0, head=16.0)
P_SLID.update(shin_across(-0.08, -0.448))
P_LEFT = dict(P_SLID, pelvis=46.0, trunk=42.0, neck=18.0, head=10.0, lh=TIPS_L)
P_LEFT.update(shin_across(-0.13, -0.533))
P_HOLD = dict(P_LEFT, pelvis=42.0, trunk=20.0, neck=5.0, head=0.0, rh=TIPS_R)
PIGEON = [(0.0, P_TABLE), (0.07, P_LIFT), (0.15, P_KNEE), (0.27, P_SLID), (0.34, P_LEFT), (0.41, P_HOLD), (0.74, P_HOLD),
          (0.80, P_LEFT), (0.86, P_SLID), (0.93, P_KNEE), (0.965, P_LIFT), (1.0, P_TABLE)]


def pigeon_sample(t):
    """Eka Pada Rajakapotasana, the upright preparation, from all fours and back."""
    k = _cable_params(PIGEON, t)
    q = all_ident()
    pelvis, trunk = rx(k["pelvis"] * DEG), rx(k["trunk"] * DEG)
    root, pelvis_pos = root_for_hip(np.array([0.0, pigeon_hip_y(k["hz"], k["rk"]), k["hz"]]), pelvis)
    q["pelvis"], q["spine"], q["neck"], q["head"] = pelvis, trunk, rx(k["neck"] * DEG), rx(k["head"] * DEG)
    hip = {S: pelvis_pos + q_rot(pelvis, rig["hip." + S.lower()] - rig["pelvis"]) for S in "LR"}
    # Right: the knee on the floor, the shin along it behind, the top of the foot down.
    knee = np.array([hip["R"][0], KNEELING, k["rk"]])
    q["thigh.R"], q["shin.R"] = aim(knee - hip["R"], (0.0, -1.0, 1.0)), aim((0.0, 0.005, -1.0), (0.0, -1.0, 0.0))
    q["foot.R"] = qmul(q["shin.R"], rx(50 * DEG))
    # Left: from the hip to the ankle, each bone's front in the plane the knee bends in.
    ankle = np.array(k["ankle"])
    knee = two_link_3d(hip["L"], ankle, L_THIGH, L_SHIN, np.array(k["toward"]))
    q["thigh.L"], q["shin.L"] = aim(knee - hip["L"], knee - ankle), aim(ankle - knee, knee - hip["L"])
    q["foot.L"] = qmul(q["shin.L"], rx(k["point"] * DEG))
    for S, side, sgn in (("L", "l", 1.0), ("R", "r", -1.0)):
        y, z, heel = k[side + "h"]
        shoulder = shoulder_from(pelvis_pos, trunk, side)
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, np.array([sgn * 0.22, y, z]), [sgn * 0.4, 0.0, -1.0], S)
        q["hand." + S] = q["fingers." + S] = qmul(q_axis([0, 1, 0], sgn * 10 * DEG), qmul(rx((heel - 90) * DEG), PRONATE))
    return {"root": [round(float(v), 4) for v in root], "q": q}


# ---------- downward dog, cobra, child's pose ----------
# ---------- stretches ----------
def quad_stretch_sample(t):
    """Standing quad stretch on the left leg: the right heel drawn up to the buttock and held by the right hand,
    the left arm out for balance."""
    def stage(shin_deg, reach, balance_deg):
        q = all_ident()
        q["thigh.R"], q["shin.R"], q["foot.R"] = rx(10 * DEG), rx(shin_deg * DEG), rx((shin_deg + 25) * DEG)
        for b in ("upper_arm", "forearm", "hand", "fingers"):
            q[b + ".L"] = q_axis([0, 0, 1], balance_deg * DEG)
        # The right hand reaches down and back to where the foot is; the shoulder is the standing figure's.
        shoulder = rig["shoulder.r"]
        foot = np.array([float(shoulder[0]), 0.88, -0.21])
        hanging = shoulder + np.array([0.0, -(L_UPPER + L_FORE), 0.0])
        target = hanging + (foot - hanging) * reach  # from hanging at the side to the foot
        up_a, fo_a, _ = two_link(shoulder, target, L_UPPER, L_FORE, bend_forward=False)
        q["upper_arm.R"], q["forearm.R"] = rx(up_a), rx(fo_a)
        q["hand.R"] = q["fingers.R"] = rx(fo_a + 40 * DEG * reach)  # the hand curls round the foot
        return {"root": [0, 0, 0], "q": q}
    return entered(stage(10, 0.0, 0), stage(160, 1.0, 55), t)


CALF_WALL = 0.70


def hamstring_fold_sample(t):
    """Seated hamstring stretch: sitting with the legs straight out and the feet flexed, folding the trunk forward
    over the legs with the arms reaching for the feet."""
    def stage(trunk_deg, arm_deg):
        q = all_ident()
        trunk = rx(trunk_deg * DEG)
        root, _ = root_for_hip(np.array([0.0, 0.10, 0.0]), trunk)
        q["pelvis"], q["spine"] = trunk, trunk
        q["neck"], q["head"] = rx((trunk_deg - 10) * DEG), rx((trunk_deg - 20) * DEG)
        for S in ("L", "R"):
            q["thigh." + S], q["shin." + S], q["foot." + S] = rx(-86 * DEG), rx(-86 * DEG), rx(-116 * DEG)  # legs out, feet flexed
        set_arms(q, arm_deg * DEG, arm_deg * DEG)
        return {"root": [round(float(v), 4) for v in root], "q": q}
    return entered(stage(2, -30), stage(62, -72), t)


# ---------- standing chain from the feet ----------
def hip_from_feet(thigh_deg, shin_deg, ankle=(0.06, 0.0)):
    """The hip joints' midpoint when the ankles sit at (y, z) = ankle and the legs take these angles (rx
    convention, both legs alike): the hips move back as the knees come forward."""
    thigh, shin = thigh_deg * DEG, shin_deg * DEG
    knee = np.array([0.0, ankle[0] + L_SHIN * math.cos(shin), ankle[1] + L_SHIN * math.sin(shin)])
    hip = knee + np.array([0.0, L_THIGH * math.cos(thigh), L_THIGH * math.sin(thigh)])
    return hip


def barbell_standing(thigh_deg, shin_deg, trunk_deg, head_deg, arms=None):
    """A standing lift: legs and trunk by angle from planted feet, arms hanging straight down unless given as
    (upper_deg, fore_deg), the hands gripping."""
    q = all_ident()
    hip = hip_from_feet(thigh_deg, shin_deg)
    trunk = rx(trunk_deg * DEG)
    root, _ = root_for_hip(hip, trunk)
    q["pelvis"], q["spine"] = trunk, trunk
    q["neck"], q["head"] = rx(head_deg * 0.6 * DEG), rx(head_deg * DEG)
    set_legs(q, thigh_deg * DEG, shin_deg * DEG, 0.0)
    if arms is not None:
        up, fo = arms
        for S in ("L", "R"):
            q["upper_arm." + S], q["forearm." + S] = rx(up * DEG), qmul(rx(fo * DEG), PRONATE)
            q["hand." + S] = q["fingers." + S] = qmul(rx(fo * DEG), PRONATE)
    return {"root": [round(float(v), 4) for v in root], "q": q}


# ---------- the barbell lifts ----------
# A bar on the floor or in hanging hands travels straight up and down over the middle of the foot; anything ahead of
# that would tip the lifter over. Until 2026-12-23 the arms hung from wherever the trunk put the shoulders, and the
# bar swung 25 cm (deadlift) and 50 cm (Romanian) forward on the way down.
BAR_LINE = 0.138  # the wrists' z with the ankles at 0: the bar just clear of the shins and thighs, over mid-foot
LIFT_GRIP = 0.27  # each wrist from the midline, outside the knees


def bar_lift(thigh_deg, shin_deg, trunk_deg, head_deg):
    """A standing lift with straight arms, angled back or forward so the bar keeps to its line."""
    s = barbell_standing(thigh_deg, shin_deg, trunk_deg, head_deg)
    q, pelvis_pos = s["q"], rig["pelvis"] + np.array(s["root"])
    for S, side, sgn in (("L", "l", 1), ("R", "r", -1)):
        shoulder = shoulder_from(pelvis_pos, q["spine"], side)
        dx, dz = sgn * LIFT_GRIP - shoulder[0], BAR_LINE - shoulder[2]
        drop = math.sqrt((L_UPPER + L_FORE - 0.004) ** 2 - dx * dx - dz * dz)
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, shoulder + np.array([dx, -drop, dz]), [sgn * 0.3, 0.0, -1.0], S)
        q["hand." + S] = q["fingers." + S] = qmul(rx(math.atan2(-dz, drop)), PRONATE)
    return s


# The hips go back first; the knees bend once the bar is past them, and straighten before it comes back up to them.
DEADLIFT = {
    "thigh": [(0, 0), (0.05, 0), (0.30, -36), (0.5, -66), (0.70, -36), (0.95, 0), (1, 0)],
    "shin": [(0, 0), (0.05, 0), (0.30, 2), (0.5, 9), (0.70, 2), (0.95, 0), (1, 0)],
    "trunk": [(0, 0), (0.05, 0), (0.30, 52), (0.5, 62), (0.70, 52), (0.95, 0), (1, 0)],
}


def deadlift_sample(t):
    """A conventional deadlift as a rep from the top: hinge, then bend down to the bar on the floor, and stand up."""
    k = lambda n: splined(DEADLIFT[n], t)
    return bar_lift(k("thigh"), k("shin"), k("trunk"), k("trunk") * 0.6)


def rdl_sample(t):
    """A Romanian deadlift: the knees soft and nearly still, the hips pushed back until the trunk nears level, the bar
    sliding down the thighs to the upper shins, then stand."""
    f = 0.5 - 0.5 * math.cos(2 * math.pi * t)
    return bar_lift(-6 - 32 * f, 4 - 3 * f, 1 + 69 * f, 32 * f)


PRESS_LINE = [(0, 0.155), (0.20, 0.165), (0.38, 0.06), (0.5, 0.02), (0.62, 0.06), (0.80, 0.165), (1, 0.155)]  # the wrists' z


def overhead_press_sample(t):
    """A strict overhead press: from the front of the shoulders the bar goes straight up, close past the face with the
    chin drawn back, then in over the shoulders to straight arms, and back the same way (until 2026-12-23 it swung out
    in an arc 25 cm ahead of the face)."""
    f = 0.5 - 0.5 * math.cos(2 * math.pi * t)
    q = all_ident()
    lean = splined([(0, -7), (0.2, -8), (0.5, 0), (0.8, -8), (1, -7)], t)
    root, pelvis_pos = root_for_hip(np.array([0.0, float(rig["hip.l"][1]), 0.0]), rx(lean * 0.4 * DEG))
    q["pelvis"], q["spine"] = rx(lean * 0.4 * DEG), rx(lean * DEG)
    q["neck"], q["head"] = rx(lean * 1.2 * DEG), rx(lean * 0.5 * DEG)
    for S, side, sgn in (("L", "l", 1), ("R", "r", -1)):
        shoulder = shoulder_from(pelvis_pos, q["spine"], side)
        x, z = sgn * 0.255, splined(PRESS_LINE, t)
        top = shoulder[1] + math.sqrt((L_UPPER + L_FORE - 0.006) ** 2 - (x - shoulder[0]) ** 2 - (z - shoulder[2]) ** 2)
        wrist = np.array([x, shoulder[1] + 0.05 + (top - shoulder[1] - 0.05) * f, z])
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, wrist, [sgn * 0.55, -1.0, 0.45], S)
        q["hand." + S] = q["fingers." + S] = qmul(rx(180 * DEG), PRONATE)  # stacked over the forearm
    return {"root": [round(float(v), 4) for v in root], "q": q}


def barbell_row_sample(t):
    """A bent-over barbell row: hinged to 66 degrees with the hips back, so lifter and bar balance over the feet; the
    bar pulled from hanging arms to the lower ribs with the elbows driven back, and lowered."""
    s = barbell_standing(-38, 4, 66, 40)
    q, pelvis_pos = s["q"], rig["pelvis"] + np.array(s["root"])
    f = 0.5 - 0.5 * math.cos(2 * math.pi * t)
    for S, side, sgn in (("L", "l", 1), ("R", "r", -1)):
        shoulder = shoulder_from(pelvis_pos, q["spine"], side)
        low = np.array([sgn * LIFT_GRIP, shoulder[1] - 0.51, 0.16])
        high = np.array([sgn * LIFT_GRIP, shoulder[1] - 0.195, 0.09])
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, low + (high - low) * f, [sgn * 0.45, 0.4, -1.0], S)
        q["hand." + S] = q["fingers." + S] = PRONATE
    return s


BENCH_TOP = 0.45  # the pages draw the pad at 0.405, where the back's own skin comes to
BENCH_GRIP = 0.40  # each hand this far from the midline on the bar


def aim(v, front=(0.0, 0.0, 1.0)):
    """The quaternion that points a bone (rest direction: down) along v with its front (rest: +z) kept toward
    `front`, so a chain built from these only hinges and never twists as the direction changes (owner,
    2026-09-20: the bench press arms were rotating, not just bending)."""
    v = np.asarray(v, dtype=float)
    y = -v / max(float(np.linalg.norm(v)), 1e-9)  # where the rest +y (up the bone) goes
    f = np.asarray(front, dtype=float)
    z = f - np.dot(f, y) * y
    if float(np.linalg.norm(z)) < 1e-6:
        z = np.array([0.0, 1.0, 0.0]) - y[1] * y
    z = z / max(float(np.linalg.norm(z)), 1e-9)
    x = np.cross(y, z)
    return q_from_matrix(np.column_stack([x, y, z]))


def hinged(thigh, shin, way):
    """The thigh's and the shin's rotations for a knee pointing `way`: both turned about the knee's own hinge, so the
    shin never spins on itself however far the knee folds. (Each kept to a fixed `front` instead, a shin went round by
    180 degrees as it passed that direction; found on four clips, 2026-12-24.)"""
    x = np.cross(np.asarray(way, dtype=float), np.asarray(thigh) + np.asarray(shin))
    return aim(thigh, np.cross(x, -np.asarray(thigh))), aim(shin, np.cross(x, -np.asarray(shin)))


def q_from_matrix(R):
    """Unit quaternion [x, y, z, w] of a rotation matrix (columns: where the rest x, y, z axes go)."""
    tr = R[0, 0] + R[1, 1] + R[2, 2]
    if tr > 0:
        S = math.sqrt(tr + 1.0) * 2
        return [float((R[2, 1] - R[1, 2]) / S), float((R[0, 2] - R[2, 0]) / S), float((R[1, 0] - R[0, 1]) / S), 0.25 * S]
    if R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        S = math.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2
        return [0.25 * S, float((R[0, 1] + R[1, 0]) / S), float((R[0, 2] + R[2, 0]) / S), float((R[2, 1] - R[1, 2]) / S)]
    if R[1, 1] > R[2, 2]:
        S = math.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2
        return [float((R[0, 1] + R[1, 0]) / S), 0.25 * S, float((R[1, 2] + R[2, 1]) / S), float((R[0, 2] - R[2, 0]) / S)]
    S = math.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2
    return [float((R[0, 2] + R[2, 0]) / S), float((R[1, 2] + R[2, 1]) / S), 0.25 * S, float((R[1, 0] - R[0, 1]) / S)]


def bench_press_sample(t):
    """A bench press: lying on the bench (top at BENCH_TOP), feet on the floor, the bar lowered to the chest with
    the elbows out and down, pressed to straight arms."""
    q = all_ident()
    trunk = rx(-90 * DEG)
    root, _ = root_for_hip(np.array([0.0, BENCH_TOP + 0.07, 0.15]), trunk)
    q["pelvis"], q["spine"], q["neck"], q["head"] = trunk, trunk, trunk, trunk
    hip_l = np.array([0.0, BENCH_TOP + 0.07, 0.15])
    thigh_a, shin_a, _ = two_link(hip_l, np.array([0.0, 0.06, 0.55]), L_THIGH, L_SHIN, bend_forward=True)  # the knee up
    set_legs(q, thigh_a, shin_a, 0.0)  # thighs out to the knees, shins down to the planted feet
    # The hands hold one spot on the bar (owner, 2026-09-20): a fixed grip width, the bar touching the lower chest
    # and pressed up and a little back to straight arms over the shoulders; the elbows bend out and down in the frontal plane.
    f = 0.5 - 0.5 * math.cos(2 * math.pi * t)
    _, pelvis_pos = root_for_hip(hip_l, trunk)
    for S, side, sgn in (("L", "l", 1), ("R", "r", -1)):
        shoulder = shoulder_from(pelvis_pos, trunk, side)
        grip = np.array([sgn * BENCH_GRIP, 0.0, shoulder[2] + 0.13 - 0.10 * f])  # from the lower chest up to over the shoulders
        reach = L_UPPER + L_FORE - 0.01
        dx, dz = grip[0] - shoulder[0], grip[2] - shoulder[2]
        top = shoulder[1] + math.sqrt(max(reach * reach - dx * dx - dz * dz, 0.0))
        hand = np.array([grip[0], shoulder[1] + 0.13 + (top - shoulder[1] - 0.13) * f, grip[2]])
        elbow = two_link_3d(shoulder, hand, L_UPPER, L_FORE, np.array([sgn * 1.0, -0.4, 0.0]))
        q["upper_arm." + S] = aim(elbow - shoulder)
        q["forearm." + S] = q["hand." + S] = q["fingers." + S] = aim(hand - elbow)
    return {"root": [round(float(v), 4) for v in root], "q": q}


# ---------- bridges ----------
def bridge_geometry(f, shoulders, feet_z, trunk_lo, trunk_hi, arms):
    """Supine with the shoulders fixed, the hips lifted by f in 0..1: the trunk pivots about the shoulders, the
    feet stay planted and the knees follow."""
    q = all_ident()
    a = (trunk_lo + (trunk_hi - trunk_lo) * f) * DEG
    hip = shoulders - np.array([0.0, math.cos(a), math.sin(a)]) * L_TRUNK
    root, pelvis_pos = root_for_hip(hip, rx(a))
    q["pelvis"], q["spine"] = rx(a), rx(a)
    q["neck"], q["head"] = rx(-90 * DEG), rx(-90 * DEG)  # the head stays down
    thigh, shin, _ = two_link(hip, np.array([0.0, 0.06, feet_z]), L_THIGH, L_SHIN, bend_forward=True)  # the knee up (probed: False put it under the floor)
    for S in ("L", "R"):
        q["thigh." + S], q["shin." + S], q["foot." + S] = rx(thigh), rx(shin), IDENT
    arms(q, pelvis_pos, rx(a), hip)
    return {"root": [round(float(v), 4) for v in root], "q": q}


def arms_on_floor(q, pelvis_pos, trunk_q, hip):
    set_arms(q, -90 * DEG, -90 * DEG, palm_down=True)  # along the floor toward the feet, palms down


def glute_bridge_sample(t):
    """A glute bridge rep: lying with the knees bent and feet flat, the hips lift to a line from the knees to the
    shoulders (t 0.5), then lower."""
    f = 0.5 - 0.5 * math.cos(2 * math.pi * t)
    return bridge_geometry(f, np.array([0.0, 0.12, -0.45]), 0.40, -90, -121, arms_on_floor)


def arms_clasped_under(q, pelvis_pos, trunk_q, hip):
    """The arms straight along the floor under the back, drawn in to the midline so the hands clasp under the
    pelvis, the shoulders rolled under."""
    for S, sgn in (("L", 1), ("R", -1)):
        arm = qmul(q_axis([0, 0, 1], -sgn * 16 * DEG), rx(-90 * DEG))
        q["upper_arm." + S] = q["forearm." + S] = q["hand." + S] = q["fingers." + S] = arm


def bridge_pose_sample(t):
    """Setu Bandha Sarvangasana, which is not the glute bridge (owner asked the difference, 2026-09-20): the
    feet closer to the hips, the hips lifted higher into an arch with the chest toward the chin, the hands
    clasped under the back; entered from lying flat, held and released."""
    return bridge_geometry(envelope(t), np.array([0.0, 0.12, -0.45]), 0.32, -90, -132, arms_clasped_under)


def hip_thrust_sample(t):
    """A hip thrust rep: the upper back on a bench (BENCH_TOP), the bar held across the hips, the hips driven up
    to level with the knees over the feet, then lowered."""
    f = 0.5 - 0.5 * math.cos(2 * math.pi * t)

    def arms(q, pelvis_pos, trunk_q, hip):
        for S, side in (("L", "l"), ("R", "r")):
            shoulder = shoulder_from(pelvis_pos, trunk_q, side)
            hand = np.array([shoulder[0], hip[1] + 0.27 - 0.09 * f, hip[2]])  # holding the bar on the hips, not in them
            _, fo_a, _ = two_link(shoulder, hand, L_UPPER, L_FORE, bend_forward=False)
            q["upper_arm." + S], q["forearm." + S] = reach(shoulder, hand, [0.8 if S == "L" else -0.8, 0.0, -0.6], S)
            q["hand." + S] = q["fingers." + S] = qmul(rx(fo_a), PRONATE)
    # the back turns over the bench's edge (z -0.23), under the shoulder blades
    return bridge_geometry(f, np.array([0.0, BENCH_TOP + 0.15 - 0.075 * f, -0.35]), 0.45, -55, -90, arms)


# ---------- hanging leg raise and hollow hold ----------
def hanging_leg_raise_sample(t):
    """From a dead hang, the straight legs rise to level (t 0.45), pause, and lower; the pelvis tilts back at the
    top, the body going back a little under the bar as the legs go forward."""
    leg = splined([(0, -2), (0.45, -90), (0.6, -90), (1, -2)], t)
    trunk = splined([(0, 2), (0.45, -15), (0.6, -15), (1, 2)], t)
    return hung(trunk, leg, leg, leg + POINT, 0, 0)


def hollow_hold_sample(t):
    """From lying flat with the arms overhead along the floor: the shoulders and the straight legs lift a little
    off the floor with the lower back pressed down, held, and lowered."""
    def stage(trunk_deg, leg_deg, arm_deg):
        q = all_ident()
        trunk = rx(trunk_deg * DEG)
        root, _ = root_for_hip(np.array([0.0, 0.12, 0.0]), trunk)
        q["pelvis"], q["spine"] = trunk, trunk
        q["neck"], q["head"] = rx((trunk_deg + 10) * DEG), rx((trunk_deg + 20) * DEG)  # chin toward the chest
        set_legs(q, leg_deg * DEG, leg_deg * DEG, (leg_deg + 20) * DEG)
        set_arms(q, arm_deg * DEG, arm_deg * DEG)
        return {"root": [round(float(v), 4) for v in root], "q": q}
    return entered(stage(-90, -90, 90), stage(-70, -110, 101), t)


# ---------- sun salutation ----------
# ---------- tree, chair, triangle, seated twist ----------
def tree_stage(ankle, way, foot_q, wrist, palms):
    """Standing on the left leg: the right ankle there, its knee toward `way`; the right wrist there (the left
    mirrored), the palms from hanging (0) to pressed together with the fingers up (1)."""
    q = all_ident()
    hip, ankle = rig["hip.r"], np.asarray(ankle, dtype=float)
    knee = two_link_3d(hip, ankle, L_THIGH, L_SHIN, np.asarray(way, dtype=float))
    up, lo = hinged(knee - hip, ankle - knee, way)
    q["thigh.R"], q["shin.R"] = qmul(up, rest_fix("hip.r", "knee.r")), qmul(lo, rest_fix("knee.r", "ankle.r"))
    q["foot.R"] = foot_q
    for S, sgn in (("L", -1.0), ("R", 1.0)):
        sh, at = rig["shoulder." + S.lower()], np.array([-sgn * wrist[0], wrist[1], wrist[2]])
        q["upper_arm." + S], q["forearm." + S] = reach(sh, at, [-sgn * 1.0, 0.0, -0.3 * (1 - palms)], S)
        pressed = q_from_matrix(np.column_stack([[0.0, 0.0, sgn], [0.0, -1.0, 0.0], [sgn, 0.0, 0.0]]))
        q["hand." + S] = q["fingers." + S] = q_slerp(q["forearm." + S], pressed, palms)
    return {"root": [0, 0, 0], "q": q}


TREE_ANKLE = (-0.045, 0.635, 0.005)  # the sole flat on the inner left thigh, the toes above the knee's inside


def tree_sample(t):
    """Vrksasana: standing on the left leg, the sole of the right foot pressed to the inner left thigh with the toes
    down and the knee out to the side, the palms together overhead. The knee lifts, opens out, the foot is set, and
    then the arms go up. (Until 2026-12-24 the foot hung in the air ahead of the standing leg.)"""
    # the sole toward +x and the toes down, a little ahead
    sole = qmul(q_axis([1, 0, 0], -12 * DEG), q_from_matrix(np.column_stack([[0.0, 0.0, 1.0], [-1.0, 0.0, 0.0], [0.0, -1.0, 0.0]])))
    hang, front, over = (0.24, 0.87, 0.03), (0.04, 1.28, 0.25), (0.035, 1.835, 0.03)
    stand = tree_stage(rig["ankle.r"], (0.0, 0.0, 1.0), IDENT, hang, 0.0)
    clear = (0.33, 0.91, 0.06)  # the hands out of the rising thigh's way
    lift = tree_stage((-0.13, 0.40, 0.10), (-0.35, 0.0, 1.0), rx(38 * DEG), clear, 0.0)
    opened = tree_stage((-0.13, 0.62, 0.06), (-1.0, 0.0, 0.55), q_slerp(rx(38 * DEG), sole, 0.75), (0.16, 1.12, 0.24), 0.45)
    placed = tree_stage(TREE_ANKLE, (-1.0, 0.0, 0.32), sole, front, 1.0)
    tree = tree_stage(TREE_ANKLE, (-1.0, 0.0, 0.32), sole, over, 1.0)
    k = [(0.0, stand), (0.10, lift), (0.19, opened), (0.27, placed), (0.40, tree)]
    return sequence(k + [(0.75 + 0.25 * (1 - a / 0.40), b) for a, b in reversed(k)], t)


def chair_sample(t):
    """Utkatasana: from standing, the hips sit back and down with the knees bent and the trunk leant forward,
    arms overhead in line with the trunk."""
    def stage(thigh_deg, shin_deg, trunk_deg, arm_deg):
        q = all_ident()
        hip = hip_from_feet(thigh_deg, shin_deg)
        trunk = rx(trunk_deg * DEG)
        root, _ = root_for_hip(hip, trunk)
        q["pelvis"], q["spine"] = trunk, trunk
        q["neck"], q["head"] = rx(trunk_deg * 0.5 * DEG), rx(trunk_deg * 0.3 * DEG)
        set_legs(q, thigh_deg * DEG, shin_deg * DEG, 0.0)
        set_arms(q, arm_deg * DEG, arm_deg * DEG)
        return {"root": [round(float(v), 4) for v in root], "q": q}
    return entered(stage(0, 0, 0, 0), stage(-55, 25, 30, -150), t)


TWIST_STEP_AT = [0.0, 0.35, 0.62, 1.0]  # how far into the pose the left ankle is at each of these, after lying straight
TWIST_STEP = [(0.10, 0.10, 0.50), (-0.05, 0.31, 0.46), (-0.235, 0.06, 0.42)]  # drawn in, over the leg, set down
TWIST_WRIST = [(-0.24, 0.11, -0.02), (-0.30, 0.75, 0.50), (0.06, 0.66, 0.35)]  # beside the hip, over the knee, upright past it


def seated_twist_sample(t):
    """Ardha Matsyendrasana: sitting with the right leg straight, the left foot stepped over it beside the right
    knee, the trunk twisted to the left with the right arm hooked round the left knee and the left hand on the
    floor behind."""
    def stage(twist_deg):
        q = all_ident()
        root, _ = root_for_hip(np.array([0.0, 0.10, 0.0]), IDENT)
        spine = q_axis([0, 1, 0], twist_deg * DEG)
        q["pelvis"], q["spine"] = IDENT, spine
        q["neck"], q["head"] = q_axis([0, 1, 0], twist_deg * 1.4 * DEG), q_axis([0, 1, 0], twist_deg * 1.8 * DEG)
        q["thigh.R"], q["shin.R"], q["foot.R"] = rx(-88 * DEG), rx(-88 * DEG), rx(-78 * DEG)  # straight out, foot flexed
        return {"root": [round(float(v), 4) for v in root], "q": q}
    e = envelope(t)
    f = max((e - 0.15) / 0.85, 0.0) ** 1.5  # the trunk and the arms follow once the foot is on its way over
    a, b = stage(0), stage(45)
    s = {"root": a["root"], "q": {n: q_slerp(a["q"][n], b["q"][n], f) for n in a["q"]}}
    # The left foot is drawn in beside the straight leg, lifted over it and set down outside the right knee; it used to
    # swing straight there, through the thigh (2026-12-24).
    pelvis_pos = rig["pelvis"] + np.array(s["root"])
    hip = pelvis_pos + rig["hip.l"] - rig["pelvis"]
    rest_ankle = hip + q_rot(rx(-88 * DEG), np.array([0.0, -0.999 * (L_THIGH + L_SHIN), 0.0]))
    ankle = np.array([float(PchipInterpolator(TWIST_STEP_AT, [rest_ankle[i]] + [p[i] for p in TWIST_STEP])(e)) for i in range(3)])
    way = np.array([-0.35 * e, 1.0, 0.0])
    knee = two_link_3d(hip, ankle, L_THIGH, L_SHIN, way)
    up, lo = hinged(knee - hip, ankle - knee, way)
    s["q"]["thigh.L"], s["q"]["shin.L"] = qmul(up, rest_fix("hip.l", "knee.l")), qmul(lo, rest_fix("knee.l", "ankle.l"))
    s["q"]["foot.L"] = rx(-78 * (1 - smooth(min(e / 0.4, 1.0))) * DEG)
    # The arms, from the fingertips on the floor beside the hips: the right goes up over the left knee and its elbow
    # sets against the outside of it, the forearm upright; the left props the trunk from behind.
    q = s["q"]
    tent = lambda yaw: qmul(q_axis([0, 1, 0], yaw * DEG), qmul(rx(-55 * DEG), PRONATE))
    shoulder = shoulder_from(pelvis_pos, q["spine"], "r")
    way = [np.array(TWIST_WRIST[0]), np.array(TWIST_WRIST[1]), np.array(TWIST_WRIST[2])]
    wrist = way[0] * (1 - f) ** 2 + way[1] * 2 * f * (1 - f) + way[2] * f * f
    pole = np.array([-1.0, 0.0, -1.0]) * (1 - f) + np.array([0.35, -1.0, 0.35]) * f
    q["upper_arm.R"], q["forearm.R"] = reach(shoulder, wrist, pole, "R")
    fore = q_rot(q["forearm.R"], rig["wrist.r"] - rig["elbow.r"])
    q["hand.R"] = q["fingers.R"] = q_slerp(tent(-10), aim(fore, [1.0, 0.0, 0.0]), smooth(min(f * 2, 1.0)))
    shoulder = shoulder_from(pelvis_pos, q["spine"], "l")
    wrist = np.array([0.24, 0.11, -0.02]) * (1 - f) + np.array([0.13, 0.115, -0.24]) * f
    q["upper_arm.L"], q["forearm.L"] = reach(shoulder, wrist, [1.0, 0.0, -1.0], "L")
    q["hand.L"] = q["fingers.L"] = tent(10 + 130 * f)
    return s


# ---------- crab walk (banded, lateral) ----------
# The owner's reference (sweat.com/exercises/crab-walk, 2026-09-19): a resistance band just above the knees, a
# half squat with the trunk leant forward, side steps that never bring the feet together.
CRAB_STEP = 0.20  # how far the body moves per side step
CRAB_STEPS = 3  # steps to the left, then the same three back to the right
CRAB_NARROW = 0.11  # each foot's distance from the hip line between steps (never together: the band stays taut)
CRAB_THIGH, CRAB_SHIN = -45, 25  # the half squat, knees over the toes
CRAB_SWING = (-52, 30)  # the stepping leg bends a little more, so the foot clears the floor


def crab_walk_sample(t):
    u = CRAB_STEPS * (2 * t if t <= 0.5 else 2 * (1 - t))  # steps to the left, then the leftward half reversed
    k, f = math.floor(u), u - math.floor(u)
    x0 = -CRAB_STEP * CRAB_STEPS / 2 + k * CRAB_STEP  # the hip line at the start of this step
    # The left foot steps out (f 0-0.4) as the body moves half a step; the right foot steps in (0.5-0.9) as the
    # body moves the other half. The trailing foot stays at the narrow width, so the band never slackens.
    a, b = smooth(min(max(f / 0.4, 0.0), 1.0)), smooth(min(max((f - 0.5) / 0.4, 0.0), 1.0))
    hip_x = x0 + CRAB_STEP * (0.5 * a + 0.5 * b)
    x_l = x0 + CRAB_NARROW + CRAB_STEP * a
    x_r = x0 - CRAB_NARROW + CRAB_STEP * b
    lift_l = math.sin(math.pi * a) if 0 < f < 0.4 else 0.0
    lift_r = math.sin(math.pi * b) if 0.5 < f < 0.9 else 0.0
    q = all_ident()
    legs = {}
    for S, x_foot, lift, sgn in (("L", x_l, lift_l, 1), ("R", x_r, lift_r, -1)):
        thigh = CRAB_THIGH + (CRAB_SWING[0] - CRAB_THIGH) * lift
        shin = CRAB_SHIN + (CRAB_SWING[1] - CRAB_SHIN) * lift
        vertical = L_THIGH * math.cos(thigh * DEG) + L_SHIN * math.cos(shin * DEG)
        ab = math.atan2(x_foot - (hip_x + sgn * float(abs(rig["hip.l"][0]))), vertical)
        legs[S] = (thigh, shin, ab, vertical)
    stance = [legs[S] for S in ("L", "R") if (S == "L" and lift_l == 0) or (S == "R" and lift_r == 0)] or list(legs.values())
    hip_y = 0.06 + min(v * math.cos(ab) for (_, _, ab, v) in stance)
    hip_z = L_SHIN * math.sin(CRAB_SHIN * DEG) + L_THIGH * math.sin(CRAB_THIGH * DEG)
    trunk = rx(35 * DEG)
    root, _ = root_for_hip(np.array([hip_x, hip_y, hip_z]), trunk)
    q["pelvis"], q["spine"] = trunk, trunk
    q["neck"], q["head"] = rx(18 * DEG), rx(4 * DEG)
    for S, (thigh, shin, ab, _) in legs.items():
        side = q_axis([0, 0, 1], ab)
        q["thigh." + S] = qmul(side, rx(thigh * DEG))
        q["shin." + S] = qmul(side, rx(shin * DEG))
        q["foot." + S] = IDENT  # flat, toes forward
    for S, sgn in (("L", -1), ("R", 1)):
        q["upper_arm." + S] = rx(-25 * DEG)  # the elbows a little forward
        fore = qmul(q_axis([0, 1, 0], sgn * 48 * DEG), rx(-95 * DEG))  # the forearms level, turned in to meet at the chest
        q["forearm." + S] = q["hand." + S] = q["fingers." + S] = fore
    return {"root": [round(float(v), 4) for v in root], "q": q}


# ---------- ab roller ----------
# The owner's reference (sweat.com/exercises/ab-roller, 2026-09-19): kneeling, a hand on each handle directly
# below the chest, lean forward with a neutral spine so the wheel rolls out, pull it back with the abdominals.
# The knees stay planted; the thighs and trunk open out toward one line and the arms reach along it.
#
# The wheel leads (owner, 2026-12-23: smoother, and the grips corrected). Before, the wrists were aimed at the axle,
# so the palms sank below it and the fingers into the floor, straight down past a handle nothing held; and the
# elbows and trunk each followed a curve of their own. Now the wheel rolls on one smooth curve, the hands are closed
# on its handles, the elbows stay locked just short of straight, and the trunk tips as far as those arms need.
WHEEL_R = 0.10
ROLL_HANDS = 0.125  # each hand's middle on its handle, this far from the wheel's (NativeFigure's attachWheel)
ROLL_WHEEL = (0.70, 1.36)  # the axle ahead of the knees: under the shoulders' front, and at full reach
ROLL_THIGH = (16.0, 60.0)  # the thighs from upright; as far as a neutral spine allows, not flat to the floor
ROLL_PITCH = (42.0, 68.0)  # the backs of the hands from hanging toward level: the palms press down on the handles
ROLL_ELBOW = 12.0  # bent this little throughout
ROLL_TUCK = (2.0, 7.0)  # the pelvis tucked under against the arch, more as the lever lengthens


def min_jerk(u):
    """0 to 1 starting and stopping with neither speed nor acceleration: how a hand moves between two rests."""
    u = max(0.0, min(1.0, u))
    return u * u * u * (10 - 15 * u + 6 * u * u)


def mirror_q(q):
    return [q[0], -q[1], -q[2], q[3]]


def handle_hand(axis_w, down_w, grip="handle"):
    """The right hand's turn (3x3) with its handle along axis_w toward the thumb, and the hand, square to that,
    pointing along down_w."""
    def frame(a, d):
        a = np.asarray(a, float) / np.linalg.norm(a)
        d = np.asarray(d, float) - np.dot(d, a) * a
        d = d / np.linalg.norm(d)
        return np.column_stack([a, d, np.cross(a, d)])
    return frame(axis_w, down_w) @ frame(GRIP[grip]["design"]["axis"], (0.0, -1.0, 0.0)).T


def held_arm(shoulder, wrist, H, elbow_way):
    """The right arm from shoulder to wrist with the hand turned H (3x3): the elbow out toward elbow_way, the upper
    arm turned so the elbow bends as a hinge, and the forearm turned with the hand, so the wrist bends but never
    twists. Returns the bones' rotations and what the forearm's turn from full supination comes to, degrees."""
    elbow = two_link_3d(shoulder, wrist, L_UPPER, L_FORE, np.asarray(elbow_way, float))
    u, f = elbow - shoulder, wrist - elbow
    u, f = u / np.linalg.norm(u), f / np.linalg.norm(f)
    crease = f - np.dot(f, u) * u  # the forearm folds toward the inside of the elbow
    U = _qmat(aim(u, crease))
    d = H @ np.array([0.0, -1.0, 0.0])
    ax = np.cross(d, f)
    sn = float(np.linalg.norm(ax))
    F = _qmat(q_axis(ax / sn, math.atan2(sn, float(np.dot(d, f))))) @ H if sn > 1e-9 else H  # the hand's own turn, swung onto the forearm
    F0 = _qmat(aim(f, np.cross(U[:, 0], -f)))  # unturned: the elbow's hinge axis carried down the forearm
    turned = math.degrees(math.atan2(float(np.dot(np.cross(F0[:, 0], F[:, 0]), -f)), float(np.dot(F0[:, 0], F[:, 0]))))
    return {"upper_arm.R": qmul(q_from_matrix(U), rest_fix("shoulder.r", "elbow.r")),
            "forearm.R": qmul(q_from_matrix(F), rest_fix("elbow.r", "wrist.r")), "hand.R": q_from_matrix(H)}, turned


def ab_roller_stage(s):
    """The rollout s of the way out (0 kneeling over the wheel, 1 full reach): the knees on the floor at z = 0 with
    the shins behind, the hips over them by the thighs' angle, the hands on the handles."""
    lerp = lambda ab: ab[0] + (ab[1] - ab[0]) * s
    q = all_ident()
    thigh = lerp(ROLL_THIGH) * DEG
    hip = np.array([0.0, 0.06, 0.0]) + np.array([0.0, math.cos(thigh), math.sin(thigh)]) * L_THIGH
    phi = lerp(ROLL_PITCH) * DEG
    H = handle_hand((1.0, 0.0, 0.0), (0.0, -math.cos(phi), math.sin(phi)))
    wrist = np.array([-ROLL_HANDS, WHEEL_R, lerp(ROLL_WHEEL)]) - H @ np.array(GRIP["handle"]["design"]["point"])
    span = math.sqrt(L_UPPER ** 2 + L_FORE ** 2 + 2 * L_UPPER * L_FORE * math.cos(ROLL_ELBOW * DEG))

    def body(trunk_deg):
        trunk, pelvis = rx(trunk_deg * DEG), rx((trunk_deg - lerp(ROLL_TUCK)) * DEG)
        root, pelvis_pos = root_for_hip(hip, pelvis)
        l5 = pelvis_pos + q_rot(pelvis, rig["l5"] - rig["pelvis"])
        return trunk, pelvis, root, l5 + q_rot(trunk, rig["shoulder.r"] - rig["l5"])

    lo, hi = 35.0, 100.0  # tipping the trunk brings the shoulders down and forward onto the arms
    for _ in range(40):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if np.linalg.norm(body(mid)[3] - wrist) > span else (lo, mid)
    trunk_deg = (lo + hi) / 2
    trunk, pelvis, root, shoulder = body(trunk_deg)
    q["pelvis"], q["spine"] = pelvis, trunk
    q["neck"], q["head"] = rx((trunk_deg - 10) * DEG), rx((trunk_deg - 22) * DEG)  # the neck in line, the eyes to the floor ahead
    for S in ("L", "R"):
        q["thigh." + S], q["shin." + S], q["foot." + S] = rx(thigh), rx(90 * DEG), rx(120 * DEG)  # shins on the floor, toes back
    arm, turned = held_arm(shoulder, wrist, H, (-1.0, -0.15, -0.25))
    arm["fingers.R"] = arm["hand.R"]  # the site closes them on the handle (grips.json)
    q.update(arm)
    q.update({k[:-1] + "L": mirror_q(v) for k, v in arm.items()})
    AB_DEBUG[round(s, 4)] = {"trunk": trunk_deg, "shoulder": shoulder, "wrist": wrist, "turned": turned, "span": float(np.linalg.norm(shoulder - wrist)) - span}
    return {"root": [round(float(v), 5) for v in root], "q": q}


AB_DEBUG = {}


def ab_roller_sample(t):
    """One rollout from kneeling: out over the first half, a moment at full reach, and back."""
    return ab_roller_stage(min_jerk(t / 0.52) if t < 0.54 else 1.0 - min_jerk((t - 0.56) / 0.44))


# ---------- nine from sweat.com (the owner's references, 2026-09-19) ----------
def single_leg_rdl_knee_up_sample(t):
    """sweat.com/exercises/single-leg-romanian-deadlift-knee-up: standing on the left leg with its knee softly
    bent, hinge until the trunk is level with the right leg extended behind (toes to the floor) and the arms
    reaching in front; stand back up on the left leg and bring the right knee to the chest; lower the leg
    without touching down."""
    def stage(trunk_deg, r_thigh, r_shin, r_foot, up_deg, fo_deg, head_deg):
        q = all_ident()
        hip = hip_from_feet(-10, 5)
        trunk = rx(trunk_deg * DEG)
        root, _ = root_for_hip(hip, trunk)
        q["pelvis"], q["spine"] = trunk, trunk
        q["neck"], q["head"] = rx(head_deg * 0.6 * DEG), rx(head_deg * DEG)
        set_legs(q, -10 * DEG, 5 * DEG, 0.0, side="L")
        q["thigh.R"], q["shin.R"], q["foot.R"] = rx(r_thigh * DEG), rx(r_shin * DEG), rx(r_foot * DEG)
        set_arms(q, up_deg * DEG, fo_deg * DEG)
        return {"root": [round(float(v), 4) for v in root], "q": q}
    ready = stage(2, -8, 12, 0, 0, 0, 0)  # tall, the right foot just off the floor
    hinge = stage(85, 85, 85, 90, -88, -88, 45)  # trunk level, the right leg level behind, arms reaching ahead
    tall = stage(0, -8, 12, 0, 0, 0, 0)
    knee = stage(-4, -105, -12, 0, 0, 0, 0)  # the right knee to the chest
    return sequence([(0, ready), (0.35, hinge), (0.62, tall), (0.78, knee), (1, ready)], t)


def windshield_wipers_sample(t):
    """sweat.com/exercises/windshield-wipers: on the back with the arms out in a T, the legs held straight up at
    a right angle to the hips; lower them to the right until nearly parallel with the floor, back up, then to the
    left."""
    def stage(roll_deg):
        q = all_ident()
        flat = rx(-90 * DEG)
        root, _ = root_for_hip(np.array([0.0, 0.12, 0.0]), flat)
        q["spine"], q["neck"], q["head"] = flat, flat, flat
        q["pelvis"] = qmul(q_axis([0, 0, 1], roll_deg * 0.6 * DEG), flat)  # the pelvis turns most of the way with the legs
        legs = qmul(q_axis([0, 0, 1], roll_deg * DEG), rx(180 * DEG))  # straight up, then swung to the side
        for S in ("L", "R"):
            q["thigh." + S], q["shin." + S] = legs, legs
            q["foot." + S] = qmul(q_axis([0, 0, 1], roll_deg * DEG), rx(170 * DEG))
        for S, sgn in (("L", 1), ("R", -1)):
            arm = q_axis([0, 0, 1], sgn * 90 * DEG)  # out along the floor
            q["upper_arm." + S] = q["forearm." + S] = q["hand." + S] = q["fingers." + S] = arm
        return {"root": [round(float(v), 4) for v in root], "q": q}
    up, right, left = stage(0), stage(78), stage(-78)  # +z roll takes the legs toward -x, the right
    return sequence([(0, up), (0.25, right), (0.5, up), (0.75, left), (1, up)], t)


def supine_arms_over(legs_deg=-90):
    """Lying on the back, arms stretched overhead along the floor."""
    s = supine_sample()
    set_arms(s["q"], 90 * DEG, 90 * DEG)
    set_legs(s["q"], legs_deg * DEG, legs_deg * DEG, (legs_deg + 20) * DEG)
    return s


def straight_leg_sit_up_sample(t):
    """sweat.com/exercises/straight-leg-sit-up: from lying with the arms overhead, heels planted, the trunk
    curls up and the hands reach forward to the toes; then back down."""
    def stage(trunk_deg, arm_target):
        q = all_ident()
        trunk = rx(trunk_deg * DEG)
        root, pelvis_pos = root_for_hip(np.array([0.0, 0.12, 0.0]), trunk)
        q["pelvis"], q["spine"] = trunk, trunk
        q["neck"], q["head"] = rx((trunk_deg + 12) * DEG), rx((trunk_deg + 20) * DEG)
        set_legs(q, -90 * DEG, -90 * DEG, -70 * DEG)
        if arm_target is None:
            set_arms(q, 180 * DEG, 180 * DEG)  # straight up
        else:
            for S, side in (("L", "l"), ("R", "r")):
                shoulder = shoulder_from(pelvis_pos, trunk, side)
                up_a, fo_a, _ = two_link(shoulder, np.array([shoulder[0], arm_target[0], arm_target[1]]), L_UPPER, L_FORE, bend_forward=False)
                set_arms(q, up_a, fo_a, side=S)
        return {"root": [round(float(v), 4) for v in root], "q": q}
    down = supine_arms_over()
    rising = stage(-40, None)
    top = stage(48, (0.16, 0.82))  # hands to the toes
    return sequence([(0, down), (0.25, rising), (0.5, top), (0.75, rising), (1, down)], t)


def straight_leg_hold_sample(t):
    """sweat.com/exercises/straight-leg-hold: on the back, both legs raised straight to 45 degrees, feet flexed,
    held; entered from lying flat and released."""
    flat = supine_sample()
    hold = supine_sample()
    set_legs(hold["q"], -135 * DEG, -135 * DEG, -145 * DEG)
    return entered(flat, hold, t)


def v_up_sample(t):
    """sweat.com/exercises/v-up: from lying with the arms overhead and the legs together, raise the arms and legs
    at once and touch the toes; lower."""
    down = supine_arms_over()
    # A V: the trunk a little back from upright, the legs 50 degrees up, so the hip angle is open and the trunk
    # does not run through the thighs (owner, 2026-09-20).
    top = all_ident()
    trunk = rx(-12 * DEG)
    root, pelvis_pos = root_for_hip(np.array([0.0, 0.12, 0.0]), trunk)
    top["pelvis"], top["spine"] = trunk, trunk
    top["neck"], top["head"] = rx(0.0), rx(12 * DEG)  # looking at the toes
    set_legs(top, -140 * DEG, -140 * DEG, -130 * DEG)
    foot_tip = np.array([0.0, 0.12, 0.0]) + np.array([0.0, math.cos(-140 * DEG) * -1, math.sin(-140 * DEG) * -1]) * (L_THIGH + L_SHIN)
    for S, side in (("L", "l"), ("R", "r")):
        shoulder = shoulder_from(pelvis_pos, trunk, side)
        target = np.array([shoulder[0], foot_tip[1] + 0.02, foot_tip[2] - 0.04])
        up_a, fo_a, _ = two_link(shoulder, target, L_UPPER, L_FORE, bend_forward=False)
        set_arms(top, up_a, fo_a, side=S)
    top = {"root": [round(float(v), 4) for v in root], "q": top}
    mid = blend_samples(down, top, 0.5)
    set_arms(mid["q"], 150 * DEG, 150 * DEG)  # the arms come over the top, not through the floor
    return sequence([(0, down), (0.25, mid), (0.5, top), (0.75, mid), (1, down)], t)


def pike_push_up_sample(t):
    """sweat.com/exercises/pike-push-up: hands a little wider than the shoulders, feet behind on the balls, hips
    high in an inverted V on straight arms; bend the elbows to lower the forehead toward the floor ahead of the
    hands, rocking onto the toes, and press back up. (Until 2026-12-24 the arms never straightened.)"""
    def pike(sh, trunk, neck, head, pitch):
        hips = (sh[0] - L_TRUNK * math.cos(trunk * DEG), sh[1] - L_TRUNK * math.sin(trunk * DEG))
        return stage(hips=hips, pelvis=trunk, trunk=trunk, neck=neck, head=head, foot=(-0.93, 0.0, pitch), hand=on_floor(0.0), hand_x=SHOULDER_X + 0.06)
    top, low = pike((0.575, -0.122), 118, 126, 134, 45), pike((0.335, 0.03), 131, 138, 148, 60)
    return planted([(0.0, top), (0.5, low), (1.0, top)], t)


def high_plank_sample():
    """A plank on straight arms, hands under the shoulders, feet a little wider than the hips."""
    q = all_ident()
    trunk = rx(68 * DEG)
    root, _ = root_for_hip(np.array([0.0, 0.42, 0.0]), trunk)
    q["pelvis"], q["spine"] = trunk, trunk
    q["neck"], q["head"] = rx(60 * DEG), rx(50 * DEG)
    set_legs(q, 68 * DEG, 68 * DEG, 95 * DEG)
    for S in ("L", "R"):
        q["upper_arm." + S], q["forearm." + S] = IDENT, qmul(IDENT, PRONATE)
        q["hand." + S] = q["fingers." + S] = qmul(rx(-90 * DEG), PRONATE)
    return {"root": [round(float(v), 4) for v in root], "q": q}


def shoulder_tap_sample(t):
    """sweat.com/exercises/shoulder-tap: in a high plank, the right hand crosses to tap the left shoulder and
    returns, then the left hand taps the right shoulder. The arm folds first and crosses after, so the hand passes
    ahead of the planted arm; the hand is let go as it lifts (EASED, below)."""
    s = high_plank_sample()
    S, sgn, u = ("R", 1, 2 * t) if t < 0.5 else ("L", -1, 2 * t - 1)  # the right hand (at -x) swings toward +x
    g = smooth(min(u / 0.38, 1.0)) if u < 0.5 else smooth(min((1 - u) / 0.38, 1.0))
    across = q_axis([0, 1, 0], sgn * 70 * g ** 2.2 * DEG)
    s["q"]["upper_arm." + S] = qmul(across, rx(-40 * g * DEG))
    s["q"]["forearm." + S] = qmul(across, rx(-130 * g * DEG))
    return s


def double_leg_lift_sample(t):
    """sweat.com/exercises/double-leg-lift: lying on the right side, the right arm along the mat under the head,
    hips stacked and the legs in line; the obliques draw the right hip toward the ribs and lift both legs;
    lower."""
    roll = q_axis([0, 0, 1], 90 * DEG)  # from lying on the back onto the right side, the front toward -x (rolled the
    # other way until 2026-12-23, it lay on its left with that shoulder under the floor and the free arm behind it)

    def stage(lift_deg):
        q = all_ident()
        body = qmul(roll, rx(-90 * DEG))
        root, pelvis_pos = root_for_hip(np.array([0.0, 0.20, 0.0]), body)
        q["spine"], q["neck"], q["head"] = body, body, body
        q["pelvis"] = qmul(roll, qmul(q_axis([0, 1, 0], lift_deg * 0.3 * DEG), rx(-90 * DEG)))  # the hip hikes with the legs
        legs = qmul(roll, qmul(q_axis([0, 1, 0], lift_deg * DEG), rx(-90 * DEG)))  # the legs rise toward world +y
        for S in ("L", "R"):
            q["thigh." + S], q["shin." + S] = legs, legs
            q["foot." + S] = qmul(roll, qmul(q_axis([0, 1, 0], lift_deg * DEG), rx(-70 * DEG)))
        q["upper_arm.R"] = q["forearm.R"] = q["hand.R"] = q["fingers.R"] = qmul(roll, rx(90 * DEG))  # along the mat overhead
        # the left hand on the floor in front of the chest, the elbow up over it
        shoulder = shoulder_from(pelvis_pos, body, "l")
        q["upper_arm.L"], q["forearm.L"] = reach(shoulder, [shoulder[0] - 0.36, 0.04, shoulder[2] + 0.06], [-0.7, 0.9, 0.3], "L")
        q["hand.L"] = q["fingers.L"] = flat_palm(-115.0)
        return {"root": [round(float(v), 4) for v in root], "q": q}
    f = 0.5 - 0.5 * math.cos(2 * math.pi * t)
    return stage(22 * f)


def straight_leg_raise_sample(t):
    """sweat.com/exercises/straight-leg-raise: on the back, legs straight, raise them to a right angle with
    the hips and lower them without touching the floor."""
    f = 0.5 - 0.5 * math.cos(2 * math.pi * t)
    leg = -100 + (-180 + 100) * f
    s = supine_sample()
    set_legs(s["q"], leg * DEG, leg * DEG, (leg - 10) * DEG)
    set_arms(s["q"], -90 * DEG, -90 * DEG, palm_down=True)  # pressing into the floor by the sides
    return s


# ---------- racket sports (owner, 2026-09-22; form from coaching pages, see src/lib/exercises/racket-sports.ts) ----------
# A right-handed player facing the net (+z). Each stroke is a sequence of stages given in the body's own frame:
# the trunk's yaw about the vertical (positive turns the chest toward +x, the left), a forward lean, the knee
# bend, and where each hand is relative to its shoulder in the body frame (x left, y up, z toward the net). The
# arms are solved in 3D (two_link_3d, aim with the body's forward as the front, so they hinge without rolling).
STANCE = 0.20  # each foot this far from the midline


@functools.lru_cache(maxsize=None)
def rest_fix(a, b):
    """The least rotation taking the rig's rest direction of the bone from joint a to joint b onto straight
    down. The designs aim each bone as if it hung straight down at rest, but the figure's upper arm hangs 10
    degrees off that and its forearm 17, so the real elbow and wrist landed up to 9 cm from the design (and the
    arms in the chest); aim(v) followed by this puts the real bone along v."""
    u = rig[b] - rig[a]
    u = u / float(np.linalg.norm(u))
    axis = np.cross(u, DOWN)
    s = float(np.linalg.norm(axis))
    if s < 1e-9:
        return IDENT
    return q_axis(axis / s, math.atan2(s, float(np.dot(u, DOWN))))


# The torso in the rest pose as a signed distance field: the figure's own body, filled solid, the part skinned
# mostly to the hips, spine or a clavicle (tools/myo/measure_torso.py writes torso_sdf.npz from the rig the site
# plays). The racket strokes keep the arms outside it (owner, 2026-10-04 and -06: the arms went through the
# body). Convex outlines per height, used before this, cut straight across the hollow under each arm, so they
# could not tell an arm resting at the side from one pressed into the chest.
#
# The arms are tested by their own skin: a sample of each arm's vertices, skinned the way the rig will skin them
# (each blended between the torso, upper arm, forearm and hand by its weights), measured in that field. A capsule
# round the bones cannot see what matters most: the skin of the armpit, up to 14 cm off the upper arm's axis,
# folding into the chest as the arm crosses it.
def _load_torso():
    z = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "torso_sdf.npz"))
    arms = {}
    for s in "lr":
        v, w = z["arm_" + s].astype(float), z["arm_" + s + "_w"].astype(float)
        far = np.linalg.norm(v - rig["shoulder." + s], axis=1) > SHOULDER_SKIP
        arms[s] = (v[far], w[far])
    torso = (z["sdf_mm"].astype(float) / 1000.0, z["origin"].astype(float))
    head = (z["head_sdf_mm"].astype(float) / 1000.0, z["head_origin"].astype(float))
    return torso, head, float(z["voxel"]), z["neck_joint"].astype(float), z["head_joint"].astype(float), arms


SHOULDER_SKIP = 0.12  # the top of the upper arm is the deltoid joining the shoulder
SKIN_TOLERANCE = 0.005  # a resting arm's skin may press this far into the side
FOREARM_MARGIN = 0.01  # how far the forearm and hand are kept off the body
BELLY_TOP = 1.2  # the height (at rest) up to which the belly turns less than the chest
FOREARM_SKIN = 0.045  # the forearm's skin from its bone, for keeping the other hand off it (at 3.5 cm the rig
# still showed the right fingers 1.7 cm into the left forearm as the hands met on a paddle, 2026-10-08)
TORSO_FIELD, HEAD_FIELD, FIELD_VOX, NECK_J, HEAD_J, ARM_SKIN = _load_torso()


def _qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def _sdf(field, pts):
    """A field (distances, origin) at rest-frame points, trilinear; off the field is clear."""
    F, origin = field
    g = (pts - origin) / FIELD_VOX
    i = np.floor(g).astype(int)
    ok = ((i >= 0) & (i + 1 < np.array(F.shape))).all(axis=1)
    out = np.ones(len(pts))
    i, f = i[ok], g[ok] - i[ok]
    acc = np.zeros(len(i))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                wgt = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                acc += wgt * F[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz]
    out[ok] = acc
    return out


_SKIN_PARTS = {}  # each arm's skin by the parts asked for


def arm_skin_world(side, q_up, q_fo, q_ha, shoulder_w, pelvis_pos, qp, qs, parts=(1, 2, 3)):
    """The arm's sampled skin vertices mostly skinned to one of `parts` (1 upper arm, 2 forearm, 3 hand), skinned
    by the arm's bone rotations (world, from rest) and the torso's; with the elbow and wrist."""
    v, w = ARM_SKIN[side]
    sh, el, wr = rig["shoulder." + side], rig["elbow." + side], rig["wrist." + side]
    R_up, R_fo, R_ha = _qmat(q_up), _qmat(q_fo), _qmat(q_ha)
    el_w = shoulder_w + R_up @ (el - sh)
    wr_w = el_w + R_fo @ (wr - el)
    l5_w = pelvis_pos + q_rot(qp, rig["l5"] - rig["pelvis"])
    if (side, parts) not in _SKIN_PARTS:
        keep = np.isin(w.argmax(axis=1), parts)
        _SKIN_PARTS[side, parts] = v[keep], w[keep]
    v, w = _SKIN_PARTS[side, parts]
    world = (w[:, :1] * (l5_w + (v - rig["l5"]) @ _qmat(qs).T) + w[:, 1:2] * (shoulder_w + (v - sh) @ R_up.T)
             + w[:, 2:3] * (el_w + (v - el) @ R_fo.T) + w[:, 3:4] * (wr_w + (v - wr) @ R_ha.T))
    return world, el_w, wr_w


def arm_skin_clear(side, q_up, q_fo, q_ha, shoulder_w, pelvis_pos, qp, qs, qn=None, qh=None, parts=(1, 2, 3)):
    """How far the arm's skin is outside the body (< 0 inside): the torso, in its rest frame, and, given the neck
    and head rotations, the head in its own (it turns less than the chest, so the chin meets an arm the chest
    would have missed)."""
    world, _, _ = arm_skin_world(side, q_up, q_fo, q_ha, shoulder_w, pelvis_pos, qp, qs, parts)
    if not len(world):
        return 1.0
    l5_w = pelvis_pos + q_rot(qp, rig["l5"] - rig["pelvis"])
    R_s = _qmat(qs)
    rest = rig["l5"] + (world - l5_w) @ R_s
    low = rest[:, 1] < rig["l5"][1]
    if low.any():
        rest[low] = rig["pelvis"] + (world[low] - pelvis_pos) @ _qmat(qp)
    worst = float(_sdf(TORSO_FIELD, rest).min())
    # The belly turns part of the way between the hips and the chest, so at its height the torso is also tried
    # turned halfway (the forehands' backswing grazed it where the chest alone said clear).
    belly = rest[:, 1] < BELLY_TOP
    if belly.any():
        mid = q_slerp(qp, qs, 0.5)
        worst = min(worst, float(_sdf(TORSO_FIELD, rig["l5"] + (world[belly] - (pelvis_pos + q_rot(qp, rig["l5"] - rig["pelvis"]))) @ _qmat(mid)).min()))
    if qh is not None:
        neck_w = l5_w + R_s @ (NECK_J - rig["l5"])
        head_w = neck_w + _qmat(qn) @ (HEAD_J - NECK_J)
        worst = min(worst, float(_sdf(HEAD_FIELD, HEAD_J + (world - head_w) @ _qmat(qh)).min()))
    return worst


def hands_apart(skin_l, skin_r):
    """How far each hand's skin is from the other forearm's (< 0 inside it). Each skin is (hand vertices,
    elbow, wrist)."""
    worst = 1.0
    for (hand, _, _), (_, el, wr) in ((skin_l, skin_r), (skin_r, skin_l)):
        if not len(hand):
            continue
        ax = wr - el
        t = np.clip((hand - el) @ ax / float(ax @ ax), 0.0, 1.0)
        worst = min(worst, float(np.linalg.norm(hand - (el + t[:, None] * ax), axis=1).min()) - FOREARM_SKIN)
    return worst


def _racket_body(yaw_deg, lean_deg, thigh_deg, shin_deg, r_hand, l_hand, hip_yaw=0.4, r_bend=(-0.6, -1.0, -0.4), l_bend=(0.6, -1.0, -0.4), rdir=None, both=0.0, r_arm=None, l_arm=None, **_):
    """One stage of a stroke without its arms, in the body's frame (x left, y up, z toward the net): the trunk's
    yaw and lean, the knee bend, each hand's offset from its shoulder, and `rdir`, the way the racket points
    from the hand. With `both` the left hand holds the handle just above the right."""
    q = all_ident()
    yaw = q_axis([0, 1, 0], yaw_deg * DEG)
    trunk = qmul(yaw, rx(lean_deg * DEG))
    pelvis = qmul(q_axis([0, 1, 0], yaw_deg * hip_yaw * DEG), rx(lean_deg * 0.4 * DEG))
    hip_y = 0.06 + L_SHIN * math.cos(shin_deg * DEG) + L_THIGH * math.cos(thigh_deg * DEG)
    root, pelvis_pos = root_for_hip(np.array([0.0, hip_y, 0.0]), pelvis)
    q["pelvis"], q["spine"] = pelvis, trunk
    q["neck"] = qmul(q_axis([0, 1, 0], yaw_deg * 0.6 * DEG), rx(lean_deg * 0.3 * DEG))
    q["head"] = qmul(q_axis([0, 1, 0], yaw_deg * 0.3 * DEG), rx(lean_deg * 0.15 * DEG))  # the eyes stay nearer the net
    ab = math.atan2(STANCE - float(abs(rig["hip.l"][0])), hip_y - 0.06)
    for S, sgn in (("L", 1), ("R", -1)):
        side = q_axis([0, 0, 1], sgn * ab)
        q["thigh." + S], q["shin." + S], q["foot." + S] = qmul(side, rx(thigh_deg * DEG)), qmul(side, rx(shin_deg * DEG)), IDENT
    sh = {"R": shoulder_from(pelvis_pos, trunk, "r"), "L": shoulder_from(pelvis_pos, trunk, "l")}
    rd = q_rot(yaw, np.asarray(rdir, dtype=float) / float(np.linalg.norm(rdir)))
    return {"q": q, "root": root, "pelvis_pos": pelvis_pos, "pelvis": pelvis, "trunk": trunk, "front": q_rot(yaw, np.array([0.0, 0.0, 1.0])),
            "g": {"R": rd, "L": rd},  # the racket's way from each hand: toward the head
            "shared_grip": True,  # both hands on one racket: the left follows the racket as the right holds it
            "r_arm": r_arm, "l_arm": l_arm,  # each arm as joint angles (_fk_arm), once fitted
            "sh": sh, "r": q_rot(yaw, np.asarray(rdir, dtype=float) / float(np.linalg.norm(rdir))),
            "hand_R": sh["R"] + q_rot(yaw, np.asarray(r_hand, dtype=float)), "hand_L": sh["L"] + q_rot(yaw, np.asarray(l_hand, dtype=float)),
            "bend": {"R": q_rot(yaw, np.asarray(r_bend, dtype=float)), "L": q_rot(yaw, np.asarray(l_bend, dtype=float))},
            # how much the left hand holds the racket: 0 free, 1 on the handle, eased in between
            "both": float(both), "l_holds": float(np.clip((float(both) - 0.3) / 0.4, 0.0, 1.0)) ** 2 * (3 - 2 * float(np.clip((float(both) - 0.3) / 0.4, 0.0, 1.0)))}


def _cyc_smooth(a, sigma, w=None):
    """Gaussian smoothing of the rows of `a` (frames by values) around the loop, weighted by `w`."""
    a = np.asarray(a, dtype=float).reshape(len(a), -1)
    w = np.ones(len(a)) if w is None else np.asarray(w, dtype=float)
    r = max(1, int(math.ceil(3 * sigma)))
    num, den = np.zeros_like(a), np.zeros(len(a))
    for o in range(-r, r + 1):
        k = math.exp(-0.5 * (o / sigma) ** 2)
        num += k * np.roll(a * w[:, None], -o, axis=0)
        den += k * np.roll(w, -o)
    return num / np.maximum(den, 1e-12)[:, None]


# ---------- an arm as a real arm moves ----------
# A racket stroke's arm is built from the joints an arm has, each kept to its range (owner, 2026-10-09: "the
# arms and rackets are twisting in a way which is impossible"): the shoulder points the upper arm and turns it
# about its length (inward up to HUMERUS_IN, outward up to HUMERUS_OUT, from neutral, the bent forearm pointing
# ahead); the elbow is a hinge, bending only forward in the upper arm's plane; the forearm turns about its length
# (pronation and supination) up to TURN either side of neutral (the thumb up when the elbow is bent); the wrist
# bends (flexion and extension up to WRIST_FLEX, toward the little finger up to WRIST_ULNAR and toward the thumb
# up to WRIST_RADIAL) and never twists; and the racket
# is fixed in the hand by the grip, its handle across the palm out of the thumb side. The rest pose is the
# anatomical one, palms forward: the forearm there is fully supinated, a quarter turn from neutral. Before this,
# the upper arm, forearm and hand were each rolled by a rule of their own: elbows bent sideways and backwards,
# forearms turned half round, and the left hand held a two-handed grip as the right's copy, not its mirror.
TURN, WRIST_FLEX, WRIST_DEV, HUMERUS_IN, HUMERUS_OUT, ELBOW_MAX = 80.0, 65.0, 25.0, 90.0, 95.0, 145.0
SHAFT_TURN = 56.0  # palm down on a kayak paddle: drawn, the hand is turned further still to lie along the shaft
SERVE_HUMERUS_OUT = 108.0  # a serve's racket drop turns the arm past 90 degrees outward (the shoulder blade and
# trunk taking their part); a stroke asks for it with hum_out on its stages. Allowed to every stroke, it let the
# forehand and backhand turn their arms out further than they need, and their armpits creased into the chest.
WRIST_ULNAR, WRIST_RADIAL = 35.0, 20.0  # the wrist bends further toward the little finger than toward the thumb
# The handle lies diagonally across the palm, from the heel of the hand to the base of the index finger, so the
# racket leaves the thumb side tilted toward the fingers (grips.json). Held square across the palm instead, a racket
# in line with a straight arm (a serve's contact) wanted the wrist bent 90 degrees, and fell 49 degrees short of
# upright (owner, 2026-10-11: the serve did not look right).


def _humerus_neutral(f, u):
    """Each upper arm direction's neutral turn, as the way its bent forearm would point: the arm hanging with the
    forearm ahead, swung the shortest way to u (raised forward the forearm points up, raised to the side it still
    points ahead); and how sure that is (undefined for an arm straight overhead, the swing's other pole)."""
    T = _qmat(f["trunk"])
    down, fwd = T @ np.array([0.0, -1.0, 0.0]), T @ np.array([0.0, 0.0, 1.0])
    k = np.cross(down[None, :], u)
    sn = np.linalg.norm(k, axis=1)
    cs = np.sum(u * down[None, :], axis=1)
    kh = np.where(sn[:, None] > 1e-6, k / np.maximum(sn[:, None], 1e-9), (T @ np.array([1.0, 0.0, 0.0]))[None, :])
    n = fwd[None, :] * cs[:, None] + np.cross(kh, fwd[None, :]) * sn[:, None] + kh * np.sum(kh * fwd[None, :], axis=1, keepdims=True) * (1 - cs[:, None])
    n = n - np.sum(n * u, axis=1, keepdims=True) * u
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    conf = 1.0 - np.maximum(0.0, -cs) ** 2  # u.up = -cs
    return n, conf


def _swing_to(v):
    """The rotation (3x3) taking (0, -1, 0) to v the shortest way: a bend, no twist."""
    a = np.array([0.0, -1.0, 0.0])
    ax = np.cross(a, v)
    sn = float(np.linalg.norm(ax))
    if sn < 1e-9:
        return np.eye(3)
    ax = ax / sn
    K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + sn * K + (1 - float(np.dot(a, v))) * K @ K


def _grip_pose(S, pron, flex, dev):
    """The forearm's turn (3x3, about its length, from the unturned forearm) and the wrist's bend (3x3, the hand
    in the turned forearm's frame) for a forearm turn from neutral and a wrist flexion and deviation, degrees."""
    tau = (1.0 if S == "R" else -1.0) * math.radians(pron + 90.0)  # rest is a quarter turn from neutral
    c, sn = math.cos(tau), math.sin(tau)
    Ry = np.array([[c, 0, sn], [0, 1, 0], [-sn, 0, c]])
    fl, dv = math.radians(flex), math.radians(dev)
    return Ry, _swing_to(np.array([math.sin(dv), -math.cos(dv) * math.cos(fl), math.cos(dv) * math.sin(fl)]))


def _fk_arm(S, f, plane, elev, turn, elbow, pron, wflex, wdev):
    """An arm from its joint angles, degrees: the upper arm's direction in the chest's frame (plane: 0 ahead, 90
    out to its own side, negative across the body; elevation: 0 hanging, 90 level, 180 overhead), its turn about
    its length from neutral (_humerus_neutral; outward positive), the elbow's bend, the forearm's turn from
    neutral (palm down positive), the wrist's flexion (toward the palm positive) and deviation. A stroke given
    this way cannot twist an arm: each joint moves within its range and smoothly from stage to stage, and the
    hand and racket go where the joints take them (owner, 2026-10-09). Returns the bone rotations, the elbow and
    the wrist."""
    s = S.lower()
    side = -1.0 if S == "R" else 1.0
    a, e = math.radians(plane), math.radians(elev)
    u = _qmat(f["trunk"]) @ np.array([side * math.sin(e) * math.sin(a), -math.cos(e), math.sin(e) * math.cos(a)])
    n, _ = _humerus_neutral(f, u[None])
    th = math.radians(turn) * (1.0 if S == "R" else -1.0)
    z = n[0] * math.cos(th) + cross(u, n[0]) * math.sin(th)
    x = cross(-u, z)
    U = np.column_stack([x, -u, z])
    b = math.radians(elbow)
    d = math.cos(b) * u + math.sin(b) * z
    F0 = np.column_stack([x, -d, cross(x, -d)])
    Ry, Sw = _grip_pose(S, pron, wflex, wdev)
    F = F0 @ Ry
    q_up = qmul(q_from_matrix(U), rest_fix("shoulder." + s, "elbow." + s))
    q_fo = qmul(q_from_matrix(F), rest_fix("elbow." + s, "wrist." + s))
    q_ha = q_from_matrix(F @ Sw)
    sh = f["sh"][S]
    el = sh + q_rot(q_up, rig["elbow." + s] - rig["shoulder." + s])
    wr = el + q_rot(q_fo, rig["wrist." + s] - rig["elbow." + s])
    return {"upper_arm." + S: q_up, "forearm." + S: q_fo, "hand." + S: q_ha, "fingers." + S: q_ha}, el, wr


# Each arm's joint ranges, in _fk_arm's order. The wrist's deviation is measured toward the hand's own +x: the
# little finger's side on the right hand, the thumb's on the left (the rig's hands are not mirrored).
def arm_bounds(S, hum_out=HUMERUS_OUT):
    """An arm's joint ranges in _fk_arm's order, the upper arm turning out as far as hum_out."""
    arm = [(-60.0, 150.0), (0.0, 170.0), (-HUMERUS_IN, hum_out), (5.0, ELBOW_MAX), (-TURN, TURN if HELD == "handle" else SHAFT_TURN), (-WRIST_FLEX, WRIST_FLEX)]
    return arm + [(-WRIST_RADIAL, WRIST_ULNAR) if S == "R" else (-WRIST_ULNAR, WRIST_RADIAL)]
ARM_SCALE = np.array([40.0, 40.0, 40.0, 40.0, 40.0, 30.0, 15.0])  # how far each joint moves before it is "a lot"


# Where a held racket or paddle is, as NativeFigure draws it: along the racket's way from the grip (_grip_point), its head's centre this far along and its half width across the hand.
PROPS = {"racket": {"along": (0.2, 0.3, 0.42, 0.52, 0.58), "head": 0.42, "half": 0.12},
         "paddle": {"along": (0.12, 0.2, 0.28, 0.36), "head": 0.25, "half": 0.10}}


HELD = "handle"  # how the strokes' solver has a hand hold: fit_grip.py's grip, a kayak paddle's shaft as squarely as a barbell


def _grip_point(S, q, wr):
    """Where hand S holds the middle of its handle, from its wrist (grips.json)."""
    p = np.array(GRIP[HELD]["design"]["point"]) * ([1, 1, 1] if S == "R" else [-1, 1, 1])
    return wr + _qmat(q["hand." + S]) @ p


def _prop_points(prop, q, wr, S="R"):
    """Points on the racket or paddle a hand holds: down its length and across its head."""
    P = PROPS[prop]
    way = _racket_way(S, q)
    across = _qmat(q["hand." + S]) @ np.cross(_racket_local(S), [0.0, 0.0, 1.0])  # the head's width, along the palm
    palm = _grip_point(S, q, wr)
    pts = [palm + way * d for d in P["along"]]
    c = palm + way * P["head"]
    pts += [c + across * P["half"], c - across * P["half"]]
    return np.array(pts)


def _points_clear(f, pts):
    """How far points are from the body (< 0 inside): the torso and head fields, and capsules round each thigh
    and shin (the legs are not in the fields)."""
    l5_w = f["pelvis_pos"] + q_rot(f["pelvis"], rig["l5"] - rig["pelvis"])
    R_s = _qmat(f["trunk"])
    rest = rig["l5"] + (pts - l5_w) @ R_s
    low = rest[:, 1] < rig["l5"][1]
    if low.any():
        rest[low] = rig["pelvis"] + (pts[low] - f["pelvis_pos"]) @ _qmat(f["pelvis"])
    worst = float(_sdf(TORSO_FIELD, rest).min())
    neck_w = l5_w + R_s @ (NECK_J - rig["l5"])
    head_w = neck_w + _qmat(f["q"]["neck"]) @ (HEAD_J - NECK_J)
    worst = min(worst, float(_sdf(HEAD_FIELD, HEAD_J + (pts - head_w) @ _qmat(f["q"]["head"])).min()))
    for S in "LR":
        s = S.lower()
        hip = f["pelvis_pos"] + q_rot(f["pelvis"], rig["hip." + s] - rig["pelvis"])
        knee = hip + q_rot(f["q"]["thigh." + S], rig["knee." + s] - rig["hip." + s])
        ankle = knee + q_rot(f["q"]["shin." + S], rig["ankle." + s] - rig["knee." + s])
        # the thigh full at the hip (the buttock and outer hip) and narrowing to the knee, then the shin
        for a, b, r0, r1 in ((hip, knee, 0.14, 0.08), (knee, ankle, 0.07, 0.05)):
            ab = b - a
            t = np.clip((pts - a) @ ab / float(ab @ ab), 0.0, 1.0)
            worst = min(worst, float((np.linalg.norm(pts - (a + t[:, None] * ab), axis=1) - (r0 + (r1 - r0) * t)).min()))
    return worst


def _reach(S, f, q, wr):
    """What of the arm is to be on its target: the wrist, or as far as the hand holds something (f's `grips`, 0 to
    1) the grip. Aimed by the wrist, a closed hand sat 9 cm off its handle (owner, 2026-12-23)."""
    w = f.get("grips", {}).get(S, 0.0)
    return wr if w == 0.0 else wr + (_grip_point(S, q, wr) - wr) * w


def _wrap(deg):
    return (deg + 180.0) % 360.0 - 180.0


def _grip_roll(S, q, n):
    """How far round the handle a hand has hold of it: from the racket's face (its normal n) to the palm, degrees."""
    H = _qmat(q["hand." + S])
    way, palm = H @ _racket_local(S), H @ np.array([0.0, 0.0, 1.0])
    palm = palm - way * float(palm @ way)
    return math.degrees(math.atan2(float(cross(n, palm) @ way), float(n @ palm)))


def _arm_cost(S, f, x, target=None, g=None, prior=None, prior_scale=None, other=None, g_weight=1.0):
    """What an arm at joint angles x costs: its hand away from target (2 cm counts 1), its racket away from g
    (10 degrees counts 1, times g_weight: how much the hand holds it), leaving the middle of its ranges, its skin in the body (steeply), its hand in the
    other arm's forearm or that hand in its own (other: the other arm's bone rotations), and its angles away
    from prior."""
    s = S.lower()
    q, el, wr = _fk_arm(S, f, *x)
    c = 0.5 * ((x[4] / TURN) ** 2 + (x[5] / WRIST_FLEX) ** 2 + (x[6] / WRIST_DEV) ** 2 + (x[2] / 90.0) ** 2)
    if "elbows_below" in f:  # the upper arm raised no higher than it need be, or the elbow wings up beside the head
        c += (max(0.0, x[1] - f["elbows_below"]) / 10.0) ** 2
    if "face" in f:  # the hand keeps its place round the handle: it does not roll in the fist (25 degrees counts 1)
        n, roll = f["face"]
        if S in roll:
            c += (_wrap(_grip_roll(S, q, n) - roll[S]) / 25.0) ** 2
    if target is not None:
        c += float(np.sum((_reach(S, f, q, wr) - target) ** 2)) / 0.02 ** 2
    if g is not None:
        ang = math.degrees(math.acos(max(-1.0, min(1.0, float(np.dot(_racket_way(S, q), g))))))
        c += g_weight * (ang / 10.0) ** 2
    a = (q["upper_arm." + S], q["forearm." + S], q["hand." + S], f["sh"][S], f["pelvis_pos"], f["pelvis"], f["trunk"], f["q"]["neck"], f["q"]["head"])
    # the upper arm kept SKIN_TOLERANCE clear of the body: allowed to press that far in, the armpit's skin had gone
    # 3 cm into the side on the rig in a serve's follow-through
    clr = min(arm_skin_clear(s, *a, parts=(1,)) - SKIN_TOLERANCE, arm_skin_clear(s, *a, parts=(2, 3)) - FOREARM_MARGIN)
    if other is not None:
        O = "R" if S == "L" else "L"
        mine = arm_skin_world(s, *a[:7], parts=(3,))
        theirs = arm_skin_world(O.lower(), other["upper_arm." + O], other["forearm." + O], other["hand." + O], f["sh"][O], f["pelvis_pos"], f["pelvis"], f["trunk"], parts=(3,))
        clr = min(clr, hands_apart(mine, theirs) - SKIN_TOLERANCE)
    if f.get("midline"):  # a mirrored pair of arms (_cable_solve): each palm kept to its own side of the midline
        # The palm only: the rig's fingers are straight where a grip's curl round the handle, so held off the
        # midline too they bent the wrists back 40-50 degrees whenever the hands shared a handle; the fingers may
        # meet, as clasped hands do.
        hand, _, wr = arm_skin_world(s, *a[:7], parts=(3,))
        hand = hand[np.linalg.norm(hand - wr, axis=1) < 0.09]
        if len(hand):
            clr = min(clr, float(((-1.0 if S == "R" else 1.0) * hand[:, 0]).min()) - 0.006)
    if S == "R" and f.get("prop"):  # the racket or paddle kept out of the body too
        clr = min(clr, _points_clear(f, _prop_points(f["prop"], q, wr)) - 0.04)
    if clr < 0:
        c += 40.0 * (clr / 0.005) ** 2
    if prior is not None:
        c += float(np.sum(((x - prior) / prior_scale) ** 2))
    return c


def _fit_arm(S, f, target, g, prev=None, seed=0, other=None, g_weight=1.0, pose=None, hum_out=HUMERUS_OUT):
    """An arm's joint angles (_fk_arm) at a stage, each within its range (arm_bounds): the hand as near the
    stage's hand as it can get, the racket (if it holds one, along g) as near the stage's way, clear of the body
    and the other hand, comfortable, not far from the previous stage's angles, and near `pose` where it names a
    joint (_fk_arm's order, None for a joint left free): how a stroke uses each joint at that stage, so that
    among the arms that would put the racket there the one chosen moves as a player's does. A stage asking for
    what no arm can do gets the nearest arm that can."""
    rng = np.random.default_rng(seed)
    bounds = arm_bounds(S, hum_out)
    lo, hi = np.array([b[0] for b in bounds]), np.array([b[1] for b in bounds])
    starts = ([np.asarray(prev, dtype=float)] if prev is not None else []) + [lo + (hi - lo) * rng.random(7) for _ in range(6)]
    base = lambda x: _arm_cost(S, f, x, target, g, prev, ARM_SCALE if prev is not None else None, other, g_weight)
    if pose is None:
        cost = base
    else:
        named = [(i, float(v)) for i, v in enumerate(pose) if v is not None]
        cost = lambda x: base(x) + sum(((x[i] - v) / 25.0) ** 2 for i, v in named)
        starts.insert(0, np.array([v if v is not None else (a + b) / 2 for v, (a, b) in zip(pose, bounds)], dtype=float))
    # each start on its own process, since none needs another's answer
    with multiprocessing.get_context("fork").Pool(int(os.environ.get("EA_POOL", 7)), _fit_worker, (cost, bounds)) as pool:
        return min(pool.map(_fit_from, starts, chunksize=1), key=lambda r: r[0])[1]


def _fit_worker(cost, bounds):
    global _FIT
    _FIT = cost, bounds


def _fit_from(x0):
    from scipy.optimize import minimize
    r = minimize(_FIT[0], x0, method="L-BFGS-B", bounds=_FIT[1], options={"maxiter": 200})
    return float(r.fun), r.x


def _refine_arm(S, f, x0, target=None, g=None, other=None, last=None, g_weight=1.0, hum_out=HUMERUS_OUT):
    """An arm's angles near x0 (the stages' angles splined to this frame), moved only as far as needed to put the
    hand on its target (a handle or a paddle's shaft), the racket along g, and the arm clear of the body and
    the other hand. It starts from the previous frame's angles (last) and is kept near them too, so it stays
    with them from frame to frame: started afresh each frame it had found another way to hold the handle and
    turned the forearm half round in a frame."""
    from scipy.optimize import minimize
    x0 = np.asarray(x0, dtype=float)
    if last is None:
        cost = lambda x: _arm_cost(S, f, x, target, g, x0, ARM_SCALE * 0.5, other, g_weight)
        start = x0
    else:
        last = np.asarray(last, dtype=float)
        cost = lambda x: _arm_cost(S, f, x, target, g, x0, ARM_SCALE * 0.5, other, g_weight) + float(np.sum(((x - last) / (ARM_SCALE * 0.25)) ** 2))
        start = last
    return minimize(cost, start, method="L-BFGS-B", bounds=arm_bounds(S, hum_out), options={"maxiter": 80}).x


SOLVE_N = 64  # frames a stroke's arms are solved at; a clip sampled finer (SAMPLES) splines their angles between
HANDLE_GAP = 0.13  # the top hand on the handle, this far up it from the bottom hand (at 0.11 its fingers met the
# bottom wrist for a frame as the racket turned)


def _racket_solve(keys, body=None, params=None, prop=None):
    """A whole stroke, both arms driven by their joints (_fk_arm), so that each moves as an arm moves (owner,
    2026-10-09: "the arms and rackets are twisting in a way which is impossible"). At each stage each arm's
    joint angles are fitted (_fit_arm): the racket hand to the stage's hand and racket; the other hand on the
    handle above it when both hold the racket, else to its own stage's place; on a kayak paddle each hand to
    its place on the shaft. Between stages every joint follows a loop spline within its range, so the racket
    turns as the arm carries it. A hand that must stay on something (the top hand on the handle, both hands on a
    paddle) is then kept there frame by frame (_refine_arm), as is any arm that would touch the body or the
    other hand, each moved as little as it can be from its splined angles. `body` builds a frame from
    `params(keys, t)` (a racket stroke's own by default; the kayak stroke has its own)."""
    base, params = body or _racket_body, params or _racket_params
    hum_out = keys[0][1].get("hum_out", HUMERUS_OUT)  # how far out this stroke turns the upper arm
    pinned = base is not _racket_body  # both hands on a prop that has its own path (a paddle, a two-hander's racket)
    kayak = base is _kayak_body  # and the second half cycle the mirror of the first
    global HELD
    HELD = "bar" if kayak else "handle"

    def body(**kw):
        f = base(**kw)
        f["prop"] = prop  # what the right hand holds, kept out of the body (_prop_points)
        return f

    def left_goal(f, qR):
        """Where the left hand goes and the racket's way for it: on the handle above the right hand when it
        holds the racket (how much it holds: l_holds), else its own place."""
        if pinned:  # its body asks for both grips on the shaft
            return f["hand_L"], f["g"]["L"], 1.0
        w = f["l_holds"]
        rd = _racket_way("R", qR)
        handle = _grip_point("R", qR, qR["_wrist"]) + rd * HANDLE_GAP
        f["grips"] = {"L": w}
        return f["hand_L"] + (handle - f["hand_L"]) * w, rd, w

    # the stages (of a mirrored cycle the first half's; the second half is theirs, side for side)
    fitted, prev = [], {"R": None, "L": None}
    half = len(keys) // 2
    other_side = lambda x: tuple(x[:6]) + (-x[6],)  # one arm's angles as the other's (_fk_arm; arm_bounds)
    for j, (tk, k) in enumerate(keys):
        if kayak and half <= j < 2 * half:
            twin = fitted[j - half][1]
            fitted.append((tk, dict(k, r_arm=other_side(twin["l_arm"]), l_arm=other_side(twin["r_arm"]))))
            continue
        if j == len(keys) - 1 and abs(tk - 1.0) < 1e-9 and k == keys[0][1]:
            fitted.append((tk, dict(k, r_arm=fitted[0][1]["r_arm"], l_arm=fitted[0][1]["l_arm"])))
            continue
        f = body(**params(keys, tk))
        xR = _fit_arm("R", f, f["hand_R"], f["g"]["R"], prev["R"], seed=j, pose=k.get("r_pose"), hum_out=hum_out)
        qR, _, wrR = _fk_arm("R", f, *xR)
        qR["_wrist"] = wrR
        tL, gL, w = left_goal(f, qR)
        xL = _fit_arm("L", f, tL, gL, prev["L"], seed=100 + j, other=qR, g_weight=w, hum_out=hum_out)
        prev = {"R": xR, "L": xL}
        fitted.append((tk, dict(k, r_arm=tuple(round(float(v), 2) for v in xR), l_arm=tuple(round(float(v), 2) for v in xL))))
    # every frame
    # Every frame refined, so a correction never switches on or off between two frames, and round the loop twice,
    # the second time starting from where the first ended, so that the last frame meets the first.
    lastR = lastL = None
    M = SOLVE_N
    for rnd in range(3 if kayak else 2):
        xs = []
        for i in range(M // 2 if kayak else M):
            f = body(**params(fitted, i / M))
            # a racket arm has nothing to stay on: it follows its own splined angles (already continuous), moved only
            # to keep clear; held to its previous frame as well, it lagged its own swing, and at a serve's contact
            # the racket was still level when it should have been upright
            xR = _refine_arm("R", f, f["r_arm"], f["hand_R"] if pinned else None, f["g"]["R"] if pinned else None, last=lastR if pinned else None, hum_out=hum_out)
            qR, _, wrR = _fk_arm("R", f, *xR)
            lastR = xR
            qR["_wrist"] = wrR
            tL, gL, w = left_goal(f, qR)
            # the left hand eases onto and off the handle: its pull toward the handle and the racket's way grow
            # with how much it holds (switched on whole, they had turned the arm 40 degrees in a frame)
            xL = _refine_arm("L", f, f["l_arm"], tL, gL, other=qR, last=lastL, g_weight=w, hum_out=hum_out)
            lastL = xL
            xs.append((xR, xL))
        if kayak:  # the next half cycle starts where this one ends, the sides changed over
            lastR, lastL = np.array(other_side(xs[-1][1])), np.array(other_side(xs[-1][0]))
            xs += [(other_side(xL), other_side(xR)) for xR, xL in xs]
    # the joint angles smoothed a little round the loop (a frame either way), so an arm letting go of a limit it
    # was held against (the top hand on a turning handle) does so over a few frames, not one
    XR = _cyc_smooth(np.array([x[0] for x in xs]), 1.0)
    XL = _cyc_smooth(np.array([x[1] for x in xs]), 1.0)
    from scipy.interpolate import CubicSpline
    round_loop = lambda X: CubicSpline(np.arange(M + 1) / M, np.vstack([X, X[:1]]), bc_type="periodic")
    XR, XL = round_loop(XR), round_loop(XL)
    out = []
    for i in range(N):
        f = body(**params(fitted, i / N))
        qR, _, _ = _fk_arm("R", f, *XR(i / N))
        qL, _, _ = _fk_arm("L", f, *XL(i / N))
        q = dict(f["q"])
        q.update(qR)
        q.update(qL)
        out.append({"root": [round(float(v), 4) for v in f["root"]], "q": q})
    RACKET_DEBUG[repr(keys)] = {"keys": fitted}
    HELD = "handle"
    return out


RACKET_DEBUG = {}  # the last solve's working, for probes


def _racket_local(S):
    """The handle's way in a hand's own (design) frame, as the closed hand holds it and NativeFigure draws it: out
    of the thumb side, diagonally across the palm (grips.json; the left hand's the mirror)."""
    a = np.array(GRIP[HELD]["design"]["axis"])
    return a if S == "R" else a * [-1, 1, 1]


def _racket_way(S, q):
    """Where a hand's racket points, as the hand holds it (_racket_local)."""
    return _qmat(q["hand." + S]) @ _racket_local(S)


def key(yaw, lean, thigh, shin, r_hand, l_hand, head, r_bend=(-0.6, -1.0, -0.4), l_bend=(0.6, -1.0, -0.4), both=0.0, hip_yaw=0.4, r_arm=None, r_pose=None):
    """A stroke stage as parameters for _racket_body. `r_arm` gives the racket arm as joint angles (_fk_arm), and
    then r_hand and head only guide the left hand and the stage's racket for it."""
    k = dict(yaw_deg=yaw, lean_deg=lean, thigh_deg=thigh, shin_deg=shin, r_hand=tuple(r_hand), l_hand=tuple(l_hand), head=tuple(head), r_bend=tuple(r_bend), l_bend=tuple(l_bend), both=float(both), hip_yaw=hip_yaw)
    if r_arm is not None:
        k["r_arm"] = tuple(float(v) for v in r_arm)
    if r_pose is not None:  # how the racket arm's joints are used at this stage (_fit_arm's pose), not splined
        k["r_pose"] = r_pose
    return k


def loop_spline(keys, t, monotone=False):
    """A cubic through (t, value) keys from t=0 to t=1 that loops: the velocity carries on through every key
    and round the loop (Bessel tangents from each key's neighbours, or with `monotone` the Fritsch-Butland
    ones, for a value that only ever grows). Unlike `splined` it does not stop at a key where a value turns
    back: a stroke's hand turns back at contact in one coordinate or another, and stopping there slowed the
    swing at the very moment it should be fastest (owner, 2026-10-07: the swings were not uniform)."""
    ts = [k[0] for k in keys]
    vs = [k[1] for k in keys]
    n = len(keys)
    h = [ts[i + 1] - ts[i] for i in range(n - 1)]
    d = [(vs[i + 1] - vs[i]) / h[i] if h[i] > 0 else 0.0 for i in range(n - 1)]
    m = [0.0] * n

    def tangent(d0, d1, h0, h1):
        if not monotone:
            return (h1 * d0 + h0 * d1) / (h0 + h1)
        if d0 * d1 <= 0:
            return 0.0
        w1, w2 = 2 * h1 + h0, h1 + 2 * h0
        return (w1 + w2) / (w1 / d0 + w2 / d1)

    for i in range(1, n - 1):
        m[i] = tangent(d[i - 1], d[i], h[i - 1], h[i])
    m[0] = m[n - 1] = tangent(d[n - 2], d[0], h[n - 2], h[0])  # round the loop: the last segment meets the first
    t = min(max(t, ts[0]), ts[-1])
    for i in range(n - 1):
        if t <= ts[i + 1] or i == n - 2:
            u = (t - ts[i]) / h[i]
            h00, h10, h01, h11 = 2 * u**3 - 3 * u**2 + 1, u**3 - 2 * u**2 + u, -2 * u**3 + 3 * u**2, u**3 - u**2
            return h00 * vs[i] + h10 * m[i] * h[i] + h01 * vs[i + 1] + h11 * m[i + 1] * h[i]
    return vs[-1]


def _racket_params(keys, t):
    """The stage parameters at t, on loop splines through the stages (a stroke starts and ends at the same
    stage). The racket follows as a direction (from the stage's hand to its head), not as a head position: a
    head splined on its own passed close by the hand and the racket spun round it in a few frames (owner,
    2026-10-07)."""
    params = {}
    for n, v0 in keys[0][1].items():
        if n == "r_pose":  # a stage's guide for the fit (_fit_arm), not a parameter that moves
            continue
        if isinstance(v0, tuple):
            params[n] = tuple(loop_spline([(tk, d[n][i]) for tk, d in keys], t) for i in range(len(v0)))
        else:
            params[n] = loop_spline([(tk, d[n]) for tk, d in keys], t)
    params["both"] = min(1.0, max(0.0, params["both"]))
    for n in ("r_arm", "l_arm"):  # each joint kept within its range where the spline overshoots between stages
        if n in params:
            params[n] = tuple(float(np.clip(v, lo, hi)) for v, (lo, hi) in zip(params[n], arm_bounds(n[0].upper(), params.get("hum_out", HUMERUS_OUT))))
    # The direction turns along great-circle arcs from stage to stage, the angle turned so far splined in time,
    # so the racket turns at a steady rate through each arc and without a stop at the stages it passes;
    # splining the direction's components instead shrank it to nothing between stages 130-160 degrees apart.
    dirs = []
    for tk, d in keys:
        v = np.asarray(d["head"], dtype=float) - np.asarray(d["r_hand"], dtype=float)
        dirs.append(v / float(np.linalg.norm(v)))
    arcs = [math.acos(max(-1.0, min(1.0, float(np.dot(dirs[i], dirs[i + 1]))))) for i in range(len(dirs) - 1)]
    cum = [0.0]
    for a in arcs:
        cum.append(cum[-1] + a)
    turned = loop_spline([(keys[i][0], cum[i]) for i in range(len(keys))], t, monotone=True)
    turned = min(max(turned, 0.0), cum[-1])
    j = 0
    while j < len(arcs) - 1 and turned > cum[j + 1]:
        j += 1
    u = 0.0 if arcs[j] < 1e-9 else min(1.0, max(0.0, (turned - cum[j]) / arcs[j]))
    a, b = dirs[j], dirs[j + 1]
    if arcs[j] < 1e-6:
        v = a
    else:
        v = (math.sin((1 - u) * arcs[j]) * a + math.sin(u * arcs[j]) * b) / math.sin(arcs[j])
    params["rdir"] = tuple(float(x) for x in v)
    return params


_racket_cache = {}


def racket_flow(keys, t, body=None, params=None, prop="racket"):
    """The stroke at t, from the stroke solved as a whole (_racket_solve, once per stroke): the parameters follow
    splines through the stages, the pose is rebuilt at each frame so the arms clear the body between the stages
    as well as at them, and every correction is made over the loop so that nothing jumps between frames."""
    k = repr(keys) + repr(prop)
    if k not in _racket_cache:
        _racket_cache[k] = _racket_solve(keys, body, params, None if body is not None else prop)
    frames = _racket_cache[k]
    x = (t % 1.0) * N
    i = int(math.floor(x + 1e-9)) % N
    f = x - math.floor(x + 1e-9)
    if f < 1e-6:
        return frames[i]
    a, b = frames[i], frames[(i + 1) % N]
    return {"root": [round(float(u + (v - u) * f), 4) for u, v in zip(a["root"], b["root"])], "q": {n: q_slerp(a["q"][n], b["q"][n], f) for n in a["q"]}}


def ready_key(thigh=-18, shin=18, head=(0.14, 0.26, 0.36)):
    """The ready position: knees soft, the racket held up in front with both hands."""
    return key(0, 6, thigh, shin, (0.10, -0.16, 0.30), (0.0, -0.18, 0.32), head, r_bend=(-0.7, -1.0, -0.2), l_bend=(0.7, -1.0, -0.2), both=1)


TWO = dict(r_bend=(0.6, -1.0, -0.4), l_bend=(0.8, -1.0, -0.2), both=1)


def tennis_forehand_sample(t):
    """A topspin forehand, traced from the owner's motion-capture playback (001_Basic_forehand.mp4, 2026-09-22):
    the racket held up in front at the ready with both hands; the elbow bends and the racket head drops low
    behind the right hip as the shoulders turn, the free arm reaching out toward the net; the arm straightens
    and swings low to high to a contact out in front at hip height, the racket pointing out to the right; the
    follow-through wraps across in front of the chest to finish beside the left shoulder, the racket over it."""
    return racket_flow([
        (0, ready_key()),
        (0.14, key(-35, 7, -19, 19, (-0.18, -0.12, 0.10), (0.30, -0.16, 0.30), (-0.30, 0.30, -0.20), r_bend=(-0.9, -0.6, 0.0))),  # the unit turn: the racket head up, going back
        (0.28, key(-60, 8, -20, 20, (-0.30, -0.24, -0.18), (0.50, -0.14, 0.26), (-0.42, -0.29, -0.73), r_bend=(-1.0, -0.4, 0.1))),  # low behind the hip
        (0.42, key(-30, 10, -22, 22, (-0.30, -0.44, 0.0), (0.36, -0.20, 0.30), (-0.52, -0.60, -0.36))),  # the racket drops
        (0.52, key(5, 8, -18, 18, (-0.30, -0.32, 0.46), (0.06, -0.22, 0.22), (-0.73, -0.30, 0.54))),  # contact
        (0.64, key(40, 6, -15, 15, (0.30, -0.06, 0.32), (0.05, -0.20, 0.22), (0.42, 0.30, 0.60), r_bend=(0.2, -1.0, 0.2))),
        (0.78, key(30, 6, -15, 15, (0.28, 0.02, 0.24), (0.05, -0.20, 0.22), (0.34, 0.32, -0.16), r_bend=(0.2, -1.0, 0.2))),  # the finish
        (1, ready_key()),
    ], t)


# The two-handed backhand (rebuilt 2026-12-23). The racket has its own path, in the court's frame (x left, y up, z to
# the net), and both hands stay where they hold it; the arms are solved to it. Driven by the right arm's joints, as the
# one-handed strokes are, the racket went where that arm took it and the left hand chased the handle: its wrist bent
# 79 degrees and the finish stopped in front of the face.
# t, trunk's yaw and lean, knee bend, the right hand's grip, the racket's way from the hand to its head, its face
BACKHAND = [
    (0.0, 0, 6, 18, (0.00, 1.07, 0.38), (0.20, 0.80, 0.55), (-1.0, 0.1, 0.2)),  # ready
    (0.18, 48, 7, 20, (0.24, 1.10, 0.27), (0.50, 0.80, -0.20), (0.1, 0.2, 0.95)),  # the unit turn, the head still up
    (0.32, 72, 8, 23, (0.38, 1.00, 0.08), (0.35, 0.15, -0.92), (0.80, 0.45, 0.35)),  # taken back by the left hip
    (0.43, 60, 10, 26, (0.36, 0.86, 0.12), (0.35, -0.55, -0.75), (0.93, 0.1, 0.3)),  # the head dropped below the ball
    (0.53, 18, 8, 20, (0.25, 0.90, 0.44), (0.95, -0.18, 0.22), (-0.20, -0.05, 0.98)),  # contact, out in front
    (0.61, -8, 6, 16, (0.05, 1.12, 0.52), (0.45, 0.50, 0.74), (-0.85, 0.0, 0.50)),  # through the ball and up
    (0.69, -30, 5, 15, (-0.17, 1.36, 0.36), (0.0, 0.99, 0.12), (-0.92, -0.1, 0.40)),
    (0.78, -38, 5, 15, (-0.22, 1.42, 0.27), (-0.04, 0.95, -0.27), (-0.80, -0.45, 0.30)),  # the finish, over the right shoulder
    (0.90, -14, 6, 17, (-0.09, 1.22, 0.36), (0.0, 0.95, 0.22), (-0.98, -0.05, 0.25)),  # and back to ready
]


def _backhand_path(stages):
    """The stages on one curve round the loop whose speed and its rate of change both carry on through every stage."""
    from scipy.interpolate import CubicSpline
    unit = lambda v: np.array(v) / float(np.linalg.norm(v))
    rows = [np.concatenate([k[1:4], k[4], unit(k[5]), unit(k[6])]) for k in stages]
    return CubicSpline([k[0] for k in stages] + [1.0], np.array(rows + rows[:1]), bc_type="periodic")


def _backhand_params(keys, t):
    v = BACKHAND_PATH[0](t % 1.0)
    d = v[6:9] / float(np.linalg.norm(v[6:9]))
    n = v[9:12] - d * float(v[9:12] @ d)
    params = dict(yaw_deg=float(v[0]), lean_deg=float(v[1]), knee=float(v[2]), grip=v[3:6], way=d, face=n / float(np.linalg.norm(n)))
    for a in ("r_arm", "l_arm"):
        if a in keys[0][1]:
            x = [loop_spline([(tk, k[a][i]) for tk, k in keys], t) for i in range(7)]
            params[a] = tuple(float(np.clip(u, lo, hi)) for u, (lo, hi) in zip(x, arm_bounds(a[0].upper())))
    return params


BACKHAND_PATH = []  # the path of the stroke being solved
BACKHAND_ROLL = {}  # each hand's place round the handle (_grip_roll), once chosen


def _backhand_body(yaw_deg, lean_deg, knee, grip, way, face, r_arm=None, l_arm=None):
    f = _racket_body(yaw_deg, lean_deg, -knee, knee, (0, 0, 0), (0, 0, 0), rdir=(0, 0, 1))
    f.update(hand_R=grip, hand_L=grip + way * HANDLE_GAP, g={"R": way, "L": way}, r=way, r_arm=r_arm, l_arm=l_arm,
             grips={"R": 1.0, "L": 1.0}, l_holds=1.0, face=(face, BACKHAND_ROLL), elbows_below=80.0)
    return f


def _choose_roll(keys):
    """Each hand's one place round the handle: what its arm would choose at contact and through the swing, left free."""
    prev = {"R": None, "L": None}
    at = {"R": [], "L": []}
    for tk in (0.32, 0.43, 0.53, 0.61, 0.69):
        f = _backhand_body(**_backhand_params(keys, tk))
        for S in "RL":
            prev[S] = _fit_arm(S, f, f["hand_" + S], f["g"][S], prev[S], seed=int(tk * 100))
            at[S].append(_grip_roll(S, _fk_arm(S, f, *prev[S])[0], f["face"][0]))
    print("free rolls", {S: np.round(v) for S, v in at.items()})
    w = np.array([1.0, 1.0, 2.0, 1.0, 1.0])
    for S in "RL":
        a = np.radians(at[S])
        BACKHAND_ROLL[S] = math.degrees(math.atan2(float(w @ np.sin(a)), float(w @ np.cos(a))))
    print("rolls", BACKHAND_ROLL)


def tennis_backhand_sample(t):
    """A two-handed backhand: the unit turn to the left with the racket head still up, the hands taken back by the
    left hip and the head dropped behind and below the ball; the swing low to high to a contact out in front of the
    left hip with the racket pointing out to the left and its face to the net; through the ball, and the finish over
    the right shoulder with the racket down the back."""
    return _two_hander(BACKHAND, t)


def _two_hander(stages, t):
    keys = [(k[0], {}) for k in stages] + [(1.0, {})]
    if not BACKHAND_PATH:
        BACKHAND_PATH.append(_backhand_path(stages))
        _choose_roll(keys)
    return racket_flow(keys, t, body=_backhand_body, params=_backhand_params)


def tennis_serve_sample(t):
    """A flat serve: sideways to the net, the toss arm rises straight as the racket arm comes up to the trophy
    position with the knees bent; the racket drops behind the back as the legs drive up; contact with the arm
    fully extended above the head; the racket follows through forward and down across the body to the opposite
    hip. The racket is fastest at contact: a stage just after it (the arm still long, the forearm turning palm
    down, the racket driving forward and down) keeps the swing going through the ball, where with the next stage
    twice as far off the racket had peaked behind the head and slowed into contact (owner, 2026-10-11: the racket
    did not move realistically). Each stage also says how the arm's joints are used there (r_pose: the upper arm
    turning out to its furthest as the racket drops, then in through contact; the forearm turning palm down
    through contact and after; the elbow straightening into the ball), so that the arm chosen to put the racket
    at each stage moves as a server's does and the racket accelerates into the ball. The toss arm folds across the
    front of the body after the toss, not against the chest."""
    return racket_flow([(tk, dict(k, hum_out=SERVE_HUMERUS_OUT)) for tk, k in [
        (0, key(-60, 4, -8, 8, (-0.10, -0.42, 0.28), (0.02, -0.42, 0.32), (0.02, -0.62, 0.66))),
        (0.25, key(-60, -8, -30, 30, (-0.27, 0.32, -0.14), (0.06, 0.52, 0.12), (-0.20, 0.72, -0.42), r_bend=(-1.0, 0.2, -0.6), l_bend=(0.6, -0.2, -1.0), r_pose=(None, None, 60, 100, 0, -20, None))),  # the trophy
        (0.42, key(-45, -6, -14, 14, (-0.17, 0.15, -0.28), (0.08, 0.30, 0.10), (0.0, -0.30, -0.42), r_bend=(-1.0, 0.8, -0.3), l_bend=(0.6, -0.5, -1.0), r_pose=(None, None, 120, 105, -20, -45, None))),  # the drop: furthest out
        (0.5, key(-10, 6, -2, 2, (-0.06, 0.50, 0.16), (0.08, -0.18, 0.24), (0.0, 0.94, 0.26), r_bend=(-1.0, 0.2, -0.5), r_pose=(None, None, 20, 15, 20, -15, None))),  # contact: turning in, palm turning down
        (0.57, key(5, 18, -6, 6, (0.02, 0.0, 0.52), (0.10, -0.24, 0.26), (0.18, -0.36, 0.98), r_bend=(-0.6, -0.6, -0.5), r_pose=(None, None, -30, 25, 60, 5, None))),  # just past the ball
        (0.72, key(15, 26, -10, 10, (0.20, -0.33, 0.32), (0.10, -0.28, 0.24), (0.52, -0.62, 0.52), r_bend=(0.3, -0.6, -1.0), r_pose=(None, None, -60, 40, 75, None, None))),
        (0.86, key(-25, 12, -10, 10, (-0.16, -0.42, 0.18), (0.06, -0.36, 0.24), (-0.10, -0.66, 0.50))),  # the recovery comes down the right side
        (1, key(-60, 4, -8, 8, (-0.10, -0.42, 0.28), (0.02, -0.42, 0.32), (0.02, -0.62, 0.66))),
    ]], t)


def pickleball_forehand_sample(t):
    """A pickleball forehand drive: a short backswing with the paddle pointed at the side wall, a low knee bend,
    a compact low-to-high swing to a contact out in front at waist height, the follow-through to the opposite
    shoulder, in front of the chest."""
    ready = ready_key(-28, 28, head=(0.14, 0.20, 0.36))
    return racket_flow([
        (0, ready),
        (0.15, key(-28, 9, -31, 31, (-0.20, -0.18, 0.12), (0.22, -0.18, 0.26), (-0.30, 0.10, 0.07), r_bend=(-0.9, -0.6, 0.0))),  # the unit turn: paddle head up, going back
        (0.3, key(-50, 10, -34, 34, (-0.32, -0.30, -0.12), (0.34, -0.16, 0.18), (-0.62, -0.28, -0.18))),  # the paddle at the side wall, about level
        (0.5, key(0, 8, -30, 30, (-0.26, -0.36, 0.42), (0.06, -0.28, 0.20), (-0.58, -0.36, 0.50))),
        (0.7, key(35, 6, -24, 24, (0.22, 0.04, 0.30), (0.05, -0.24, 0.20), (0.32, 0.30, 0.48), r_bend=(0.2, -1.0, -0.6))),
        (1, ready),
    ], t, prop="paddle")


# Pickleball's: the same stroke made small, since the ball is slow and the kitchen line near: the paddle back no
# further than the hip, contact out in front, the finish at the shoulder.
PICKLE_BACKHAND = [
    (0.0, 0, 9, 24, (0.00, 0.98, 0.40), (0.22, 0.72, 0.62), (-1.0, 0.1, 0.2)),
    (0.18, 34, 10, 26, (0.20, 0.96, 0.32), (0.66, 0.70, -0.05), (0.0, 0.1, 0.99)),
    (0.32, 52, 11, 28, (0.31, 0.88, 0.20), (0.62, 0.05, -0.76), (0.70, 0.35, 0.55)),
    (0.43, 42, 12, 29, (0.29, 0.79, 0.24), (0.62, -0.45, -0.60), (0.72, 0.05, 0.65)),
    (0.53, 12, 10, 25, (0.20, 0.83, 0.47), (0.94, -0.16, 0.28), (-0.25, -0.05, 0.97)),
    (0.62, -10, 9, 22, (0.02, 1.02, 0.50), (0.45, 0.45, 0.77), (-0.85, 0.0, 0.50)),
    (0.72, -26, 8, 21, (-0.16, 1.20, 0.38), (-0.12, 0.92, 0.36), (-0.95, -0.1, 0.25)),
    (0.86, -12, 8, 22, (-0.08, 1.10, 0.40), (-0.02, 0.90, 0.42), (-0.98, 0.0, 0.2)),
]


def pickleball_backhand_sample(t):
    """A two-handed backhand drive: a short unit turn to the left, the paddle back by the hip and just below the ball,
    a compact swing to a contact out in front, the finish at the right shoulder."""
    return _two_hander(PICKLE_BACKHAND, t)


def pickleball_serve_sample(t):
    """A pickleball serve: sideways to the net, the ball held out in front by the free hand; the paddle swings
    back low and forward in an underhand arc to a contact below the waist in front of the body, finishing with
    the hand in line with the opposite shoulder."""
    stance = key(-45, 6, -12, 12, (-0.10, -0.46, 0.10), (0.06, -0.34, 0.36), (-0.14, -0.76, 0.22))
    return racket_flow([
        (0, stance),
        (0.3, key(-55, 8, -16, 16, (-0.20, -0.46, -0.30), (0.06, -0.34, 0.36), (-0.26, -0.70, -0.56), r_bend=(-0.8, -0.6, 0.4))),
        (0.5, key(-10, 8, -12, 12, (-0.14, -0.50, 0.34), (0.10, -0.30, 0.14), (-0.28, -0.60, 0.62), r_bend=(-0.8, -0.6, -0.3))),
        (0.72, key(15, 6, -8, 8, (0.20, -0.06, 0.40), (0.08, -0.30, 0.14), (0.36, 0.20, 0.56), r_bend=(-0.6, -0.6, -0.6))),
        (1, stance),
    ], t, prop="paddle")


# ---------- wall angel (owner, 2026-10-02) ----------
# Back, hips and head against a wall behind the figure, the feet a hand-span out with soft knees; the arms slide
# from a V overhead down to a W (elbows a little below the shoulders, forearms upright), hold, and back up. The
# backs of the arms stay on the wall, so the upper arm runs back from the shoulder to the wall plane and the
# forearm lies in it. Contact was checked by reading the skinned vertices' depth in the scene (2026-10-02).
WALL_BACK = 0.122  # the body's back surface behind the hip joints, in this pose (measured in the scene)
ARM_HALF = 0.072  # the upper arm's depth behind its bone axis (deltoid and triceps), measured in the scene
FORE_HALF = 0.040  # the forearm's
FEET_OUT = 0.12  # the ankles this far forward of where they stand at rest


def wall_angel_geometry():
    hip_mid = (rig["hip.l"] + rig["hip.r"]) / 2
    wall_z = float(hip_mid[2]) - WALL_BACK
    return hip_mid, wall_z


def wall_angel_stage(theta_deg, phi_deg):
    """theta: the upper arm's abduction from hanging (90 is level), phi: the forearm's (180 is straight up)."""
    q = all_ident()
    hip_mid, wall_z = wall_angel_geometry()
    hip = hip_mid + np.array([0.0, -0.03, 0.0])  # the soft knees lower the hips a little down the wall
    root, pelvis_pos = root_for_hip(hip, IDENT)
    q["neck"], q["head"] = rx(-6 * DEG), rx(2 * DEG)  # a chin tuck, the back of the head toward the wall
    for S, side in (("L", "l"), ("R", "r")):
        hip_side = hip_from(pelvis_pos, IDENT, side)
        ankle = rig["ankle." + side] + np.array([0.0, 0.0, FEET_OUT])
        th, sh, _ = two_link(hip_side, ankle, L_THIGH, L_SHIN, bend_forward=True)
        q["thigh." + S], q["shin." + S], q["foot." + S] = rx(th), rx(sh), IDENT
    z_arm = wall_z + ARM_HALF
    for S, side, sgn in (("L", "l", 1.0), ("R", "r", -1.0)):
        shoulder = shoulder_from(pelvis_pos, IDENT, side)
        back = min(max((float(shoulder[2]) - z_arm) / L_UPPER, 0.0), 0.8)
        c = math.sqrt(1.0 - back * back)
        th = theta_deg * DEG
        u = np.array([sgn * math.sin(th) * c, -math.cos(th) * c, -back])  # out to the side and back to the wall
        ph = phi_deg * DEG
        back_f = min(max((z_arm - (wall_z + FORE_HALF)) / L_FORE, 0.0), 0.6)  # the thinner forearm leans back onto the wall
        cf = math.sqrt(1.0 - back_f * back_f)
        f = np.array([sgn * math.sin(ph) * cf, -math.cos(ph) * cf, -back_f])
        # The humerus is turned out so its front faces up and in (perpendicular to it in the frontal plane); the
        # forearm and hand turn the palm forward, the back of the hand to the wall.
        front_u = np.array([sgn * math.cos(th), math.sin(th), 0.0])
        q["upper_arm." + S] = aim(u, front_u)
        q["forearm." + S] = q["hand." + S] = q["fingers." + S] = aim(f, np.array([0.0, 0.0, 1.0]))
    return {"root": [round(float(v), 4) for v in root], "q": q}


def wall_angel_sample(t):
    """From the V overhead, slide down to the W (t 0.4), hold, and slide back up to the V."""
    theta = keyed([(0, 150), (0.4, 80), (0.6, 80), (1, 150)], t)
    phi = keyed([(0, 162), (0.4, 170), (0.6, 170), (1, 162)], t)
    return wall_angel_stage(theta, phi)


def wall_angel_report():
    hip_mid, wall_z = wall_angel_geometry()
    print("wall z %.3f (hip line z %.3f)" % (wall_z, float(hip_mid[2])))
    for name, t in (("V", 0.0), ("mid", 0.2), ("W", 0.5)):
        s = wall_angel_sample(t)
        r = np.array(s["root"], float)
        pelvis = rig["pelvis"] + r
        for S, side in (("L", "l"), ("R", "r")):
            sh = pelvis + q_rot(s["q"]["spine"], rig["shoulder." + side] - rig["pelvis"])
            el = sh + q_rot(s["q"]["upper_arm." + S], DOWN * L_UPPER)
            ha = el + q_rot(s["q"]["forearm." + S], DOWN * L_FORE)
            palm = q_rot(s["q"]["hand." + S], np.array([0.0, 0.0, 1.0]))
            print("  %-3s %s shoulder z %.3f elbow %s hand %s palm %s" % (name, S, sh[2], np.round(el, 3), np.round(ha, 3), np.round(palm, 2)))


# ---------- Copenhagen plank (owner, 2026-10-04) ----------
# A side plank on the left forearm with the right (top) ankle on a bench: from lying on the side with the hips
# on the floor, the hips lift until the body is one straight line and the bottom leg rises to touch the
# underside of the bench; held; lowered. Lying on the left side with the head toward +x, as the side plank.
# Everything is solved from the geometry: the trunk tilt that keeps the lower shoulder propped over the elbow,
# the hip x that puts the straight top leg's ankle on the bench, and the hip height where trunk and top leg
# make one line.
COPEN_X = -0.45  # the bench's x: the top ankle rests on it
COPEN_SHOULDER_Y = 0.04 + L_UPPER  # the lower shoulder over the elbow on the floor
COPEN_LEG = L_THIGH + L_SHIN
_copen_cache = {}


def copen_roll(a):
    return q_axis([0, 0, 1], -(90 * DEG - a))  # lying on the left side, rising by a toward the head


def copen_body(hip_y):
    key = round(hip_y, 5)
    if key in _copen_cache:
        return _copen_cache[key]
    mid = (rig["hip.l"] + rig["hip.r"]) / 2

    def sh_y(a):
        q = copen_roll(a)
        _, pp = root_for_hip(np.array([0.0, hip_y, 0.0]), q)
        return float(shoulder_from(pp, q, "l")[1])

    lo, hi = -40 * DEG, 70 * DEG  # the shoulder rises with the tilt: bisect
    for _ in range(50):
        m_ = (lo + hi) / 2
        if sh_y(m_) < COPEN_SHOULDER_Y:
            lo = m_
        else:
            hi = m_
    a = (lo + hi) / 2
    q = copen_roll(a)
    off_r = q_rot(q, rig["hip.r"] - mid)
    B = np.array([COPEN_X, BENCH_TOP + 0.05, 0.0])  # the top ankle on the bench
    dy = B[1] - (hip_y + off_r[1])
    hip_x = B[0] + math.sqrt(max(COPEN_LEG ** 2 - dy * dy, 0.0)) - off_r[0]
    res = (a, q, np.array([hip_x, hip_y, 0.0]), B, off_r)
    _copen_cache[key] = res
    return res


def copen_heights():
    """The hip height lying on the side (the lower hip 0.10 above the floor) and in the plank (one line)."""
    if "heights" in _copen_cache:
        return _copen_cache["heights"]
    mid = (rig["hip.l"] + rig["hip.r"]) / 2
    y0 = 0.2
    for _ in range(4):
        a, q, hip, B, off_r = copen_body(y0)
        y0 = 0.10 - float(q_rot(q, rig["hip.l"] - mid)[1])
    best = None
    for i in range(0, 161):
        y = 0.15 + i * 0.004
        a, q, hip, B, off_r = copen_body(y)
        rh = hip + off_r
        leg_a = math.atan2(rh[1] - B[1], rh[0] - B[0])
        err = abs(leg_a - a)
        if best is None or err < best[0]:
            best = (err, y)
    _copen_cache["heights"] = (y0, best[1])
    return y0, best[1]


def copenhagen_sample(t):
    y0, y1 = copen_heights()
    f = envelope(t)
    a, q_tr, hip, B, _ = copen_body(y0 + (y1 - y0) * f)
    root, pelvis_pos = root_for_hip(hip, q_tr)
    q = all_ident()
    for b in ("pelvis", "spine", "neck", "head"):
        q[b] = q_tr
    front = np.array([0.0, 0.0, 1.0])
    rh = hip_from(pelvis_pos, q_tr, "r")
    lh = hip_from(pelvis_pos, q_tr, "l")
    floor_pt = np.array([COPEN_X - 0.04, 0.08, 0.0])  # the bottom leg resting on the floor under the bench
    under = np.array([COPEN_X, BENCH_TOP - 0.06 - 0.05, 0.0])  # touching the underside of the bench top
    target = floor_pt + (under - floor_pt) * f
    qr, ql = aim(B - rh, front), aim(target - lh, front)
    q["thigh.R"] = q["shin.R"] = q["foot.R"] = qr
    q["thigh.L"] = q["shin.L"] = q["foot.L"] = ql
    q["upper_arm.L"] = IDENT  # straight down from the shoulder to the elbow on the floor
    q["forearm.L"] = q["hand.L"] = q["fingers.L"] = qmul(rx(-90 * DEG), PRONATE)  # along the floor in front, palm down
    body = np.array([math.cos(a), math.sin(a), 0.0])
    q["upper_arm.R"] = q["forearm.R"] = q["hand.R"] = q["fingers.R"] = aim(-body + np.array([0.0, 0.0, 0.18]), np.array([0.0, -1.0, 0.0]))  # the top hand on the hip
    return {"root": [round(float(v), 4) for v in root], "q": q}


def copenhagen_report():
    y0, y1 = copen_heights()
    print("hips: lying %.3f, plank %.3f; bench x %.2f top %.2f" % (y0, y1, COPEN_X, BENCH_TOP))
    for name, t in (("lying", 0.0), ("plank", 0.55)):
        s = copenhagen_sample(t)
        r = np.array(s["root"], float)
        pelvis = rig["pelvis"] + r
        out = []
        for S, side in (("L", "l"), ("R", "r")):
            hp = pelvis + q_rot(s["q"]["pelvis"], rig["hip." + side] - rig["pelvis"])
            an = hp + q_rot(s["q"]["thigh." + S], DOWN * (L_THIGH + L_SHIN))
            out.append("%s ankle %s" % (S, np.round(an, 3)))
        sh = pelvis + q_rot(s["q"]["spine"], rig["shoulder.l"] - rig["pelvis"])
        el = sh + q_rot(s["q"]["upper_arm.L"], DOWN * L_UPPER)
        print("  %-5s %s | L shoulder %s elbow %s" % (name, " | ".join(out), np.round(sh, 3), np.round(el, 3)))


# ---------- cat-cow (owner, 2026-10-04) ----------
# On hands and knees, the hands planted under the shoulders and the knees under the hips. Cow: the pelvis tips
# forward so the tail rises and the belly drops, the chest lifts, the gaze goes up. Cat: the pelvis tucks, the
# back rounds up between the shoulder blades, the chin comes to the chest. The spine bends at L5 between the
# pelvis and the chest bones, and the hands stay where they were planted.
CAT_HIP = np.array([0.0, 0.47, 0.0])
CAT_NEUTRAL = (84, 82)  # pelvis and chest angles of the neutral table: the arms near straight under the shoulders


def cat_cow_shoulder(pelvis_q, spine_q, side):
    _, pelvis_pos = root_for_hip(CAT_HIP, pelvis_q)
    l5 = pelvis_pos + q_rot(pelvis_q, rig["l5"] - rig["pelvis"])
    return l5 + q_rot(spine_q, rig["shoulder." + side] - rig["l5"])


def cat_cow_stage(pelvis_deg, spine_deg, neck_deg, head_deg):
    q = all_ident()
    qp, qs = rx(pelvis_deg * DEG), rx(spine_deg * DEG)
    root, _ = root_for_hip(CAT_HIP, qp)
    q["pelvis"], q["spine"] = qp, qs
    q["neck"], q["head"] = rx(neck_deg * DEG), rx(head_deg * DEG)
    for S in ("L", "R"):
        q["thigh." + S], q["shin." + S], q["foot." + S] = IDENT, rx(90 * DEG), rx(120 * DEG)  # knees under the hips
    for S, side in (("L", "l"), ("R", "r")):
        neutral = cat_cow_shoulder(rx(CAT_NEUTRAL[0] * DEG), rx(CAT_NEUTRAL[1] * DEG), side)
        hand = np.array([neutral[0], 0.03, neutral[2]])  # planted under the shoulders of the neutral table
        sh = cat_cow_shoulder(qp, qs, side)
        up_a, fo_a, _ = two_link(sh, hand, L_UPPER, L_FORE, bend_forward=False)
        q["upper_arm." + S], q["forearm." + S] = rx(up_a), qmul(rx(fo_a), PRONATE)
        q["hand." + S] = q["fingers." + S] = qmul(rx(-90 * DEG), PRONATE)
    return {"root": [round(float(v), 4) for v in root], "q": q}


CAT_COW = {
    # The shoulders stay near their neutral height (the arms straight, as taught): cow sways the pelvis and lifts
    # the chest a little; cat tucks the pelvis so L5 rises and the back rounds over it.
    "pelvis": [(0, 84), (0.25, 104), (0.5, 84), (0.75, 66), (1, 84)],
    "spine": [(0, 82), (0.25, 76), (0.5, 82), (0.75, 87), (1, 82)],
    "neck": [(0, 80), (0.25, 45), (0.5, 80), (0.75, 120), (1, 80)],
    "head": [(0, 88), (0.25, 40), (0.5, 88), (0.75, 135), (1, 88)],
}


def cat_cow_sample(t):
    """Neutral, into cow (t 0.25), back through neutral, into cat (0.75), and back."""
    k = lambda n: splined(CAT_COW[n], t)
    return cat_cow_stage(k("pelvis"), k("spine"), k("neck"), k("head"))


def cat_cow_report():
    for name, t in (("neutral", 0.0), ("cow", 0.25), ("cat", 0.75)):
        k = lambda n: splined(CAT_COW[n], t)
        qp, qs = rx(k("pelvis") * DEG), rx(k("spine") * DEG)
        sh = cat_cow_shoulder(qp, qs, "l")
        neutral = cat_cow_shoulder(rx(CAT_NEUTRAL[0] * DEG), rx(CAT_NEUTRAL[1] * DEG), "l")
        reach = float(np.linalg.norm(sh - np.array([neutral[0], 0.03, neutral[2]])))
        _, pelvis_pos = root_for_hip(CAT_HIP, qp)
        l5 = pelvis_pos + q_rot(qp, rig["l5"] - rig["pelvis"])
        print("  %-7s L5 y %.3f shoulder %s reach %.3f of %.3f" % (name, l5[1], np.round(sh, 3), reach, L_UPPER + L_FORE))


# ---------- dips on parallel bars ----------
# Support on locked arms with the legs hanging (knees bent back), lower
# until the upper arms are level with the elbows behind and the trunk leant
# forward, press back to the support, hold. The hands stay on the bars, held
# square across the palm, and the body's weight stays over them.
DIP_BAR = 1.30
DIP_DOWN = [(0, 0), (0.05, 0), (0.42, 1), (0.5, 1), (0.88, 0), (1, 0)]


def dips_sample(t):
    f = splined(DIP_DOWN, t)
    lean = 5 + 28 * f
    shoulders = np.array([0.0, DIP_BAR + 0.603 - 0.27 * f, 0.083 + 0.142 * f])  # over the bars, and ahead of the hands as the hips go back
    hips = shoulders - q_rot(rx(lean * DEG), np.array([0.0, L_TRUNK, 0.0]))
    arm = dict(point=(-0.27, DIP_BAR, 0.0), axis=(0, 0, 1), elbow=(-0.45, 0.1, -1.0), grip="bar")
    return gym(tuple(hips), lean, {"R": dict(angles=(8, 93, 123))}, {"R": arm}, neck=lean * 0.5, head=0)


# ---------- clamshell, lying on the right side ----------
# Body along the X axis, head toward -X, belly toward +Z (the camera), lower
# arm stretched under the head, upper hand on the floor in front. Hips bent
# 45, knees 90, feet together; the top knee opens 40 degrees by rotating the
# whole top leg about the line from its hip to its ankle, so the feet stay
# together, then closes.
CLAM_OPEN = [(0, 0), (0.05, 0), (0.42, 40), (0.58, 40), (0.95, 0), (1, 0)]
CLAM_HIP_FLEX = 45 * DEG
CLAM_KNEE = 90 * DEG


def q_axis(axis, a):
    axis = np.asarray(axis, dtype=float)
    axis = axis / np.linalg.norm(axis)
    s = math.sin(a / 2)
    return [float(axis[0] * s), float(axis[1] * s), float(axis[2] * s), math.cos(a / 2)]


def q_rot(q, v):
    """Rotate vector v by quaternion q = [x, y, z, w]."""
    x, y, z, w = q
    a, b, c = float(v[0]), float(v[1]), float(v[2])
    tx, ty, tz = 2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)
    return np.array([a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx])


def cross(a, b):
    """The cross product of two single vectors (numpy's own takes 25 times as long on one)."""
    ax, ay, az = float(a[0]), float(a[1]), float(a[2])
    bx, by, bz = float(b[0]), float(b[1]), float(b[2])
    return np.array([ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx])


def clam_sample(t):
    # Upright -> lying on the LEFT side: a quarter turn about the forward axis
    # the other way, so the head goes to +X and the belly stays toward +Z, the
    # camera. The top leg is then the right one.
    roll = q_axis([0, 0, 1], -90 * DEG)
    # Legs: hip flexion swings the thigh toward the belly (+Z). Lying on the
    # left side the thighs point to -X, so the turn about the world Y axis is
    # positive to bring the knees forward (it was negative for the right side,
    # which sent the knees behind the body: "feet facing the wrong side").
    thigh = qmul(q_axis([0, 1, 0], CLAM_HIP_FLEX), roll)
    shin = qmul(q_axis([0, 1, 0], CLAM_HIP_FLEX - CLAM_KNEE), roll)
    # Pelvis placed so the lower hip rests a thigh's thickness above the floor.
    hip_low_target = np.array([0.0, 0.12, 0.0])
    pelvis_pos = hip_low_target - q_rot(roll, rig["hip.l"] - rig["pelvis"])
    root = pelvis_pos - rig["pelvis"]
    hip_top = pelvis_pos + q_rot(roll, rig["hip.r"] - rig["pelvis"])
    down = np.array([0.0, -1.0, 0.0])
    knee_top = hip_top + q_rot(thigh, down) * L_THIGH
    ankle_top = knee_top + q_rot(shin, down) * L_SHIN
    # Open the top leg about its hip-to-ankle line; the sign that lifts the knee is the one wanted.
    axis = ankle_top - hip_top
    a = keyed(CLAM_OPEN, t) * DEG
    q_open = q_axis(axis, a)
    if q_rot(q_open, knee_top - hip_top)[1] < (knee_top - hip_top)[1] - 1e-6:
        q_open = q_axis(axis, -a)
    q = {"pelvis": roll, "spine": roll, "neck": roll, "head": roll}
    q["thigh.L"], q["shin.L"], q["foot.L"] = thigh, shin, shin
    q["thigh.R"], q["shin.R"], q["foot.R"] = qmul(q_open, thigh), qmul(q_open, shin), qmul(q_open, shin)
    # Lower (left) arm overhead along the floor (+X, the head end). The top arm
    # rests along the top of the body with the hand on the hip: the same roll
    # as the trunk, so nothing lies across the belly.
    under = q_axis([0, 0, 1], 90 * DEG)
    for b in ("upper_arm", "forearm", "hand", "fingers"):
        q[b + ".L"] = under
        q[b + ".R"] = roll
    return {"root": [round(float(v), 4) for v in root], "q": q}


# ---------- dumbbell lateral raise ----------
# Standing, a dumbbell in each hand at the sides with the palms facing the
# thighs; the arms rise to shoulder height in the scapular plane (25 degrees
# ahead of pure sideways), elbows nearly straight, palms ending face down,
# and lower under control. The dumbbells are drawn by the viewer, attached
# to the hand bones.
RAISE = [(0, 14), (0.05, 14), (0.45, 88), (0.55, 88), (0.95, 14), (1, 14)]  # from just clear of the thighs: at 0 the hands were inside them


def lateral_raise_sample(t):
    a = keyed(RAISE, t) * DEG
    q = {"pelvis": IDENT, "spine": IDENT, "neck": IDENT, "head": IDENT}
    for S in ("L", "R"):
        q["thigh." + S], q["shin." + S], q["foot." + S] = IDENT, IDENT, IDENT
    for S, sign in (("L", 1), ("R", -1)):
        palm_in = q_axis([0, 1, 0], -sign * 90 * DEG)  # rest palm forward -> facing the thigh
        raise_q = qmul(q_axis([0, 1, 0], -sign * 25 * DEG), q_axis([0, 0, 1], sign * a))  # out to the side, then a little forward
        upper = qmul(raise_q, IDENT)
        lower = qmul(qmul(q_axis([0, 1, 0], -sign * 25 * DEG), q_axis([0, 0, 1], sign * a * 0.92)), palm_in)  # 8% less: a soft elbow
        q["upper_arm." + S] = upper
        q["forearm." + S] = lower
        q["hand." + S] = lower
        q["fingers." + S] = qmul(lower, rx(-70 * DEG))  # wrapped round the handle
    return {"root": [0, 0, 0], "q": q}


def stand_sample(t):
    """The figure's own rest: standing, arms at the sides. The atlas page."""
    q = {b: IDENT for b in ("pelvis", "spine", "neck", "head")}
    for S in ("L", "R"):
        for b in ("thigh", "shin", "foot", "upper_arm", "forearm", "hand", "fingers"):
            q["%s.%s" % (b, S)] = IDENT
    return {"root": [0, 0, 0], "q": q}


# ---------- helpers for the whole-body designs below ----------
# Convention reminder (rx, world X axis): for a bone that rests pointing DOWN
# (thigh, shin, foot, arm) a positive angle swings its far end BACKWARD; for
# the trunk and head, which rest pointing UP, a positive angle tips the top
# FORWARD. So: hip flexion is a negative thigh angle, trunk flexion positive.
UP = np.array([0.0, 1.0, 0.0])
DOWN = np.array([0.0, -1.0, 0.0])
L_TRUNK = float(np.linalg.norm(rig["shoulder.l"] - rig["hip.l"]))  # hip to shoulder, roughly along the trunk
SHOULDER_X = float(rig["shoulder.l"][0])


def all_ident():
    q = {b: IDENT for b in ("pelvis", "spine", "neck", "head")}
    for S in ("L", "R"):
        for b in ("thigh", "shin", "foot", "upper_arm", "forearm", "hand", "fingers"):
            q["%s.%s" % (b, S)] = IDENT
    return q


def set_legs(q, thigh, shin, foot, side="LR"):
    for S in side:
        q["thigh." + S], q["shin." + S], q["foot." + S] = rx(thigh), rx(shin), rx(foot)


def set_arms(q, upper, fore, hand=None, side="LR", palm_down=False):
    for S in side:
        u, f, h = rx(upper), rx(fore), rx(hand if hand is not None else fore)
        if palm_down:
            f, h = qmul(f, PRONATE), qmul(h, PRONATE)
        q["upper_arm." + S], q["forearm." + S], q["hand." + S], q["fingers." + S] = u, f, h, h


def root_for_hip(hip_pos, trunk_q=IDENT):
    """Root displacement that puts the hip joints' midpoint at hip_pos with the pelvis rotated by trunk_q."""
    mid = (rig["hip.l"] + rig["hip.r"]) / 2
    pelvis_pos = hip_pos - q_rot(trunk_q, mid - rig["pelvis"])
    return pelvis_pos - rig["pelvis"], pelvis_pos


def shoulder_from(pelvis_pos, trunk_q, side="l"):
    return pelvis_pos + q_rot(trunk_q, rig["shoulder." + side] - rig["pelvis"])


def hip_from(pelvis_pos, trunk_q, side="l"):
    return pelvis_pos + q_rot(trunk_q, rig["hip." + side] - rig["pelvis"])


# ---------- forearm plank (hold) ----------
def plank_sample(t):
    q = all_ident()
    toe = rig["toe.r"]
    body_len = L_TRUNK + L_THIGH + L_SHIN
    foot_angle = 88 * DEG
    ankle = toe - rot_x(foot_angle, FOOT)
    h = L_UPPER + 0.02  # shoulders one upper-arm above the floor: elbows under them, forearms flat
    beta = math.asin(max(-1.0, min(1.0, (h - ankle[1]) / body_len)))
    a = math.pi / 2 - beta
    body_dir = rot_x(a, DOWN)
    knee = ankle - body_dir * L_SHIN
    hip = knee - body_dir * L_THIGH
    q["pelvis"], q["spine"] = rx(a), rx(a)
    q["neck"], q["head"] = rx(a - 30 * DEG), rx(a - 30 * DEG)
    set_legs(q, a, a, foot_angle)
    set_arms(q, 0.0, -90 * DEG, palm_down=True)  # upper arm vertical, forearm forward along the floor
    root = hip - rig["hip.r"]
    return {"root": [round(float(v), 4) for v in root], "q": q}


# ---------- cycling ----------
# Seated on a drawn bike: pedal circle (bottom bracket) ahead of and below
# the hips, cranks half a turn apart, legs by IK to the pedals, trunk leant
# to the handlebar with the arms by IK. Scene.tsx draws the same bike.
BIKE_BB = np.array([0.0, 0.30, 0.20])
BIKE_CRANK = 0.17
BIKE_SADDLE_Y = 0.92
BIKE_BAR = np.array([0.0, 0.98, 0.55])


def cycling_sample(t):
    q = all_ident()
    trunk = 42 * DEG
    hip_mid = np.array([0.0, BIKE_SADDLE_Y, 0.0])
    root, pelvis_pos = root_for_hip(hip_mid, rx(trunk))
    q["pelvis"], q["spine"] = rx(trunk), rx(trunk)
    q["neck"], q["head"] = rx(trunk - 35 * DEG), rx(trunk - 35 * DEG)
    for S, side, phase in (("L", "l", 0.0), ("R", "r", math.pi)):
        th = -2 * math.pi * t + phase  # negative: the foot goes forward over the top and down the front (pedalling forward)
        pedal = BIKE_BB + np.array([0.0, -BIKE_CRANK * math.cos(th), BIKE_CRANK * math.sin(th)])
        ankle_target = pedal + np.array([0.0, 0.07, -0.04])
        hip = hip_from(pelvis_pos, rx(trunk), side)
        hip = np.array([rig["hip." + side][0], hip[1], hip[2]])
        th_a, sh_a, _ = two_link(hip, ankle_target, L_THIGH, L_SHIN, bend_forward=True)
        q["thigh." + S], q["shin." + S], q["foot." + S] = rx(th_a), rx(sh_a), rx(15 * DEG - 10 * DEG * math.cos(th))
        shoulder = shoulder_from(pelvis_pos, rx(trunk), side)
        hand = np.array([SHOULDER_X * (1 if side == "l" else -1), BIKE_BAR[1], BIKE_BAR[2]])
        up_a, fo_a, _ = two_link(shoulder, hand, L_UPPER, L_FORE, bend_forward=False)
        q["upper_arm." + S], q["forearm." + S] = rx(up_a), qmul(rx(fo_a), PRONATE)
        q["hand." + S] = q["fingers." + S] = qmul(rx(fo_a - 20 * DEG), PRONATE)
    return {"root": [round(float(v), 4) for v in root], "q": q}


# ---------- yoga holds ----------
# Each hold is entered from a resting position over the first ENTER of the
# cycle, held to RELEASE, then released back to rest, so the loop is
# continuous (the owner asked for the way in, as the plank has, 2026-09-11).
ENTER, RELEASE = 0.4, 0.75


def q_slerp(a, b, f):
    dot = sum(x * y for x, y in zip(a, b))
    if dot < 0:
        b, dot = [-v for v in b], -dot
    if dot > 0.9995:
        q = [x + (y - x) * f for x, y in zip(a, b)]
        n = math.sqrt(sum(v * v for v in q))
        return [v / n for v in q]
    th = math.acos(min(1.0, dot))
    s = math.sin(th)
    wa, wb = math.sin((1 - f) * th) / s, math.sin(f * th) / s
    return [x * wa + y * wb for x, y in zip(a, b)]


def blend_samples(a, b, f):
    q = {k: q_slerp(a["q"][k], b["q"].get(k, a["q"][k]), f) for k in a["q"]}
    root = [round(a["root"][i] + (b["root"][i] - a["root"][i]) * f, 4) for i in range(3)]
    return {"root": root, "q": q}


def envelope(t):
    """0 at rest, 1 in the hold: eases in over ENTER, holds to RELEASE, eases out."""
    if t < ENTER:
        return smooth(t / ENTER)
    if t < RELEASE:
        return 1.0
    return 1 - smooth((t - RELEASE) / (1 - RELEASE))


def entered(start, hold, t):
    return blend_samples(start, hold, envelope(t))


def supine_sample(knees_bent=False, hands_by_ears=False):
    """Lying on the back, head to -Z, feet to +Z. Optionally the knees up with the feet flat, and the hands on the
    floor beside the ears (the way into a wheel)."""
    q = all_ident()
    trunk = -90 * DEG
    root, _ = root_for_hip(np.array([0.0, 0.12, 0.0]), rx(trunk))
    q["pelvis"], q["spine"], q["neck"], q["head"] = rx(trunk), rx(trunk), rx(trunk), rx(trunk)
    if knees_bent:
        set_legs(q, -127 * DEG, -10 * DEG, 0.0)  # thighs up and forward, shins near vertical, feet flat
    else:
        set_legs(q, -90 * DEG, -90 * DEG, -90 * DEG + 20 * DEG)  # legs along the floor
    if hands_by_ears:
        for S in ("L", "R"):
            q["upper_arm." + S] = rx(143 * DEG)  # elbows up and back toward the head
            q["forearm." + S] = qmul(rx(45 * DEG), PRONATE)  # down to the floor beside the ears
            q["hand." + S] = q["fingers." + S] = qmul(rx(-90 * DEG), PRONATE)  # palms flat, fingers toward the feet
    else:
        set_arms(q, -90 * DEG, -90 * DEG, palm_down=False)  # arms along the sides on the floor
    return {"root": [round(float(v), 4) for v in root], "q": q}


def boat_hold():
    """Navasana: seated, trunk leant back 30, legs straight up at 30 above horizontal, arms forward."""
    q = all_ident()
    trunk = -30 * DEG
    root, _ = root_for_hip(np.array([0.0, 0.13, 0.0]), rx(trunk))
    q["pelvis"], q["spine"] = rx(trunk), rx(trunk)
    q["neck"], q["head"] = rx(trunk + 20 * DEG), rx(trunk + 20 * DEG)
    set_legs(q, -120 * DEG, -120 * DEG, -120 * DEG + 30 * DEG)
    set_arms(q, -90 * DEG, -90 * DEG, palm_down=False)
    return {"root": [round(float(v), 4) for v in root], "q": q}


def boat_sample(t):
    return entered(supine_sample(), boat_hold(), t)


def warrior3_sample(t):
    return entered(stand_sample(0), warrior3_hold(), t)


def warrior3_hold():
    """Virabhadrasana III: standing on the left leg, trunk and back leg horizontal, arms forward."""
    q = all_ident()
    trunk = 88 * DEG
    hip_l = rig["hip.l"].copy()  # the standing hip stays put; the converter pins the left foot
    root, _ = root_for_hip(np.array([0.0, hip_l[1], 0.0]), rx(trunk))
    q["pelvis"], q["spine"] = rx(trunk), rx(trunk)
    q["neck"], q["head"] = rx(trunk - 60 * DEG), rx(trunk - 60 * DEG)
    set_legs(q, 3 * DEG, 3 * DEG, 0.0, side="L")
    set_legs(q, 92 * DEG, 92 * DEG, 92 * DEG + 25 * DEG, side="R")
    set_arms(q, -88 * DEG, -88 * DEG)
    return {"root": [round(float(v), 4) for v in root], "q": q}


WHEEL_ANKLE = (0.073, 0.307)  # the ankles' height and place, from lying to the hold
WHEEL_WRIST = (0.03, -0.67)  # and the wrists', beside the ears
WHEEL_OUT = 25.0  # the fingers toward the feet and a little out, as far as a forearm turns


def wheel_sample(t):
    """From lying with the knees up and the hands by the ears, pressed up into the arch. The hands and feet stay
    planted: blended between the two poses, the hands had started 17 cm over the floor, the wrists bent back 134
    degrees, and both slid."""
    s = entered(supine_sample(knees_bent=True, hands_by_ears=True), wheel_hold(), t)
    q, pelvis_pos = s["q"], rig["pelvis"] + np.array(s["root"])
    for S, side, sgn in (("L", "l", 1), ("R", "r", -1)):
        hip = hip_from(pelvis_pos, q["pelvis"], side)
        th, sh, _ = two_link(hip, np.array([hip[0], *WHEEL_ANKLE]), L_THIGH, L_SHIN, bend_forward=True)
        q["thigh." + S], q["shin." + S], q["foot." + S] = rx(th), rx(sh), IDENT
        shoulder = shoulder_from(pelvis_pos, q["spine"], side)
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, [shoulder[0], *WHEEL_WRIST], [sgn * 0.15, 0.6, -1.0], S)
        q["hand." + S] = q["fingers." + S] = flat_palm(sgn * WHEEL_OUT)
    return s


def wheel_hold():
    """Urdhva Dhanurasana: belly up on hands and feet, the trunk arched back until the head hangs toward the floor."""
    q = all_ident()
    trunk = -125 * DEG
    knee_f, shin_a = -52 * DEG, 0.0  # thighs sloping forward-down from the lifted hips, shins vertical
    hip_y = 0.09 + L_SHIN + L_THIGH * math.cos(knee_f)
    root, pelvis_pos = root_for_hip(np.array([0.0, hip_y, 0.0]), rx(trunk))
    q["pelvis"], q["spine"] = rx(trunk), rx(trunk)
    q["neck"], q["head"] = rx(trunk), rx(trunk + 10 * DEG)  # the head hangs in line with the arch, relaxed, face toward the floor
    set_legs(q, knee_f, shin_a, 0.0)
    for S, side in (("L", "l"), ("R", "r")):
        shoulder = shoulder_from(pelvis_pos, rx(trunk), side)
        hand = np.array([shoulder[0], 0.03, shoulder[2] - 0.12])
        up_a, fo_a, _ = two_link(shoulder, hand, L_UPPER, L_FORE, bend_forward=False)
        q["upper_arm." + S], q["forearm." + S] = rx(up_a), qmul(rx(fo_a), PRONATE)
        q["hand." + S] = q["fingers." + S] = qmul(rx(fo_a - 90 * DEG), PRONATE)  # palms flat on the floor, fingers toward the feet
    return {"root": [round(float(v), 4) for v in root], "q": q}


SIDE_PLANK_ARM = 0.995 * (L_UPPER + L_FORE)
SIDE_PLANK_ANKLE = 0.15  # midway between the ankles, one leg over the other, the lower foot on its edge


def side_plank_line():
    """The hold: how steep the straight body lies for the lower hand to be flat on the floor, a little past the
    shoulder toward the head, and where that wrist is."""
    lo, hi = 5 * DEG, 45 * DEG
    lean = 0.12
    for _ in range(40):
        line = (lo + hi) / 2
        roll = q_axis([0, 0, 1], line - 90 * DEG)
        _, at = root_for_hip(np.array([0.0, SIDE_PLANK_ANKLE, 0.0]) + q_rot(roll, UP) * (L_SHIN + L_THIGH), roll)
        sh = shoulder_from(at, roll, "l")
        lo, hi = (line, hi) if sh[1] < FLOOR_HAND + math.sqrt(SIDE_PLANK_ARM ** 2 - lean ** 2) else (lo, line)
    return line, np.array([sh[0] + lean, FLOOR_HAND, sh[2]])


def side_plank_sample(t):
    """Vasisthasana on a straight arm, entered the way it is taught (YouTube, 2026-09-11): sitting on the left
    hip with the legs out along the floor, the lower hand already planted and that arm straight, angled out
    toward the feet; then the hips press up into one line from the feet to the head while the top arm rises
    from the hip to straight up. The trunk is propped the whole time, so the shoulder hardly moves."""
    f = envelope(t)
    line, planted_wrist = side_plank_line()
    leg_tilt = line * f  # the legs from lying flat to the line; a straight arm's height at the shoulder
    roll_legs = q_axis([0, 0, 1], -(90 * DEG - leg_tilt))  # lying on the left side, head to +X
    # sitting, the waist bends and the pelvis stays with the legs: tipped up with the trunk, it drew the top hip in along
    # the legs and laid the top leg in the lower one (owner, 2026-12-24)
    roll_pelvis = q_axis([0, 0, 1], -(90 * DEG - 24 * DEG * (1 - f) - line * f))
    ankle_low = np.array([0.0, SIDE_PLANK_ANKLE, 0.0])
    hip_mid = ankle_low + q_rot(roll_legs, UP) * (L_SHIN + L_THIGH)
    root, at = root_for_hip(hip_mid, roll_pelvis)
    # the lower hand never moves and its arm stays straight: that sets how far the trunk is propped up
    lo, hi = 0.0, 85 * DEG
    for _ in range(40):
        tilt = (lo + hi) / 2
        far = np.linalg.norm(shoulder_from(at, q_axis([0, 0, 1], tilt - 90 * DEG), "l") - planted_wrist)
        lo, hi = (tilt, hi) if far < SIDE_PLANK_ARM else (lo, tilt)
    roll_trunk = q_axis([0, 0, 1], tilt - 90 * DEG)
    q = {"pelvis": roll_pelvis, "spine": roll_trunk, "neck": roll_trunk, "head": roll_trunk}
    for S in ("L", "R"):
        q["thigh." + S] = q["shin." + S] = q["foot." + S] = roll_legs
    q["upper_arm.L"], q["forearm.L"] = reach(shoulder_from(at, roll_trunk, "l"), planted_wrist, [0.0, 0.0, -1.0], "L")
    for b in ("upper_arm", "forearm", "hand", "fingers"):
        q[b + ".R"] = q_axis([0, 0, 1], -(90 + 90 * f) * DEG)  # from resting along the top thigh to straight up
    q["hand.L"] = q["fingers.L"] = flat_palm(15)  # the fingers ahead: toward the head, the wrist bent back 120 degrees
    return {"root": [round(float(v), 4) for v in root], "q": q}


# ---------- muscle-up ----------
# A strict bar muscle-up from a dead hang (redone 2026-12-26; owner: "quite unnatural during the lean over phase": the
# body had swung out behind the bar, the legs trailing, with nothing under its weight). It is said by where the bar lies
# against the trunk, so the body never leaves it: `down` from the shoulders toward the hips and `ahead` of their line.
# Pulled high leaning back a little, the legs come forward and the chest rolls over the bar while the elbows go from
# under it to behind the back; pressed out from there; and back the same way. `hand` is how far the hand has gone over
# the bar, 0 hanging from it, 90 lying level on top.
MU_T = [0, 0.10, 0.22, 0.29, 0.36, 0.48, 0.60, 0.70, 0.77, 0.84, 0.93, 1]
MUSCLE_UP = {
    "trunk": [2, -7, -15, 14, 47, 12, 12, 45, 15, -12, -5, 2],
    "down": [-0.60, -0.36, 0.05, 0.15, 0.23, 0.53, 0.53, 0.23, 0.15, 0.05, -0.36, -0.60],
    "ahead": [0.03, 0.13, 0.18, 0.18, 0.175, 0.13, 0.13, 0.175, 0.18, 0.18, 0.13, 0.03],
    "thigh": [-4, -12, -24, -28, -20, 5, 5, -18, -28, -22, -10, -4],
    "knee": [5, 10, 14, 16, 14, 4, 4, 14, 16, 14, 8, 5],
    "hand": [0, 6, 32, 76, 112, 112, 112, 112, 76, 32, 6, 0],
    "ex": [-1, -1, -0.9, -0.85, -0.7, -0.9, -0.9, -0.7, -0.85, -0.9, -1, -1],  # the elbow's way
    "ey": [-0.4, -0.7, -0.9, -0.35, 0.25, 0.1, 0.1, 0.25, -0.35, -0.9, -0.7, -0.4],
    "ez": [0.3, 0.1, -0.3, -0.9, -1, -1, -1, -1, -0.9, -0.3, 0.1, 0.3],
}
MU_BAR, MU_GRIP = 2.3, 0.28


def muscle_up_sample(t):
    k = lambda name: splined(list(zip(MU_T, MUSCLE_UP[name])), t)
    trunk = k("trunk")
    T = rx(trunk * DEG)
    middle = (rig["shoulder.l"] + rig["shoulder.r"]) / 2 - (rig["hip.l"] + rig["hip.r"]) / 2
    hips = np.array([0.0, MU_BAR, 0.0]) - q_rot(T, np.array([0.0, -k("down"), k("ahead")])) - q_rot(T, middle)
    h = k("hand") * DEG
    arm = dict(point=(-MU_GRIP, MU_BAR, 0.0), axis=(1, 0, 0), elbow=(k("ex"), k("ey"), k("ez")), hand=(0, math.cos(h), math.sin(h)))
    thigh, knee = k("thigh"), k("knee")
    return gym(tuple(hips), trunk, {"R": dict(angles=(thigh, thigh + knee, thigh + knee + 40))}, {"R": arm}, neck=trunk * 0.55, head=trunk * 0.25)


# ---------- handstand ----------
# Kicked up from standing: the left foot steps forward as the trunk folds
# and the hands go to the floor, the right leg kicks up, the left follows,
# the body straightens to vertical, holds, and comes down the same way.
# Keys in t: trunk angle (0 standing, 180 inverted), the shoulders' height
# and forward position, each leg's thigh and knee.
HAND_Z = 0.36
UP_IN = [0.0, 0.08, 0.16, 0.25, 0.32, 0.375, 0.42]  # standing, folding, hands down, the right leg swings, the left leaves, over, straight
HANDSTAND = {
    "trunk": [0, 40, 116, 124, 150, 170, 180],
    "sh_y": [1.388, 1.206, 0.607, 0.612, 0.614, 0.616, 0.617],
    "sh_z": [-0.009, 0.25, 0.345, 0.35, 0.36, 0.36, 0.36],
    "gaze": [0, -12, -38, -42, -45, -45, -45],
    "thigh_l": [0, 0, 0, 0, 52, 138, 180],  # a leg's own way once its foot has left the floor
    "knee_l": [0, 0, 0, 25, 35, 15, 0],
    "thigh_r": [0, 0, 5, 64, 135, 170, 180],
    "knee_r": [0, 0, 62, 40, 10, 3, 0],
    "off_l": [0, 0, 0, 0, 1, 1, 1],
    "off_r": [0, 0, 0, 1, 1, 1, 1],
    "heel_l": [0, 0, 8, 48, 60, 60, 60],  # up onto the toes as it pushes off
    "heel_r": [0, 0, 20, 40, 40, 40, 40],
    "arm": [3, 28, 40, 40, 40, 40, 40],
    "down": [0, 0.12, 1, 1, 1, 1, 1],
}


def handstand_sample(t):
    """Kicked up from standing: the hands go down close ahead of the feet with the hips high, the right leg swings up
    while the left stands and then pushes off, both come over the hands together, and down again the same way. The
    feet and the hands keep still while they are on the floor (planted, 2026-12-24)."""
    out = [1 - x * 0.14 / 0.16 if x <= 0.16 else 0.86 - (x - 0.16) * 0.24 / 0.26 for x in reversed(UP_IN)]
    k = lambda name: splined(list(zip(UP_IN, HANDSTAND[name])) + list(zip(out, reversed(HANDSTAND[name]))), t)
    trunk = k("trunk") * DEG
    hip_mid = np.array([0.0, k("sh_y"), k("sh_z")]) - np.array([0.0, math.cos(trunk), math.sin(trunk)]) * L_TRUNK
    root, pelvis_pos = root_for_hip(hip_mid, rx(trunk))
    q = all_ident()
    q["pelvis"], q["spine"] = rx(trunk), rx(trunk)
    gaze = k("gaze") * DEG  # between the hands: extended against the trunk once inverted, level while standing
    q["neck"], q["head"] = rx(trunk + gaze * 0.5), rx(trunk + gaze)
    on = min(max(k("down"), 0.0), 1.0)
    for S, side, sgn in (("L", "l", 1.0), ("R", "r", -1.0)):
        pitch, off = k("heel_" + side) * DEG, smooth(min(max(k("off_" + side), 0.0), 1.0))
        ankle = rig["toe." + side] - rot_x(pitch, FOOT)
        stood_thigh, stood_shin, _ = two_link(hip_mid, ankle, L_THIGH, L_SHIN, bend_forward=True)
        thigh = stood_thigh * (1 - off) + k("thigh_" + side) * DEG * off
        shin = stood_shin * (1 - off) + (k("thigh_" + side) + k("knee_" + side)) * DEG * off
        q["thigh." + S], q["shin." + S] = rx(thigh), rx(shin)
        q["foot." + S] = rx(pitch * (1 - off) + (shin + POINT * DEG) * off)
        shoulder = shoulder_from(pelvis_pos, rx(trunk), side)
        a = k("arm") * DEG
        free = shoulder + 0.985 * (L_UPPER + L_FORE) * np.array([sgn * 0.08, -math.cos(a), math.sin(a)])
        wrist = free + on * (np.array([sgn * 0.19, FLOOR_HAND, HAND_Z]) - free)
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, wrist, [sgn * 0.35, 0.0, -1.0], S)
        flat = qmul(q_axis([0, 1, 0], sgn * 8 * DEG), qmul(rx(-90 * DEG), PRONATE))
        q["hand." + S] = q["fingers." + S] = q_slerp(q["forearm." + S], flat, smooth(on))
    return {"root": [round(float(v), 4) for v in root], "q": q}


# ---------- kayaking: the forward stroke ----------
# Sitting in a sit-in kayak (owner's request, 2026-10-08): the legs forward to the foot pegs with the knees a
# little bent, a double-bladed paddle held with both hands. One cycle is a stroke on the right then one on the
# left, the second the mirror of the first. The catch: the trunk wound so that side's shoulder is forward, the
# lower hand reaching forward low, the top hand at about eye level, the blade put in by the feet. The pull: the
# trunk unwinds, drawing the blade back to the hip. The exit: the blade lifts out at the hip as the shaft rolls
# over to put the other blade forward. The boat floats with its seat KAYAK_SEAT above the floor and the water's
# surface at KAYAK_WATER, deep enough that the blade never reaches the floor (the lake bed, seen through the
# water). The arms are solved as the racket strokes are (_racket_solve_once), both hands holding the shaft.
KAYAK_SEAT = 0.35
KAYAK_WATER = 0.50
KAYAK_HIP = KAYAK_SEAT + 0.10  # a seated hip joint sits this far above what it sits on (seated_twist_sample)
KAYAK_PEGS = (0.15, KAYAK_SEAT + 0.12, 0.80)  # each ankle at a foot peg: out from the midline, up, forward


def _kayak_body(yaw_deg, lean_deg, r_hand, l_hand, r_arm=None, l_arm=None):
    """One moment of the stroke without its arms: the trunk's yaw and lean over hips that stay in the seat, the
    legs to the pegs, and both hands' places on the shaft (in the boat's frame: x left, y up, z forward)."""
    q = all_ident()
    yaw = q_axis([0, 1, 0], yaw_deg * DEG)
    trunk = qmul(yaw, rx(lean_deg * DEG))
    pelvis = qmul(q_axis([0, 1, 0], yaw_deg * 0.15 * DEG), rx(lean_deg * 0.3 * DEG))  # the hips stay in the seat
    root, pelvis_pos = root_for_hip(np.array([0.0, KAYAK_HIP, 0.0]), pelvis)
    q["pelvis"], q["spine"] = pelvis, trunk
    q["neck"] = qmul(q_axis([0, 1, 0], yaw_deg * 0.5 * DEG), rx(lean_deg * 0.2 * DEG))
    q["head"] = q_axis([0, 1, 0], yaw_deg * 0.2 * DEG)  # the eyes stay ahead, on the bow
    up = np.array([0.0, 1.0, 0.0])
    for S, sgn in (("L", 1), ("R", -1)):
        hip = pelvis_pos + q_rot(pelvis, rig["hip." + S.lower()] - rig["pelvis"])
        ankle = np.array([sgn * KAYAK_PEGS[0], KAYAK_PEGS[1], KAYAK_PEGS[2]])
        knee = two_link_3d(hip, ankle, L_THIGH, L_SHIN, np.array([sgn * 0.4, 1.0, 0.0]))  # knees up and out, braced
        q["thigh." + S] = aim(knee - hip, up)  # the kneecap up
        q["shin." + S] = aim(ankle - knee, up)
        q["foot." + S] = rx(-75 * DEG)  # the sole on the peg, toes up
    sh = {"R": shoulder_from(pelvis_pos, trunk, "r"), "L": shoulder_from(pelvis_pos, trunk, "l")}
    hR, hL = np.asarray(r_hand, dtype=float), np.asarray(l_hand, dtype=float)
    r = (hL - hR) / float(np.linalg.norm(hL - hR))  # the shaft, from the right hand to the left
    return {"q": q, "root": root, "pelvis_pos": pelvis_pos, "pelvis": pelvis, "trunk": trunk, "front": q_rot(yaw, np.array([0.0, 0.0, 1.0])),
            "sh": sh, "r": r, "hand_R": hR, "hand_L": hL,
            "g": {"R": r, "L": -r},  # each hand's thumb side faces the other
            "shared_grip": False, "r_arm": r_arm, "l_arm": l_arm,
            "grips": {"R": 1.0, "L": 1.0}, "elbows_below": 65.0, "both": 0.0, "l_holds": 1.0}  # both hands hold the shaft; each has its own place on it


KAYAK_GRIP = 0.33  # each hand's grip from the middle of the shaft: a paddle is held in the same two places all day
KAYAK_RIGHT = [
    # t, trunk's yaw and lean, the shaft's middle, and the way it points from the right hand to the left
    (0.0, 40, 14, (-0.03, 0.93, 0.50), (0.70, 0.68, -0.22)),  # catch by the right foot
    (0.14, 15, 10, (-0.07, 0.90, 0.37), (0.68, 0.69, 0.25)),  # the pull
    (0.27, -12, 8, (-0.05, 0.90, 0.33), (0.83, 0.34, 0.43)),  # the exit at the hip
    (0.38, -28, 12, (0.03, 0.91, 0.36), (0.90, -0.22, 0.38)),  # over
]


def _kayak_waves():
    """The right stroke's stages and their mirror half a cycle on (left for right), each quantity as the few waves
    that pass nearest them. What a mirror turns over (the yaw, the shaft's place to the side, its rise and its
    reach) has only odd waves and the rest only even ones, so the two strokes are the same and nothing in either
    starts or stops: splined from stage to stage, with each hand's own place given, the hands had slid 20 cm along
    the shaft and back in every stroke (owner, 2026-12-23)."""
    w = 2 * math.pi

    def waves(vals, odd):
        ns = (1, 3) if odd else (0, 2)
        base = lambda t: [f(n * w * t) for n in ns for f in ((math.cos, math.sin) if n else (math.cos,))]
        ts = [k[0] for k in KAYAK_RIGHT]
        c = np.linalg.lstsq(np.array([base(t) for t in ts]), np.array(vals, dtype=float), rcond=1e-2)[0]
        return lambda t: float(np.dot(base(t), c))

    get = lambda f: [f(k) for k in KAYAK_RIGHT]
    mid = [waves(get(lambda k: k[3][i]), odd=i == 0) for i in range(3)]
    way = [waves(get(lambda k: k[4][i]), odd=i != 0) for i in range(3)]
    return waves(get(lambda k: k[1]), True), waves(get(lambda k: k[2]), False), mid, way


KAYAK_WAVES = _kayak_waves()


def _kayak_params(keys, t):
    """The stroke at t; the arms' joint angles, once fitted at the stages, on loop splines through them."""
    yaw, lean, mid, way = KAYAK_WAVES
    c, r = np.array([f(t) for f in mid]), np.array([f(t) for f in way])
    r = r / float(np.linalg.norm(r))
    params = dict(yaw_deg=yaw(t), lean_deg=lean(t), r_hand=tuple(c - KAYAK_GRIP * r), l_hand=tuple(c + KAYAK_GRIP * r))
    for n in ("r_arm", "l_arm"):
        if n in keys[0][1]:
            v = [loop_spline([(tk, d[n][i]) for tk, d in keys], t) for i in range(7)]
            params[n] = tuple(float(np.clip(x, lo, hi)) for x, (lo, hi) in zip(v, arm_bounds(n[0].upper())))
    return params


def kayak_sample(t):
    ts = [k[0] for k in KAYAK_RIGHT]
    return racket_flow([(tk, {}) for tk in ts + [0.5 + tk for tk in ts] + [1.0]], t, body=_kayak_body, params=_kayak_params)


# ---------- cable machine ----------
# The cable exercises (owner, 2026-10-19), designed: no free capture has one. Each is symmetric, so only the right
# arm is solved, by its joints as the racket strokes are (_fit_arm at each stage, the angles splined, then refined
# frame by frame to keep the hand on its path), and the left arm is its mirror; solved on its own it could settle
# on another elbow or forearm turn and the two arms would move out of step. The site draws the cable, handles and
# weight stack from the hands each frame (NativeFigure's attachCable), to the pulleys named here; each page's
# scenery carries the same numbers.
ROW_SEAT = 0.42  # the seated row's seat top; the hip joints sit 10 cm above what they sit on (seated_twist_sample)
ROW_PULLEY = (0.0, 0.40, 1.20)  # low, beyond the foot plate
ROW_ANKLE = (0.12, 0.32, 0.74)  # each ankle at the foot plate: knees a little bent at the reach
PULLDOWN_SEAT = 0.45
PULLDOWN_PULLEY = (0.0, 2.30, 0.20)  # overhead, a little ahead of the face
PULLDOWN_ANKLE = (0.15, 0.068, 0.40)  # feet flat, knees bent to a right angle under the thigh pads
PUSHDOWN_PULLEY = (0.0, 2.05, 0.45)  # high, the column just in front
CROSSOVER_PULLEY = (1.05, 1.95, -0.15)  # each column's high pulley, either side, a little behind the shoulders
FACE_PULL_PULLEY = (0.0, 1.70, 1.15)  # at forehead height, ahead
PALLOF_PULLEY = (1.00, 1.22, 0.30)  # at chest height, out to the figure's left
STAND_ANKLE = (0.11, 0.068, -0.03)


def _cable_body(stance, hip, pelvis_deg, trunk_deg, neck_deg, head_deg, r_hand=None, g=None, r_arm=None, yaw_deg=0.0,
                l_hand=None, gl=None, l_arm=None, r_ankle=None, r_foot=None, **_):
    """One moment of a cable exercise without its arms: the hips where `hip` puts them, tipped by pelvis_deg,
    the trunk, neck and head each tipped forward (positive) or back and turned by yaw_deg (positive to the left;
    the pelvis turns the stance's hip_yaw share of it), the legs from the hips to the ankles the stance fixes
    (the knees bent toward its `knee`) or, for a leg that moves, the right ankle at r_ankle with its foot turned
    r_foot (rx, degrees), each wrist's place (r_hand; l_hand when the arms are solved apart) and, for a handle a
    hand must lie along (a bar), the way its thumb side points (g, gl; _racket_way). x left, y up, z ahead."""
    q = all_ident()
    yaw = q_axis([0, 1, 0], yaw_deg * DEG)
    pelvis = qmul(q_axis([0, 1, 0], yaw_deg * stance.get("hip_yaw", 0.4) * DEG), rx(pelvis_deg * DEG))
    trunk = qmul(yaw, rx(trunk_deg * DEG))
    root, pelvis_pos = root_for_hip(np.asarray(hip, dtype=float), pelvis)
    q["pelvis"], q["spine"] = pelvis, trunk
    q["neck"], q["head"] = qmul(yaw, rx(neck_deg * DEG)), qmul(yaw, rx(head_deg * DEG))  # the eyes on the hands
    ax, ay, az = stance["ankle"]
    kx, ky, kz = stance["knee"]
    for S, sgn in (("L", 1), ("R", -1)):
        h = pelvis_pos + q_rot(pelvis, rig["hip." + S.lower()] - rig["pelvis"])
        moving = S == "R" and r_ankle is not None
        ankle = np.asarray(r_ankle, dtype=float) if moving else np.array([sgn * ax, ay, az])
        kb = stance.get("knee_R", stance["knee"]) if moving else (kx, ky, kz)
        knee = two_link_3d(h, ankle, L_THIGH, L_SHIN, np.array([sgn * kb[0], kb[1], kb[2]]))
        q["thigh." + S] = aim(knee - h, (0.0, 1.0, 1.0))  # the kneecap ahead when standing, up when seated
        q["shin." + S] = aim(ankle - knee, (0.0, 1.0, 1.0))
        if moving:
            q["thigh." + S], q["shin." + S] = hinged(knee - h, ankle - knee, [sgn * kb[0], kb[1], kb[2]])
        q["foot." + S] = rx((r_foot if moving and r_foot is not None else stance.get("foot", 0.0)) * DEG)
    sh = {"R": shoulder_from(pelvis_pos, trunk, "r"), "L": shoulder_from(pelvis_pos, trunk, "l")}
    unit = lambda v: None if v is None else np.asarray(v, dtype=float) / float(np.linalg.norm(v))
    return {"q": q, "root": root, "pelvis_pos": pelvis_pos, "pelvis": pelvis, "trunk": trunk, "sh": sh,
            "hand_R": None if r_hand is None else np.asarray(r_hand, dtype=float),
            "hand_L": None if l_hand is None else np.asarray(l_hand, dtype=float),
            "g": {"R": unit(g), "L": unit(gl)}, "r_arm": r_arm, "l_arm": l_arm,
            "midline": stance.get("arms", "mirror") == "mirror"}


def ckey(hip, pelvis, trunk, neck, head, r_hand, r_pose=None, g=None, yaw=None, l_hand=None, l_pose=None, gl=None, r_ankle=None, r_foot=None):
    """A cable exercise's stage: the right wrist's place, and how its joints are used there (r_pose, as _fit_arm's
    pose: plane, elevation, humeral turn, elbow, forearm turn, wrist flexion, deviation; None leaves one free).
    A stage given as a whole pose may leave r_hand None: the hand goes where the joints put it. The rest are
    _cable_body's, for the exercises that need them."""
    k = dict(hip=tuple(hip), pelvis_deg=float(pelvis), trunk_deg=float(trunk), neck_deg=float(neck), head_deg=float(head))
    for n, v in (("r_hand", r_hand), ("r_pose", r_pose), ("g", g), ("l_hand", l_hand), ("l_pose", l_pose), ("gl", gl), ("r_ankle", r_ankle)):
        if v is not None:
            k[n] = tuple(v)
    for n, v in (("yaw_deg", yaw), ("r_foot", r_foot)):
        if v is not None:
            k[n] = float(v)
    return k


def _cable_params(keys, t):
    """A stage's parameters at t, each on a loop spline through the stages that stops where it turns back (a rep
    reverses at its ends, and a held stage holds)."""
    params = {}
    for n, v0 in keys[0][1].items():
        if n in ("r_pose", "l_pose"):
            continue
        if isinstance(v0, tuple):
            params[n] = tuple(loop_spline([(tk, d[n][i]) for tk, d in keys], t, monotone=True) for i in range(len(v0)))
        else:
            params[n] = loop_spline([(tk, d[n]) for tk, d in keys], t, monotone=True)
    for n in ("r_arm", "l_arm"):
        if n in params:
            params[n] = tuple(float(np.clip(v, lo, hi)) for v, (lo, hi) in zip(params[n], arm_bounds(n[0].upper())))
    return params


def _mirror_arm(x):
    """The left arm's angles mirroring the right's: the same in every joint but the wrist's deviation, which is
    measured toward each hand's own +x (the little finger on the right, the thumb on the left)."""
    return (x[0], x[1], x[2], x[3], x[4], x[5], -x[6])


CABLE_DEBUG = {}


def _cable_solve(keys, stance, path="hand"):
    """The whole rep (_cable_solve's notes above). With path "hand" the hand is kept frame by frame on a path
    splined through the stages' hands (a row's handle travels straight back; left to its joints it swung out 35
    cm on the way); with "joints" it goes where the splined joints take it, on the arcs an arm makes (a
    crossover's sweep: held to the straight path between its stages, the elbows folded to cut the corner)."""
    body = lambda **kw: stance.get("builder", _cable_body)(stance, **kw)
    two = stance.get("arms", "mirror") == "two"  # each arm solved on its own (a woodchop), not the right mirrored
    gw = stance.get("g_weight", 1.0)  # how hard a hand is held to its handle's or pole's way
    rounded = lambda x: tuple(round(float(v), 2) for v in x)
    fitted, prev, prevL = [], None, None
    for j, (tk, k) in enumerate(keys):
        same = next((d for t0, d in fitted if {a: b for a, b in d.items() if a not in ("r_arm", "l_arm")} == k), None)
        if same is not None:  # a held stage, or the closing one: the same arms
            fitted.append((tk, dict(k, **{n: same[n] for n in ("r_arm", "l_arm") if n in same})))
            continue
        f = body(**_cable_params(keys, tk))
        # A stroke following its joints gives each stage as a whole pose, so a stage is not also held near the one
        # before: that pull left a face pull's elbows 15 cm forward of where its finish put them.
        x = _fit_arm("R", f, f["hand_R"], f["g"]["R"], prev if path == "hand" else None, seed=j, pose=k.get("r_pose"), g_weight=gw)
        prev = x
        d = dict(k, r_arm=rounded(x))
        if two:
            # no keeping the left hand off the right forearm: the hands share the handle and touch, and held apart
            # the left arm had fled up beside the head
            xL = _fit_arm("L", f, f["hand_L"], f["g"]["L"], prevL if path == "hand" else None, seed=100 + j, pose=k.get("l_pose"), g_weight=gw)
            prevL = xL
            d["l_arm"] = rounded(xL)
        fitted.append((tk, d))
    last = lastL = None
    for _ in range(2):  # round the loop twice, so the last frame meets the first
        xs, xls = [], []
        for i in range(N):
            f = body(**_cable_params(fitted, i / N))
            x = _refine_arm("R", f, f["r_arm"], f["hand_R"] if path == "hand" else None, f["g"]["R"], last=last, g_weight=gw)
            last = x
            xs.append(x)
            if two:
                xL = _refine_arm("L", f, f["l_arm"], f["hand_L"] if path == "hand" else None, f["g"]["L"], last=lastL, g_weight=gw)
                lastL = xL
                xls.append(xL)
    X = _cyc_smooth(np.array(xs), 1.0)
    XL = _cyc_smooth(np.array(xls), 1.0) if two else np.array([_mirror_arm(x) for x in X])
    out = []
    for i in range(N):
        f = body(**_cable_params(fitted, i / N))
        q = dict(f["q"])
        q.update(_fk_arm("R", f, *X[i])[0])
        q.update(_fk_arm("L", f, *XL[i])[0])
        out.append({"root": [round(float(v), 4) for v in f["root"]], "q": q})
    CABLE_DEBUG[repr(keys)] = {"keys": fitted, "arm": X, "arm_L": XL}
    return out


_cable_cache = {}


def cable_flow(keys, stance, t, path="hand"):
    k = repr(keys) + repr(stance) + path
    if k not in _cable_cache:
        _cable_cache[k] = _cable_solve(keys, stance, path)
    return _cable_cache[k][int(round((t % 1.0) * N)) % N]


SEATED_ROW = {"ankle": ROW_ANKLE, "knee": (0.15, 1.0, 0.0), "foot": -65.0}
SEATED_HIGH = {"ankle": PULLDOWN_ANKLE, "knee": (0.1, 1.0, 1.0)}
STANDING = {"ankle": STAND_ANKLE, "knee": (0.0, 0.0, 1.0)}
STANDING_WIDE = {"ankle": (0.15, 0.068, -0.03), "knee": (0.15, 0.0, 1.0)}


def cable_row_sample(t):
    """Seated cable row with a V-handle: from the reach (trunk forward from the hips, arms long toward the low
    pulley) the trunk comes up as the elbows drive back past the body, the handle to the belly; a pause, and back."""
    hip = (0.0, ROW_SEAT + 0.10, 0.0)
    # the arms long and the elbows a little out: turned less, the armpit's skin creased into the chest
    reach = ckey(hip, 22, 28, 14, 4, (-0.08, 0.72, 0.67), (5, 80, -60, 35, 5, 0, None))
    # the elbows end beside the trunk, just behind the shoulders, the forearms along the flanks to the belly: with the
    # hands together any further back the forearms would be in the flanks (the fit had put the elbows 21 cm ahead)
    pulled = ckey(hip, 0, -4, -2, 0, (-0.10, 0.85, 0.195), (125, 18, -20, 115, 0, None, None))
    return cable_flow([(0, reach), (0.42, pulled), (0.52, pulled), (1, reach)], SEATED_ROW, t)


def lat_pulldown_sample(t):
    """Lat pulldown, wide overhand grip: from arms long overhead the bar is drawn to the upper chest, the elbows
    down and a little back, the trunk leaning back a little; a pause, and up under control."""
    hip = (0.0, PULLDOWN_SEAT + 0.10, 0.0)
    # the bar comes down in front of the face to the top of the breastbone, the elbows pointing down and the
    # forearms in a V (wrists outside the elbows): a wide grip cannot bring vertical forearms to the chest
    top = ckey(hip, -3, -6, -4, -6, (-0.42, 1.515, 0.058), (45, 150, None, 15, None, 0, None), g=(1, 0, 0))
    chest = ckey(hip, -8, -16, -6, -4, (-0.403, 1.084, -0.043), (95, 35, None, 110, None, 0, None), g=(1, 0, 0))
    return cable_flow([(0, top), (0.42, chest), (0.52, chest), (1, top)], SEATED_HIGH, t)


def triceps_pushdown_sample(t):
    """Rope pushdown: the upper arms held at the sides, the forearms straightened from the chest down past the
    hips, the rope's ends drawn apart at the bottom; and back up."""
    hip = (0.0, 0.84, -0.02)
    up = ckey(hip, 10, 13, 6, -4, (-0.09, 1.19, 0.31), (10, 12, 0, 110, 0, 0, None))
    down = ckey(hip, 10, 13, 6, -4, (-0.17, 0.83, 0.20), (10, 12, 0, 8, 30, 0, None))
    return cable_flow([(0, up), (0.4, down), (0.5, down), (1, up)], STANDING, t)


def cable_crossover_sample(t):
    """Cable crossover, high to low: leaning forward a little between two columns, the arms sweep from wide, a
    little above the shoulders, down and in, hugging round, until the hands come together in front of the navel;
    and back up and out."""
    hip = (0.0, 0.83, -0.03)
    # The upper arm turned in only 25-45 degrees, the elbows bending from 35 to 60 as the arms close (owner,
    # 2026-10-20: the shoulders turned too far). With the arms nearly straight the hands could only meet with the
    # upper arms turned in 70-90 degrees, the elbows up behind them; less turn and the armpit's skin creased
    # 2-3 cm into the chest. Bent like this the hands come within 20 cm of each other with the armpit clear.
    # Open, the upper arms are level with the shoulders' line and a little over it: they had been 25 degrees behind it
    # and 130 up, further than a shoulder goes under load (owner, 2026-12-23).
    wide = ckey(hip, 12, 18, 8, -6, (-0.647, 1.465, 0.289), (88, 112, -10, 25, None, 0, None))
    met = ckey(hip, 12, 18, 8, -6, (-0.12, 1.03, 0.45), (22, 51, -45, 62, 0, 0, None))
    return cable_flow([(0, wide), (0.42, met), (0.52, met), (1, wide)], STANDING_WIDE, t, path="joints")


def face_pull_sample(t):
    """Face pull with a rope at forehead height: from the arms long toward the pulley, the rope is drawn to the
    face with the elbows high and wide and the upper arms turned out, the hands finishing beside the ears; and
    back."""
    hip = (0.0, 0.84, -0.02)
    # Each stage's hand is where its joints put it, and between them the hand follows the joints: the elbows
    # flare out as they bend and the upper arm turns out 60 degrees, the movement itself (owner, 2026-10-20: it
    # looked off; aimed at hands placed by eye, the arm had turned from 68 in to 65 out, reached with the elbows
    # bent 42 degrees and finished with them 17 cm forward). Straight arms reaching to the pulley clear the
    # armpit only angled 10 degrees out, so the rope's ends start a shoulder width apart.
    reach = ckey(hip, -2, -5, 0, 0, None, (10, 88, -20, 8, 50, 0, 0))
    # the elbows go wide first, the forearms still along the rope; the upper arms turn out last
    wide = ckey(hip, -2, -5, 0, 0, None, (45, 90, 12, 58, 40, 0, 0))
    pulled = ckey(hip, -2, -6, 0, 0, (-0.405, 1.612, -0.052), (80, 90, 75, 100, 0, 0, None))
    return cable_flow([(0, reach), (0.22, wide), (0.42, pulled), (0.52, pulled), (0.76, wide), (1, reach)], STANDING, t, path="joints")


def pallof_press_sample(t):
    """Pallof press, the cable from the left: the handle held at the breastbone, pressed straight out, held there
    while the trunk refuses to turn toward the pulley, and drawn back in."""
    hip = (0.0, 0.83, -0.02)
    # the hands side by side on the handle: the rig's fingers are straight, and with the wrists any closer they
    # crossed the midline and the fit bent the wrists back 50 degrees to keep them apart
    chest = ckey(hip, 3, 3, 0, 0, (-0.075, 1.13, 0.21), (0, 20, 0, 120, 0, 0, None))
    out = ckey(hip, 3, 3, 0, 0, (-0.075, 1.25, 0.52), (-10, 82, 0, 8, 0, 0, None))
    return cable_flow([(0, chest), (0.3, out), (0.62, out), (0.9, chest), (1, chest)], STANDING_WIDE, t)


CURL_PULLEY = (0.0, 0.15, 0.55)  # low, the column just ahead
STRAIGHT_ARM_PULLEY = (0.0, 2.00, 0.85)  # high, ahead
RAISE_PULLEY = (0.45, 0.12, 0.55)  # each low pulley, either side and a little ahead; each hand takes the other side's
KICKBACK_PULLEY = (0.0, 0.12, 0.60)  # low, the column ahead; the strap on the right ankle
KICKBACK_BAR = (1.12, 0.68, 0.25)  # a grab bar across the column: its height, z and half its width (the hands on one
# upright had crossed the forearms)
CHOP_PULLEY = (-0.95, 1.95, 0.10)  # high, out to the figure's right
KICKBACK = {"ankle": STAND_ANKLE, "knee": (0.0, 0.0, 1.0), "knee_R": (0.0, -1.0, 1.0)}
CHOP_STANCE = {"ankle": (0.17, 0.068, -0.02), "knee": (0.15, 0.0, 1.0), "arms": "two", "hip_yaw": 0.45}
CHOP_REACH = 0.525  # each wrist this far from its shoulder: the elbows bent about 20 degrees
CHOP_HANDS = 0.035  # each wrist this far either side of the handle's line


def cable_curl_sample(t):
    """Cable curl, a straight bar on a low pulley, underhand: the upper arms still at the sides, the bar curled
    from the thighs to the chest; a squeeze, and down under control."""
    hip = (0.0, 0.85, -0.02)
    down = ckey(hip, 0, 2, 0, 4, None, (5, 10, 0, 12, -75, 0, 0))
    up = ckey(hip, 0, 2, 0, 4, None, (5, 22, 0, 130, -75, -10, 0))
    return cable_flow([(0, down), (0.42, up), (0.5, up), (1, down)], STANDING, t, path="joints")


def straight_arm_pulldown_sample(t):
    """Straight-arm pulldown: hinged a little forward at the hips, arms straight, the bar swept from in front of
    the head down to the thighs and back, the elbows never bending."""
    hip = (0.0, 0.83, -0.08)
    top = ckey(hip, 22, 28, 12, -8, None, (15, 128, 0, 12, 60, 0, 0))
    low = ckey(hip, 22, 28, 12, -8, None, (15, 18, 0, 12, 60, 0, 0))
    return cable_flow([(0, top), (0.42, low), (0.5, low), (1, top)], STANDING, t, path="joints")


def cable_lateral_raise_sample(t):
    """Cable lateral raise with both arms, the cables crossed: each hand holds the far pulley's cable, so the
    pull is there from the bottom. The arms rise out to shoulder height a little ahead of the sides (the
    shoulder blade's plane), elbows soft, and lower slowly."""
    hip = (0.0, 0.85, -0.02)
    down = ckey(hip, 0, 4, 0, 2, None, (-15, 15, 0, 15, 10, 0, 0))
    up = ckey(hip, 0, 4, 0, 2, None, (60, 88, 0, 15, 50, 0, 0))
    return cable_flow([(0, down), (0.42, up), (0.5, up), (1, down)], STANDING, t, path="joints")


def glute_kickback_sample(t):
    """Cable glute kickback, a strap on the right ankle: leaning forward with both hands on the column, the
    right leg drives back and up from the hip with the knee nearly straight, a squeeze, and back under control.
    One side; the left leg stands."""
    hip = (0.0, 0.84, -0.02)
    hands = (-0.16, 1.12, 0.60)  # on the grab bar, shoulder width
    start = ckey(hip, 25, 30, 10, -12, hands, (5, None, 0, 30, 0, 0, None), r_ankle=(-0.10, 0.10, 0.02), r_foot=0)
    kicked = ckey(hip, 25, 30, 10, -12, hands, (5, None, 0, 30, 0, 0, None), r_ankle=(-0.10, 0.30, -0.55), r_foot=40)
    return cable_flow([(0, start), (0.4, kicked), (0.5, kicked), (1, start)], KICKBACK, t)


def woodchop_sample(t):
    """Cable woodchop, high to low: both hands on one handle up at the right, the trunk turned toward the
    pulley; the trunk turns to the left and the arms, long, carry the handle down and across to outside the
    left knee as the knees bend a little; and back up under control."""
    # Each stage's handle is placed from that stage's own shoulders: out along `way` from between them, where
    # each wrist is REACH from its shoulder, the hands side by side across it, so the arms are straight wherever
    # the trunk has turned them (placed by eye, the targets sat inside arm's length and the elbows bent 40
    # degrees). Halfway (mid) the handle passes in front at arm's length: held to the straight line from high
    # right to low left it had cut across close to the chest and folded the elbows to 107 degrees. The trunk turns
    # 55 degrees at the finish, so the right arm crosses the chest less. The upper arms' turn is left to the fit:
    # reaching across, the right arm cannot turn in less than about 60 degrees without its armpit in the chest (no
    # pose clears it even 1.2 cm in), and with the elbow straight that turn only rolls the arm.
    arm = (None, None, None, 8, None, 0, None)

    def stage(hip, pelvis, trunk, neck, head, yaw, way):
        f = _cable_body(CHOP_STANCE, hip=hip, pelvis_deg=pelvis, trunk_deg=trunk, neck_deg=neck, head_deg=head, yaw_deg=yaw)
        shR, shL = f["sh"]["R"], f["sh"]["L"]
        d = np.asarray(way, dtype=float) / float(np.linalg.norm(way))
        across = shL - shR
        h = float(np.linalg.norm(across - np.dot(across, d) * d)) / 2
        grip = (shR + shL) / 2 + d * math.sqrt(max(CHOP_REACH ** 2 - h ** 2, 0.01))
        left = across / float(np.linalg.norm(across)) * CHOP_HANDS
        r = lambda v: tuple(round(float(x), 4) for x in v)
        return ckey(hip, pelvis, trunk, neck, head, r(grip - left), arm, yaw=yaw, l_hand=r(grip + left), l_pose=arm)

    high = stage((0.0, 0.84, -0.02), 0, 0, 0, -8, -60, (-0.55, 0.65, 0.5))
    mid = stage((0.0, 0.815, -0.02), 6, 7, 5, 4, -5, (0.05, -0.35, 1.0))
    low = stage((0.0, 0.79, -0.02), 12, 15, 10, 15, 55, (0.55, -0.75, 0.35))
    return cable_flow([(0, high), (0.22, mid), (0.45, low), (0.55, low), (0.78, mid), (1, high)], CHOP_STANCE, t)


# ---------- skiing ----------
# Designed (owner, 2026-11-07: "the most common movements"): no free capture skis. Seen from the skier, who stays
# at the origin facing down the hill (+z) while the snow goes by, so a planted pole tip travels back as a planted
# foot does. Each ski is fixed to its foot (NativeFigure), so it turns (yaw) and rolls onto its edge (edge,
# positive with the top of the foot leaning to the figure's left) with the foot. The arms are solved by their
# joints as the cable exercises' are (_cable_solve with this body), each hand to its place and each pole along the
# line from its planned tip to the hand: a pole leaves the fist out of the little finger's side, the way a racket
# handle leaves the thumb's (_racket_way), POLE from the palm.
POLE = 1.15


def _ski_body(stance, hip, pelvis_deg, trunk_deg, neck_deg, head_deg, l_ankle, r_ankle, l_yaw=0.0, r_yaw=0.0, l_edge=0.0,
              r_edge=0.0, hip_turn=0.0, yaw_deg=0.0, r_hand=None, l_hand=None, g=None, gl=None, r_arm=None, l_arm=None, **_):
    """One moment on skis without the arms: the hips at `hip`, tipped forward pelvis_deg and turned hip_turn, the
    trunk tipped forward trunk_deg and turned yaw_deg (the upper body facing down the hill while the legs turn
    under it), the neck and head tipped by their own angles (the eyes ahead), each leg from its hip to its ankle
    with the knee bent the way its ski points and toward its edge, each foot turned and edged with its ski."""
    q = all_ident()
    pelvis = qmul(q_axis([0, 1, 0], hip_turn * DEG), rx(pelvis_deg * DEG))
    trunk = qmul(q_axis([0, 1, 0], yaw_deg * DEG), rx(trunk_deg * DEG))
    root, pelvis_pos = root_for_hip(np.asarray(hip, dtype=float), pelvis)
    q["pelvis"], q["spine"] = pelvis, trunk
    q["neck"] = qmul(q_axis([0, 1, 0], yaw_deg * 0.5 * DEG), rx(neck_deg * DEG))
    q["head"] = rx(head_deg * DEG)  # the eyes down the hill whatever the trunk does
    for S, ank, yw, ed in (("L", l_ankle, l_yaw, l_edge), ("R", r_ankle, r_yaw, r_edge)):
        h = pelvis_pos + q_rot(pelvis, rig["hip." + S.lower()] - rig["pelvis"])
        ankle = np.asarray(ank, dtype=float)
        turn = q_axis([0, 1, 0], yw * DEG)
        toward = np.asarray(q_rot(turn, [0.0, 0.0, 1.0])) + np.array([1.2 * math.sin(ed * DEG), 0.0, 0.0])
        knee = two_link_3d(h, ankle, L_THIGH, L_SHIN, toward)
        front = toward + np.array([0.0, 0.3, 0.0])
        q["thigh." + S] = aim(knee - h, front)
        q["shin." + S] = aim(ankle - knee, front)
        q["foot." + S] = qmul(turn, q_axis([0, 0, 1], -ed * DEG))
    sh = {"R": shoulder_from(pelvis_pos, trunk, "r"), "L": shoulder_from(pelvis_pos, trunk, "l")}
    unit = lambda v: None if v is None else np.asarray(v, dtype=float) / float(np.linalg.norm(v))
    return {"q": q, "root": root, "pelvis_pos": pelvis_pos, "pelvis": pelvis, "trunk": trunk, "sh": sh,
            "hand_R": None if r_hand is None else np.asarray(r_hand, dtype=float),
            "hand_L": None if l_hand is None else np.asarray(l_hand, dtype=float),
            "g": {"R": unit(g), "L": unit(gl)}, "r_arm": r_arm, "l_arm": l_arm,
            "midline": stance.get("arms", "mirror") == "mirror"}


def skey(hip, pelvis, trunk, neck, head, l_ankle, r_ankle, r_hand, l_hand, r_tip, l_tip, yaws=(0.0, 0.0), edges=(0.0, 0.0),
         hip_turn=0.0, yaw=0.0, r_pose=None, l_pose=None):
    """A skiing stage. yaws and edges are (left, right). Each pole's way is from its planned tip to its wrist."""
    unit = lambda v: tuple(float(x) for x in np.asarray(v, dtype=float) / float(np.linalg.norm(v)))
    k = dict(hip=tuple(hip), pelvis_deg=float(pelvis), trunk_deg=float(trunk), neck_deg=float(neck), head_deg=float(head),
             l_ankle=tuple(l_ankle), r_ankle=tuple(r_ankle), l_yaw=float(yaws[0]), r_yaw=float(yaws[1]),
             l_edge=float(edges[0]), r_edge=float(edges[1]), hip_turn=float(hip_turn), yaw_deg=float(yaw),
             r_hand=tuple(r_hand), l_hand=tuple(l_hand),
             g=unit(np.asarray(r_hand) - np.asarray(r_tip)), gl=unit(np.asarray(l_hand) - np.asarray(l_tip)))
    for n, v in (("r_pose", r_pose), ("l_pose", l_pose)):
        if v is not None:
            k[n] = tuple(v)
    return k


def ski_mirror(k):
    """The same moment on the other side: left for right, x reversed, turns and edges the other way."""
    m = lambda v: (-v[0], v[1], v[2])
    out = dict(k)
    out["hip"] = m(k["hip"])
    out["l_ankle"], out["r_ankle"] = m(k["r_ankle"]), m(k["l_ankle"])
    out["l_yaw"], out["r_yaw"] = -k["r_yaw"], -k["l_yaw"]
    out["l_edge"], out["r_edge"] = -k["r_edge"], -k["l_edge"]
    out["hip_turn"], out["yaw_deg"] = -k["hip_turn"], -k["yaw_deg"]
    out["r_hand"], out["l_hand"] = m(k["l_hand"]), m(k["r_hand"])
    out["g"], out["gl"] = m(k["gl"]), m(k["g"])
    out.pop("r_pose", None), out.pop("l_pose", None)
    if "l_pose" in k:
        out["r_pose"] = k["l_pose"]
    if "r_pose" in k:
        out["l_pose"] = k["r_pose"]
    return out


# The poles held to their planned way only lightly: held hard, the wrists went to their limits (a tuck's poles
# straight back under the arms, a stride's pole in line with the arm at the end of its push, where a skier opens
# the hand and lets the strap hold it); the pole goes where a comfortable wrist points it.
SKI_TWO = {"builder": _ski_body, "arms": "two", "g_weight": 0.35}
SKI_MIRROR = {"builder": _ski_body, "arms": "mirror", "g_weight": 0.35}
ELBOWS = (None, None, None, 95, None, 0, None)  # a skier's arms: forward, elbows bent


def parallel_turns_sample(t):
    """Linked parallel turns, a left then a right: at each transition the skis run flat down the hill under the
    hips, the body tall, and the pole on the side of the coming turn is planted ahead; through the turn the legs
    tip into it and the skis turn and roll onto their edges under a quiet upper body that keeps facing down the
    hill, the hips low, the outside leg long and the inside leg bent."""
    into_left = skey((0.0, 0.76, -0.05), 15, 22, 12, 5, (0.10, 0.068, 0.02), (-0.10, 0.068, -0.02),
                     (-0.30, 0.98, 0.38), (0.30, 1.09, 0.48), (-0.33, 0.20, -0.45), (0.40, 0.16, 0.98), r_pose=ELBOWS, l_pose=(None, None, None, 70, None, 0, None))
    left = skey((0.0, 0.70, -0.05), 18, 22, 12, 5, (-0.16, 0.068, 0.06), (-0.36, 0.068, -0.06),
                (-0.28, 0.95, 0.42), (0.32, 1.00, 0.40), (-0.30, 0.25, -0.40), (0.36, 0.25, -0.40),
                yaws=(28, 28), edges=(25, 25), hip_turn=12, r_pose=ELBOWS, l_pose=ELBOWS)
    keys = [(0.0, into_left), (0.25, left), (0.5, ski_mirror(into_left)), (0.75, ski_mirror(left)), (1.0, into_left)]
    return cable_flow(keys, SKI_TWO, t)


def snowplough_sample(t):
    """Snowplough turns: the ski tips together and the tails apart in a wedge, both skis on their inside edges, the
    knees soft. To turn left the weight goes onto the right ski: the hips move over it and its knee bends and
    presses; then the same to the right."""
    # the tips 12 cm apart: the boards are 1.65 m, and with the feet 44 cm apart at 18 degrees they crossed
    wedge = skey((0.0, 0.77, -0.04), 12, 18, 10, 4, (0.27, 0.068, 0.0), (-0.27, 0.068, 0.0),
                 (-0.30, 0.95, 0.35), (0.30, 0.95, 0.35), (-0.40, 0.25, -0.45), (0.40, 0.25, -0.45),
                 yaws=(-14, 14), edges=(-10, 10), r_pose=ELBOWS, l_pose=ELBOWS)
    left = skey((-0.06, 0.75, -0.04), 14, 18, 10, 4, (0.27, 0.068, 0.02), (-0.27, 0.068, -0.02),
                (-0.30, 0.94, 0.36), (0.30, 0.96, 0.34), (-0.40, 0.25, -0.45), (0.40, 0.25, -0.45),
                yaws=(-11, 17), edges=(-6, 16), hip_turn=10, yaw=6, r_pose=ELBOWS, l_pose=ELBOWS)
    keys = [(0.0, wedge), (0.25, left), (0.5, wedge), (0.75, ski_mirror(left)), (1.0, wedge)]
    return cable_flow(keys, SKI_TWO, t)


def xc_classic_sample(t):
    """Cross-country classic, the diagonal stride: one ski glides forward under a bent knee while the other leg
    kicks back long, and the opposite arm plants its pole ahead by the gliding foot and pushes back past the hip
    to a long arm behind; then the other side. The trunk leans forward and turns a little with the stride."""
    plant = skey((0.0, 0.76, 0.0), 10, 18, 8, 0, (0.10, 0.068, 0.36), (-0.10, 0.068, -0.36),
                 (-0.22, 1.12, 0.50), (0.30, 0.84, -0.34), (-0.20, 0.0, 0.32), (0.36, 0.02, -0.95),
                 hip_turn=-8, yaw=8, r_pose=(None, None, None, 30, None, 0, None), l_pose=(None, None, None, 10, None, 0, None))
    passing = skey((0.0, 0.78, 0.0), 10, 18, 8, 0, (0.10, 0.068, 0.0), (-0.10, 0.09, 0.0),
                   (-0.24, 0.92, 0.05), (0.32, 1.02, 0.30), (-0.26, 0.0, -0.60), (0.34, 0.45, -0.70),
                   r_pose=(None, None, None, 40, None, 0, None), l_pose=(None, None, None, 30, None, 0, None))  # the swinging
    # arm relaxed and long, its hand passing ahead at the hip and wide of it (aimed close in front of the chest, it
    # folded to 117 degrees and pressed the hand into the chest; 6 cm closer in, its fingers brushed 3 cm into the hip)
    keys = [(0.0, plant), (0.25, passing), (0.5, ski_mirror(plant)), (0.75, ski_mirror(passing)), (1.0, plant)]
    return cable_flow(keys, SKI_TWO, t)


def ski_tuck_sample(t):
    """The downhill tuck: crouched deep, the back flat and near level, the head up to look ahead, the hands
    together in front of the chin with the elbows ahead of the knees, the poles tucked back under the arms. A
    hold, absorbing a little as the snow goes by."""
    def tuck(hip_y):
        return skey((0.0, hip_y, -0.16), 55, 66, 34, 2, (0.11, 0.088, 0.03), (-0.11, 0.088, 0.03),  # flat skis, clear of the snow
                    (-0.08, 0.66, 0.62), (0.08, 0.66, 0.62), (-0.575, 0.42, -0.34), (0.575, 0.42, -0.34),
                    r_pose=(10, 80, None, 100, None, None, None))  # the arms forward (left free, the fit once swung
        # them up and out); the forearm's turn is the pole's to choose
    return cable_flow([(0.0, tuck(0.54)), (0.5, tuck(0.52)), (1.0, tuck(0.54))], dict(SKI_MIRROR, g_weight=1.5), t)


# ---------- snowboarding ----------
# Designed (owner, 2026-11-07: "let's do for snowboarding too"): the rider stands across the board, regular stance
# (the left foot forward, toward +x, the way the board runs), facing +z (the toe side) with the head turned to look
# down the board. Each stage gives the board's middle on the snow (board), its roll onto an edge (edge, positive
# onto the toe edge) and the nose's lift (nose); the feet are fixed to it, STANCE apart, the front foot turned
# toward the nose and the back foot a little toward the tail (duck). NativeFigure draws the board between the feet.
# The hands are placed relative to the hips.
BOARD_STANCE = 0.26  # each ankle this far along the board from its middle
BOARD_HALF = 0.775  # half the board's length
DUCK = (15.0, -6.0)  # the front (left) and back (right) feet's turn toward the nose
BOARD_ANKLE = (0.068, -0.05)  # an ankle's height over the board, and its place behind the board's centre line


def _board_frame(edge, nose):
    """The board's rotation: rolled onto an edge about its length, then the nose lifted."""
    return qmul(q_axis([0, 0, 1], nose * DEG), rx(edge * DEG))


def _board_body(stance, hip, pelvis_deg, trunk_deg, neck_deg, head_deg, board, edge=0.0, nose=0.0, hip_turn=0.0, yaw_deg=0.0,
                head_yaw=0.0, r_hand=None, l_hand=None, r_arm=None, l_arm=None, **_):
    """One moment on a snowboard without the arms: the hips at `hip`, tipped forward pelvis_deg and turned
    hip_turn toward the nose, the trunk tipped trunk_deg and turned yaw_deg, the head turned head_yaw to look down
    the board, the feet fixed to the board (_board_frame) at their stance, each knee bent over its toes."""
    q = all_ident()
    pelvis = qmul(q_axis([0, 1, 0], hip_turn * DEG), rx(pelvis_deg * DEG))
    trunk = qmul(q_axis([0, 1, 0], yaw_deg * DEG), rx(trunk_deg * DEG))
    root, pelvis_pos = root_for_hip(np.asarray(hip, dtype=float), pelvis)
    q["pelvis"], q["spine"] = pelvis, trunk
    q["neck"] = qmul(q_axis([0, 1, 0], (yaw_deg + head_yaw) * 0.5 * DEG), rx(neck_deg * DEG))
    q["head"] = qmul(q_axis([0, 1, 0], head_yaw * DEG), rx(head_deg * DEG))
    B = _board_frame(edge, nose)
    mid = np.asarray(board, dtype=float)
    for S, sgn, duck in (("L", 1, DUCK[0]), ("R", -1, DUCK[1])):
        h = pelvis_pos + q_rot(pelvis, rig["hip." + S.lower()] - rig["pelvis"])
        ankle = mid + np.asarray(q_rot(B, [sgn * BOARD_STANCE, BOARD_ANKLE[0], BOARD_ANKLE[1]]))
        foot = qmul(B, q_axis([0, 1, 0], duck * DEG))
        toward = np.asarray(q_rot(foot, [sgn * 0.25, 0.0, 1.0]))  # the knee over the toes, a little out
        knee = two_link_3d(h, ankle, L_THIGH, L_SHIN, toward)
        front = toward + np.array([0.0, 0.3, 0.0])
        q["thigh." + S] = aim(knee - h, front)
        q["shin." + S] = aim(ankle - knee, front)
        q["foot." + S] = foot
    sh = {"R": shoulder_from(pelvis_pos, trunk, "r"), "L": shoulder_from(pelvis_pos, trunk, "l")}
    hip_pos = np.asarray(hip, dtype=float)
    return {"q": q, "root": root, "pelvis_pos": pelvis_pos, "pelvis": pelvis, "trunk": trunk, "sh": sh,
            "hand_R": None if r_hand is None else hip_pos + np.asarray(r_hand, dtype=float),
            "hand_L": None if l_hand is None else hip_pos + np.asarray(l_hand, dtype=float),
            "g": {"R": None, "L": None}, "r_arm": r_arm, "l_arm": l_arm, "midline": False}


def bkey(hip, pelvis, trunk, neck, head, r_hand, l_hand, board=(0.0, 0.0, 0.0), edge=0.0, nose=0.0, hip_turn=15.0, yaw=20.0,
         head_yaw=55.0, r_pose=None, l_pose=None):
    """A snowboarding stage; the hands are offsets from the hips."""
    k = dict(hip=tuple(hip), pelvis_deg=float(pelvis), trunk_deg=float(trunk), neck_deg=float(neck), head_deg=float(head),
             board=tuple(board), edge=float(edge), nose=float(nose), hip_turn=float(hip_turn), yaw_deg=float(yaw),
             head_yaw=float(head_yaw), r_hand=tuple(r_hand), l_hand=tuple(l_hand))
    for n, v in (("r_pose", r_pose), ("l_pose", l_pose)):
        if v is not None:
            k[n] = tuple(v)
    return k


def tail_pivot(nose, z=0.0):
    """The board's middle with its nose lifted `nose` degrees about its tail on the snow."""
    a = nose * DEG
    return (-BOARD_HALF + BOARD_HALF * math.cos(a), BOARD_HALF * math.sin(a), z)


BOARD_TWO = {"builder": _board_body, "arms": "two"}
RELAXED = (None, None, None, 40, None, 0, None)
# the back arm hangs relaxed by the back hip (aimed 33 cm out from the hips' middle it stuck out sideways with the
# elbow high; aimed ahead of the hip, it reached across the turned trunk and its armpit creased into the chest)
BACK_ARM = (20, 15, None, 30, None, 0, None)
BACK_HAND = (-0.27, 0.08, 0.0)


def snowboard_turns_sample(t):
    """Linked turns, a heelside then a toeside: in the heelside turn the board rolls onto its heel edge, the hips
    sit back over the heels with the knees bent; across the flat transition the rider rises, then the board rolls
    onto its toe edge with the knees pressed forward over the toes and the trunk leaning in. The trunk and head stay
    turned toward the nose; the front hand leads over the nose, the back hand by the back hip."""
    flat = bkey((0.01, 0.76, -0.02), 15, 20, 5, 0, BACK_HAND, (0.40, 0.16, 0.30), r_pose=BACK_ARM, l_pose=RELAXED)
    heel = bkey((0.02, 0.70, -0.16), 10, 15, 5, 0, BACK_HAND, (0.40, 0.25, 0.34), board=(0.0, 0.0, 0.02), edge=-22,
                r_pose=BACK_ARM, l_pose=RELAXED)
    toe = bkey((0.0, 0.70, 0.12), 25, 30, 15, -20, BACK_HAND, (0.38, 0.15, 0.30), board=(0.0, 0.0, -0.02), edge=22,
               yaw=18, r_pose=BACK_ARM, l_pose=RELAXED)
    return cable_flow([(0.0, flat), (0.25, heel), (0.5, flat), (0.75, toe), (1.0, flat)], BOARD_TWO, t)


def ollie_sample(t):
    """An ollie on flat snow: from riding, the rider sinks to load, pulls the front foot up as the back foot snaps
    the tail (the nose rises about the tail on the snow), springs and tucks both knees up so the board lifts level
    under the feet, then lands flat and absorbs deep, and rises to ride on."""
    ride = bkey((0.0, 0.76, -0.02), 15, 20, 5, 0, BACK_HAND, (0.40, 0.16, 0.30), r_pose=BACK_ARM, l_pose=RELAXED)
    load = bkey((0.0, 0.62, 0.0), 28, 35, 15, -10, BACK_HAND, (0.35, 0.08, 0.15), r_pose=BACK_ARM, l_pose=RELAXED)
    pop = bkey((0.0, 0.92, 0.0), 18, 22, 5, 0, (-0.40, 0.30, 0.15), (0.48, 0.35, 0.25), board=tail_pivot(18), nose=18,
               r_pose=RELAXED, l_pose=RELAXED)
    air = bkey((0.0, 0.98, 0.0), 22, 28, 10, -5, (-0.45, 0.25, 0.20), (0.50, 0.30, 0.30), board=(0.0, 0.40, 0.0),
               r_pose=RELAXED, l_pose=RELAXED)
    fall = bkey((0.0, 0.84, 0.0), 18, 24, 8, 0, (-0.42, 0.20, 0.20), (0.48, 0.25, 0.28), board=(0.0, 0.16, 0.0), nose=-4,
                r_pose=RELAXED, l_pose=RELAXED)
    land = bkey((0.0, 0.64, 0.0), 30, 36, 15, -10, (-0.30, 0.10, 0.18), (0.44, 0.12, 0.26), r_pose=RELAXED, l_pose=RELAXED)
    rise = bkey((0.0, 0.74, -0.01), 18, 24, 8, 0, BACK_HAND, (0.41, 0.15, 0.29), r_pose=BACK_ARM, l_pose=RELAXED)
    keys = [(0.0, ride), (0.18, load), (0.3, pop), (0.42, air), (0.56, fall), (0.68, land), (0.85, rise), (1.0, ride)]
    return cable_flow(keys, BOARD_TWO, t)


def heelside_slip_sample(t):
    """The heelside sideslip: the board across the slope on its heel edge, the rider facing down the hill, sliding
    straight down; to slow down the rider sinks and sets the edge harder, then rises a little and lets it flatten
    to slide on."""
    def slip(hip_y, hip_z, edge, trunk):
        return bkey((0.0, hip_y, hip_z), trunk - 6, trunk, 5, 0, (-0.35, 0.22, 0.30), (0.35, 0.22, 0.30), board=(0.0, 0.0, 0.0),
                    edge=edge, hip_turn=0, yaw=5, head_yaw=15, r_pose=RELAXED, l_pose=RELAXED)
    return cable_flow([(0.0, slip(0.74, -0.10, -14, 16)), (0.5, slip(0.66, -0.16, -28, 22)), (1.0, slip(0.74, -0.10, -14, 16))], BOARD_TWO, t)


# ---------- overhead dumbbell triceps extension ----------
# Designed (owner, 2026-11-15: "both one arm and two arms"), with the cable solver's arms (cable_flow, no cable):
# standing tall, the upper arm held up beside the head while only the elbow bends, lowering the dumbbell behind
# the head and pressing it back up. Two arms share one dumbbell held upright, the palms cupped under its top plate
# (NativeFigure draws it hanging between the palms), so they mirror; one arm holds its own, the other hand on the
# hip, so the arms are solved apart. The hand targets were placed from the joints: the upper arm near vertical
# (the elbow 28 cm over the shoulder), the forearm folded back behind the head.
TRICEPS_ONE = {"ankle": STAND_ANKLE, "knee": (0.0, 0.0, 1.0), "arms": "two"}


def overhead_triceps_two_sample(t):
    """Two-handed overhead triceps extension: one dumbbell in both hands above the head, lowered behind the head
    by bending the elbows, the upper arms still and pointing up, and pressed back to straight arms."""
    hip = (0.0, 0.85, -0.02)
    # The upper arms point up and a little out at both ends, so only the elbows move: left free at the top, the fit
    # crossed the arms in over the head, and from there the forearms could not fold back past it
    top = ckey(hip, 0, -2, 6, 8, (-0.08, 1.88, -0.07), (40, None, 0, 15, None, -45, None))
    low = ckey(hip, 0, -2, 8, 12, (-0.08, 1.54, -0.29), (45, None, 0, 135, None, -45, None))
    return cable_flow([(0, top), (0.45, low), (0.55, low), (1, top)], STANDING, t)


def overhead_triceps_one_sample(t):
    """One-arm overhead triceps extension, the right arm: the dumbbell above the head in a neutral grip, lowered
    behind the head by bending the elbow, the upper arm still beside the head, and pressed back up; the left hand
    on the hip."""
    hip = (0.0, 0.85, -0.02)
    hip_hand = (0.22, 1.02, 0.0)
    rest = (90, 35, None, 100, None, 0, None)
    top = ckey(hip, 0, -2, 0, 4, (-0.12, 1.91, 0.0), (45, None, 0, 10, 0, 0, None), l_hand=hip_hand, l_pose=rest)
    low = ckey(hip, 0, -2, 0, 6, (-0.03, 1.50, -0.20), (None, None, 0, 135, 0, 0, None), l_hand=hip_hand, l_pose=rest)
    return cable_flow([(0, top), (0.45, low), (0.55, low), (1, top)], TRICEPS_ONE, t)


# ---------- flutter kicks, dragon flag ----------
# Designed (owner, 2026-11-15). Both lie on the back, head to -Z, feet to +Z (supine_sample's convention): a
# bone's rx angle of -90 points it along +Z, and -90 - a raises it a degrees off the floor.
FLUTTER_LIFT = 20.0  # the legs' middle, degrees off the floor
FLUTTER_KICK = 8.0  # each leg's swing either side of it
FLUTTER_BEATS = 2  # scissors per loop


def flutter_kicks_sample(t):
    """Flutter kicks: lying on the back, the head lifted a little to look along the body, the hands by the hips,
    the straight legs held just off the floor and scissoring in small alternating kicks, the toes pointed."""
    s = supine_sample()
    q = s["q"]
    q["neck"], q["head"] = rx(-75 * DEG), rx(-62 * DEG)  # chin toward the chest, the head off the floor
    set_arms(q, -90 * DEG, -90 * DEG, palm_down=True)  # palms down by the hips
    swing = FLUTTER_KICK * math.sin(2 * math.pi * FLUTTER_BEATS * t)
    for S, sgn in (("L", 1), ("R", -1)):
        a = (-90.0 - FLUTTER_LIFT - sgn * swing) * DEG
        q["thigh." + S], q["shin." + S], q["foot." + S] = rx(a), rx(a), rx(a + 70 * DEG)  # straight, toes pointed
    return s


DRAGON_BENCH = (0.45, -0.25, 1.2)  # the bench's top, the middle of its length (z) and its length
DRAGON_PIVOT = (0.51, -0.50)  # the neck's base (C7): its height and z, on the bench, the pivot. Pivoting about the
# shoulder joints, the rigid trunk swung the neck's base 7 cm down into the bench as the body rose.


def _dragon_body(stance, theta, r_hand, r_arm=None, **_):
    """The dragon flag at theta degrees above the bench, without the arms: the body straight from the neck's base to
    the toes, pivoting there on the bench, the neck and head lying along the bench; and the right hand's hold on
    the bar behind the head. The arms are solved by their joints (_cable_solve), mirrored: aimed straight at the
    grip, the elbows had come out bent 140 degrees backwards."""
    q = all_ident()
    a = (-90.0 - theta) * DEG
    body = rx(a)
    q["pelvis"] = q["spine"] = body
    q["neck"], q["head"] = rx(-92 * DEG), rx(-90 * DEG)  # the head flat on the bench
    for S in ("L", "R"):
        q["thigh." + S], q["shin." + S], q["foot." + S] = body, body, rx(a + 70 * DEG)
    c7 = np.array([0.0, DRAGON_PIVOT[0], DRAGON_PIVOT[1]])
    rest = rig["c7"] - (rig["hip.l"] + rig["hip.r"]) / 2
    hip = c7 - np.asarray(q_rot(body, rest))
    root, pelvis_pos = root_for_hip(hip, body)
    sh = {"R": shoulder_from(pelvis_pos, body, "r"), "L": shoulder_from(pelvis_pos, body, "l")}
    return {"q": q, "root": root, "pelvis_pos": pelvis_pos, "pelvis": body, "trunk": body, "sh": sh,
            "hand_R": np.asarray(r_hand, dtype=float), "g": {"R": np.array([1.0, 0.0, 0.0]), "L": np.array([-1.0, 0.0, 0.0])},
            "grips": {"R": 1.0, "L": 1.0}, "r_arm": r_arm, "midline": True}  # overhand, the thumbs toward each other


DRAGON_STANCE = {"builder": _dragon_body, "arms": "mirror"}
DRAGON_BAR = (0.50, -0.90)  # the grab bar past the bench's end behind the head: its height and z (flutter-dragon.ts's)
DRAGON_GRIP = (-0.16, DRAGON_BAR[0], DRAGON_BAR[1])  # the right hand's hold on it (by the ear, the elbows had to bend
# to their limit; at the bench's own end, 45 cm wide, the hands had nothing to close on and lay open on it)
DRAGON_ARM = (20, 145, 10, 95, None, 0, None)  # the arms up past the head, the elbows bent and pointing up


def dragon_flag_sample(t):
    """Dragon flag: lying on a bench, holding a bar behind the head, the body held straight from the shoulders to the
    toes and raised high; lowered slowly as one piece, pivoting on the upper back, until it hovers just above the
    bench, and raised again."""
    key = lambda theta: dict(theta=float(theta), r_hand=DRAGON_GRIP, r_pose=DRAGON_ARM)
    return cable_flow([(0.0, key(75)), (0.6, key(10)), (0.7, key(10)), (1.0, key(75))], DRAGON_STANCE, t)



# ---------- jumping jacks ----------
# Two hops a cycle: feet apart with the arms overhead at t 0, together with the arms down at 0.5. Each landing is on
# the balls of the feet, the heels lowering as the knees give, and each hop leaves from the toes. Designed 2026-12-23:
# the capture it replaces never straightened its knees (38 to 74 degrees) and carried its arms bent.
JACK_AIR = 0.21  # each flight's share of the cycle, about 0.22 s
JACK_HOP = 0.06  # its height
JACK_WIDE, JACK_NARROW = 0.33, 0.085  # each ankle from the midline
JACK_TOES = 22.0  # the heels' lift at take-off and landing
JACK_PIVOT = (0.06, 0.175)  # from the ankle down and ahead to the tread of the toes


def jumping_jacks_sample(t):
    u = (t * 2 + 0.5 * (1 - 2 * JACK_AIR)) % 1  # each half: on the ground, then in the air
    ground = 1 - 2 * JACK_AIR
    landing = u < ground
    v = u / ground if landing else (u - ground) / (2 * JACK_AIR)
    arc = 4 * v * (1 - v)
    dip = JACK_HOP * ground / (2 * JACK_AIR)  # as deep as keeps the hips' speed through take-off and landing
    # how far apart: changes only in the air
    if landing:
        wide = 1.0 if (t < 0.25 or t > 0.75) else 0.0
    else:
        wide = 1 - smooth(v) if t < 0.5 else smooth(v)
    x = JACK_NARROW + (JACK_WIDE - JACK_NARROW) * wide
    lift = JACK_TOES * (1 - arc ** 0.6 if landing else 1 + 0.2 * arc)
    a = lift * DEG
    down, ahead = JACK_PIVOT
    ankle_y = down * math.cos(a) + ahead * math.sin(a) + (0.0 if landing else 0.6 * JACK_HOP * arc)
    ankle_z = -0.037 + ahead - (ahead * math.cos(a) - down * math.sin(a))
    q = all_ident()
    toes_up = JACK_PIVOT[0] * math.cos(JACK_TOES * DEG) + JACK_PIVOT[1] * math.sin(JACK_TOES * DEG)
    leg = L_THIGH + L_SHIN - 0.008
    stand = lambda ax: toes_up + math.sqrt(leg ** 2 - (ax - 0.099) ** 2)
    c = 0.5 + 0.5 * math.cos(2 * math.pi * t)
    hip_y = stand(JACK_NARROW) - 0.008 + (stand(JACK_WIDE) - stand(JACK_NARROW)) * c + (-dip * arc if landing else JACK_HOP * arc)
    lean = 4 + (6 * arc if landing else 0)
    trunk = rx(lean * DEG)
    root, pelvis_pos = root_for_hip(np.array([0.0, hip_y, -0.02 - (0.03 * arc if landing else 0)]), trunk)
    q["pelvis"], q["spine"], q["neck"], q["head"] = trunk, trunk, rx(lean * 0.5 * DEG), IDENT
    # The arms swing through the side, a little ahead of the body, a touch before the feet arrive.
    raised = 0.5 + 0.5 * math.cos(2 * math.pi * t)
    for S, side, sgn in (("L", "l", 1), ("R", "r", -1)):
        hip = hip_from(pelvis_pos, trunk, side)
        out = (4 + 14 * wide) * sgn * DEG
        front = [math.sin(out), 0.0, math.cos(out)]
        ankle = np.array([sgn * x, ankle_y, ankle_z])
        knee = two_link_3d(hip, ankle, L_THIGH, L_SHIN, np.array(front))
        q["thigh." + S] = qmul(aim(knee - hip, front), rest_fix("hip." + side, "knee." + side))
        q["shin." + S] = qmul(aim(ankle - knee, front), rest_fix("knee." + side, "ankle." + side))
        q["foot." + S] = qmul(q_axis([0, 1, 0], out), rx(a))
        shoulder = shoulder_from(pelvis_pos, trunk, side)
        b = (14 + 157 * raised) * DEG
        reach_out = (L_UPPER + L_FORE) * 0.985
        way = np.array([sgn * math.sin(b), -math.cos(b), 0.16 + 0.10 * math.sin(b)])
        wrist = shoulder + way / np.linalg.norm(way) * reach_out
        # the elbow a little out and back when low, out when high
        q["upper_arm." + S], q["forearm." + S] = reach(shoulder, wrist, [sgn * (0.3 + raised), 0.0, -1.0 + raised], S)
        q["hand." + S] = q["fingers." + S] = q["forearm." + S]
    return {"root": [round(float(v_), 4) for v_ in root], "q": q}


# ---------- planted poses ----------
# Hands, knees and feet that bear weight stay where they are and the body moves over them (owner, 2026-12-23: "no
# human beings move like that", of a sun salutation blended from whole poses: everything slid under the hips). A
# stage gives the hips' height and z, the turn of pelvis, trunk, neck and head, and for each limb where its end is:
#   foot  (z, height, pitch) of the ball of the foot above its resting place; pitch 0 flat, about 55 on the toes with
#         the heel up, 150 the top of the foot on the floor
#         (turnL, turnR: the foot turned out, degrees)
#   knee  a point the knee rests at (x, y, z), or None to bend straight ahead of the body
#   hand  (planted, z, wrist height, heel off the floor in degrees, arm): planted 1 on the floor at z, 0 in the air
#         with the arm at `arm` degrees, 0 hanging, 90 straight ahead, 180 up
BALL = rig["toe.l"] - rig["ankle.l"]


def ball_for(ankle_y, ankle_z, pitch):
    """The foot that puts the ankle at this height and z."""
    d = q_rot(rx(pitch * DEG), BALL)
    return (ankle_z + float(d[2]), ankle_y + float(d[1]) - float(rig["toe.l"][1]), float(pitch))


def planted_pose(k):
    q = all_ident()
    pelvis, trunk = rx(k["pelvis"] * DEG), rx(k["trunk"] * DEG)
    q["pelvis"], q["spine"], q["neck"], q["head"] = pelvis, trunk, rx(k["neck"] * DEG), rx(k["head"] * DEG)
    hips = np.array([0.0, *k["hips"]])
    foot, turned = {}, {}
    for S, sgn in (("L", 1.0), ("R", -1.0)):
        z, up, pitch = k["foot" + S]
        foot[S] = np.array([sgn * k["ankle_x"], rig["toe.l"][1] + up, z]) - q_rot(rx(pitch * DEG), BALL) * np.array([0.0, 1.0, 1.0])
        turned[S] = q_axis([0, 1, 0], sgn * k["turn" + S] * DEG)
    # The hips give way before a planted hand or foot does; hips held by resting knees do not.
    reach_leg, reach_arm = 0.997 * (L_THIGH + L_SHIN), 0.99 * (L_UPPER + L_FORE)
    for _ in range(12):
        root, at = root_for_hip(hips, pelvis)
        for S, sgn in (("L", 1.0), ("R", -1.0)):
            hip = at + q_rot(pelvis, rig["hip." + S.lower()] - rig["pelvis"])
            sh = shoulder_from(at, trunk, S.lower())
            on, z, y, heel, arm = k["hand" + S]
            for a, b, most, w in ((hip, foot[S], reach_leg, 1.0), (sh, np.array([sgn * k["hand_x"], y, z]), reach_arm, on if k["knee"] is None and y < 0.25 else 0.0)):
                d = b - a
                far = float(np.linalg.norm(d))
                if far > most:
                    hips = hips + d / far * (far - most) * w ** 6 * 0.5 * np.array([0.0, 1.0, 1.0])
    root, at = root_for_hip(hips, pelvis)
    for S, sgn in (("L", 1.0), ("R", -1.0)):
        s = S.lower()
        hip = at + q_rot(pelvis, rig["hip." + s] - rig["pelvis"])
        d = foot[S] - hip
        ahead = np.array([0.0, d[2], -d[1]])  # square to the leg, on the body's front
        way = ahead if k["knee"] is None else np.array([sgn * k["knee"][0], *k["knee"][1:]]) - hip
        knee = two_link_3d(hip, foot[S], L_THIGH, L_SHIN, way)
        up, lo = hinged(knee - hip, foot[S] - knee, way)
        q["thigh." + S], q["shin." + S] = qmul(up, rest_fix("hip." + s, "knee." + s)), qmul(lo, rest_fix("knee." + s, "ankle." + s))
        q["foot." + S] = qmul(turned[S], rx(k["foot" + S][2] * DEG))
        sh = shoulder_from(at, trunk, s)
        on, z, y, heel, arm = k["hand" + S]
        free = sh + 0.985 * (L_UPPER + L_FORE) * np.array([sgn * 0.08, -math.cos(arm * DEG), math.sin(arm * DEG)])
        wrist = free + on * (np.array([sgn * k["hand_x"], y, z]) - free)
        d = wrist - sh
        back = np.array([0.0, -d[2], d[1]])  # an elbow points behind a hanging arm, below one held ahead
        back = back / max(float(np.linalg.norm(back)), 1e-6)
        q["upper_arm." + S], q["forearm." + S] = reach(sh, wrist, back + np.array([sgn * 0.35, 0.0, 0.0]), S)
        flat = qmul(q_axis([0, 1, 0], sgn * 8 * DEG), qmul(rx((heel - 90) * DEG), PRONATE))
        q["hand." + S] = q["fingers." + S] = q_slerp(q["forearm." + S], flat, smooth(on))
    return {"root": [round(float(v), 4) for v in root], "q": q}


def planted(stages, t):
    """A pose at t through (t, stage) keys that loop."""
    knees = [k["knee"] for _, k in stages]
    keys = [(tk, {n: v for n, v in k.items() if n != "knee" or knees[0] is not None}) for tk, k in stages]
    return planted_pose({"knee": None, **_cable_params(keys, t)})


def stage(base=None, both=None, **k):
    """A stage, from another with changes; foot= and hand= set both sides."""
    out = dict(base or dict(knee=None, ankle_x=0.075, hand_x=0.20, turnL=0.0, turnR=0.0))
    for n in ("foot", "hand"):
        if n in k:
            v = k.pop(n)
            out[n + "L"], out[n + "R"] = v, v
    out.update({n: (float(v) if n in ("pelvis", "trunk", "neck", "head", "turnL", "turnR") else v) for n, v in k.items()})
    return {n: tuple(float(x) for x in v) if isinstance(v, tuple) else v for n, v in out.items()}


FLOOR_HAND = 0.085  # the wrist's height over a flat palm
TOPS = 150.0  # the pitch of a foot lying on its top


def on_floor(z, heel=0.0, y=FLOOR_HAND, arm=0.0):
    return (1.0, z, y, heel, arm)


def in_air(arm, z=0.4):
    return (0.0, z, FLOOR_HAND, 0.0, arm)


def there_and_back(ins, enter, release):
    """In through the stages by `enter`, held to `release`, and out the way it came."""
    n = len(ins) - 1
    out = [(t, k) for t, k in ins] + [(release, ins[-1][1])]
    span = ins[-1][0]
    return out + [(release + (1 - release) * (1 - ins[i][0] / span), ins[i][1]) for i in range(n - 1, -1, -1)]


# All fours, the hands under the shoulders and the knees under the hips.
ALL_FOURS = stage(hips=(0.474, -0.09), pelvis=78, trunk=78, neck=45, head=30, foot=ball_for(0.06, -0.467, TOPS), hand=on_floor(0.42))


def downward_dog_sample(t):
    """Adho Mukha Svanasana from all fours: the toes tuck under, the knees lift and the hips go up and back with the
    knees still bent, then the legs straighten and the heels sink. Hands and feet stay where they were."""
    toes = -0.565
    tuck = stage(ALL_FOURS, foot=(toes, 0.0, 62))
    lift = stage(tuck, hips=(0.64, -0.20), pelvis=104, trunk=102, neck=80, head=70, foot=(toes, 0.0, 50))
    dog = stage(tuck, hips=(0.80, -0.36), pelvis=140, trunk=136, neck=132, head=128, foot=(toes, 0.0, 14))
    return planted(there_and_back([(0.0, ALL_FOURS), (0.10, tuck), (0.24, lift), (0.40, dog)], 0.40, 0.75), t)


def cobra_sample(t):
    """Bhujangasana from lying prone with the hands beside the chest: the head lifts first, then the chest peels off
    the floor on partly bent arms. The hips and the legs stay down."""
    prone = stage(hips=(0.115, 0.0), pelvis=88, trunk=87, neck=88, head=88, foot=ball_for(0.055, -0.785, TOPS), hand=on_floor(0.35), hand_x=0.24)
    look = stage(prone, trunk=82, neck=66, head=52)
    cobra = stage(prone, pelvis=80, trunk=54, neck=28, head=4)
    return planted(there_and_back([(0.0, prone), (0.12, look), (0.40, cobra)], 0.40, 0.75), t)


def childs_pose_sample(t):
    """Balasana from kneeling upright, the knees apart: the hips sit back onto the heels, then the trunk folds down
    between the thighs, the hands touch down and slide ahead, and the forehead rests. The knees never move."""
    knee = (0.22, 0.06, 0.0)
    kneel = stage(hips=(0.456, 0.0), pelvis=0, trunk=0, neck=0, head=0, foot=ball_for(0.055, -0.354, TOPS), knee=knee, ankle_x=0.09, hand=in_air(24, 0.42))
    sit = stage(kneel, hips=(0.25, -0.345), pelvis=14, trunk=12, neck=8, head=8, hand=in_air(32, 0.42))
    down = stage(sit, pelvis=60, trunk=62, neck=62, head=62, hand=on_floor(0.42, arm=40))
    child = stage(down, hips=(0.24, -0.35), pelvis=88, trunk=98, neck=106, head=114, hand=on_floor(0.65, arm=60))
    def back(f):  # the hips swing back round the knees, a thigh's length from them
        a, far = f * 61 * DEG, math.sqrt(L_THIGH ** 2 - (knee[0] - rig["hip.l"][0]) ** 2)
        return stage(kneel, hips=(knee[1] + far * math.cos(a), -far * math.sin(a)), pelvis=14 * f, trunk=16 * f, neck=8 * f, head=8 * f, hand=in_air(24 + 8 * f, 0.42))
    return planted(there_and_back([(0.0, kneel), (0.035, back(0.2)), (0.07, back(0.5)), (0.105, back(0.8)), (0.14, sit), (0.28, down), (0.42, child)], 0.42, 0.72), t)


def crow_sample(t):
    """Bakasana from a deep squat on the toes, the hands planted and the knees outside the arms: the shoulders lean
    ahead of the hands until the knees rest on the backs of the upper arms, and only then do the feet come up,
    drawn in to the seat."""
    toes = 0.17
    squat = stage(hips=(0.30, -0.04), pelvis=62, trunk=65, neck=30, head=8, foot=(toes, 0.0, 42), knee=(0.29, 0.38, 0.318), ankle_x=0.09, hand=on_floor(0.42))
    lean = stage(squat, hips=(0.47, 0.0), pelvis=84, trunk=85, neck=46, head=18, foot=(toes, 0.0, 76), knee=(0.27, 0.40, 0.37))
    crow = stage(lean, hips=(0.546, 0.037), pelvis=100, trunk=95, neck=55, head=25, foot=ball_for(0.46, 0.07, 135), knee=(0.255, 0.42, 0.398), ankle_x=0.07)
    return planted(there_and_back([(0.0, squat), (0.20, lean), (0.40, crow)], 0.40, 0.75), t)


def sun_salutation_sample(t):
    """Surya Namaskar: mountain, the arms up, a forward fold until the hands are down, one foot steps back and then
    the other into a plank, the body lowers, the chest lifts into cobra, the hips go back to downward dog, one foot
    steps up between the hands and then the other, and up again to standing on the same spot."""
    here, back, hand = float(rig["toe.l"][2]), -0.81, 0.36
    flat, toes = (here, 0.0, 0.0), (back, 0.0, 52.0)
    stand = stage(hips=(0.856, -0.009), pelvis=0, trunk=0, neck=0, head=0, foot=flat, hand=in_air(3, hand))
    up = stage(stand, pelvis=0, trunk=-4, neck=-8, head=-12, hand=in_air(174, hand))
    half = stage(stand, hips=(0.85, -0.07), pelvis=72, trunk=74, neck=66, head=60, hand=in_air(100, hand))
    fold = stage(stand, hips=(0.84, -0.09), pelvis=122, trunk=136, neck=146, head=150, hand=on_floor(hand, arm=20))
    swing = lambda foot: (-0.30, 0.13, 62.0) if foot == "back" else (-0.42, 0.13, 40.0)
    lunge_r = stage(hips=(0.41, -0.10), pelvis=70, trunk=68, neck=48, head=34, footL=flat, footR=toes, hand=on_floor(hand))
    lift_r = stage(lunge_r, hips=(0.66, -0.09), pelvis=100, trunk=104, neck=96, head=90, footR=swing("back"))
    plank = stage(lunge_r, hips=(0.42, -0.11), pelvis=70, trunk=69, neck=58, head=48, footL=toes)
    lift_l = stage(plank, hips=(0.47, -0.11), pelvis=76, trunk=74, neck=56, head=44, footL=swing("back"))
    low = stage(plank, hips=(0.225, -0.05), pelvis=84, trunk=82, neck=68, head=58, foot=(back, 0.0, 62.0))
    cobra = stage(low, hips=(0.115, 0.0), pelvis=80, trunk=55, neck=28, head=4, foot=ball_for(0.055, -0.785, TOPS))
    dog = stage(plank, hips=(0.74, -0.465), pelvis=132, trunk=128, neck=126, head=122, foot=(back, 0.0, 15.0))
    curl = stage(low, hips=(0.20, -0.055), pelvis=80, trunk=66, neck=44, head=24)  # the toes tuck under again
    pike = stage(dog, hips=(0.52, -0.17), pelvis=104, trunk=100, neck=90, head=80, foot=(back, 0.0, 48.0))
    up_r = stage(dog, hips=(0.60, -0.25), pelvis=100, trunk=98, neck=80, head=70, footL=toes, footR=swing("up"))
    lunge_l = stage(lunge_r, footL=toes, footR=flat)
    up_l = stage(lunge_l, hips=(0.62, -0.09), pelvis=98, trunk=102, neck=96, head=90, footL=swing("up"))
    return planted([(0.0, stand), (0.08, up), (0.125, half), (0.17, fold), (0.19, fold), (0.215, lift_r), (0.24, lunge_r), (0.268, lift_l),
                    (0.295, plank), (0.32, plank), (0.37, low), (0.42, cobra), (0.445, cobra), (0.475, curl), (0.51, pike), (0.55, dog), (0.60, dog), (0.628, up_r),
                    (0.655, lunge_l), (0.68, up_l), (0.71, fold), (0.735, fold), (0.80, half), (0.86, up), (0.90, up), (1.0, stand)], t)


# ---------- a step back: warrior I, low lunge, calf stretch ----------
# The left foot stays where it stood and the right one steps back (owner, 2026-12-23: feet do not slide apart).
def stood(ankle_z, **k):
    return stage(hips=(0.856, ankle_z + 0.028), pelvis=0, trunk=0, neck=0, head=0, foot=ball_for(float(rig["ankle.l"][1]), ankle_z, 0), hand=in_air(3), **k)


def warrior1_sample(t):
    """Virabhadrasana I: the right foot steps back and its heel comes down turned out, the left knee bends over its
    foot, then the arms go up."""
    ankle = float(rig["ankle.l"][1])
    stand = stood(0.25, ankle_x=0.09)
    swing = stage(stand, hips=(0.80, 0.16), pelvis=4, trunk=6, footR=(-0.18, 0.09, 42), hand=in_air(8))
    land = stage(stand, hips=(0.64, -0.08), pelvis=5, trunk=5, footR=ball_for(ankle, -0.68, 0), turnR=42, hand=in_air(20))
    hold = stage(land, hips=(0.585, -0.08), pelvis=4, trunk=2, neck=-2, head=-4, hand=in_air(175))
    return planted(there_and_back([(0.0, stand), (0.09, swing), (0.20, land), (0.41, hold)], 0.41, 0.74), t)


def low_lunge_sample(t):
    """Anjaneyasana: the right foot steps back onto its toes, the knee lowers to the floor and the top of the foot
    goes down, the hips sink forward, then the arms rise and the chest lifts into a slight backbend."""
    stand = stood(0.25)
    swing = stage(stand, hips=(0.78, 0.14), pelvis=6, trunk=10, neck=6, head=4, footR=(-0.22, 0.10, 48), hand=in_air(8))
    land = stage(stand, hips=(0.50, -0.16), pelvis=8, trunk=14, neck=8, head=4, footR=(-0.80, 0.0, 55), hand=in_air(14))
    kneel = stage(land, hips=(0.41, -0.17), pelvis=6, trunk=6, neck=2, head=0, footR=(-0.83, 0.0, 80), hand=in_air(14))
    down = stage(kneel, hips=(0.385, -0.165), trunk=2, neck=-2, head=-4, footR=ball_for(0.055, -0.83, TOPS), hand=in_air(30))
    hold = stage(down, hips=(0.36, -0.15), pelvis=4, trunk=-12, neck=-18, head=-28, hand=in_air(182))
    return planted(there_and_back([(0.0, stand), (0.07, swing), (0.14, land), (0.19, kneel), (0.25, down), (0.41, hold)], 0.41, 0.74), t)


def calf_stretch_sample(t):
    """Calf stretch: the right foot steps back and its heel presses down with the knee straight, then the left knee
    bends, leaning in with the hands on the front thigh (no wall, so the front view is clear: owner, 2026-09-13)."""
    ankle = float(rig["ankle.l"][1])
    stand = stood(0.15, hand_x=0.12)
    swing = stage(stand, hips=(0.83, 0.10), trunk=4, neck=2, footR=(-0.12, 0.07, 40), hand=in_air(8))
    land = stage(stand, hips=(0.81, -0.12), pelvis=8, trunk=8, neck=4, head=2, footR=(-0.41, 0.0, 28), hand=in_air(16))
    lean = stage(land, hips=(0.765, -0.12), pelvis=16, trunk=20, neck=10, head=6, footR=ball_for(ankle, -0.53, 0), hand=on_floor(0.09, heel=35, y=0.665, arm=32))
    return planted(there_and_back([(0.0, stand), (0.08, swing), (0.17, land), (0.40, lean)], 0.40, 0.75), t)


# ---------- standing wide: triangle and warrior II ----------
# The feet step apart one at a time, the front foot turns out, and only then does the body move over them (owner,
# 2026-12-23: "triangle pose too"; both feet had slid apart at once). hips (x, height); tilt of pelvis and trunk over
# the left leg; each foot (x, height, turned out); each arm's angle out from hanging; gaze, the head's turn.
def wide_pose(k):
    q = all_ident()
    pelvis, trunk = q_axis([0, 0, 1], -k["pelvis"] * DEG), q_axis([0, 0, 1], -k["trunk"] * DEG)
    root, at = root_for_hip(np.array([k["hips"][0], k["hips"][1], 0.0]), pelvis)
    q["pelvis"], q["spine"] = pelvis, trunk
    q["neck"], q["head"] = (qmul(trunk, q_axis([0, 1, 0], f * k["gaze"] * DEG)) for f in (0.45, 1.0))
    for S, sgn in (("L", 1.0), ("R", -1.0)):
        s = S.lower()
        x, up, out = k["foot" + S]
        hip = at + q_rot(pelvis, rig["hip." + s] - rig["pelvis"])
        ankle = np.array([x, rig["ankle.l"][1] + up, rig["ankle.l"][2]])
        turn = q_axis([0, 1, 0], sgn * out * DEG)
        toward = np.asarray(q_rot(turn, [0.0, 0.0, 1.0]))
        knee = two_link_3d(hip, ankle, L_THIGH, L_SHIN, toward)
        q["thigh." + S] = qmul(aim(knee - hip, toward), rest_fix("hip." + s, "knee." + s))
        q["shin." + S] = qmul(aim(ankle - knee, toward), rest_fix("knee." + s, "ankle." + s))
        # the heel leads off the floor; a leg held up takes its foot along
        q["foot." + S] = q_slerp(qmul(turn, rx(min(up * 260, 30) * DEG)), q["shin." + S], smooth(min(max((up - 0.08) / 0.25, 0.0), 1.0)))
        a = q_axis([0, 0, 1], sgn * k["arm" + S] * DEG)
        for b in ("upper_arm", "forearm", "hand", "fingers"):
            q[b + "." + S] = a
    return {"root": [round(float(v), 4) for v in root], "q": q}


def wide(stages, t):
    return wide_pose(_cable_params(stages, t))


def stepping_wide(x):
    """From standing: the left foot steps out to x, then the right, the arms rising level; then the left foot turns out."""
    leg, rest = 0.997 * (L_THIGH + L_SHIN), float(rig["ankle.l"][1])
    drop = lambda dx: rest + math.sqrt(leg ** 2 - dx ** 2)
    side = float(rig["hip.l"][0])
    k = dict(hips=(0.0, 0.856), pelvis=0.0, trunk=0.0, gaze=0.0, footL=(0.075, 0.0, 0.0), footR=(-0.075, 0.0, 0.0), armL=3.0, armR=3.0)
    lift_l = dict(k, hips=(-0.03, 0.845), footL=(0.24, 0.08, 6.0), armL=30.0, armR=30.0)
    left = dict(lift_l, hips=(x / 2 - 0.04, drop(x / 2)), footL=(x, 0.0, 12.0), armL=55.0, armR=55.0)
    lift_r = dict(left, hips=(x / 2, drop(x / 2 + 0.03)), footR=(-0.26, 0.07, 6.0), armL=75.0, armR=75.0)
    apart = dict(lift_r, hips=(0.0, drop(x - side)), footR=(-x, 0.0, 10.0), armL=90.0, armR=90.0)
    turned = dict(apart, footL=(x, 0.0, 88.0), footR=(-x, 0.0, -14.0))
    return k, lift_l, left, lift_r, apart, turned


def triangle_sample(t):
    """Utthita Trikonasana: the feet step wide, the left foot turns out, the hips shift to the right as the trunk
    reaches out over the left leg, then it tips until the left hand meets the shin and the right arm points up."""
    ins = stepping_wide(0.47)
    out = dict(ins[-1], hips=(-0.07, 0.757), pelvis=14.0, trunk=22.0, armL=72.0, armR=108.0)
    tri = dict(out, hips=(-0.108, 0.741), pelvis=40.0, trunk=68.0, armL=4.0, armR=178.0, gaze=-50.0)
    ts = (0.0, 0.05, 0.10, 0.15, 0.20, 0.245, 0.31, 0.41)
    return wide(there_and_back(list(zip(ts, (*ins, out, tri))), 0.41, 0.74), t)


def half_moon_sample(t):
    """Ardha Chandrasana on the left leg: the foot turns out, then the body tips over it as one, the right leg rising
    behind as the left hand goes down to the floor, until trunk and leg are level and the right arm points up."""
    x, leg = 0.075, 0.997 * (L_THIGH + L_SHIN)

    def tipped(deg, leg_deg, arm_l, arm_r, **more):
        a, side = deg * DEG, float(rig["hip.l"][0])
        mid = (x - 0.03 * math.sin(a) - side * math.cos(a), float(rig["ankle.l"][1]) + leg + side * math.sin(a))
        up = leg_deg * DEG
        ankle = (mid[0] - side * math.cos(a) - leg * math.sin(up), mid[1] + side * math.sin(a) - leg * math.cos(up))
        return dict(hips=mid, pelvis=float(deg), trunk=float(deg), gaze=0.0, footL=(x, 0.0, 80.0), footR=(ankle[0], ankle[1] - float(rig["ankle.l"][1]), 0.0),
                    armL=float(arm_l), armR=float(arm_r), **more)
    stand = stepping_wide(0.47)[0]
    turned = dict(stand, hips=(0.02, 0.856), footL=(x, 0.0, 80.0), armL=40.0, armR=40.0)
    ins = [(0.0, stand), (0.07, turned), (0.15, tipped(20, 32, 70, 90)), (0.23, tipped(50, 56, 42, 128)), (0.32, tipped(80, 80, 12, 162)), (0.41, dict(tipped(97, 92, 0, 178), gaze=-45.0))]
    return wide(there_and_back(ins, 0.41, 0.74), t)


def warrior2_sample(t):
    """Virabhadrasana II: the feet step wide with the arms level, the left foot turns out, the head turns to look over
    the left hand, and the left knee bends over its foot."""
    ins = stepping_wide(0.56)
    ready = dict(ins[-1], gaze=30.0)
    bent = dict(ready, hips=(0.075, 0.60), gaze=66.0)
    ts = (0.0, 0.05, 0.10, 0.15, 0.20, 0.245, 0.28, 0.41)
    return wide(there_and_back(list(zip(ts, (*ins, ready, bent))), 0.41, 0.74), t)


# ---------- climbing ----------
# Movements on one flat wall, its face at z = CLIMB_FACE and the climber facing +z. Each is a table of stages: where the
# hips are, how the pelvis, trunk and head are turned (yaw to the climber's left, pitch forward, roll to the right,
# degrees), what each hand grips and what the ball (or the heel) of each foot stands on, how that foot is turned, and
# which way each knee and elbow points. src/lib/holds.json says when each limb is on its hold; the page draws the same
# table, and climb_clip.py puts the converted limbs exactly on it.
CLIMB_FACE = 0.50
SOLE = {"ball": np.array([0.0, -0.066, 0.115]), "heel": np.array([0.0, -0.05, -0.045]), "top": np.array([0.0, -0.02, 0.10])}  # from the ankle


def turned_by(ypr):
    return qmul(q_axis([0, 1, 0], ypr[0] * DEG), qmul(q_axis([0, 0, 1], ypr[2] * DEG), rx(ypr[1] * DEG)))


GRIPPED = ("open-hand", "half-crimp", "full-crimp", "pinch", "sloper", "undercling")


def grip_hand(shape, into, press):
    """The right hand's turn with the fingertips of one of fit_grip.py's SHAPES pointing along `into` and pressing along
    `press`, and where from the wrist it holds."""
    d = GRIP[shape]["design"]
    z = np.array(into, float) / np.linalg.norm(into)
    p = np.array(press, float) - np.dot(press, z) * z
    p = p / np.linalg.norm(p)
    return np.column_stack([z, p, np.cross(z, p)]) @ np.column_stack([d["into"], d["press"], d["axis"]]).T, np.array(d["point"])


def climb_pose(k):
    q = all_ident()
    pelvis, trunk, head = turned_by(k["pelvis"]), turned_by(k["trunk"]), turned_by(k["head"])
    q["pelvis"], q["spine"], q["neck"], q["head"] = pelvis, trunk, q_slerp(trunk, head, 0.5), head
    hips = np.array(k["hips"], dtype=float)
    ankle = {}
    for S in "LR":
        q["foot." + S] = turned_by(k["turn" + S])
        heel, top = (min(max(k[n + S], 0.0), 1.0) for n in ("heel", "top"))
        ankle[S] = np.array(k["foot" + S]) - q_rot(q["foot." + S], SOLE["ball"] * (1 - heel - top) + SOLE["heel"] * heel + SOLE["top"] * top)
    H, wrist = {}, {}

    def hold(at):
        for S, sgn in (("L", 1.0), ("R", -1.0)):
            sh = shoulder_from(at, trunk, S.lower())
            grip = np.array(k["hand" + S])
            m = np.array([sgn * -1.0, 1.0, 1.0])  # the left hand worked out as a right one, mirrored
            if k["palm"]:  # flat on top of an edge, the fingers ahead: its place is the wrist's
                H[S], wrist[S] = _qmat(flat_palm(0)), grip
                continue
            way = (grip - sh) / np.linalg.norm(grip - sh) + np.array([0.0, 0.35, 0.35])
            H[S], point = handle_hand((1.0, 0.0, 0.0), way * m), np.array(GRIP["handle"]["design"]["point"])
            on = min(max(k["gripR"], 0.0), 1.0) if S == "R" else 0.0
            if on > 0:  # from a jug to one of the climbing grips
                there, at_grip = grip_hand(GRIPPED[int(round(k["shape"]))], k["intoR"], k["pressR"])
                a, c = q_from_matrix(H[S]), q_from_matrix(there)
                if k["turned"]:  # from palm down to palm up, by way of the thumb up: the straight way round spun the forearm
                    b = q_from_matrix(grip_hand("open-hand", (0.99, 0.09, 0.09), (0.13, -0.7, -0.7))[0])
                    a, c = q_slerp(a, b, on), q_slerp(b, c, on)
                H[S] = _qmat(q_slerp(a, c, on))
                point = point * (1 - on) + at_grip * on
                if k["loose"]:  # and in the air between them not bent sideways: turned in line with the forearm
                    for _ in range(3):
                        w = grip - H[S] @ point
                        far = w - sh
                        w = sh + far * min(1.0, 0.985 * (L_UPPER + L_FORE) / np.linalg.norm(far))
                        fore = w - two_link_3d(sh, w, L_UPPER, L_FORE, np.array(k["elbowR"]))
                        side = math.atan2(np.dot(fore, H[S][:, 0]), -np.dot(fore, H[S][:, 1]))
                        most = 0.35 + 1.2 * (2 * on - 1) ** 4
                        H[S] = H[S] @ _qmat(q_axis([0, 0, 1], k["loose"] * (side - min(max(side, -most), most))))
            wrist[S] = grip - (H[S] @ point) * m
    for _ in range(25):  # the hips give way before a hand or a foot would leave its hold
        root, at = root_for_hip(hips, pelvis)
        hold(at)
        for S in "LR":
            s = S.lower()
            hip = at + q_rot(pelvis, rig["hip." + s] - rig["pelvis"])
            for a, b, most in ((hip, ankle[S], 0.985 * (L_THIGH + L_SHIN)), (shoulder_from(at, trunk, s), wrist[S], 0.985 * (L_UPPER + L_FORE))):
                far = float(np.linalg.norm(b - a))
                if far > most:
                    hips = hips + (b - a) / far * (far - most) * 0.5
    root, at = root_for_hip(hips, pelvis)
    hold(at)
    for S, sgn in (("L", 1.0), ("R", -1.0)):
        s = S.lower()
        hip = at + q_rot(pelvis, rig["hip." + s] - rig["pelvis"])
        way = np.array(k["knee" + S])
        knee = two_link_3d(hip, ankle[S], L_THIGH, L_SHIN, way)
        up, lo = hinged(knee - hip, ankle[S] - knee, way)
        q["thigh." + S], q["shin." + S] = qmul(up, rest_fix("hip." + s, "knee." + s)), qmul(lo, rest_fix("knee." + s, "ankle." + s))
        m = np.array([sgn * -1.0, 1.0, 1.0])
        arm, _ = held_arm(shoulder_from(at, trunk, s) * m, wrist[S] * m, H[S], np.array(k["elbow" + S]) * m)
        for b, v in arm.items():
            q[b.replace(".R", "." + S)] = mirror_q(v) if S == "L" else v
        q["fingers." + S] = q["hand." + S]
    k["gave"] = float(np.linalg.norm(hips - np.array(k["hips"])))
    return {"root": [round(float(v), 4) for v in root], "q": q}


BAR_Z, TOE_Z = CLIMB_FACE - 0.085, CLIMB_FACE - 0.075
# square to the wall on two feet, the knees turned out and the arms long
CLIMB_READY = dict(hips=(0.0, 1.03, 0.17), pelvis=(0, 0, 0), trunk=(0, 4, 0), head=(0, -14, 0),
                   footL=(0.28, 0.42, TOE_Z), footR=(-0.12, 0.42, TOE_Z), turnL=(28, -4, 0), turnR=(-28, -4, 0), heelL=0, heelR=0, topL=0, topR=0, palm=0, shape=0, gripR=0, turned=0, loose=0, intoR=(0, 0, 1), pressR=(0, -1, 0),
                   kneeL=(1.0, 0.25, 0.15), kneeR=(-1.0, 0.25, 0.15), elbowL=(1.0, -0.35, 0.0), elbowR=(-1.0, -0.35, 0.0))


def climb_flow(keys):
    """Stages as changes on one another: [(t, {what changes}), ...], the first repeated at the end."""
    out, k = [], dict(CLIMB_READY)
    for t, change in keys:
        k = {**k, **change}
        out.append((t, {n: tuple(float(x) for x in v) if isinstance(v, tuple) else float(v) for n, v in k.items()}))
    out.append((1.0, out[0][1]))
    return lambda t: climb_pose(_cable_params(out, t))


def climb_and_back(first, *moves):
    """A move, its last stage the end of the hold, and the same way back in the time that is left."""
    keys, k = [(0.0, dict(CLIMB_READY, **first))], dict(CLIMB_READY, **first)
    for t, change in moves:
        k = {**k, **change}
        keys.append((t, k))
    enter, release = keys[-2][0], keys[-1][0]
    return climb_flow(keys + [(release + (1 - release) * (1 - t / enter), k) for t, k in reversed(keys[1:-2])])


EDGE_Z, SMEAR_Z = CLIMB_FACE - 0.045, CLIMB_FACE - 0.006
MANTLE_TOP, PALM_UP = 1.50, 0.055  # the wall's top, and the wrist over it with the palm flat


def hang(y, x=0.0):
    """Hanging by the hands with the hips at (x, y), the knees a little bent and the feet behind."""
    return dict(hips=(x, y, 0.19), footL=(0.09 + x * 0.6, y - 0.74, 0.02), footR=(-0.09 + x * 0.6, y - 0.74, 0.02))


def take(shape, at, into, press, load, jug=(-0.26, 1.72, BAR_Z), by=None, elbow=None, when=(0.08, 0.24, 0.36), lean=0.05, **first):
    """The right hand from a jug to a hold taken with one of the climbing grips, the weight moved onto it (`load`), and
    back. `by` is where the hand passes, `elbow` where the elbow points once it is there, `when` it leaves the jug, is on the
    hold and has the weight, `lean` how far the hips are to the left for the reach."""
    start = dict(dict(hips=(lean - 0.03, 1.03, 0.17), footL=(0.18, 0.42, TOE_Z), footR=(-0.20, 0.42, TOE_Z), handL=(0.20, 2.02, BAR_Z), handR=jug, shape=GRIPPED.index(shape), intoR=into, pressR=press), **first)
    by = by or tuple((a + b) / 2 for a, b in zip(jug[:2], at[:2])) + (0.33,)
    turned = {"elbowR": elbow} if elbow else {}
    return climb_and_back(
        start,
        (when[0], dict(hips=(lean, 1.04, 0.17))),
        ((when[0] + when[1]) / 2, dict(handR=by, gripR=0.5, **{n: tuple((a + b) / 2 for a, b in zip((-1.0, -0.35, 0.0), v)) for n, v in turned.items()})),
        (when[1], dict(handR=at, gripR=1, **turned)),
        (when[2], load),
        (0.62, {}))


CLIMBS = {
    # The left leg swung out straight as a counterweight while the right hand reaches away from it.
    "flagging": climb_and_back(
        dict(hips=(0.05, 1.03, 0.17), handL=(0.12, 2.10, BAR_Z), handR=(-0.24, 2.04, BAR_Z)),
        (0.10, dict(hips=(-0.02, 1.04, 0.18))),
        (0.18, dict(hips=(-0.07, 1.06, 0.20), footL=(0.44, 0.50, 0.38), turnL=(45, 0, 0), kneeL=(0.8, 0.6, 0.0))),
        (0.27, dict(hips=(-0.12, 1.09, 0.22), footL=(0.60, 0.60, 0.44), turnL=(62, 4, 0), kneeL=(0.4, 0.9, 0.0), trunk=(0, 2, 7), pelvis=(0, 0, 6))),
        (0.35, dict(hips=(-0.15, 1.12, 0.23), footL=(0.62, 0.64, 0.45), handR=(-0.42, 1.98, 0.33), trunk=(0, 2, 12), pelvis=(0, 0, 9), head=(-16, -14, 4))),
        (0.43, dict(hips=(-0.17, 1.13, 0.24), footL=(0.63, 0.66, 0.455), handR=(-0.56, 2.20, BAR_Z), trunk=(0, 2, 15), pelvis=(0, 0, 11), head=(-22, -18, 6))),
        (0.61, {})),
    # The right hip turned into the wall on the outside edge of the right foot, for the right hand to reach further up.
    "backstep": climb_and_back(
        dict(hips=(0.05, 1.03, 0.17), footL=(0.32, 0.42, TOE_Z), footR=(-0.15, 0.42, TOE_Z), handL=(0.24, 2.04, BAR_Z), handR=(-0.18, 1.98, BAR_Z)),
        # the hips come out and up while the knee goes past between them and the wall
        (0.08, dict(pelvis=(6, 0, 0), trunk=(3, 4, 0), turnR=(-20, -4, 0), kneeR=(-1.0, 0.25, 0.3), hips=(0.03, 1.09, 0.08))),
        (0.155, dict(pelvis=(30, 0, 0), trunk=(12, 5, 0), turnR=(24, -2, 0), kneeR=(0.0, 0.1, 1.0), hips=(0.02, 1.13, 0.055), elbowR=(-1.0, -0.35, 0.1))),
        (0.23, dict(pelvis=(58, 0, 0), trunk=(24, 3, 0), head=(10, -14, 0), turnR=(66, -2, 0), kneeR=(0.9, 0.2, 0.4), kneeL=(1.0, 0.25, 0.0), turnL=(40, -4, 0), hips=(0.02, 1.10, 0.17), elbowR=(-1.0, -0.35, 0.25))),
        (0.33, dict(pelvis=(68, 0, 0), trunk=(31, 1, 2), head=(10, -20, 0), turnR=(76, 0, 0), kneeR=(1.0, 0.1, 0.1), hips=(0.0, 1.13, 0.23), handR=(-0.16, 2.04, 0.34), elbowR=(-1.0, -0.35, 0.6))),
        (0.42, dict(pelvis=(70, 0, 0), trunk=(33, 1, 4), head=(6, -24, 0), hips=(-0.01, 1.15, 0.245), handR=(-0.20, 2.24, BAR_Z))),
        (0.61, {})),
    # Both feet stay on: the right knee turns in past the front of the body, the hips out from the wall to let it by, and
    # drops, which draws the right hip onto the wall. (It had swung round behind the body: owner, 2026-12-24.)
    "drop-knee": climb_and_back(
        dict(hips=(0.0, 1.03, 0.17), footL=(0.32, 0.42, TOE_Z), footR=(-0.38, 0.62, TOE_Z), turnR=(-38, -4, 0), handL=(0.18, 2.04, BAR_Z), handR=(-0.18, 1.98, BAR_Z)),
        (0.07, dict(pelvis=(5, 0, 0), trunk=(3, 6, 0), turnR=(-26, -2, 0), kneeR=(-1.0, 0.3, 0.35), hips=(0.0, 1.06, 0.06))),
        (0.14, dict(pelvis=(26, 0, 0), trunk=(10, 9, 0), turnR=(2, 2, 0), kneeR=(-0.2, 0.25, 1.0), hips=(0.0, 1.08, -0.02), elbowR=(-1.0, -0.35, 0.1))),
        (0.20, dict(pelvis=(42, 0, 0), trunk=(17, 6, 0), head=(4, -14, 0), turnR=(28, 7, 0), kneeR=(0.6, 0.0, 0.8), hips=(0.0, 1.08, 0.0), turnL=(36, -4, 0))),
        (0.27, dict(pelvis=(56, 0, 0), trunk=(24, 3, 0), head=(2, -17, 0), turnR=(50, 14, 0), kneeR=(0.9, -0.4, 0.3), hips=(-0.01, 1.03, 0.13), turnL=(40, -4, 0), elbowR=(-1.0, -0.35, 0.3))),
        (0.34, dict(pelvis=(64, 0, 0), trunk=(29, 1, 2), head=(0, -20, 0), turnR=(60, 20, 0), kneeR=(0.85, -0.6, 0.0), hips=(-0.03, 1.0, 0.23), handR=(-0.24, 2.0, 0.34), elbowR=(-1.0, -0.35, 0.6))),
        (0.42, dict(pelvis=(66, 0, 0), trunk=(31, 1, 5), head=(-4, -24, 0), hips=(-0.04, 1.0, 0.24), handR=(-0.30, 2.12, BAR_Z))),
        (0.61, {})),
    # The right foot set high, the hips carried over it, then that leg stands the body up.
    "rock-over": climb_and_back(
        dict(hips=(0.02, 1.03, 0.17), footL=(0.16, 0.42, TOE_Z), footR=(-0.18, 0.42, TOE_Z), handL=(0.12, 2.11, BAR_Z), handR=(-0.22, 2.11, BAR_Z)),
        (0.06, dict(hips=(0.05, 1.03, 0.16))),
        (0.12, dict(hips=(0.06, 1.05, 0.15), footR=(-0.30, 0.68, 0.32))),
        (0.18, dict(hips=(0.03, 1.07, 0.15), footR=(-0.34, 0.80, TOE_Z), turnR=(-34, -4, 0))),
        (0.27, dict(hips=(-0.14, 1.12, 0.17), trunk=(0, 8, 4))),
        (0.32, dict(hips=(-0.22, 1.20, 0.19), trunk=(0, 8, 2))),
        (0.40, dict(hips=(-0.27, 1.40, 0.21), trunk=(0, 5, 0), footL=(0.12, 0.72, 0.36), turnL=(20, 14, 0), handR=(-0.34, 2.26, 0.33), head=(-8, -20, 0))),
        (0.46, dict(hips=(-0.28, 1.47, 0.22), footL=(0.10, 0.84, 0.40), handR=(-0.42, 2.54, BAR_Z), head=(-10, -26, 0))),
        (0.58, {})),
    # The right heel on a hold at hip height; the hamstrings pull the hips up toward it, and the arms are spared.
    "heel-hook": climb_and_back(
        dict(hips=(0.0, 1.03, 0.17), footL=(0.12, 0.42, TOE_Z), footR=(-0.20, 0.42, TOE_Z), handL=(0.10, 2.10, BAR_Z), handR=(-0.24, 2.04, BAR_Z)),
        (0.06, dict(hips=(0.03, 1.03, 0.16))),
        (0.13, dict(hips=(0.03, 1.03, 0.14), footR=(-0.50, 0.86, 0.26), turnR=(-55, -20, 0), kneeR=(-0.6, 0.7, -0.5), heelR=0.5, trunk=(0, 5, -4), pelvis=(0, 0, -8))),
        (0.20, dict(hips=(0.02, 1.03, 0.15), footR=(-0.62, 1.0, 0.43), turnR=(-70, -34, 0), kneeR=(-0.1, 0.85, -0.6), heelR=1, trunk=(0, 5, -2), pelvis=(0, 0, -10))),
        (0.32, dict(hips=(-0.09, 1.10, 0.18), trunk=(0, 3, 6), pelvis=(0, 0, -4))),
        (0.40, dict(hips=(-0.13, 1.14, 0.20), trunk=(0, 2, 9), handR=(-0.40, 2.02, 0.33), head=(-12, -18, 4))),
        (0.46, dict(hips=(-0.15, 1.15, 0.21), trunk=(0, 2, 11), handR=(-0.50, 2.22, BAR_Z), head=(-18, -20, 5))),
        (0.58, {})),
    # One foothold, first the left foot's, then both, then the right's; and back.
    "foot-swap": climb_flow([
        (0.0, dict(hips=(0.05, 1.05, 0.17), footL=(0.055, 0.5, TOE_Z), turnL=(16, -4, 0), footR=(-0.27, 0.56, 0.43), turnR=(-20, 6, 0),
                   handL=(0.20, 2.11, BAR_Z), handR=(-0.20, 2.11, BAR_Z), head=(0, 22, 0))),
        (0.10, {}),
        (0.18, dict(footR=(-0.16, 0.60, 0.36), hips=(0.05, 1.06, 0.17))),
        (0.26, dict(footR=(-0.055, 0.5, TOE_Z), turnR=(-16, -4, 0), hips=(0.03, 1.05, 0.17))),
        (0.34, dict(hips=(0.0, 1.05, 0.17))),
        (0.42, dict(hips=(-0.04, 1.05, 0.17))),
        (0.50, dict(footL=(0.16, 0.60, 0.36), hips=(-0.05, 1.06, 0.17))),
        (0.58, dict(footL=(0.27, 0.56, 0.43), turnL=(20, 6, 0), hips=(-0.05, 1.05, 0.17))),
        (0.60, {}),
        (0.68, dict(footL=(0.16, 0.60, 0.36), hips=(-0.05, 1.06, 0.17))),
        (0.76, dict(footL=(0.055, 0.5, TOE_Z), turnL=(16, -4, 0), hips=(-0.03, 1.05, 0.17))),
        (0.84, dict(hips=(0.0, 1.05, 0.17))),
        (0.92, dict(hips=(0.04, 1.05, 0.17)))]),
    # The inside edge of each foot in turn set on a small hold, the big toe on it and the heel out, and stood up on.
    "edging": climb_and_back(
        dict(hips=(0.0, 1.0, 0.17), footL=(0.18, 0.42, EDGE_Z), footR=(-0.18, 0.42, EDGE_Z), turnL=(58, 0, 0), turnR=(-58, 0, 0), handL=(0.22, 2.0, BAR_Z), handR=(-0.22, 2.0, BAR_Z), head=(0, 18, 0)),
        (0.05, dict(hips=(0.05, 1.01, 0.17))),
        (0.12, dict(hips=(0.06, 1.03, 0.16), footR=(-0.22, 0.60, 0.33), turnR=(-50, 6, 0))),
        (0.18, dict(footR=(-0.22, 0.68, EDGE_Z), turnR=(-58, 0, 0))),
        (0.25, dict(hips=(-0.07, 1.10, 0.18))),
        (0.31, dict(hips=(-0.09, 1.20, 0.18), footL=(0.18, 0.56, 0.34), turnL=(50, 6, 0))),
        (0.38, dict(hips=(-0.06, 1.25, 0.18), footL=(0.18, 0.68, EDGE_Z), turnL=(58, 0, 0))),
        (0.46, dict(hips=(0.0, 1.30, 0.19), head=(0, -10, 0))),
        (0.60, {})),
    # No footholds: the soles pressed flat on the wall with the heels low and the hips out, walking up.
    "smearing": climb_and_back(
        dict(hips=(0.0, 0.98, -0.03), trunk=(0, 8, 0), footL=(0.15, 0.50, SMEAR_Z), footR=(-0.15, 0.50, SMEAR_Z), turnL=(8, -50, 0), turnR=(-8, -50, 0),
             kneeL=(0.35, 0.4, 1.0), kneeR=(-0.35, 0.4, 1.0), handL=(0.2, 1.92, BAR_Z), handR=(-0.2, 1.92, BAR_Z), head=(0, 14, 0)),
        (0.06, dict(hips=(0.03, 0.99, -0.03))),
        (0.12, dict(hips=(0.04, 1.0, -0.03), footR=(-0.15, 0.62, 0.40), turnR=(-8, -36, 0))),
        (0.18, dict(footR=(-0.15, 0.70, SMEAR_Z), turnR=(-8, -50, 0))),
        (0.25, dict(hips=(-0.03, 1.05, -0.02))),
        (0.31, dict(hips=(-0.04, 1.08, -0.02), footL=(0.15, 0.62, 0.40), turnL=(8, -36, 0))),
        (0.37, dict(footL=(0.15, 0.70, SMEAR_Z), turnL=(8, -50, 0))),
        (0.46, dict(hips=(0.0, 1.17, -0.02), head=(0, -4, 0))),
        (0.60, {})),
    # The top of the right foot hooked round the far side of a hold, the toes drawn up, pulling the body across.
    "toe-hook": climb_and_back(
        dict(hips=(0.0, 1.03, 0.17), footL=(0.12, 0.42, TOE_Z), footR=(-0.20, 0.42, TOE_Z), handL=(0.10, 2.06, BAR_Z), handR=(-0.24, 2.0, BAR_Z)),
        (0.06, dict(hips=(0.03, 1.03, 0.16))),
        (0.13, dict(hips=(0.03, 1.03, 0.14), footR=(-0.62, 0.74, 0.28), turnR=(-10, -6, -40), kneeR=(-0.5, 1.0, 0.0), topR=0.5, trunk=(0, 5, -4), pelvis=(0, 0, -6))),
        (0.17, dict(hips=(0.02, 1.03, 0.15), footR=(-0.86, 0.90, 0.36), turnR=(0, -4, -72), kneeR=(-0.2, 1.0, 0.1), topR=1)),
        (0.22, dict(footR=(-0.78, 0.92, 0.43), turnR=(0, -8, -84), pelvis=(0, 0, -9))),
        (0.32, dict(hips=(-0.07, 1.08, 0.18), trunk=(0, 3, 4), pelvis=(0, 0, -5))),
        (0.40, dict(hips=(-0.10, 1.11, 0.20), trunk=(0, 2, 7), handR=(-0.38, 2.1, 0.33), head=(-12, -18, 4))),
        (0.46, dict(hips=(-0.12, 1.12, 0.21), trunk=(0, 2, 9), handR=(-0.46, 2.20, BAR_Z), head=(-18, -20, 5))),
        (0.58, {})),
    # A sink on long arms, a drive from the legs, and the hand on the next hold at the top of it, where the body hangs still.
    "deadpoint": climb_flow([
        (0.0, dict(hips=(0.0, 1.06, 0.17), footL=(0.18, 0.48, TOE_Z), footR=(-0.16, 0.48, TOE_Z), handL=(0.16, 2.04, BAR_Z), handR=(-0.20, 2.04, BAR_Z), head=(-4, -24, 0))),
        (0.09, dict(hips=(0.0, 1.09, 0.17))),
        (0.20, dict(hips=(0.0, 0.99, 0.09), trunk=(0, 8, 0))),
        (0.24, dict(hips=(0.0, 0.99, 0.09))),
        (0.30, dict(hips=(-0.03, 1.17, 0.18), trunk=(0, 3, 2))),
        (0.34, dict(hips=(-0.05, 1.29, 0.23), trunk=(0, 0, 5), handR=(-0.24, 2.26, 0.33))),
        (0.38, dict(hips=(-0.06, 1.33, 0.24), trunk=(0, 0, 7), handR=(-0.26, 2.40, BAR_Z))),
        (0.46, dict(hips=(-0.06, 1.28, 0.21), trunk=(0, 2, 7))),
        (0.60, {}),
        (0.67, dict(hips=(-0.05, 1.29, 0.21), trunk=(0, 2, 6))),
        (0.76, dict(hips=(-0.02, 1.22, 0.20), trunk=(0, 3, 3), handR=(-0.24, 2.20, 0.33))),
        (0.85, dict(hips=(0.0, 1.13, 0.18), trunk=(0, 4, 0), handR=(-0.20, 2.04, BAR_Z)))]),
    # A jump: sink, drive, everything off the wall, both hands on the high holds, the swing checked, and climbed back down.
    "dyno": climb_flow([
        (0.0, dict(hips=(0.0, 1.0, 0.15), footL=(0.16, 0.42, TOE_Z), footR=(-0.16, 0.42, TOE_Z), handL=(0.2, 1.96, BAR_Z), handR=(-0.2, 1.96, BAR_Z), head=(0, -26, 0))),
        (0.06, dict(hips=(0.0, 1.05, 0.16))),
        (0.14, dict(hips=(0.0, 0.93, 0.11), trunk=(0, 10, 0))),
        (0.16, {}),
        (0.205, dict(hips=(0.0, 1.17, 0.14), trunk=(0, 4, 0))),
        (0.235, dict(hips=(0.0, 1.32, 0.15), footL=(0.15, 0.47, 0.40), footR=(-0.15, 0.47, 0.40), turnL=(20, 30, 0), turnR=(-20, 30, 0), handL=(0.2, 2.06, 0.36), handR=(-0.2, 2.06, 0.36))),
        (0.265, dict(hips=(0.0, 1.47, 0.15), footL=(0.13, 0.62, 0.22), footR=(-0.13, 0.62, 0.22), turnL=(12, 45, 0), turnR=(-12, 45, 0), kneeL=(0.6, 0.2, 0.8), kneeR=(-0.6, 0.2, 0.8), handL=(0.2, 2.34, 0.36), handR=(-0.2, 2.34, 0.36))),
        (0.30, dict(hips=(0.0, 1.57, 0.14), footL=(0.12, 0.74, 0.08), footR=(-0.12, 0.74, 0.08), handL=(0.2, 2.62, BAR_Z), handR=(-0.2, 2.62, BAR_Z))),
        (0.36, dict(hips=(0.0, 1.55, 0.06), footL=(0.12, 0.73, -0.08), footR=(-0.12, 0.73, -0.08), trunk=(0, 8, 0))),
        (0.44, dict(hips=(0.0, 1.56, 0.17), footL=(0.12, 0.72, 0.20), footR=(-0.12, 0.72, 0.20), trunk=(0, 3, 0))),
        (0.52, dict(hips=(0.0, 1.56, 0.15), footL=(0.16, 0.80, 0.30), footR=(-0.12, 0.72, 0.14), kneeL=(1.0, 0.25, 0.4))),
        (0.57, dict(footL=(0.18, 0.86, TOE_Z), turnL=(28, -4, 0), kneeL=(1.0, 0.25, 0.15), footR=(-0.15, 0.80, 0.30), kneeR=(-1.0, 0.25, 0.4), head=(0, 10, 0))),
        (0.62, dict(footR=(-0.18, 0.86, TOE_Z), turnR=(-28, -4, 0), kneeR=(-1.0, 0.25, 0.15), hips=(0.0, 1.53, 0.17))),
        (0.68, dict(hips=(-0.05, 1.50, 0.18), handL=(0.24, 2.30, 0.33))),
        (0.73, dict(hips=(-0.05, 1.49, 0.18), handL=(0.2, 1.96, BAR_Z))),
        (0.78, dict(hips=(0.03, 1.46, 0.18), handR=(-0.24, 2.30, 0.33))),
        (0.83, dict(hips=(0.03, 1.40, 0.18), handR=(-0.2, 1.96, BAR_Z))),
        (0.88, dict(hips=(-0.04, 1.26, 0.18), footL=(0.18, 0.62, 0.34))),
        (0.92, dict(hips=(-0.04, 1.18, 0.18), footL=(0.16, 0.42, TOE_Z))),
        (0.96, dict(hips=(0.03, 1.10, 0.17), footR=(-0.18, 0.60, 0.34), head=(0, -8, 0)))]),
    # Up a rung and down again on the hands alone, the legs hanging.
    "campus": climb_flow([
        (0.0, dict(hang(1.02), handL=(0.15, 2.06, BAR_Z), handR=(-0.15, 2.06, BAR_Z), head=(0, -26, 0), kneeL=(0.25, 0.2, 1.0), kneeR=(-0.25, 0.2, 1.0), turnL=(6, 40, 0), turnR=(-6, 40, 0))),
        (0.05, {}),
        (0.15, hang(1.24, x=0.03)),
        (0.19, dict(hang(1.28, x=0.04), handR=(-0.15, 2.20, 0.34))),
        (0.24, dict(hang(1.29, x=0.03), handR=(-0.15, 2.34, BAR_Z))),
        (0.32, hang(1.36, x=-0.03)),
        (0.37, dict(hang(1.38, x=-0.03), handL=(0.15, 2.20, 0.34))),
        (0.42, dict(hang(1.38, x=-0.02), handL=(0.15, 2.34, BAR_Z))),
        (0.50, hang(1.30)),
        (0.58, hang(1.30)),
        (0.66, hang(1.38, x=-0.03)),
        (0.71, dict(hang(1.36, x=-0.03), handL=(0.15, 2.20, 0.34))),
        (0.76, dict(hang(1.33, x=-0.03), handL=(0.15, 2.06, BAR_Z))),
        (0.82, hang(1.30, x=0.03)),
        (0.87, dict(hang(1.27, x=0.03), handR=(-0.15, 2.20, 0.34))),
        (0.92, dict(hang(1.20, x=0.02), handR=(-0.15, 2.06, BAR_Z)))]),
    # From standing under a flat top to straight arms over it, the hands turned down on it: a pull that becomes a press.
    "mantling": climb_and_back(
        dict(palm=1, hips=(0.0, 1.02, 0.20), trunk=(0, 0, 0), footL=(0.16, 0.42, TOE_Z), footR=(-0.16, 0.42, TOE_Z), handL=(0.25, MANTLE_TOP + PALM_UP, 0.60), handR=(-0.25, MANTLE_TOP + PALM_UP, 0.60),
             elbowL=(0.45, -0.6, -0.8), elbowR=(-0.45, -0.6, -0.8), head=(0, 6, 0)),
        (0.08, dict(hips=(0.0, 0.97, 0.18))),
        (0.18, dict(hips=(0.0, 1.20, 0.24), trunk=(0, 8, 0), head=(0, 14, 0))),
        (0.24, dict(hips=(0.0, 1.31, 0.27), trunk=(0, 15, 0), footL=(0.14, 0.50, 0.36), footR=(-0.14, 0.50, 0.36), turnL=(16, 24, 0), turnR=(-16, 24, 0), kneeL=(0.6, 0.2, 0.6), kneeR=(-0.6, 0.2, 0.6))),
        (0.32, dict(hips=(0.0, 1.45, 0.30), trunk=(0, 24, 0), head=(0, 20, 0), footL=(0.11, 0.62, 0.24), footR=(-0.11, 0.62, 0.24), turnL=(8, 45, 0), turnR=(-8, 45, 0))),
        (0.44, dict(hips=(0.0, 1.62, 0.32), trunk=(0, 22, 0), head=(0, 8, 0), footL=(0.10, 0.79, 0.20), footR=(-0.10, 0.79, 0.20))),
        (0.60, {})),
    # Both hands brought together on one hold, so that the other can go on.
    "hand-match": climb_and_back(
        dict(hips=(0.03, 1.03, 0.17), footL=(0.24, 0.42, TOE_Z), footR=(-0.18, 0.42, TOE_Z), handL=(0.13, 2.08, BAR_Z), handR=(-0.32, 1.98, BAR_Z)),
        (0.08, dict(hips=(0.06, 1.04, 0.17))),
        (0.15, dict(hips=(0.06, 1.04, 0.17), handR=(-0.18, 2.10, 0.32), elbowR=(-1.0, -0.6, -0.2))),
        (0.22, dict(handR=(0.01, 2.08, BAR_Z))),
        (0.30, dict(hips=(0.05, 1.05, 0.18))),
        (0.38, dict(hips=(0.09, 1.08, 0.19), trunk=(0, 3, -5), handL=(0.32, 2.16, 0.32), head=(12, -18, -3))),
        (0.46, dict(hips=(0.12, 1.10, 0.20), trunk=(0, 2, -8), handL=(0.46, 2.18, BAR_Z), head=(18, -20, -4))),
        (0.60, {})),
    # The grips: fit_grip.py's SHAPES, each taken with the right hand and loaded.
    "open-hand": take("open-hand", (-0.33, 2.06, 0.482), (0, 0, 1), (0, -1, 0), dict(hips=(-0.07, 1.0, 0.15), trunk=(0, 5, 2), head=(-10, -14, 0)), elbow=(-0.35, -0.8, 0.5)),
    "half-crimp": take("half-crimp", (-0.33, 2.06, 0.484), (0, 0, 1), (0, -1, 0), dict(hips=(-0.07, 1.0, 0.16), trunk=(0, 4, 2), head=(-10, -14, 0)), elbow=(-0.35, -0.8, 0.5)),
    "full-crimp": take("full-crimp", (-0.33, 2.06, 0.45), (0, 0, 1), (0, -1, 0), dict(hips=(-0.07, 1.02, 0.17), trunk=(0, 3, 2), head=(-10, -14, 0)), elbow=(-0.6, -0.8, 0.2)),
    "pinch": take("pinch", (-0.46, 1.98, 0.45), (0, 0, 1), (0.4, -0.92, 0), dict(hips=(-0.07, 1.0, 0.15), trunk=(0, 5, 2), head=(-10, -14, 0)), elbow=(-0.2, -0.9, 0.5)),
    "sloper": take("sloper", (-0.24, 1.98, 0.47), (0, 0.62, 0.78), (0, -0.78, 0.62), dict(hips=(-0.08, 0.95, 0.10), trunk=(0, 7, 2), head=(-10, -10, 0)), by=(-0.24, 1.92, 0.26)),
    "gaston": take("open-hand", (-0.1, 1.7, 0.482), (0, 0, 1), (-0.97, -0.25, 0), dict(hips=(0.05, 1.04, 0.15), pelvis=(-8, 0, 0), trunk=(-10, 4, 0), head=(-8, -4, 0)), by=(-0.24, 1.86, 0.28), elbow=(-1.0, 0.15, -0.5), jug=(-0.24, 2.0, BAR_Z)),
    "undercling": take("undercling", (-0.22, 1.3, 0.478), (0, 0.25, 0.97), (0, 0.97, -0.25), dict(hips=(0.0, 1.12, 0.13), trunk=(0, 6, 0), head=(0, -14, 0)), by=(-0.34, 1.64, 0.22), elbow=(-0.2, -1.0, -0.6), turned=1, loose=0.9, when=(0.05, 0.32, 0.42), jug=(-0.20, 1.98, BAR_Z)),
    "sidepull": take("open-hand", (-0.52, 1.8, 0.482), (0, 0, 1), (0.7, -0.71, 0), dict(hips=(0.13, 1.02, 0.15), trunk=(6, 5, -7), head=(-22, -8, -3)), by=(-0.38, 1.90, 0.30), jug=(-0.20, 1.98, BAR_Z), elbow=(-0.5, -0.9, 0.2), lean=0.12, loose=0.9),
}


# ---------- the gym's free weights (owner, 2026-12-24: "start with the missing gym exercises") ----------
# One body for all of them: the hips' middle and the trunk by where they are, each foot by its ankle or its leg's angles, and
# the right arm by the way its bones point or by what it holds, the left its mirror unless given.
GYM_FEET = (0.11, 0.068, -0.03)  # the ankles, standing
HANG_OUT = 0.17  # how far a hanging arm stands off the side


def gym(hips, trunk, feet, arms, pelvis=None, neck=None, head=0.0, twist=0.0, blades=0.0):
    """feet, arms: {"R": ..., "L": ...}, or "R" alone for both sides. A foot is dict(ankle, knee=way, yaw, pitch) or
    dict(angles=(thigh, shin, foot)), or dict(rel=(hip bent, knee bent, foot pointed)) from the pelvis, either with the legs `spread` degrees. An arm is dict(up, fo, thumb), the ways of its bones and of the held handle; or
    dict(point, axis, elbow[, hand]), a handle's place and way, the elbow's way and, if the wrist is bent, the hand's, with
    `slant` how far from the way its `grip` (fit_grip.py) holds it, the hand's end nearer the little finger's side; or
    dict(palm=wrist, yaw, elbow), pressed on something level; or dict(on=point, press, into, elbow, grip): the palm on a
    point, pressing one way and the fingers another. `twist` turns the shoulders about the trunk's length, the head with them.
    pelvis, trunk, neck and head are degrees forward, or a turn. A foot's `turn` is its own; a palm's `at`, what of it is on the point.
    `blades`: how far gym_clip.py draws the shoulder blades back afterwards (1, all of BLADES): the arms start from there."""
    q = all_ident()
    pelvis = trunk if pelvis is None else pelvis
    turned = lambda v: rx(v * DEG) if np.isscalar(v) else v
    P, T = turned(pelvis), qmul(turned(trunk), q_axis([0, 1, 0], twist * DEG))
    root, at = root_for_hip(np.array(hips, float), P)
    q["pelvis"], q["spine"], q["head"] = P, T, turned(head)
    q["neck"] = turned(trunk * 0.4 + head * 0.6 if neck is None else neck)
    if twist:
        q["neck"], q["head"] = (qmul(q[b], q_axis([0, 1, 0], twist * DEG)) for b in ("neck", "head"))
    for S, sgn in (("L", 1.0), ("R", -1.0)):
        s, m = S.lower(), np.array([1.0 if S == "R" or "L" in feet else -1.0, 1.0, 1.0])
        k = feet.get(S, feet["R"])
        apart = q_axis([0, 0, 1], sgn * k.get("spread", 0.0) * DEG)
        if "angles" in k:
            q["thigh." + S], q["shin." + S], q["foot." + S] = (qmul(rx(a * DEG), apart) for a in k["angles"])
        elif "rel" in k:
            flex, bend, point = k["rel"]
            q["thigh." + S] = qmul(P, qmul(rx(-flex * DEG), apart))
            q["shin." + S] = qmul(q["thigh." + S], rx(bend * DEG))
            q["foot." + S] = qmul(q["shin." + S], rx(point * DEG))
        else:
            hip = at + q_rot(P, rig["hip." + s] - rig["pelvis"])
            ankle, way = np.array(k["ankle"], float) * m, np.array(k["knee"], float) * m
            knee = two_link_3d(hip, ankle, L_THIGH, L_SHIN, way)
            up, lo = hinged(knee - hip, ankle - knee, way)
            q["thigh." + S], q["shin." + S] = qmul(up, rest_fix("hip." + s, "knee." + s)), qmul(lo, rest_fix("knee." + s, "ankle." + s))
            q["foot." + S] = k["turn"] if "turn" in k else qmul(q_axis([0, 1, 0], k.get("yaw", 0.0) * m[0] * DEG), rx(k.get("pitch", 0.0) * DEG))
        a = arms.get(S, arms["R"])
        own = S == "R" or "L" in arms  # else worked out as the right arm and mirrored
        flip = np.array([-1.0 if S == "L" else 1.0, 1.0, 1.0])  # everything is solved as a right arm
        given = lambda v: np.array(v, float) * (flip if own else 1.0)
        shoulder = shoulder_from(at, T, s) * flip
        if blades:
            shoulder = shoulder + q_rot(T, blades * (q_rot(BLADES, CLAVICLE) - CLAVICLE))
        if "palm" in a:
            wrist = np.array(a["palm"], float)
            q["upper_arm." + S], q["forearm." + S] = reach(shoulder * flip, wrist, a["elbow"], S)
            q["hand." + S] = q["fingers." + S] = flat_palm(a.get("yaw", 0.0))
            continue
        unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
        if "up" in a:
            elbow = shoulder + unit(given(a["up"])) * L_UPPER
            fore = unit(given(a["fo"]))
            wrist, way = elbow + fore * L_FORE, elbow - shoulder
            H = handle_hand(given(a["thumb"]), fore)
        elif "on" in a:
            H = pressing(given(a["press"]), given(a["into"]))
            wrist, way = given(a["on"]) - H @ np.array(a["at"] if "at" in a else GRIP[a.get("grip", "flat")]["design"]["point"]), given(a["elbow"])
            far = np.linalg.norm(wrist - shoulder)
            wrist = shoulder + (wrist - shoulder) / far * min(far, L_UPPER + L_FORE - 0.002)
        else:
            point, axis, way = given(a["point"]), given(a["axis"]), given(a["elbow"])
            grip = a.get("grip", "handle")
            held, fore = np.array(GRIP[grip]["design"]["point"]), unit(point - shoulder)
            for _ in range(12):
                H = handle_hand(axis, given(a["hand"]) if "hand" in a else fore, grip) @ _qmat(q_axis([0, 0, 1], a.get("slant", 0.0) * DEG))
                wrist = point - H @ held
                far = np.linalg.norm(wrist - shoulder)
                if far > L_UPPER + L_FORE - 0.002:
                    wrist = shoulder + (wrist - shoulder) / far * (L_UPPER + L_FORE - 0.002)
                fore = unit(wrist - two_link_3d(shoulder, wrist, L_UPPER, L_FORE, way))
        arm, _ = held_arm(shoulder, wrist, H, way)
        for b, v in arm.items():
            q[b.replace(".R", "." + S)] = mirror_q(v) if S == "L" else v
        q["fingers." + S] = q["hand." + S]
    return {"root": [round(float(v), 4) for v in root], "q": q}


def pressing(press, into):
    """The right hand's turn (3x3), its palm pressing along `press` and its fingers pointing along `into`."""
    z = press / np.linalg.norm(press)
    y = into - (into @ z) * z
    y = -y / np.linalg.norm(y)
    return np.column_stack([np.cross(y, z), y, z])


# The right shoulder blade drawn back and down under a bar (gym_clip.py turns the collarbone by the same): 25 degrees and 8.
BLADES = qmul(q_axis([0, 1, 0], -25 * DEG), q_axis([0, 0, 1], 8 * DEG))
CLAVICLE = np.array([-0.113, -0.023, 0.0155])  # from its inner end to the shoulder, the trunk upright


def rep(t, there=0.42, held=0.5):
    """0 at the start, 1 from `there` to `held`, and slower back to 0."""
    return splined([(0, 0), (there / 2, 0.5), (there, 1), (held, 1), ((1 + held) / 2, 0.5), (1, 0)], t)


def hanging(lean=0.0, elbow=8.0):
    """An arm hanging by the side with a dumbbell in a neutral grip, the elbow a little soft."""
    a, b = lean * DEG, (lean + elbow) * DEG
    return dict(up=(-HANG_OUT, -math.cos(a), math.sin(a)), fo=(-HANG_OUT * 0.6, -math.cos(b), math.sin(b)), thumb=(0, math.sin(b), math.cos(b)))


STANDING_FOOT = {"R": dict(ankle=(-GYM_FEET[0], *GYM_FEET[1:]), knee=(0, 0, 1))}
GYM_HIP = STAND_HIP - 0.006


def hammer_curl_sample(t):
    """Hammer curl: the upper arms still at the sides, the dumbbells curled with the palms facing each other."""
    f = rep(t)
    a, b = 2 + 12 * f, 10 + 128 * f
    arm = dict(up=(-HANG_OUT, -math.cos(a * DEG), math.sin(a * DEG)), fo=(-HANG_OUT * 0.5 * (1 - f), -math.cos(b * DEG), math.sin(b * DEG)),
               thumb=(0, math.sin(b * DEG), math.cos(b * DEG)))
    return gym((0, GYM_HIP, -0.01), -1.5 * f, STANDING_FOOT, {"R": arm}, pelvis=0)


def shrug_sample(t):
    """Dumbbell shrug: standing still, the arms hanging; gym_clip.py lifts the shoulders."""
    return gym((0, GYM_HIP, -0.01), 2, STANDING_FOOT, {"R": hanging(0, 6)}, pelvis=1)


STEP_TOP = 0.12  # the calf raise's step
CALF = (-26.0, 32.0)  # the feet, heels hanging below the step and as high as they go
TOE_JOINTS = np.array([0.0, -0.0456, 0.1160])  # from the ankle, the foot flat: tools/blender/toe_bones.py


def calf_raise_sample(t):
    """Standing calf raise with the balls of the feet on the edge of a step: the heels lowered below it and raised as high
    as they go, the knees straight, the body going straight up. toe_clip.py keeps the toes flat on the step."""
    f = rep(t)
    pitch = CALF[0] + (CALF[1] - CALF[0]) * f
    joints = np.array([-GYM_FEET[0], STEP_TOP + GYM_FEET[1] + TOE_JOINTS[1], 0.09])  # what the foot tips about
    ankle = joints - q_rot(rx(pitch * DEG), TOE_JOINTS)
    lean = 3.0 - 2.0 * f
    leg = L_THIGH + L_SHIN - 0.004
    z = 0.045  # over the balls of the feet
    y = ankle[1] + math.sqrt(leg ** 2 - (z - ankle[2]) ** 2)
    return gym((0, y, z), lean, {"R": dict(ankle=tuple(ankle), knee=(0, 0, 1), pitch=pitch)}, {"R": hanging(0, 6)})


def gym_lying(trunk, hip_y=BENCH_TOP + 0.07):
    """On a bench, the feet flat on the floor either side."""
    return (0.0, hip_y, 0.15), trunk, {"R": dict(ankle=(-0.19, 0.068, 0.52), knee=(-0.35, 1.0, 0.6), yaw=-12)}


def dumbbell_fly_sample(t):
    """Dumbbell fly on a flat bench: from over the chest the arms open wide with softly bent elbows, and close again."""
    f = rep(t)
    a, bend = 5 + 87 * f, 14 + 16 * f
    way = lambda d, z: (-math.sin(d * DEG), math.cos(d * DEG), z)
    arm = dict(up=way(a, 0.10), fo=way(a - bend, 0.04), thumb=(0, 0, -1))
    hips, trunk, feet = gym_lying(-90)
    return gym(hips, trunk, feet, {"R": arm}, neck=-90, head=-90)


INCLINE = 35.0  # the bench's back from level


def incline_press_sample(t):
    """Incline dumbbell press: lying back on a bench at 35 degrees, the dumbbells pressed from beside the upper chest to
    straight arms over the shoulders, the forearms upright all the way."""
    f = rep(t, 0.45, 0.52)
    down = np.array([0.0, -math.sin(INCLINE * DEG), math.cos(INCLINE * DEG)])  # along the trunk to the hips
    front = np.array([0.0, math.cos(INCLINE * DEG), math.sin(INCLINE * DEG)])
    low = 0.55 * down + np.array([-0.83, 0, 0]) - 0.12 * front
    top = np.array([-0.10, 0.99, 0.06])
    low, top = low / np.linalg.norm(low), top / np.linalg.norm(top)
    a = math.acos(float(low @ top))
    up = (math.sin((1 - f) * a) * low + math.sin(f * a) * top) / math.sin(a)
    arm = dict(up=up, fo=(0.05 + 0.10 * math.sin(math.pi * f), 1.0, 0.0), thumb=(1.0, 0.0, -0.35 + 0.25 * f))
    hips, trunk, feet = gym_lying(INCLINE - 90)
    return gym(hips, trunk, feet, {"R": arm}, neck=INCLINE - 88, head=INCLINE - 80)


def rear_delt_fly_sample(t):
    """Bent-over rear delt fly: hinged at the hips, the dumbbells raised out to the sides from hanging arms."""
    f = rep(t)
    a, bend = 10 + 74 * f, 16.0
    way = lambda d, z: (-math.sin(d * DEG), -math.cos(d * DEG), z)
    arm = dict(up=way(a, 0.06 + 0.12 * f), fo=way(a - bend, 0.05), thumb=(0, 0, 1))
    return gym((0, 0.83, -0.17), 66, STANDING_FOOT, {"R": arm}, head=34)


def one_arm_row_sample(t):
    """One-arm dumbbell row: the left knee and hand on a bench, the back level, the dumbbell in the right hand pulled from a
    hanging arm to the hip, the elbow close to the side."""
    f = rep(t)
    a = 104 * f
    arm = dict(up=(-0.06 - 0.10 * f, -math.cos(a * DEG), -math.sin(a * DEG) + 0.06 * (1 - f)), fo=(0.03 * f, -1.0, 0.05 + 0.10 * math.sin(math.pi * f)), thumb=(0, 0.05, 1))
    knee = ROW_BENCH + KNEELING
    hips = (0.0, knee + L_THIGH - 0.012, 0.0)
    return gym(hips, 80, {"L": dict(angles=(4, 92, 128)), "R": dict(ankle=(-0.24, 0.068, -0.06), knee=(-0.1, 0, 1), yaw=-8)},
               {"R": arm, "L": dict(palm=(0.20, ROW_BENCH + FLOOR_HAND, 0.52), yaw=0, elbow=(0.6, 0.0, -1.0))}, pelvis=78, neck=66, head=52)


ROW_BENCH = 0.405


def squat_feet(x=0.16, yaw=18):
    return {"R": dict(ankle=(-x, 0.068, -0.03), knee=(-0.42, 0, 1), yaw=-yaw)}


def back_squat_sample(t):
    """Barbell back squat: the bar across the upper back, the hips back and down between the knees until the thighs pass
    level, the bar travelling straight over the middle of the feet, and up."""
    f = rep(t, 0.46, 0.5)
    trunk = 4 + 34 * f
    hips = (0.0, GYM_HIP - 0.012 - 0.43 * f, -0.02 - 0.20 * math.sin(f * math.pi / 2))
    bar = gym_on_trunk(hips, trunk, BACK_BAR)
    arm = dict(point=(-ON_BACK, bar[1], bar[2]), axis=(1, 0, 0), elbow=q_rot(rx(trunk * DEG), np.array([-0.6, -1.0, -0.5])))
    return gym(hips, trunk, squat_feet(), {"R": arm}, neck=trunk * 0.5, head=trunk * 0.25, blades=1.0)


ON_BACK = 0.42  # each hand on it from the middle: any wider and the forearms lean out so far that the bar lay askew in the fists (grip.ts, BARBELL_LIE)
BACK_BAR, FRONT_BAR = (0.067, -0.115), (0.06, 0.10)  # the bar from the shoulders' middle, up and ahead of the trunk


def gym_on_trunk(hips, trunk, off):
    _, at = root_for_hip(np.array(hips, float), rx(trunk * DEG))
    T = rx(trunk * DEG)
    mid = (shoulder_from(at, T, "l") + shoulder_from(at, T, "r")) / 2
    return mid + q_rot(T, np.array([0.0, *off]))


def front_squat_sample(t):
    """Front squat: the bar on the front of the shoulders, against the throat, the trunk nearly upright all the way. The arms
    are crossed and the hands laid over the bar: with a hand closed round it, or the fingers hooked under it, this figure's
    elbows get no higher than half way up; crossed, the upper arms are level. The right forearm passes over the left."""
    f = rep(t, 0.46, 0.5)
    trunk = 2 + 17 * f
    hips = (0.0, GYM_HIP - 0.012 - 0.44 * f, -0.03 - 0.14 * math.sin(f * math.pi / 2))
    bar = gym_on_trunk(hips, trunk, FRONT_BAR)
    of_trunk = lambda *v: q_rot(rx(trunk * DEG), np.array(v, float))
    right = dict(on=(0.16, bar[1], bar[2]), grip="draped", into=of_trunk(1.4, -0.3, -1.0), press=of_trunk(0, -1.0, -0.5), elbow=of_trunk(-0.5, 0, 1.0))
    left = dict(on=(-0.18, bar[1], bar[2]), grip="draped", into=of_trunk(-1.4, 0.6, -1.0), press=of_trunk(0, -1.0, -0.1), elbow=of_trunk(0, -0.5, 1.0))
    return gym(hips, trunk, squat_feet(), {"R": right, "L": left}, neck=trunk * 0.4, head=0)


def split_squat_sample(t):
    """Bulgarian split squat, the left leg working: the top of the right foot on a bench behind, the hips lowered straight
    down until the left thigh is level, dumbbells hanging at the sides."""
    f = rep(t, 0.46, 0.5)
    hips = (0.0, 0.775 - 0.29 * f, 0.05 - 0.03 * f)
    trunk = 8 + 10 * f
    return gym(hips, trunk, {"L": dict(ankle=(0.10, 0.068, 0.27), knee=(0.08, 0, 1), yaw=4),
                             "R": dict(ankle=(-0.10, ROW_BENCH + 0.065, -0.56), knee=(-0.05, -1.0, 0.45), pitch=158)},
               {"R": hanging(0, 6)}, pelvis=trunk * 0.7, head=trunk * 0.3)


CHIN_BAR = 2.3


def chin_up_sample(t):
    """Chin-up: hanging from the bar with the palms toward the face, the elbows pulled down in front until the chin is over
    the bar, and lowered to straight arms."""
    f = rep(t, 0.44, 0.52)
    trunk = 2 - 12 * f
    shoulder_y = CHIN_BAR - 0.605 + 0.455 * f
    shoulder_z = -0.035 - 0.085 * math.sin(f * math.pi)
    shoulder_z -= 0.10 * f
    T = rx(trunk * DEG)
    middle = (rig["shoulder.l"] + rig["shoulder.r"]) / 2 - (rig["hip.l"] + rig["hip.r"]) / 2
    hips = np.array([0.0, shoulder_y, shoulder_z]) - q_rot(T, middle)
    arm = dict(point=(-0.19, CHIN_BAR, 0.0), axis=(-1, 0, 0), elbow=(-0.18, -0.6, 1.0))
    return gym(tuple(hips), trunk, {"R": dict(angles=(-4 - 6 * f, 14 + 14 * f, 50))}, {"R": arm}, neck=-4 * f, head=-14 * f)


# The leg machines: src/lib/exercises/gym.ts gives the same seats and grips to src/components/leg-machine.ts.
LEG_SEAT = (0.0, 0.60, 0.0)  # the hips, sitting; the back pad 12 degrees from upright
PRESS_SEAT = (0.0, 0.36, -0.35)  # and lying back 38 degrees from level under the sled, which runs at 45


def seated_legs(shin):
    """On a leg machine, the thighs level, the shins at `shin` degrees, the hands on the handles beside the seat."""
    legs = {"R": dict(angles=(-88, shin, shin - 8))}
    return gym(LEG_SEAT, -12, legs, {"R": dict(point=(-0.27, 0.57, 0.05), axis=(0, 0.2, 1), elbow=(-0.5, 0, -1))}, neck=-4, head=0)


def leg_extension_sample(t):
    """Leg extension: sitting, the shins raised from hanging to nearly straight knees."""
    return seated_legs(12 - 92 * rep(t))


def leg_curl_sample(t):
    """Seated leg curl: from nearly straight knees the heels pulled down and back under the seat."""
    return seated_legs(-78 + 92 * rep(t))


def leg_press_sample(t):
    """Leg press on a 45-degree sled: from nearly straight legs the plate comes down until the knees pass a right angle, and
    is pressed back up; the back stays on its pad."""
    f = rep(t, 0.46, 0.5)
    d = math.sqrt(0.5)
    far = (L_THIGH + L_SHIN) * (0.985 - 0.36 * f)
    ankle = np.array([-0.13, PRESS_SEAT[1] + d * (far + 0.05), PRESS_SEAT[2] + d * (far - 0.05)])
    return gym(PRESS_SEAT, -52, {"R": dict(ankle=tuple(ankle), knee=(-0.3, 1.0, -0.6), pitch=-135)},
               {"R": dict(point=(-0.30, 0.37, -0.46), axis=(0, 0.64, 0.77), elbow=(-0.6, -0.3, -0.5))}, neck=-42, head=-36)


GYM = {"leg-extension": leg_extension_sample, "leg-curl": leg_curl_sample, "leg-press": leg_press_sample, "hammer-curl": hammer_curl_sample, "dumbbell-shrug": shrug_sample, "calf-raise": calf_raise_sample, "dumbbell-fly": dumbbell_fly_sample,
       "incline-dumbbell-press": incline_press_sample, "rear-delt-fly": rear_delt_fly_sample, "one-arm-dumbbell-row": one_arm_row_sample,
       "back-squat": back_squat_sample, "front-squat": front_squat_sample, "bulgarian-split-squat": split_squat_sample, "chin-up": chin_up_sample}


# ---------- more of what a gym floor sees (owner, 2026-12-26: "see what common exercises am i missing and add them") ----------
def both_ways(side):
    """A rep on the right, then its mirror on the left; side(u) is the right's, u from 0 to 1. The arms turn about more than
    the world's x here, so each rotation is mirrored too."""
    def mirrored(s):
        s = mirror_sample(s)
        return {"root": s["root"], "q": {b: mirror_q(v) for b, v in s["q"].items()}}
    return lambda t: side(2 * t) if t < 0.5 else mirrored(side(2 * t - 1))


def swell_over(t, a, b):
    """0 outside a..b, up to 1 in its middle and down again, starting and stopping at rest."""
    return math.sin(math.pi * min(max((t - a) / (b - a), 0.0), 1.0)) ** 2


def toe_foot(x, y, z, pitch, **more):
    """A foot whose ball is over (x, z), `y` over the floor, tipped `pitch` degrees about it, toes down positive."""
    joints = np.array([x, y + GYM_FEET[1] + TOE_JOINTS[1], z])
    return dict(ankle=tuple(joints - q_rot(rx(pitch * DEG), TOE_JOINTS)), pitch=pitch, **{"knee": (0, 0, 1), **more})


def crunch_sample(t):
    """Crunch: lying with the knees bent, the shoulders curled off the floor, the hands reaching past the thighs; the lower back stays down."""
    f = rep(t)
    arm = dict(up=(-0.32, 0.06 + 0.10 * f, 1.0), fo=(-0.02, 0.05 + 0.20 * f, 1.0), thumb=(1.0, 0.2, 0.0))
    return gym((0, 0.115, 0), -90 + 27 * f, {"R": dict(ankle=(-0.12, 0.068, 0.46), knee=(-0.05, 1.0, 0.3))}, {"R": arm}, pelvis=-90 + 3 * f, neck=-90 + 42 * f, head=-86 + 50 * f)


BALL_OUT = 0.33  # the ball's middle from the chest


def russian_twist_sample(t):
    """Russian twist: sitting leaned back with the heels down, a ball in both hands taken to one side and the other by turning the chest."""
    s = math.sin(2 * math.pi * t)
    twist = 46 * s
    trunk, hips = -40, (0.0, 0.11, 0.0)
    T = qmul(rx(trunk * DEG), q_axis([0, 1, 0], twist * DEG))
    _, at = root_for_hip(np.array(hips), rx(-34 * DEG))
    chest = (shoulder_from(at, T, "l") + shoulder_from(at, T, "r")) / 2
    ball = chest + q_rot(T, np.array([0.0, -0.17 - 0.13 * s * s, BALL_OUT]))
    way = lambda *v: tuple(q_rot(T, np.array(v, float)))
    arm = lambda m: dict(on=ball, grip="sloper", press=way(m, 0, 0.05), into=way(0, -0.45, 0.9), elbow=way(-m, -0.9, -0.3))
    return gym(hips, trunk, {"R": dict(ankle=(-0.10, 0.085, 0.60), knee=(-0.12, 1.0, 0.2), pitch=-14)},
               {"R": arm(1), "L": arm(-1)}, pelvis=-34, neck=-22, head=-6, twist=twist)


def dead_bug_side(u):
    """Dead bug: on the back with the arms up and the knees over the hips, the right arm and the left leg lowered away and brought back."""
    f = rep(u, 0.45, 0.52)
    def arm(g):
        a = (2 + 80 * g) * DEG
        w = (-0.05 - 0.06 * g, math.cos(a), -math.sin(a))
        return dict(up=w, fo=w, thumb=(0, -math.sin(a), -math.cos(a)))
    leg = lambda g: dict(angles=(-180 + 81 * g, -90 - 6 * g, -90 + 14 * g))
    return gym((0, 0.12, 0), -90, {"R": leg(0), "L": leg(f)}, {"R": arm(f), "L": dict(arm(0), **{k: tuple(np.array(v) * [-1, 1, 1]) for k, v in arm(0).items()})}, neck=-90, head=-88)


def bird_dog_side(u):
    """Bird dog: on hands and knees, the right arm and the left leg reached out level, and set down again; the back stays still."""
    f = rep(u, 0.42, 0.56)
    hips, trunk, pelvis = (0.0, KNEELING + L_THIGH, 0.0), 81, 84
    _, at = root_for_hip(np.array(hips), rx(pelvis * DEG))
    def arm(S, g):
        sh = shoulder_from(at, rx(trunk * DEG), S.lower())
        m = 1.0 if S == "L" else -1.0
        a, r = 93 * g * DEG, math.sqrt((sh[1] - FLOOR_HAND) ** 2 + 0.02 ** 2)
        r = (r + (L_UPPER + L_FORE - 0.004 - r) * g) * (1 - 0.13 * math.sin(math.pi * g ** 0.6))
        return dict(palm=(sh[0] + m * 0.015, sh[1] - r * math.cos(a), sh[2] + r * math.sin(a) + 0.02 * (1 - g)), elbow=(m * 0.7, 0.4 * g, -1 + 0.6 * g))
    leg = lambda g: dict(angles=(2 + 87 * g, 90 + 2 * g + 11 * math.sin(math.pi * g ** 0.6), 122 - 14 * g))
    return gym(hips, trunk, {"R": leg(0), "L": leg(f)}, {"R": arm("R", f), "L": arm("L", 0)}, pelvis=pelvis, neck=78, head=72)


def superman_sample(t):
    """Superman: lying face down with the arms ahead, the chest, arms and legs lifted off the floor together."""
    f = rep(t, 0.36, 0.6)
    hips, trunk, pelvis = (0.0, 0.112, 0.0), 89 - 17 * f, 89 - 2 * f
    _, at = root_for_hip(np.array(hips), rx(pelvis * DEG))
    def arm(S):
        m = 1.0 if S == "L" else -1.0
        sh = shoulder_from(at, rx(trunk * DEG), S.lower())
        w = np.array([m * 0.10, -0.05 + 0.24 * f, 1.0])
        return dict(palm=sh + w / np.linalg.norm(w) * (L_UPPER + L_FORE - 0.006), elbow=(m, 0.3, 0))
    return gym(hips, trunk, {"R": dict(angles=(90 + 9 * f, 90 + 12 * f, 152 + 6 * f))}, {S: arm(S) for S in "LR"}, pelvis=pelvis, neck=88 - 30 * f, head=88 - 42 * f)


CLIMBER_HAND, CLIMBER_TOE = 0.60, -0.64  # the shoulders over the hands and the balls of the feet, along the floor


def mountain_climber_side(u):
    """Mountain climber: from a high plank the right knee driven to the chest and the foot sent back."""
    f = swell_over(u, 0.07, 0.93)
    sh = np.array([0.0, 0.575, CLIMBER_HAND])
    hip_y = 0.485 + 0.05 * f
    a = math.acos((sh[1] - hip_y) / L_TRUNK)
    hips = (0.0, hip_y, sh[2] - L_TRUNK * math.sin(a))
    back = toe_foot(-0.09, 0.032, CLIMBER_TOE, 78)
    drawn = np.array([-0.11, 0.21, hips[2] - 0.10])
    ankle = np.array(back["ankle"]) + (drawn - np.array(back["ankle"])) * f + np.array([0, 0.08 * swell_over(u, 0.0, 0.5) ** 0.7 + 0.08 * swell_over(u, 0.5, 1.0) ** 0.7, 0])
    hand = lambda m: dict(palm=(m * 0.19, FLOOR_HAND - 0.01, CLIMBER_HAND), elbow=(m * 0.5, 0, -1))
    d = math.degrees(a)
    return gym(hips, d, {"R": dict(ankle=tuple(ankle), knee=(-0.12, -0.35, 1.0), pitch=78 + 32 * f), "L": dict(toe_foot(0.09, 0.032, CLIMBER_TOE, 78), knee=(0, -1, 0.3))},
               {"R": hand(-1), "L": hand(1)}, pelvis=d - 6, neck=d - 12, head=d - 24)


def side_lunge_sample(t):
    """Side lunge: a long step out to the right, the hips sat back over that foot with the left leg straight, and pushed back up to standing."""
    k = lambda *v: splined(list(zip((0, 0.12, 0.25, 0.46, 0.52, 0.72, 0.87, 1), v)), t)
    out = smooth(min(max((t - 0.035) / 0.19, 0.0), 1.0)) - smooth(min(max((t - 0.735) / 0.23, 0.0), 1.0))  # up first, then across
    foot = (-0.11 - 0.67 * out, GYM_FEET[1] + 0.11 * swell_over(t, 0.0, 0.26) ** 0.6 + 0.10 * swell_over(t, 0.70, 1.0) ** 0.6, GYM_FEET[2])
    f = k(0, 0.10, 0.45, 1, 1, 0.45, 0.10, 0)
    x = k(0, -0.12, -0.41, -0.585, -0.585, -0.41, -0.12, 0)
    hips = [x, 0.0, -0.01 - 0.13 * f]
    straight = L_THIGH + L_SHIN - 0.005  # the left leg stays straight, and says how low the hips are
    hips[1] = min(GYM_HIP - 0.008, GYM_FEET[1] + math.sqrt(straight ** 2 - (x + 0.099 - 0.11) ** 2 - (hips[2] - GYM_FEET[2]) ** 2) - 0.004)
    trunk = 2 + 32 * f
    c = gym_on_trunk(hips, trunk, (-0.17, 0.30))
    arm = lambda m: dict(point=(hips[0] + m * 0.055, c[1], c[2]), axis=(-m * 0.15, 1, -0.1), elbow=(m * 0.7, -1.0, -0.1))
    return gym(tuple(hips), trunk, {"R": dict(ankle=foot, knee=(-0.25 - 0.1 * f, 0, 1), yaw=-12 * min(1.0, 2 * f)), "L": dict(ankle=(0.11, *GYM_FEET[1:]), knee=(0.05, 0, 1))},
               {"R": arm(-1), "L": arm(1)}, neck=trunk * 0.5, head=trunk * 0.2)


def reverse_lunge_side(u):
    """Reverse lunge: the right foot stepped back onto its ball, the hips lowered until the left thigh is nearly level, and back up to standing."""
    k = lambda *v: splined(list(zip((0, 0.12, 0.26, 0.46, 0.52, 0.74, 0.88, 1), v)), u)
    ball = -0.03 + TOE_JOINTS[2]
    z = ball + (-0.70 - ball) * (smooth(min(max((u - 0.03) / 0.21, 0.0), 1.0)) - smooth(min(max((u - 0.76) / 0.21, 0.0), 1.0)))  # up first, then back
    up = 0.10 * swell_over(u, 0.0, 0.27) ** 0.6 + 0.10 * swell_over(u, 0.73, 1.0) ** 0.6
    pitch = k(0, 34, 52, 66, 66, 52, 34, 0)
    hips = (0.0, k(GYM_HIP - 0.008, 0.815, 0.70, 0.505, 0.505, 0.70, 0.815, GYM_HIP - 0.008), k(-0.01, -0.06, -0.25, -0.37, -0.37, -0.25, -0.06, -0.01))
    trunk = k(1, 6, 9, 8, 8, 10, 6, 1)
    return gym(hips, trunk, {"R": toe_foot(-0.11, up, z, pitch, knee=(0, -0.3, 1)), "L": dict(ankle=(0.11, *GYM_FEET[1:]), knee=(0.02, 0, 1))}, {"R": hanging(0, 6)}, pelvis=trunk * 0.7)


BOX_TOP, BOX_BACK = 0.36, 0.08  # the step-up's box


def step_up_sample(t):
    """Step-up: the left foot on a box, the body lifted over it by that leg until both feet stand on top, and lowered back to the floor."""
    k = lambda *v: splined(list(zip((0, 0.12, 0.24, 0.34, 0.43, 0.52, 0.62, 0.73, 0.86, 1), v)), t)
    on = BOX_TOP + GYM_FEET[1]
    hips = (0.0, k(0.846, 0.90, 1.04, 1.16, 1.205, 1.205, 1.16, 1.04, 0.90, 0.846), k(-0.10, 0.03, 0.12, 0.17, 0.19, 0.19, 0.17, 0.11, 0.02, -0.10))
    foot = (-0.10, k(0.068, 0.135, 0.42, 0.53, on, on, 0.53, 0.42, 0.135, 0.068), k(-0.14, -0.10, -0.14, 0.04, 0.20, 0.20, 0.04, -0.14, -0.10, -0.14))
    trunk = k(8, 20, 17, 9, 2, 2, 9, 18, 20, 8)
    return gym(hips, trunk, {"R": dict(ankle=foot, knee=(0, 0, 1), pitch=k(0, 38, 42, 12, 0, 0, 12, 42, 38, 0)), "L": dict(ankle=(0.10, on, 0.20), knee=(0.02, 0, 1))},
               {"R": hanging(0, 8)}, pelvis=trunk * 0.7, head=trunk * 0.2)


def goblet_squat_sample(t):
    """Goblet squat: a dumbbell held upright at the chest, its upper end in both hands, the elbows close under it, the hips lowered between the knees, the trunk nearly upright."""
    f = rep(t, 0.46, 0.5)
    trunk = 2 + 19 * f
    hips = (0.0, GYM_HIP - 0.014 - 0.44 * f, -0.02 - 0.15 * math.sin(f * math.pi / 2))
    c = gym_on_trunk(hips, trunk, (0.03, 0.215))
    # each hand a little round to the front of the end, pointing out from upright and then ahead (fit_grip.py's TILT and ROLL)
    side, tilt, roll = math.radians(15), math.radians(35), math.radians(40)
    out, up = np.array([-math.cos(side), 0.0, math.sin(side)]), np.array([0.0, 1.0, 0.0])
    press, into = math.sin(tilt) * up - math.cos(tilt) * out, math.cos(tilt) * up + math.sin(tilt) * out
    into = into * math.cos(roll) + np.cross(press, into) * math.sin(roll)
    arm = dict(on=(0.0, c[1], c[2]), grip="cup", press=press, into=into, elbow=(0.0, -1.0, -0.8))  # the dumbbell hangs plumb
    return gym(hips, trunk, squat_feet(0.17, 22), {"R": arm}, neck=trunk * 0.4, head=0)


def jump_height(t, air):
    """The hips' height through the jump: driven up from the squat to the speed they leave the floor with, flying, and caught."""
    fast = 0.30 * 2 / 0.13  # the flight's speed as it starts and ends
    def run(a, b, ya, yb, va, vb):
        h, u = b - a, (t - a) / (b - a)
        return (2 * u ** 3 - 3 * u ** 2 + 1) * ya + (u ** 3 - 2 * u ** 2 + u) * h * va + (3 * u ** 2 - 2 * u ** 3) * yb + (u ** 3 - u ** 2) * h * vb
    if t < 0.28:
        return run(0, 0.28, 0.842, 0.52, 0, 0)
    if t < 0.42:
        return run(0.28, 0.42, 0.52, 0.885, 0, fast)
    if t < 0.68:
        return 0.885 - 0.02 * (t - 0.42) / 0.26 + air
    return run(0.68, 0.80, 0.865, 0.62, -fast, 0) if t < 0.80 else run(0.80, 1, 0.62, 0.842, 0, 0)


def jump_squat_sample(t):
    """Jump squat: down into a squat, a jump as high as it goes off the balls of the feet, landing on them and sinking to take it."""
    k = lambda *v: splined(list(zip((0, 0.28, 0.42, 0.55, 0.68, 0.80, 1), v)), t)
    pitch = splined([(0, 0), (0.33, 0), (0.42, 44), (0.55, 48), (0.68, 34), (0.75, 0), (1, 0)], t)
    air = 0.30 * max(0.0, 1 - ((t - 0.55) / 0.13) ** 2)
    trunk = k(3, 40, 6, 1, 8, 30, 3)
    hips = (0.0, jump_height(t, air), k(-0.01, -0.19, 0.03, 0.04, 0.01, -0.13, -0.01))
    a, b = k(8, 48, -20, -38, -8, 34, 8), k(20, 104, 0, -20, 24, 84, 20)
    arm = dict(up=(-0.2, -math.cos(a * DEG), math.sin(a * DEG)), fo=(-0.06, -math.cos(b * DEG), math.sin(b * DEG)), thumb=(0, math.sin(b * DEG), math.cos(b * DEG)))
    return gym(hips, trunk, {"R": toe_foot(-0.15, air, GYM_FEET[2] + TOE_JOINTS[2], pitch, knee=(-0.3, 0, 1), yaw=-10)}, {"R": arm}, neck=trunk * 0.5, head=trunk * 0.25)


SUMO_BAR = 0.115  # the bar over the middle of the feet, close to the shins


def sumo_deadlift_sample(t):
    """Sumo deadlift, a rep from the top: the feet wide and turned out, the hands inside the knees, the bar lowered to the floor and stood up with."""
    f = rep(t, 0.46, 0.52)
    trunk = 2 + 45 * f
    hips = (0.0, 0.792 - 0.335 * f, -0.02 - 0.25 * math.sin(f * math.pi / 2))
    sh = gym_on_trunk(hips, trunk, (0, 0))
    y = sh[1] - math.sqrt((L_UPPER + L_FORE + 0.066) ** 2 - (SUMO_BAR - sh[2]) ** 2)
    arm = dict(point=(-0.175, y, SUMO_BAR), axis=(1, 0, 0), elbow=(-0.5, 0, -1))
    return gym(hips, trunk, {"R": dict(ankle=(-0.36, 0.068, -0.03), knee=(-0.85, 0, 1), yaw=-36)}, {"R": arm}, neck=trunk * 0.6, head=trunk * 0.35)


def good_morning_sample(t):
    """Good morning: the bar on the upper back, the hips pushed back with the knees only softly bent until the trunk is near level, and stood back up."""
    f = rep(t, 0.46, 0.5)
    trunk = 4 + 64 * f
    hips = (0.0, GYM_HIP - 0.012 - 0.035 * f, -0.01 - 0.20 * f)
    bar = gym_on_trunk(hips, trunk, BACK_BAR)
    arm = dict(point=(-ON_BACK, bar[1], bar[2]), axis=(1, 0, 0), elbow=q_rot(rx(trunk * DEG), np.array([-0.6, -1.0, -0.5])))
    return gym(hips, trunk, {"R": dict(ankle=(-0.12, *GYM_FEET[1:]), knee=(-0.05, 0, 1))}, {"R": arm}, neck=trunk * 0.75, head=trunk * 0.6, blades=1.0)


WALL_SIT_FEET = 0.40


def wall_sit_sample(t):
    """Wall sit: the back slid down a wall until the thighs are level over upright shins, held there, and slid back up."""
    f = splined([(0, 0), (0.12, 0.5), (0.25, 1), (0.78, 1), (0.89, 0.5), (1, 0)], t)
    return gym((0, 0.735 - 0.262 * f, 0), 0, {"R": dict(ankle=(-0.11, 0.068, WALL_SIT_FEET), knee=(-0.03, 0.2, 1))}, {"R": hanging(4, 8)}, neck=0, head=0)


def skull_crusher_sample(t):
    """Lying triceps extension: on a bench with the bar over the shoulders, only the elbows bend, taking the bar to just past the crown, and straighten."""
    f = rep(t, 0.46, 0.5)
    a, b = (8 + 16 * f) * DEG, (10 + 96 * f) * DEG
    arm = dict(up=(-0.23, math.cos(a), -math.sin(a)), fo=(0.20 + 0.24 * f, math.cos(b), -math.sin(b)), thumb=(1, 0, 0))
    hips, trunk, feet = gym_lying(-90)
    return gym(hips, trunk, feet, {"R": arm}, neck=-90, head=-90)


def shoulder_press_sample(t):
    """Seated dumbbell shoulder press: from beside the ears the dumbbells pressed up to straight arms over the shoulders, the forearms upright all the way."""
    f = rep(t, 0.45, 0.52)
    low, top = np.array([-0.80, -0.52, 0.34]), np.array([-0.13, 0.99, 0.03])
    low, top = low / np.linalg.norm(low), top / np.linalg.norm(top)
    a = math.acos(float(low @ top))
    up = (math.sin((1 - f) * a) * low + math.sin(f * a) * top) / math.sin(a)
    arm = dict(up=up, fo=(0.04 + 0.10 * math.sin(math.pi * f), 1.0, 0.0), thumb=(1.0, 0.0, -0.3 + 0.15 * f))
    return gym((0, 0.505, 0.0), -10, {"R": dict(ankle=(-0.17, 0.068, 0.44), knee=(-0.2, 0.3, 1), yaw=-10)}, {"R": arm}, neck=-5, head=0)


def front_raise_sample(t):
    """Dumbbell front raise: the arms, almost straight, raised in front from the thighs to the shoulders' height, the palms down."""
    f = rep(t)
    a, b = (14 + 74 * f) * DEG, (20 + 74 * f) * DEG
    arm = dict(up=(-0.10, -math.cos(a), math.sin(a)), fo=(0.02, -math.cos(b), math.sin(b)), thumb=(1, 0, 0))
    return gym((0, GYM_HIP, -0.01), -2.5 * f, STANDING_FOOT, {"R": arm}, pelvis=0, head=0)


DIP_BOX, DIP_EDGE = 0.42, -0.18  # the box behind, and its front edge


def bench_dip_sample(t):
    """Bench dip: the hands on the edge of a box behind, the hips close in front of it, lowered by bending the elbows straight back, and pressed up."""
    f = rep(t, 0.46, 0.5)
    trunk = -16 + 5 * f
    hand = np.array([0.20, DIP_BOX + FLOOR_HAND, DIP_EDGE - 0.04])
    sh = np.array([0, hand[1] + 0.472 - 0.108 * f, hand[2] + 0.02 + 0.045 * f])
    hips = sh - q_rot(rx(trunk * DEG), np.array([0, L_TRUNK, 0]))
    arm = lambda m: dict(palm=hand * [m, 1, 1], elbow=(m * 0.12, 0.1, -1.0))
    return gym((0.0, hips[1], hips[2]), trunk, {"R": dict(ankle=(-0.11, 0.068, 0.50), knee=(-0.05, 0.8, 0.6))}, {"R": arm(-1), "L": arm(1)}, neck=trunk * 0.5, head=0)


ROW_BAR = 0.85  # the inverted row's bar


def inverted_row_sample(t):
    """Inverted row: under a bar at waist height with the heels on the floor and the body in one line, the chest pulled to the bar and lowered to straight arms."""
    f = rep(t)
    far, height = 1.153, ROW_BAR - 0.072  # the bar from the ankles, the same all through
    lift_ = (math.degrees(math.asin(height / far)) - (26.6 - 19.4 * f)) * DEG
    head = np.array([0, math.sin(lift_), -math.cos(lift_)])
    ankle = np.array([0, 0.072, math.sqrt(far ** 2 - height ** 2)])
    hips = ankle + head * (L_THIGH + L_SHIN - 0.004)
    a = math.degrees(lift_) - 90
    arm = dict(point=(-0.27, ROW_BAR, 0.0), axis=(1, 0, 0), elbow=(-0.75, -1.0, 0.25))
    return gym(tuple(hips), a, {"R": dict(ankle=(-0.10, *ankle[1:]), knee=(0, 1, 0.3), pitch=a + 14)}, {"R": arm}, neck=a + 4, head=a + 8)


def high_knees_sample(t):
    """High knees: running on the spot on the balls of the feet, each knee in turn up to the hips, the arms swinging against the legs."""
    s = math.sin(2 * math.pi * t)
    def leg(m, lifted):
        g = max(lifted, 0.0) ** 1.4
        z = GYM_FEET[2] + TOE_JOINTS[2]
        p = toe_foot(m * 0.095, 0.40 * g, z + 0.33 * g * g, 16 + 26 * math.sin(math.pi * min(g * 1.15, 1.0)) - 4 * g)
        return p
    def arm(m, fore):
        a, c = (6 + 38 * fore) * DEG, (6 + 38 * fore + 92 + 12 * fore) * DEG
        return dict(up=(m * 0.22, -math.cos(a), math.sin(a)), fo=(-m * 0.12, -math.cos(c), math.sin(c)), thumb=(0, math.sin(c), math.cos(c)))
    hop = 0.030 * math.cos(2 * math.pi * t) ** 2
    return gym((0, GYM_HIP - 0.022 + hop, 0.0), 4, {"R": leg(-1, s), "L": leg(1, -s)}, {"R": arm(-1, -s), "L": arm(1, s)}, pelvis=1, neck=2, head=0)


GYM.update({"crunch": crunch_sample, "russian-twist": russian_twist_sample, "dead-bug": both_ways(dead_bug_side), "bird-dog": both_ways(bird_dog_side), "superman": superman_sample,
            "mountain-climber": both_ways(mountain_climber_side), "side-lunge": side_lunge_sample, "reverse-lunge": both_ways(reverse_lunge_side), "step-up": step_up_sample, "goblet-squat": goblet_squat_sample,
            "jump-squat": jump_squat_sample, "sumo-deadlift": sumo_deadlift_sample, "good-morning": good_morning_sample, "wall-sit": wall_sit_sample, "skull-crusher": skull_crusher_sample,
            "dumbbell-shoulder-press": shoulder_press_sample, "front-raise": front_raise_sample, "bench-dip": bench_dip_sample, "inverted-row": inverted_row_sample, "high-knees": high_knees_sample})


# ---------- the next thirty (owner, 2026-12-26: "yes go ahead with the 20", "add the push-up variations too, and the yoga ones too") ----------
def toward(*v):
    return np.array(v, float) / np.linalg.norm(v)


def dumbbell_bench_press_sample(t):
    """Dumbbell bench press: lying flat, the dumbbells pressed from beside the chest to straight arms over the shoulders, the forearms upright."""
    f = rep(t, 0.45, 0.52)
    low, top = toward(-0.80, -0.30, 0.46), toward(-0.10, 0.99, 0.04)
    a = math.acos(float(low @ top))
    up = (math.sin((1 - f) * a) * low + math.sin(f * a) * top) / math.sin(a)
    hips, trunk, feet = gym_lying(-90)
    return gym(hips, trunk, feet, {"R": dict(up=up, fo=(0.05 + 0.10 * math.sin(math.pi * f), 1.0, 0.0), thumb=(1.0, 0.0, -0.35 + 0.25 * f))}, neck=-90, head=-90)


def close_grip_press_sample(t):
    """Close-grip bench press, from straight arms: the hands as far apart as the shoulders, the bar lowered to the lower chest with the elbows close to the sides, and pressed back up."""
    f = rep(t, 0.46, 0.5)
    hips, trunk, feet = gym_lying(-90)
    sh = gym_on_trunk(hips, trunk, (0, 0))
    arm = dict(point=(-0.19, sh[1] + 0.600 - 0.435 * f, sh[2] + 0.03 + 0.15 * f), axis=(1, 0, 0), elbow=(-0.42, -0.5, 1.0))
    return gym(hips, trunk, feet, {"R": arm}, neck=-90, head=-90)


def arnold_press_sample(t):
    """Arnold press: seated, from the dumbbells before the shoulders with the palms toward the face, the elbows open out and the
    palms turn ahead as they are pressed overhead, and all of it back."""
    f = rep(t, 0.45, 0.52)
    along = lambda *v: np.array([splined([(0, a), (0.45, b), (1, c)], f) for a, b, c in zip(*v)])
    up = along((-0.16, -0.80, 0.58), (-0.92, -0.05, 0.38), (-0.13, 0.99, 0.03))
    fo = along((0.02, 1.0, -0.06), (0.10, 1.0, 0.0), (0.04, 1.0, 0.0))
    a = math.pi * splined([(0, 0.02), (0.55, 0.80), (1, 0.93)], f)
    arm = dict(up=up, fo=fo, thumb=(-math.cos(a), 0.0, -math.sin(a)))
    return gym((0, 0.505, 0.0), -10, {"R": dict(ankle=(-0.17, 0.068, 0.44), knee=(-0.2, 0.3, 1), yaw=-10)}, {"R": arm}, neck=-5, head=0)


def upright_row_sample(t):
    """Upright row: the bar drawn up close to the body from the thighs to the chest, led by the elbows."""
    f = rep(t)
    arm = dict(point=(-0.19, 0.79 + 0.39 * f, 0.135 + 0.045 * f), axis=(1, 0, 0), elbow=(-1.0, 0.25 * f, -0.5 + 0.55 * f), hand=(0.25 * f, -1.0, 0.12 + 0.28 * f))
    return gym((0, GYM_HIP, -0.01), 2 - 3 * f, STANDING_FOOT, {"R": arm}, pelvis=1, head=0)


PREACH = 48.0  # the pad's slope from plumb; src/lib/exercises/thirty.ts draws it under the arms


def preacher_curl_sample(t):
    """Preacher curl: sitting with the backs of the upper arms on a sloped pad, the bar curled from nearly straight elbows, palms up."""
    f = rep(t)
    a, b = PREACH * DEG, (PREACH + 9 + 103 * f) * DEG
    arm = dict(up=(-0.03, -math.cos(a), math.sin(a)), fo=(-0.03 + 0.05 * f, -math.cos(b), math.sin(b)), thumb=(-1, 0, 0))
    return gym((0, 0.52, 0.0), 14, {"R": dict(ankle=(-0.19, 0.068, 0.36), knee=(-0.35, 0.3, 1), yaw=-14)}, {"R": arm}, neck=12, head=14)


EXTENSION_FOOT = (0.24, -0.555)  # the ankles, up and along
EXTENSION_LEGS = 45.0  # how far the legs lean ahead


def back_extension_sample(t):
    """Back extension on a 45-degree bench: the thighs on the pad and the heels held, the trunk lowered from the hips and raised until it is in line with the legs; the arms crossed on the chest."""
    f = rep(t)
    leg = EXTENSION_LEGS * DEG
    far = L_THIGH + L_SHIN - 0.004
    ankle = np.array([-0.10, *EXTENSION_FOOT])
    hips = (0.0, ankle[1] + far * math.cos(leg), ankle[2] + far * math.sin(leg))
    trunk = 116 - 70 * f
    of = lambda *v: tuple(q_rot(rx(trunk * DEG), np.array(v, float)))
    mid = gym_on_trunk(hips, trunk, (0, 0))
    arms = {"R": dict(on=tuple(mid + of(0.125, -0.035, 0.100)), press=of(0.25, 0, -1), into=of(1, 0.62, 0), elbow=of(-0.6, -1, 0.35), at=PALM),
            "L": dict(on=tuple(mid + of(-0.115, -0.075, 0.135)), press=of(-0.25, 0, -1), into=of(-1, 0.62, 0), elbow=of(0.6, -1, 0.45), at=PALM)}
    return gym(hips, trunk, {"R": dict(ankle=tuple(ankle), knee=(0, -0.5, 1), pitch=EXTENSION_LEGS)}, arms, pelvis=88 - 42 * f, neck=trunk - 4, head=trunk - 8)


def thighs_apart(open_):
    """Sitting in the hip machine, each thigh `open_` degrees out from straight ahead, the shins hanging from the knees."""
    a = open_ * DEG
    knee = np.array([-0.099 - L_THIGH * math.sin(a), LEG_SEAT[1], L_THIGH * math.cos(a)])
    ankle = knee + np.array([-0.015 * math.sin(a), -(L_SHIN - 0.004), 0.03 * math.cos(a)])
    return gym(LEG_SEAT, -12, {"R": dict(ankle=tuple(ankle), knee=(-math.sin(a), 1.0, math.cos(a)), yaw=-open_)},
               {"R": dict(point=(-0.27, 0.57, -0.02), axis=(0, 0.2, 1), elbow=(-0.5, 0, -1))}, neck=-4, head=0)


def hip_abduction_sample(t):
    """Hip abduction machine: sitting, the knees pressed apart against the pads outside them."""
    return thighs_apart(4 + 34 * rep(t))


def hip_adduction_sample(t):
    """Hip adduction machine: sitting with the thighs held apart, the knees squeezed together against the pads inside them."""
    return thighs_apart(40 - 33 * rep(t))


CALF_SEAT = (0.0, 0.535, 0.0)
SEATED_CALF = (-20.0, 30.0)


def seated_calf_raise_sample(t):
    """Seated calf raise: the balls of the feet on a step and a pad across the knees, the heels lowered below the step and raised."""
    pitch = SEATED_CALF[0] + (SEATED_CALF[1] - SEATED_CALF[0]) * rep(t)
    joints = np.array([-0.11, STEP_TOP + GYM_FEET[1] + TOE_JOINTS[1], 0.52])
    ankle = joints - q_rot(rx(pitch * DEG), TOE_JOINTS)
    way = np.array([0.0, 1.0, 0.4])
    knee = two_link_3d(np.array([-0.099, CALF_SEAT[1], 0.0]), ankle, L_THIGH, L_SHIN, way)
    arm = dict(point=(-0.12, knee[1] + 0.175, knee[2] - 0.02), axis=(1, 0, 0), elbow=(-0.8, -0.8, -0.6))
    return gym(CALF_SEAT, 5, {"R": dict(ankle=tuple(ankle), knee=tuple(way), pitch=pitch)}, {"R": arm}, neck=4, head=6)


PEC_SEAT = (0.0, 0.52, 0.0)


def pec_deck_sample(t):
    """Pec deck: sitting upright against the pad, the arms, softly bent and level, swept from out at the sides until the handles meet in front."""
    f = rep(t)
    a, bend = 84 - 88 * f, 24 - 6 * f
    way = lambda d, y: (-math.sin(d * DEG), y, math.cos(d * DEG))
    return gym(PEC_SEAT, -6, {"R": dict(ankle=(-0.17, 0.068, 0.42), knee=(-0.2, 0.3, 1), yaw=-10)}, {"R": dict(up=way(a, -0.12), fo=way(a - bend, -0.02), thumb=(0, 1, 0))}, neck=-3, head=0)


def donkey_kick_side(u):
    """Donkey kick: on hands and knees, one thigh raised behind with the knee still bent until it is level, the sole to the ceiling, and lowered."""
    f = rep(u, 0.42, 0.52)
    hips, trunk, pelvis = (0.0, KNEELING + L_THIGH, 0.0), 77, 82
    _, at = root_for_hip(np.array(hips), rx(pelvis * DEG))
    def arm(S):
        sh, m = shoulder_from(at, rx(trunk * DEG), S.lower()), 1.0 if S == "L" else -1.0
        return dict(palm=(sh[0] + m * 0.015, FLOOR_HAND, sh[2] + 0.05), elbow=(m * 0.7, 0, -1))
    leg = lambda g: dict(angles=(2 + 84 * g, 90 + 82 * g, 122 + 52 * g))
    return gym(hips, trunk, {"R": leg(f), "L": leg(0)}, {S: arm(S) for S in "LR"}, pelvis=pelvis + 5 * f, neck=78, head=72)


def reverse_crunch_sample(t):
    """Reverse crunch: on the back with the knees bent over the hips, the pelvis curled up off the floor and the knees toward the chest; the shoulders stay down."""
    f = rep(t)
    trunk = -90 - 13 * f
    hips = np.array([0.0, 0.115, -L_TRUNK]) + q_rot(rx(trunk * DEG), np.array([0.0, -L_TRUNK, 0.0]))
    arm = dict(on=(-0.31, 0.02, -0.03), press=(0, -1, 0), into=(0.10, 0, 1), elbow=(-1, 0, 0), at=PALM)
    return gym(tuple(hips), trunk, {"R": dict(angles=(-178 - 50 * f, -92 - 34 * f, -80 - 34 * f))}, {"R": arm}, pelvis=-90 - 36 * f, neck=-90, head=-88)


def thruster_sample(t):
    """Dumbbell thruster: the dumbbells at the shoulders, down into a full squat, and out of it straight on into a press overhead."""
    k = lambda *v: splined(list(zip((0, 0.16, 0.32, 0.36, 0.48, 0.58, 0.68, 0.74, 0.86, 1), v)), t)
    f = k(0, 0.5, 1, 1, 0.45, 0, 0, 0, 0, 0)
    g = k(0, 0, 0, 0, 0.02, 0.30, 1, 1, 0.45, 0)
    trunk = 2 + 21 * f
    hips = (0.0, GYM_HIP - 0.014 - 0.44 * f, -0.02 - 0.16 * math.sin(f * math.pi / 2))
    low, top = toward(-0.42, -0.72, 0.55), toward(-0.12, 0.99, 0.05)
    a = math.acos(float(low @ top))
    up = (math.sin((1 - g) * a) * low + math.sin(g * a) * top) / math.sin(a)
    arm = dict(up=up, fo=(0.05 + 0.05 * math.sin(math.pi * g), 1.0, -0.12 * (1 - g)), thumb=(0.25, 0, -1))
    return gym(hips, trunk, squat_feet(0.17, 20), {"R": arm}, neck=trunk * 0.4, head=0)


def push_up(low, wide, elbow, yaw=0.0, hands=0.0, feet=0.0, ahead=0.0, on=0.0):
    """A push-up from straight arms: the shoulders lowered to `low` over the hands' floor, the hands `wide` from the middle, their
    fingers turned in by `yaw`, `ahead` of the shoulders; the hands on something `hands` high, the balls of the feet `feet`."""
    toes = toe_foot(-0.09, 0.032 + feet, -0.68, 80, knee=(0, -1, 0.3))
    ankle = np.array(toes["ankle"])[1:]
    body = L_TRUNK + L_THIGH + L_SHIN - 0.004
    palm = hands + FLOOR_HAND - 0.01
    top = palm + math.sqrt(LOCKED_ARM ** 2 - (wide - 0.173) ** 2 - ahead ** 2)
    place = lambda y: (y, ankle[1] + math.sqrt(body ** 2 - (y - ankle[0]) ** 2))
    grip = (palm, place(top)[1] + ahead)

    def sample(t):
        f = rep(t, 0.46, 0.5)
        y, z = place(top + (low + hands - top) * f)
        a = math.degrees(math.atan2(z - ankle[1], y - ankle[0]))
        back = np.array([0.0, ankle[0] - y, ankle[1] - z]) / body
        hips = np.array([0.0, y, z]) + back * L_TRUNK
        hand = lambda m: dict(palm=(m * wide, *grip), yaw=-m * yaw, elbow=(m * elbow[0], *elbow[1:]))
        return gym(tuple(hips), a, {"R": toes, "L": dict(toes, ankle=tuple(np.array(toes["ankle"]) * [-1, 1, 1]))}, {"R": hand(-1), "L": hand(1)}, neck=a - 8, head=a - 18)
    return sample


def clapping_push_up_sample(t):
    """A clapping push-up: lowered, pushed off the floor hard enough for the hands to leave it and meet under the chest, landed on bent elbows, and pressed up again."""
    wide, z_ahead = 0.215, -0.02
    toes = toe_foot(-0.09, 0.032, -0.68, 80, knee=(0, -1, 0.3))
    ankle = np.array(toes["ankle"])[1:]
    body, palm = L_TRUNK + L_THIGH + L_SHIN - 0.004, FLOOR_HAND - 0.01
    top = palm + math.sqrt(LOCKED_ARM ** 2 - (wide - 0.173) ** 2 - z_ahead ** 2)
    along = lambda y: ankle[1] + math.sqrt(body ** 2 - (y - ankle[0]) ** 2)
    hand_z = along(top) + z_ahead
    # the shoulders: on the hands until 0.45, thrown up and falling again until 0.60, then caught and pressed up
    rise, leave, land = 0.13, 0.45, 0.60
    if leave < t < land:
        v = (t - leave) / (land - leave)
        y = top - 0.02 * v + 4 * rise * v * (1 - v)
    else:
        fast = 4 * rise / (land - leave)
        hermite = lambda a, ya, da, b, yb, db: (lambda u, h: (2 * u ** 3 - 3 * u ** 2 + 1) * ya + (u ** 3 - 2 * u ** 2 + u) * h * da + (3 * u ** 2 - 2 * u ** 3) * yb + (u ** 3 - u ** 2) * h * db)((t - a) / (b - a), b - a)
        low, caught = top - 0.45, top - 0.24
        y = top if t < 0.03 or t > 0.97 else hermite(0.03, top, 0, 0.30, low, 0) if t < 0.30 else hermite(0.30, low, 0, leave, top, fast) if t <= leave else hermite(land, top - 0.02, -fast, 0.71, caught, 0) if t < 0.71 else hermite(0.71, caught, 0, 0.97, top, 0)
    z = along(y)
    a = math.degrees(math.atan2(z - ankle[1], y - ankle[0]))
    back = np.array([0.0, ankle[0] - y, ankle[1] - z]) / body
    hips = np.array([0.0, y, z]) + back * L_TRUNK
    # off the floor: up and in to meet under the chest, the palms turned to each other, and out again
    meet = splined([(0, 0), (0.12, 0.05), (0.46, 1), (0.54, 1), (0.88, 0.05), (1, 0)], min(max((t - leave) / (land - leave), 0), 1))
    clap = np.array([0.038, top + rise - 0.40, hand_z - 0.01])
    at = np.array([wide, palm, hand_z]) * (1 - meet) + clap * meet
    turn = 90 * meet * DEG
    hand = lambda m: dict(on=(m * at[0], at[1], at[2]), at=(0, 0, 0), press=(-m * math.sin(turn), -math.cos(turn), 0), into=(m * 0.10 * (1 - meet), 0, 1), elbow=(m * (0.75 + 0.25 * meet), 0.1, -1.0 + 0.4 * meet))
    return gym(tuple(hips), a, {"R": toes, "L": dict(toes, ankle=tuple(np.array(toes["ankle"]) * [-1, 1, 1]))}, {"R": hand(-1), "L": hand(1)}, neck=a - 8, head=a - 18)


PUSH_BOX, PUSH_STEP = 0.42, 0.36  # the box under the hands, and the one under the feet
GYM.update({"clapping-push-up": clapping_push_up_sample, "dumbbell-bench-press": dumbbell_bench_press_sample, "close-grip-bench-press": close_grip_press_sample, "arnold-press": arnold_press_sample, "upright-row": upright_row_sample,
            "preacher-curl": preacher_curl_sample, "back-extension": back_extension_sample, "hip-abduction": hip_abduction_sample, "hip-adduction": hip_adduction_sample,
            "seated-calf-raise": seated_calf_raise_sample, "pec-deck": pec_deck_sample, "donkey-kick": both_ways(donkey_kick_side), "reverse-crunch": reverse_crunch_sample, "thruster": thruster_sample,
            "diamond-push-up": push_up(0.27, 0.094, (0.8, 0.1, -1.0), yaw=26, ahead=0.0), "wide-push-up": push_up(0.205, 0.36, (1.0, 0.1, -0.45), yaw=-18),
            "incline-push-up": push_up(0.215, 0.22, (0.6, 0.1, -1.0), hands=PUSH_BOX, ahead=-0.04), "decline-push-up": push_up(0.205, 0.22, (0.7, 0.1, -1.0), feet=PUSH_STEP)})


HEEL = np.array([0.0, -0.068, -0.045])  # what the foot rolls over as it lands, from the ankle


def gait_foot(stride, stance, lands, pitch, swing):
    """One foot through a stride of steady walking or running on the spot, the ground going by under it: a function of the time
    since it landed, giving the ankle's height and z and the foot's pitch. On the ground it rolls over its heel, lies flat and
    rolls over its ball, each staying where it is on the ground; between, `swing` gives the ankle. `lands`: the ankle's z flat."""
    def stood(u):
        p = splined(pitch, u)
        about = HEEL if p < 0 else TOE_JOINTS
        a = np.array([0.0, GYM_FEET[1], lands - stride * u]) + about - q_rot(rx(p * DEG), about)
        return float(a[1]), float(a[2])
    on = [i * stance / 14 for i in range(15)]
    keys = [(u, *stood(u)) for u in on] + list(swing) + [(1.0, *stood(0.0))]
    # the swing starts and ends at the ground's speed under the foot, less so in height
    def foot(u):
        u %= 1.0
        if u <= stance:
            return (*stood(u), splined(pitch, u))
        return loop_spline([(a, y) for a, y, _ in keys], u), loop_spline([(a, z) for a, _, z in keys], u), splined(pitch, u)
    return foot


WALK = gait_foot(1.07, 0.62, 0.28, [(0, -20), (0.07, 0), (0.34, 0), (0.46, 13), (0.54, 32), (0.62, 57), (0.69, 60), (0.78, 34), (0.87, 0), (0.94, -17), (1, -20)],
                 [(0.70, 0.205, -0.20), (0.78, 0.165, 0.01), (0.87, 0.112, 0.20), (0.94, 0.098, 0.285)])
CARRY = gait_foot(0.86, 0.64, 0.24, [(0, -16), (0.07, 0), (0.38, 0), (0.50, 13), (0.57, 30), (0.64, 50), (0.71, 52), (0.79, 28), (0.88, 0), (0.95, -14), (1, -16)],
                  [(0.72, 0.185, -0.15), (0.80, 0.150, 0.03), (0.88, 0.108, 0.17), (0.95, 0.094, 0.25)])
RUN = gait_foot(1.62, 0.36, 0.17, [(0, -6), (0.04, 0), (0.17, 0), (0.24, 14), (0.30, 36), (0.36, 60), (0.45, 88), (0.55, 92), (0.68, 62), (0.80, 18), (0.90, -8), (1, -6)],
                [(0.46, 0.36, -0.42), (0.56, 0.44, -0.24), (0.66, 0.39, 0.03), (0.77, 0.26, 0.24), (0.88, 0.150, 0.285), (0.95, 0.095, 0.24)])


def stride_legs(foot, t, wide):
    """Both feet, the right one landing at the cycle's start and the left half a cycle later."""
    out = {}
    for S, m, d in (("R", -1, 0.0), ("L", 1, 0.5)):
        y, z, p = foot(t + d)
        out[S] = dict(ankle=(m * wide, y, z), knee=(m * 0.06, 0, 1), pitch=p, yaw=m * 5)
    return out


def swung(a, bend, m, out=0.17):
    """An arm swung `a` degrees ahead of plumb, its elbow bent by `bend`, the thumb ahead; m is its side."""
    b = (a + bend) * DEG
    return dict(up=(m * out, -math.cos(a * DEG), math.sin(a * DEG)), fo=(m * out * (0.4 - bend / 90), -math.cos(b), math.sin(b)), thumb=(0, math.sin(b), math.cos(b)))


def walking_sample(t):
    """Walking on the spot, the ground going by: heel first, rolling onto the ball, each arm swinging with the opposite leg."""
    c, s = math.cos(2 * math.pi * t), math.sin(2 * math.pi * t)
    hips = (-0.016 * math.sin(2 * math.pi * (t - 0.04)), 0.838 - 0.015 * math.cos(4 * math.pi * (t - 0.05)), 0.0)
    ahead = -c  # the right arm's swing: back as the right heel lands
    return gym(hips, 2, stride_legs(WALK, t, 0.075), {"R": swung(-2 + 21 * ahead, 14 + 9 * ahead, -1), "L": swung(-2 - 21 * ahead, 14 - 9 * ahead, 1)},
               pelvis=leaning(2, 2.5 * s, 5 * c), twist=-5 * c, neck=1, head=0)


def running_sample(t):
    """A steady run on the spot, the ground going by: landing on a nearly flat foot under a bent knee, off the ball, both feet in the air between."""
    c, s = math.cos(2 * math.pi * (t - 0.03)), math.sin(2 * math.pi * t)
    hips = (-0.008 * s, 0.832 - 0.030 * math.cos(4 * math.pi * (t - 0.16)), 0.0)
    ahead = -c
    return gym(hips, 7, stride_legs(RUN, t, 0.055), {"R": swung(-10 + 30 * ahead, 92 + 8 * ahead, -1, 0.24), "L": swung(-10 - 30 * ahead, 92 - 8 * ahead, 1, 0.24)},
               pelvis=leaning(6, 3 * s, 7 * c), twist=-8 * c, neck=3, head=0)


def farmers_carry_sample(t):
    """Farmer's carry: short steady steps on the spot with a heavy dumbbell hanging in each hand, the trunk tall and the shoulders level."""
    c, s = math.cos(2 * math.pi * t), math.sin(2 * math.pi * t)
    hips = (-0.018 * math.sin(2 * math.pi * (t - 0.04)), 0.842 - 0.009 * math.cos(4 * math.pi * (t - 0.05)), 0.0)
    arm = lambda m, a: dict(up=(m * 0.19, -math.cos(a * DEG), math.sin(a * DEG)), fo=(m * 0.13, -math.cos((a + 5) * DEG), math.sin((a + 5) * DEG)), thumb=(0, 0, 1))
    return gym(hips, 2, stride_legs(CARRY, t, 0.080), {"R": arm(-1, 3 - 4 * c), "L": arm(1, 3 + 4 * c)}, pelvis=leaning(2, 1.5 * s, 4 * c), neck=1, head=0)


CRAWL_BACK = (0.56, 0.36)  # the shoulders, up and along


def bear_crawl_sample(t):
    """Bear crawl on the spot, the ground going by: on hands and the balls of the feet with the knees just off the floor, a hand and the opposite foot moving together, the back level."""
    w = math.sin(2 * math.pi * t)
    def step(u, reach, lift):  # on the ground for 0.62 of the cycle, going back; then up and ahead
        u %= 1.0
        if u < 0.62:
            return reach * (0.5 - u / 0.62), 0.0
        v = (u - 0.62) / 0.38
        return reach * (-0.5 + loop_spline([(0, 0.0), (0.2, 0.03), (0.5, 0.5), (0.8, 0.97), (1, 1.0)], v, monotone=True)), lift * math.sin(math.pi * v) ** 2
    trunk = 88
    hips = (0.012 * w, CRAWL_BACK[0] - L_TRUNK * math.cos(trunk * DEG), CRAWL_BACK[1] - L_TRUNK * math.sin(trunk * DEG))
    feet, hands = {}, {}
    for S, m, d in (("R", -1, 0.0), ("L", 1, 0.5)):
        dz, up = step(t + d, 0.24, 0.05)
        feet[S] = dict(toe_foot(m * 0.12, up, hips[2] - 0.20 + dz, 62 + 200 * up), knee=(m * 0.12, -0.25, 1))
        dz, up = step(t + d + 0.5, 0.24, 0.07)
        hands[S] = dict(palm=(m * 0.19, FLOOR_HAND - 0.01 + up, CRAWL_BACK[1] + 0.03 + dz), elbow=(m * 0.6, 0.1, -1))
    return gym(hips, trunk, feet, hands, pelvis=leaning(trunk, 0, 0), neck=78, head=62)


def skipping_sample(t):
    """Skipping: small jumps off the balls of the feet, the elbows by the sides and the wrists turning the rope, which passes under at the middle of the cycle."""
    air = 0.055 * max(0.0, 1 - ((t - 0.5) / 0.21) ** 2)
    k = lambda *v: splined(list(zip((0, 0.14, 0.29, 0.5, 0.71, 0.86, 1), v)), t)
    pitch = k(14, 12, 40, 42, 36, 16, 14)
    drop = k(0.022, 0.034, 0.004, 0.0, 0.004, 0.030, 0.022)
    a = 2 * math.pi * t
    arm = dict(up=(-0.30, -0.95, -0.12), fo=(-0.62 + 0.05 * math.cos(a), -0.36 + 0.07 * math.sin(a), 0.62 + 0.07 * math.cos(a)), thumb=(-0.80, 0.0, -0.35))
    ball = toe_foot(-0.075, air, GYM_FEET[2] + TOE_JOINTS[2], pitch, knee=(-0.05, 0, 1))
    leg = math.sqrt((L_THIGH + L_SHIN - 0.004) ** 2 - (ball["ankle"][2] + 0.005) ** 2)
    return gym((0, min(ball["ankle"][1] + leg, 0.905 + air) - drop, 0.012), 3, {"R": ball}, {"R": arm}, pelvis=2, neck=1, head=0)


JUMP_BOX, JUMP_BACK = 0.36, 0.28  # the box, and its near edge


def box_jump_sample(t):
    """Box jump: down into a quarter squat with the arms back, a jump off both feet onto the box, landed softly and stood up on; then one foot at a time back down."""
    ts = (0, 0.10, 0.19, 0.285, 0.36, 0.435, 0.50, 0.59, 0.65, 0.73, 0.81, 0.88, 0.95, 1)
    k = lambda *v: splined(list(zip(ts, v)), t)
    go = lambda *v: loop_spline(list(zip(ts, v)), t)
    floor, top = GYM_FEET[1], JUMP_BOX + GYM_FEET[1]
    hips = (0.0, go(0.850, 0.72, 0.575, 0.885, 1.075, 1.01, 0.86, 1.18, 1.208, 1.08, 0.846, 0.850, 0.850, 0.850), go(0.045, -0.04, -0.13, 0.13, 0.235, 0.30, 0.255, 0.37, 0.385, 0.29, 0.13, 0.08, 0.05, 0.045))
    trunk = k(3, 26, 44, 10, 14, 32, 40, 8, 3, 18, 18, 10, 4, 3)
    fly = k(0, 0, 0, 0.0, 0.40, 1, 1, 1, 1, 1, 1, 1, 1, 1)
    pitch = k(0, 0, 0, 46, 14, 0, 0, 0, 0, 0, 0, 0, 0, 0)
    high = floor + (top - floor) * splined([(0.285, 0), (0.36, 1.30), (0.435, 1.0), (1, 1.0)], t)
    ball = np.array([0.0, floor + TOE_JOINTS[1] + (high - floor), 0.06 + 0.34 * fly + TOE_JOINTS[2]])
    jumped = ball - q_rot(rx(pitch * DEG), TOE_JOINTS)
    def foot(m, a, b):  # stepping down from a to b
        v = min(max((t - a) / (b - a), 0.0), 1.0)
        y = splined([(0, top), (0.25, top + 0.07), (0.45, top + 0.05), (0.75, floor + 0.13), (1, floor)], v)  # back clear of the edge before it goes down
        z = splined([(0, 0.40), (0.25, 0.27), (0.45, 0.06), (0.75, 0.02), (1, 0.06)], v)
        p = splined([(0, 0), (0.25, 12), (0.5, 16), (0.8, 26), (1, 0)], v)
        return dict(ankle=(m * 0.12, y, z) if t > a else (m * 0.12, jumped[1], jumped[2]), knee=(m * 0.14, 0, 1), pitch=p if t > a else pitch)
    a, b = k(5, -20, -52, 60, 88, 62, 48, 14, 5, 10, 8, 6, 5, 5), k(16, 0, -34, 90, 118, 100, 86, 30, 16, 26, 24, 18, 16, 16)
    arm = dict(up=(-0.2, -math.cos(a * DEG), math.sin(a * DEG)), fo=(-0.06, -math.cos(b * DEG), math.sin(b * DEG)), thumb=(0, math.sin(b * DEG), math.cos(b * DEG)))
    return gym(hips, trunk, {"R": foot(-1, 0.66, 0.81), "L": foot(1, 0.80, 0.945)}, {"R": arm}, pelvis=trunk * 0.7, neck=trunk * 0.5, head=trunk * 0.25)


ERG_SEAT, ERG_FEET, ERG_WHEEL = 0.39, (0.25, 0.62), (0.60, 1.28)  # the hips over the rail; the ankles; where the chain runs to (up, along)


def rowing_machine_sample(t):
    """The rowing machine, from the catch: the legs pressed straight, then the trunk leaned back, then the handle drawn to the ribs; and back in the other order."""
    legs = splined([(0, 0), (0.05, 0.05), (0.15, 0.55), (0.25, 0.97), (0.30, 1), (0.54, 1), (0.62, 0.9), (0.82, 0.32), (0.95, 0.02), (1, 0)], t)
    trunk = splined([(0, 27), (0.10, 25), (0.20, 8), (0.30, -16), (0.38, -18), (0.44, -12), (0.55, 18), (0.64, 26), (1, 27)], t)
    pull = splined([(0, 0), (0.17, 0.0), (0.26, 0.45), (0.34, 1), (0.37, 1), (0.42, 0.65), (0.50, 0.04), (0.55, 0), (1, 0)], t)
    hips = (0.0, ERG_SEAT, 0.235 - 0.375 * legs)
    sh = gym_on_trunk(hips, trunk, (0, 0))
    out = np.array([0.0, ERG_WHEEL[0], ERG_WHEEL[1]]) - sh
    out = out / np.linalg.norm(out)
    straight = math.sqrt(0.606 ** 2 - 0.02 ** 2)
    hand = sh + out * straight
    ribs = sh + q_rot(rx(trunk * DEG), np.array([0.0, -0.225, 0.175]))
    hand = hand + (ribs - hand) * pull
    arm = dict(point=(-0.19, hand[1], hand[2]), axis=(1, 0, 0), elbow=(-0.45, -0.7, -1.0))
    pitch = -44 + 10 * (1 - legs)
    return gym(hips, trunk, {"R": dict(ankle=(-0.09, *ERG_FEET), knee=(-0.08, 1.0, 0.3), pitch=pitch)}, {"R": arm}, pelvis=trunk * 0.75, neck=trunk * 0.4, head=0)


GYM.update({"walking": walking_sample, "running": running_sample, "farmers-carry": farmers_carry_sample, "bear-crawl": bear_crawl_sample, "skipping-rope": skipping_sample,
            "box-jump": box_jump_sample, "rowing-machine": rowing_machine_sample})


CLIPS = {
    "stand": (stand_sample, "rest pose, tools/myo/designed_clip.py"),
    "plank": (plank_sample, "designed forearm plank, tools/myo/designed_clip.py"),
    "cycling": (cycling_sample, "designed cycling, tools/myo/designed_clip.py"),
    "boat-pose": (boat_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "warrior-3": (warrior3_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "wheel-pose": (wheel_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "crow-pose": (crow_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "muscle-up": (muscle_up_sample, "designed bar muscle-up, tools/myo/designed_clip.py"),
    "handstand": (handstand_sample, "designed handstand kick-up, tools/myo/designed_clip.py"),
    "dips": (dips_sample, "designed parallel-bar dips, tools/myo/designed_clip.py"),
    "planche": (planche_sample, "designed planche, tools/myo/designed_clip.py"),
    "front-lever": (front_lever_sample, "designed front lever, tools/myo/designed_clip.py"),
    "foam-rolling": (foam_roll_sample, "designed foam rolling, tools/myo/designed_clip.py"),
    "standing-leg-raise": (leg_raise_sample, "designed standing leg raise, tools/myo/designed_clip.py"),
    "warrior-1": (warrior1_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "warrior-2": (warrior2_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "half-moon": (half_moon_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "scale-pose": (scale_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "headstand": (headstand_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "pigeon-pose": (pigeon_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "downward-dog": (downward_dog_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "cobra-pose": (cobra_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "childs-pose": (childs_pose_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "crab-walk": (crab_walk_sample, "designed movement, tools/myo/designed_clip.py"),
    "ab-roller": (ab_roller_sample, "designed movement, tools/myo/designed_clip.py"),
    "wall-angel": (wall_angel_sample, "designed movement, tools/myo/designed_clip.py"),
    "copenhagen-plank": (copenhagen_sample, "designed hold, tools/myo/designed_clip.py"),
    "cat-cow": (cat_cow_sample, "designed flow, tools/myo/designed_clip.py"),
    "tennis-forehand": (tennis_forehand_sample, "designed stroke, tools/myo/designed_clip.py"),
    "tennis-backhand": (tennis_backhand_sample, "designed stroke, tools/myo/designed_clip.py"),
    "tennis-serve": (tennis_serve_sample, "designed stroke, tools/myo/designed_clip.py"),
    "pickleball-forehand": (pickleball_forehand_sample, "designed stroke, tools/myo/designed_clip.py"),
    "pickleball-backhand": (pickleball_backhand_sample, "designed stroke, tools/myo/designed_clip.py"),
    "pickleball-serve": (pickleball_serve_sample, "designed stroke, tools/myo/designed_clip.py"),
    "kayaking": (kayak_sample, "designed stroke, tools/myo/designed_clip.py"),
    "cable-row": (cable_row_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "lat-pulldown": (lat_pulldown_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "triceps-pushdown": (triceps_pushdown_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "cable-crossover": (cable_crossover_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "face-pull": (face_pull_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "pallof-press": (pallof_press_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "cable-curl": (cable_curl_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "straight-arm-pulldown": (straight_arm_pulldown_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "cable-lateral-raise": (cable_lateral_raise_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "glute-kickback": (glute_kickback_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "woodchop": (woodchop_sample, "designed cable exercise, tools/myo/designed_clip.py"),
    "parallel-turns": (parallel_turns_sample, "designed skiing, tools/myo/designed_clip.py"),
    "snowplough": (snowplough_sample, "designed skiing, tools/myo/designed_clip.py"),
    "cross-country-classic": (xc_classic_sample, "designed skiing, tools/myo/designed_clip.py"),
    "ski-tuck": (ski_tuck_sample, "designed skiing, tools/myo/designed_clip.py"),
    "snowboard-turns": (snowboard_turns_sample, "designed snowboarding, tools/myo/designed_clip.py"),
    "ollie": (ollie_sample, "designed snowboarding, tools/myo/designed_clip.py"),
    "heelside-slip": (heelside_slip_sample, "designed snowboarding, tools/myo/designed_clip.py"),
    "overhead-triceps-extension": (overhead_triceps_two_sample, "designed dumbbell lift, tools/myo/designed_clip.py"),
    "one-arm-overhead-triceps-extension": (overhead_triceps_one_sample, "designed dumbbell lift, tools/myo/designed_clip.py"),
    "flutter-kicks": (flutter_kicks_sample, "designed movement, tools/myo/designed_clip.py"),
    "dragon-flag": (dragon_flag_sample, "designed movement, tools/myo/designed_clip.py"),
    "single-leg-rdl-knee-up": (single_leg_rdl_knee_up_sample, "designed movement, tools/myo/designed_clip.py"),
    "windshield-wipers": (windshield_wipers_sample, "designed movement, tools/myo/designed_clip.py"),
    "straight-leg-sit-up": (straight_leg_sit_up_sample, "designed movement, tools/myo/designed_clip.py"),
    "straight-leg-hold": (straight_leg_hold_sample, "designed hold, tools/myo/designed_clip.py"),
    "v-up": (v_up_sample, "designed movement, tools/myo/designed_clip.py"),
    "pike-push-up": (pike_push_up_sample, "designed movement, tools/myo/designed_clip.py"),
    "shoulder-tap": (shoulder_tap_sample, "designed movement, tools/myo/designed_clip.py"),
    "double-leg-lift": (double_leg_lift_sample, "designed movement, tools/myo/designed_clip.py"),
    "straight-leg-raise": (straight_leg_raise_sample, "designed movement, tools/myo/designed_clip.py"),
    "deadlift": (deadlift_sample, "designed barbell lift, tools/myo/designed_clip.py"),
    "romanian-deadlift": (rdl_sample, "designed barbell lift, tools/myo/designed_clip.py"),
    "bench-press": (bench_press_sample, "designed barbell lift, tools/myo/designed_clip.py"),
    "overhead-press": (overhead_press_sample, "designed barbell lift, tools/myo/designed_clip.py"),
    "barbell-row": (barbell_row_sample, "designed barbell lift, tools/myo/designed_clip.py"),
    "glute-bridge": (glute_bridge_sample, "designed movement, tools/myo/designed_clip.py"),
    "hip-thrust": (hip_thrust_sample, "designed barbell lift, tools/myo/designed_clip.py"),
    "hanging-leg-raise": (hanging_leg_raise_sample, "designed movement, tools/myo/designed_clip.py"),
    "hollow-hold": (hollow_hold_sample, "designed hold, tools/myo/designed_clip.py"),
    "sun-salutation": (sun_salutation_sample, "designed yoga sequence, tools/myo/designed_clip.py"),
    "tree-pose": (tree_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "chair-pose": (chair_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "triangle-pose": (triangle_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "bridge-pose": (bridge_pose_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "seated-twist": (seated_twist_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "low-lunge": (low_lunge_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "quad-stretch": (quad_stretch_sample, "designed stretch, tools/myo/designed_clip.py"),
    "calf-stretch": (calf_stretch_sample, "designed stretch, tools/myo/designed_clip.py"),
    "hamstring-stretch": (hamstring_fold_sample, "designed stretch, tools/myo/designed_clip.py"),
    "side-plank": (side_plank_sample, "designed yoga hold, tools/myo/designed_clip.py"),
    "pull-up": (pull_up_sample, "designed pose, src/lib/kinematics/pull-up.ts"),
    "jumping-jacks": (jumping_jacks_sample, "designed jumping jack, tools/myo/designed_clip.py"),
    "lateral-raise": (lateral_raise_sample, "designed dumbbell lateral raise, tools/myo/designed_clip.py"),
    "clamshell": (clam_sample, "designed clamshell, tools/myo/designed_clip.py"),
    "l-sit": (lsit_sample, "designed L-sit on parallel bars, tools/myo/designed_clip.py"),
    "lunge": (lunge_alternating_sample, "designed forward lunge, left then right, tools/myo/designed_clip.py"),
    "push-up": (pushup_sample, "designed push-up, tools/myo/designed_clip.py"),
}

# How finely a clip is sampled where 64 a cycle is not enough: the player runs straight from sample to sample, and a
# slow movement across the whole screen shows the corners.
SAMPLES = {"ring-muscle-up": 160, "kipping-pull-up": 128, "back-hip-circle": 192, "commando-pull-up": 128, "hanging-windshield-wipers": 128, "back-tuck": 192, "cartwheel": 192, "forward-roll": 160, "giant-swing": 160, "human-flag": 128, "back-lever": 128, "skin-the-cat": 128, "press-to-handstand": 128, "rope-climb": 192, "monkey-bars": 128, "balance-beam": 128, "jacobs-ladder": 128, "clapping-push-up": 160, "ski-erg": 128, "sled-push": 128, "sled-pull": 128, "sandbag-lunge": 160, "wall-ball": 160, "burpee-broad-jump": 192, "walking": 128, "running": 128, "farmers-carry": 128, "bear-crawl": 128, "box-jump": 128, "rowing-machine": 128, "muscle-up": 160, "ab-roller": 160, "kayaking": 160, "tennis-backhand": 160, "pickleball-backhand": 160, "pigeon-pose": 128, "sun-salutation": 256, "crow-pose": 96, "triangle-pose": 128, "warrior-2": 128, "warrior-1": 128, "half-moon": 128, "low-lunge": 128, "calf-stretch": 96, "childs-pose": 96, "downward-dog": 96, "handstand": 128, "tree-pose": 96, "headstand": 96}

# Clips whose arms are aimed only (reach), so always turned by settle_arms.py.
AIMED = {"handstand-push-up", "archer-push-up", "pseudo-planche-push-up", "hindu-push-up", "press-to-handstand", "elbow-lever", "clapping-push-up", "scale-pose", "hip-thrust", "deadlift", "romanian-deadlift", "barbell-row", "overhead-press", "jumping-jacks", "planche", "side-plank", "handstand", "foam-rolling", "pigeon-pose", "downward-dog", "cobra-pose", "childs-pose", "crow-pose", "sun-salutation", "warrior-1", "low-lunge", "calf-stretch", "tree-pose", "pike-push-up", "bird-dog", "mountain-climber", "bench-dip", "superman", "donkey-kick", "diamond-push-up", "wide-push-up", "incline-push-up", "decline-push-up", "bear-crawl"}
# Clips whose hands leave the floor, or hold nothing: there the hand is turned back into range too (settle_arms.py).
EASED = {"shoulder-tap", "sun-salutation", "childs-pose", "crab-walk", "seated-twist", "jumping-jacks", "handstand", "warrior-1", "low-lunge", "calf-stretch", "tree-pose"}


# An overhand grip with the elbows straight under the bar asks more turn of the forearm than it has: the elbows are
# carried out by this many degrees. And where the site turns the hand further onto its handle, the upper arm takes
# this much of it.
FLARE = {"cycling": 22.0, "pull-up": 14.0, "kipping-pull-up": 12.0}
# (The diamond push-up's is for palm_clip.py, which turns the forearm further as it lays the palms flat.)
ONTO_HANDLE = {"diamond-push-up": 21.0, "deadlift": 20.0, "romanian-deadlift": 20.0, "straight-arm-pulldown": 45.0, "face-pull": 60.0}


# ---------- stretches ----------
# (owner, 2026-12-26: "and add more stretches".) Each is a few stages between which every number goes smoothly: into it
# by 0.4, held to 0.75, and out the same way. All in the figure's own place: x to its left, y up, z ahead.
PALM = (0.0, -0.055, 0.036)  # the middle of the palm from the wrist


def leaning(ahead=0.0, side=0.0, twist=0.0):
    """Tipped ahead and then to the left, turned to the left about its own length first; degrees."""
    return qmul(q_axis([0, 0, 1], -side * DEG), qmul(rx(ahead * DEG), q_axis([0, 1, 0], twist * DEG)))


def foot_turn(toe, sole):
    z = np.array(toe, float) / np.linalg.norm(toe)
    y = -np.array(sole, float)
    y = y - (y @ z) * z
    y = y / np.linalg.norm(y)
    return q_from_matrix(np.column_stack([np.cross(y, z), y, z]))


STANDS = dict(ankleR=(-0.10, 0.068, -0.03), ankleL=(0.10, 0.068, -0.03), kneeR=(-0.05, 0, 1), kneeL=(0.05, 0, 1),
              toeR=(-0.08, 0, 1), toeL=(0.08, 0, 1), soleR=(0, -1, 0), soleL=(0, -1, 0))
HANGS_R = dict(onR=(-0.215, 0.79, 0.03), pressR=(1, 0, 0), intoR=(0, -1, 0.12), elbowR=(-0.3, 0, -1))
HANGS_L = dict(onL=(0.215, 0.79, 0.03), pressL=(-1, 0, 0), intoL=(0, -1, 0.12), elbowL=(0.3, 0, -1))
UPRIGHT = dict(hips=(0, 0.848, -0.01), pelvis=(0, 0, 0), trunk=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0), **STANDS, **HANGS_R, **HANGS_L)
LIES = dict(hips=(0, 0.115, 0), pelvis=(-90, 0, 0), trunk=(-90, 0, 0), neck=(-90, 0, 0), head=(-88, 0, 0),
            ankleR=(-0.10, 0.068, 0.42), ankleL=(0.10, 0.068, 0.42), kneeR=(-0.05, 1, 0.3), kneeL=(0.05, 1, 0.3), toeR=(-0.05, 0, 1), toeL=(0.05, 0, 1), soleR=(0, -1, 0), soleL=(0, -1, 0),
            onR=(-0.31, 0.02, -0.01), pressR=(0, -1, 0), intoR=(0.15, 0, 1), elbowR=(-1, 0, 0), onL=(0.31, 0.02, -0.01), pressL=(0, -1, 0), intoL=(-0.15, 0, 1), elbowL=(1, 0, 0))
FLAT_LEG = lambda s, x=0.10: {"ankle" + s: ((x if s == "L" else -x), 0.062, 0.775), "knee" + s: (0, 1, 0), "toe" + s: (0.2 if s == "L" else -0.2, 0.9, 0.3), "sole" + s: (0, -0.25, 1)}


POINTED = 60.0  # an ankle points about this far: any further pushes the talus out at the front, where it looks like a heel


def eased_ankles(f):
    """No ankle pointed past POINTED: the foot turned back up about its own side-to-side line."""
    q = f["q"]
    for S in "LRLR":  # twice, for a foot turned aside as well
        front = q_rot([-q["shin." + S][0], -q["shin." + S][1], -q["shin." + S][2], q["shin." + S][3]], q_rot(q["foot." + S], np.array([0.0, 0, 1])))
        over = -math.degrees(math.asin(max(-1.0, min(1.0, float(front[1]))))) - POINTED
        if front[2] < 0:  # past straight on
            over = 180 - 2 * POINTED - over
        if over > 0:
            q["foot." + S] = qmul(q["foot." + S], rx(-over * DEG))
    return f


def stretch_pose(k):
    foot = lambda S: dict(ankle=k["ankle" + S], knee=k["knee" + S], turn=foot_turn(k["toe" + S], k["sole" + S]))
    arm = lambda S: dict(on=k["on" + S], press=k["press" + S], into=k["into" + S], elbow=k["elbow" + S], at=PALM)
    return eased_ankles(gym(k["hips"], leaning(*k["trunk"]), {S: foot(S) for S in "LR"}, {S: arm(S) for S in "LR"},
                            pelvis=leaning(*k["pelvis"]), neck=leaning(*k["neck"]), head=leaning(*k["head"])))


def arm_turns(q, S):
    """An arm's joints, each from the bone before it: the shoulder from the trunk, the elbow, the wrist."""
    chain = [q["spine"], q["upper_arm." + S], q["forearm." + S], q["hand." + S]]
    return [qmul([-a[0], -a[1], -a[2], a[3]], b) for a, b in zip(chain, chain[1:])]


def stretch(*stages, resting=False):
    """A sample function through (time, stage) on the way in; it comes out through the same stages, held from 0.4 to 0.75.
    The arms swing from stage to stage by their joints: hands taken straight across cut past the shoulder, and the elbow
    folded shut and flipped. `resting`: the hands stay on something all through, so there they go by their places."""
    there = lambda ks: ks + [(0.75 + (0.4 - a) * 0.25 / 0.4, k) for a, k in reversed(ks)]
    return keyed(there(list(stages)), (0, 1) if resting else None)


def keyed(keys, down=None):
    """A sample function through (time, stage) all the way round, the last the first again. The arms go as stretch() says; between the two times of `down` the hands are on the floor, and there they stay put."""
    turns = {}
    for S in "LR":
        turned = [arm_turns(stretch_pose(k)["q"], S) for _, k in keys]
        for a, b in zip(turned, turned[1:]):  # the short way round
            b[:] = [y if np.dot(x, y) >= 0 else [-v for v in y] for x, y in zip(a, b)]
        turns[S] = [(a, k) for (a, _), k in zip(keys, turned)]

    def sample(t):
        f = stretch_pose(_cable_params(keys, t))
        for S in "" if down and down[0] <= t <= down[1] else "LR":
            at = f["q"]["spine"]
            for i, bone in enumerate(("upper_arm.", "forearm.", "hand.")):
                v = np.array([loop_spline([(a, k[i][j]) for a, k in turns[S]], t, monotone=True) for j in range(4)])
                at = f["q"][bone + S] = qmul(at, list(v / np.linalg.norm(v)))
            f["q"]["fingers." + S] = at
        return f
    return sample


def out_to_side(S):
    """The way an arm goes up overhead: out to the side at shoulder height, the palm ahead."""
    m = 1 if S == "L" else -1
    return {"on" + S: (m * 0.72, 1.40, 0.04), "press" + S: (0, 0.1, 1), "into" + S: (m, 0.1, 0), "elbow" + S: (0, -0.7, -0.7)}


OVERHEAD_R = dict(onR=(-0.27, 1.90, 0.04), pressR=(1, 0, 0.2), intoR=(0.05, 1, 0), elbowR=(-1, 0, 0.5))


def butterfly_stretch():
    start = dict(UPRIGHT, hips=(0, 0.10, 0), pelvis=(6, 0, 0), trunk=(24, 0, 0), neck=(14, 0, 0), head=(8, 0, 0),
                 **{n + S: v for S, m in (("R", -1), ("L", 1)) for n, v in dict(ankle=(m * 0.072, 0.052, 0.30), knee=(m * 1.0, 0.95, 0.35), toe=(m * 0.12, 0.05, 1), sole=(-m, -0.05, 0),
                    on=(m * 0.085, 0.115, 0.335), press=(-m * 0.55, -0.8, -0.1), into=(-m * 0.35, -0.25, 1), elbow=(m, 0.1, -0.2)).items()})
    return stretch((0, start), (0.4, dict(start, pelvis=(16, 0, 0), trunk=(42, 0, 0), neck=(30, 0, 0), head=(22, 0, 0), kneeR=(-1, 0.03, 0.35), kneeL=(1, 0.03, 0.35))), resting=True)


def crossed_over(thigh):
    """The right ankle on the left thigh, which points `thigh` from its hip: above the knee, the toes the thigh's way."""
    hip = np.array([0.099, 0.115, 0.0])
    d = np.array(thigh, float) / np.linalg.norm(thigh)
    front = np.array([0.0, d[2], -d[1]]) if d[1] > 0 else np.array([0.0, 1.0, 0.0])
    front = front / np.linalg.norm(front)
    if front @ np.array([0, 0, -1.0]) < 0:
        front = -front
    return hip, d, front


def figure_four_stretch():
    def held(thigh, shin):
        hip, d, front = crossed_over(thigh)
        s = np.array(shin, float) / np.linalg.norm(shin)
        knee = hip + d * L_THIGH
        ankle = hip + d * L_THIGH * 0.80 + front * 0.105 + np.array([0.035, 0, 0])
        return dict(ankleL=tuple(knee + s * L_SHIN), kneeL=tuple(front), ankleR=tuple(ankle), kneeR=tuple(np.array([-1.0, 0, 0]) + 0.35 * d), toeR=tuple(d + 0.2 * front), soleR=(1, 0, 0)), hip, d, front
    over, _, _, _ = held((0, 0.80, 0.55), (0, -1, 0.25))
    over.update(ankleL=(0.10, 0.068, 0.36))
    lift = dict(LIES, ankleR=(-0.02, 0.62, 0.40), kneeR=(-0.7, 0.8, -0.2), toeR=(0.1, 0.6, 0.9), soleR=(0.6, -0.5, 0.5))
    pulled, hip, d, front = held((0, 0.74, -0.68), (0, 0.32, 0.95))
    pulled.update(toeL=(0, 0.95, -0.2), soleL=(0, 0.3, 1))
    behind = hip + d * L_THIGH * 0.55 - front * 0.062
    hands = dict(onR=tuple(behind + [-0.055, 0, 0]), pressR=tuple(0.6 * front + [0.8, 0, 0]), intoR=(0.59, 0.68, 0.44), elbowR=(-0.8, -0.5, 0.1),
                 onL=tuple(behind + [0.065, 0.02, 0]), pressL=tuple(0.6 * front - [0.8, 0, 0]), intoL=(-0.59, 0.68, 0.44), elbowL=(1, -0.5, 0.1))
    return stretch((0, LIES), (0.09, lift), (0.17, dict(LIES, **over)), (0.4, dict(LIES, neck=(-80, 0, 0), head=(-72, 0, 0), **pulled, **hands)))


def knee_to_chest():
    start = dict(LIES, **FLAT_LEG("L"), **FLAT_LEG("R"))
    d = np.array([-0.06, 0.70, -0.72]) / np.linalg.norm([-0.06, 0.70, -0.72])
    knee = np.array([-0.099, 0.115, 0]) + d * L_THIGH
    shin = np.array([0.02, -0.02, 1.0]) / np.linalg.norm([0.02, -0.02, 1.0])
    front = np.array([0, 1.0, 0.02])
    on = knee + shin * 0.075 + front * 0.045
    slid = dict(start, ankleR=(-0.10, 0.075, 0.45), kneeR=(-0.05, 1, 0), toeR=(0, 0.1, 1), soleR=(0, -1, 0.1))
    held = dict(start, ankleR=tuple(knee + shin * L_SHIN), kneeR=(-0.1, 1, -0.6), toeR=(0, 0.9, 0.45), soleR=(0, -0.45, 0.9), neck=(-84, 0, 0), head=(-78, 0, 0),
                onR=tuple(on + [-0.03, 0, 0.0]), pressR=(0.35, -1, 0.1), intoR=(0.81, 0.33, 0.49), elbowR=(-1, 0.1, 0.1), onL=tuple(on + [0.03, 0.012, 0.045]), pressL=(-0.35, -1, 0.1), intoL=(-0.81, 0.33, 0.49), elbowL=(1, 0.1, 0.1))
    return stretch((0, start), (0.16, slid), (0.4, held))


def supine_twist():
    arms = {n + S: v for S, m in (("R", -1), ("L", 1)) for n, v in dict(on=(m * 0.72, 0.02, -0.50), press=(0, 1, 0), into=(m, 0, -0.09), elbow=(m * 0.1, -0.4, 1)).items()}
    start = dict(LIES, **FLAT_LEG("L"), **FLAT_LEG("R"), **arms)
    up = dict(start, ankleR=(-0.05, 0.42, 0.40), kneeR=(0, 1, -0.2), toeR=(0, 0.3, 1), soleR=(0, -1, 0.3))
    over = dict(start, hips=(0.02, 0.145, 0), pelvis=(-90, 0, 48), trunk=(-90, 0, 4), ankleR=(0.30, 0.075, 0.52), kneeR=(1, 0.0, -0.6), toeR=(0.75, 0.1, 0.65), soleR=(-0.4, -0.6, 0.7),
                neck=(-90, 0, -20), head=(-90, 0, -40), ankleL=(0.06, 0.066, 0.775), toeL=(0.6, 0.7, 0.3))
    return stretch((0, start), (0.17, up), (0.4, over))


def shoulder_stretch():
    raised = dict(UPRIGHT, onL=(0.12, 1.33, 0.52), pressL=(-0.6, -0.8, 0), intoL=(-0.3, 0, 1), elbowL=(0.6, -1, 0), onR=(-0.16, 1.10, 0.26), pressR=(0.6, 0.2, -0.6), intoR=(0.67, 0.16, 0.72), elbowR=(-0.6, -1, -0.3))
    across = dict(UPRIGHT, trunk=(-1, 0, 0), onL=(-0.28, 1.36, 0.32), pressL=(-0.1, -0.5, -1), intoL=(-1, 0.02, 0.2), elbowL=(0.2, -0.6, 1), onR=(-0.005, 1.365, 0.255), pressR=(0.1, 0, -1), intoR=(0.55, 0.8, 0), elbowR=(-0.5, -1, 0.35))
    return stretch((0, UPRIGHT), (0.2, raised), (0.4, across))


def triceps_stretch():
    side = dict(UPRIGHT, **out_to_side("R"), **out_to_side("L"))
    up = dict(UPRIGHT, **OVERHEAD_R, onL=(0.27, 1.90, 0.04), pressL=(-1, 0, 0.2), intoL=(-0.05, 1, 0), elbowL=(1, 0, 0.5))
    held = dict(UPRIGHT, neck=(8, 0, 0), head=(12, 0, 0), onR=(-0.035, 1.375, -0.135), pressR=(0.1, 0.1, 1), intoR=(0.25, -1, 0.05), elbowR=(-0.35, 1, 0.1),
                onL=(-0.10, 1.665, -0.135), pressL=(0.2, -0.45, 0.8), intoL=(-1, 0.05, 0.1), elbowL=(1, 0.5, -0.5))
    return stretch((0, UPRIGHT), (0.1, side), (0.2, up), (0.4, held))


def chest_stretch():
    low = dict(UPRIGHT, **{n + S: v for S, m in (("R", -1), ("L", 1)) for n, v in dict(on=(m * 0.012, 0.80, -0.19), press=(-m, 0, 0.1), into=(-m * 0.1, -1, -0.15), elbow=(m, 0, -0.6)).items()})
    away = dict(UPRIGHT, **{n + S: v for S, m in (("R", -1), ("L", 1)) for n, v in dict(on=(m * 0.23, 0.82, -0.14), press=(-m, 0, 0.2), into=(0, -1, -0.15), elbow=(m, 0, -0.8)).items()})
    high = dict(low, trunk=(-7, 0, 0), neck=(-10, 0, 0), head=(-14, 0, 0), hips=(0, 0.848, 0.015), **{n + S: v for S, m in (("R", -1), ("L", 1)) for n, v in dict(on=(m * 0.012, 0.955, -0.40), into=(-m * 0.1, -0.85, -0.55)).items()})
    return stretch((0, UPRIGHT), (0.09, away), (0.19, low), (0.4, high))


def side_bend_stretch():
    apart = dict(UPRIGHT, hips=(0, 0.835, -0.01), ankleR=(-0.17, 0.068, -0.03), ankleL=(0.17, 0.068, -0.03))
    side = dict(apart, **out_to_side("R"))
    up = dict(apart, **OVERHEAD_R)
    bent = dict(apart, hips=(-0.045, 0.832, -0.01), pelvis=(0, 4, 0), trunk=(0, 31, 0), neck=(0, 36, 0), head=(0, 38, 0), onR=(0.52, 1.66, 0.03), pressR=(0.25, -0.75, 0.6), intoR=(1, 0.35, 0), elbowR=(-0.4, 0.8, 0.5),
                onL=(0.225, 0.62, 0.03), pressL=(-1, 0, -0.1), intoL=(-0.1, -1, 0.1), elbowL=(1, 0.1, -0.5))
    return stretch((0, apart), (0.11, side), (0.22, up), (0.4, bent))


def neck_stretch():
    lean, head = leaning(4, 20, 0), leaning(6, 40, 0)
    crown = np.array([0.042, 1.523, -0.014]) + q_rot(head, np.array([-0.035, 0.135, 0.02]))  # from the figure's own head, so tipped
    way = lambda *v: tuple(q_rot(head, np.array(v, float)))
    side = dict(UPRIGHT, **out_to_side("L"))
    held = dict(UPRIGHT, neck=(4, 20, 0), head=(6, 40, 0), onL=tuple(crown), pressL=way(0, -1, 0), intoL=way(-1, -0.12, 0), elbowL=(1, 0.1, 0.35), onR=(-0.235, 0.775, 0.0))
    return stretch((0, UPRIGHT), (0.16, side), (0.4, held))


def forward_fold():
    half = dict(UPRIGHT, hips=(0, 0.843, -0.09), pelvis=(38, 0, 0), trunk=(56, 0, 0), neck=(60, 0, 0), head=(56, 0, 0), onR=(-0.18, 0.58, 0.41), onL=(0.18, 0.58, 0.41))
    down = dict(UPRIGHT, hips=(0, 0.838, -0.115), pelvis=(78, 0, 0), trunk=(118, 0, 0), neck=(140, 0, 0), head=(148, 0, 0), onR=(-0.15, 0.105, 0.24), onL=(0.15, 0.105, 0.24), intoR=(0.05, -1, 0.15), intoL=(-0.05, -1, 0.15))
    return stretch((0, UPRIGHT), (0.2, half), (0.4, down))


def straddle_stretch():
    a = 52 * DEG
    legs = {n + S: v for S, m in (("R", -1), ("L", 1)) for n, v in dict(ankle=(m * (0.099 + 0.785 * math.sin(a)), 0.06, 0.785 * math.cos(a)), knee=(0, 1, 0), toe=(m * 0.25, 0.95, 0.2), sole=(m * math.sin(a), 0, math.cos(a))).items()}
    hands = lambda x, z, turned: {n + S: v for S, m in (("R", -1), ("L", 1)) for n, v in dict(on=(m * x, 0.012, z), press=(0, -1, 0), into=(m * turned, 0, 1), elbow=(m, 0.2, -0.5)).items()}
    start = dict(UPRIGHT, **{**legs, **hands(0.17, 0.36, 0.0)})
    start.update(hips=(0, 0.10, 0), pelvis=(8, 0, 0), trunk=(16, 0, 0), neck=(10, 0, 0), head=(6, 0, 0))
    held = dict(start, **hands(0.20, 0.70, -0.46))
    held.update(pelvis=(26, 0, 0), trunk=(54, 0, 0), neck=(44, 0, 0), head=(34, 0, 0))
    return stretch((0, start), (0.4, held), resting=True)


def wrist_stretch():
    turned = dict(trunk=(0, 0, 26), neck=(0, 0, 10), head=(8, 0, 2))
    out = dict(UPRIGHT, **{**turned, **dict(onL=(0.10, 1.25, 0.53), pressL=(0, 1, 0.1), intoL=(-0.1, -0.15, 1), elbowL=(0.4, -1, 0), onR=(-0.13, 1.06, 0.36), pressR=(0.6, 0.1, -0.6), intoR=(0.71, -0.04, 0.7), elbowR=(-0.7, -1, 0))})
    held = dict(UPRIGHT, **{**turned, **dict(onL=(0.0, 1.15, 0.43), pressL=(0, 0.35, 0.94), intoL=(-0.21, -0.92, 0.34), elbowL=(0.4, -1, 0), onR=(-0.02, 1.085, 0.485), pressR=(0.35, 0.3, -0.9), intoR=(0.94, -0.16, 0.31), elbowR=(-0.8, -0.8, 0.2))})
    return stretch((0, UPRIGHT), (0.2, out), (0.4, held))


STRETCHES = {"butterfly-stretch": butterfly_stretch, "figure-four-stretch": figure_four_stretch, "knee-to-chest": knee_to_chest, "supine-twist": supine_twist,
             "shoulder-stretch": shoulder_stretch, "triceps-stretch": triceps_stretch, "chest-stretch": chest_stretch,
             "side-bend-stretch": side_bend_stretch, "neck-stretch": neck_stretch, "forward-fold": forward_fold, "straddle-stretch": straddle_stretch, "wrist-stretch": wrist_stretch}


# Six more yoga poses, by the stretches' stages.
def mirrored_sides(**k):
    """The right side's numbers for both, the left its mirror."""
    return {n + S: ((v[0] if S == "R" else -v[0]), *v[1:]) for n, v in k.items() for S in "RL"}


FACE_DOWN = dict(UPRIGHT, hips=(0, 0.115, 0), pelvis=(90, 0, 0), trunk=(89, 0, 0), neck=(88, 0, 0), head=(84, 0, 0),
             **mirrored_sides(ankle=(-0.09, 0.085, -0.789), knee=(0, -1, 0.0), toe=(0.05, -0.5, -0.87), sole=(0, 0.87, -0.5), on=(-0.27, 0.05, 0.03), press=(0.3, 1, 0), into=(0, 0, -1), elbow=(-1, 0.2, 0)))


def upward_dog():
    start = dict(FACE_DOWN, **mirrored_sides(on=(-0.235, 0.012, 0.33), press=(0, -1, 0), into=(0.05, 0, 1), elbow=(-0.35, 1, -0.9)))
    half = dict(start, hips=(0, 0.13, 0.005), pelvis=(80, 0, 0), trunk=(62, 0, 0), neck=(48, 0, 0), head=(34, 0, 0), **mirrored_sides(ankle=(-0.09, 0.086, -0.784)))
    up = dict(start, hips=(0, 0.186, 0.022), pelvis=(62, 0, 0), trunk=(32, 0, 0), neck=(12, 0, 0), head=(-8, 0, 0), **mirrored_sides(ankle=(-0.09, 0.088, -0.762), elbow=(-0.5, 0.2, -1)))
    return stretch((0, start), (0.2, half), (0.4, up), resting=True)


def camel_pose():
    kneel = dict(UPRIGHT, hips=(0, KNEELING + L_THIGH - 0.003, 0), **mirrored_sides(ankle=(-0.10, 0.085, -0.370), knee=(-0.02, 0, 1), toe=(0, -0.5, -0.87), sole=(0, 0.87, -0.5), on=(-0.215, 0.415, 0.03)))
    back = dict(kneel, hips=(0, KNEELING + L_THIGH - 0.006, 0.02), pelvis=(-6, 0, 0), trunk=(-28, 0, 0), neck=(-34, 0, 0), head=(-34, 0, 0), **mirrored_sides(on=(-0.25, 0.33, -0.24), press=(0.6, -0.2, -0.3), into=(0.05, -1, -0.25), elbow=(-0.8, 0.1, -0.7)))
    held = dict(kneel, hips=(0, KNEELING + L_THIGH - 0.012, 0.0), pelvis=(-16, 0, 0), trunk=(-58, 0, 0), neck=(-82, 0, 0), head=(-104, 0, 0), **mirrored_sides(on=(-0.146, 0.165, -0.392), press=(0.9, -0.25, -0.2), into=(0.1, -0.95, -0.25), elbow=(-1, 0, -0.5)))
    return stretch((0, kneel), (0.2, back), (0.4, held))


def bow_pose():
    bent = dict(FACE_DOWN, trunk=(84, 0, 0), neck=(76, 0, 0), head=(68, 0, 0), **mirrored_sides(ankle=(-0.13, 0.43, -0.42), knee=(-0.1, -1, -0.3), toe=(0, 0.95, 0.2), sole=(0, -0.2, 1), on=(-0.24, 0.30, -0.12), press=(0.8, 0.2, 0), into=(0.1, 0.4, -1), elbow=(-0.8, 0.3, 0.2)))
    held = dict(FACE_DOWN, hips=(0, 0.128, 0), pelvis=(80, 0, 0), trunk=(50, 0, 0), neck=(34, 0, 0), head=(16, 0, 0), **mirrored_sides(ankle=(-0.13, 0.555, -0.265), knee=(-0.25, -0.5, -1), toe=(0, 0.9, 0.35), sole=(0, -0.35, 0.9), on=(-0.168, 0.545, -0.235), press=(0.85, 0, -0.3), into=(0.35, 0.30, -0.9), elbow=(-0.7, 0.6, 0)))
    return stretch((0, FACE_DOWN), (0.18, bent), (0.4, held))


def eagle_pose():
    legs = lambda **k: dict(UPRIGHT, **k)
    lift = legs(hips=(0.055, 0.80, -0.04), ankleR=(-0.02, 0.45, 0.10), kneeR=(0.1, 0.3, 1), toeR=(0.1, -0.5, 0.9), soleR=(0, -0.9, -0.5), onR=(-0.42, 1.20, 0.34), pressR=(0.8, 0, 0.5), intoR=(-0.6, 0.4, 0.6), elbowR=(-0.8, -1, 0),
                onL=(0.42, 1.20, 0.34), pressL=(-0.8, 0, 0.5), intoL=(0.6, 0.4, 0.6), elbowL=(0.8, -1, 0))
    over = legs(hips=(0.055, 0.72, -0.10), pelvis=(8, 0, 0), trunk=(8, 0, 0), neck=(4, 0, 0), ankleR=(0.21, 0.40, 0.13), kneeR=(0.15, 0.4, 1), toeR=(0.35, -0.7, 0.4), soleR=(-0.5, -0.6, -0.7))
    held = dict(over, hips=(0.055, 0.70, -0.115), ankleR=(0.185, 0.285, -0.015), kneeR=(0.2, 0.5, 1), toeR=(-0.1, -0.8, -0.35), soleR=(-0.7, -0.1, -0.8),
                onR=(0.035, 1.40, 0.335), pressR=(1, 0, -0.1), intoR=(-0.05, 1, 0.15), elbowR=(0.7, -1, 0.35), onL=(0.105, 1.40, 0.33), pressL=(-1, 0, -0.1), intoL=(0.0, 1, 0.15), elbowL=(-0.7, -0.9, 0.5))
    mid = dict(over, onR=held["onR"], pressR=held["pressR"], intoR=held["intoR"], elbowR=(0.2, -1, 0.35), onL=(0.12, 1.36, 0.40), pressL=held["pressL"], intoL=(0.0, 1, 0.5), elbowL=(-0.2, -1, 0.5))
    return stretch((0, UPRIGHT), (0.12, lift), (0.25, mid), (0.4, held))


def dancer_pose():
    shift = dict(UPRIGHT, hips=(0.045, 0.846, -0.01))
    heel = dict(shift, pelvis=(4, 0, 0), trunk=(2, 0, 0), ankleR=(-0.115, 0.765, -0.235), kneeR=(-0.05, -0.8, 0.3), toeR=(0, 0.75, -0.65), soleR=(0, 0.65, 0.75), onR=(-0.150, 0.80, -0.245), pressR=(0.95, 0, -0.1), intoR=(0.1, -0.7, -0.7), elbowR=(-0.5, 0, -1),
                onL=(0.24, 1.20, 0.42), pressL=(0, -0.8, 0.3), intoL=(0, 0.3, 1), elbowL=(0.5, -1, 0))
    held = dict(shift, hips=(0.045, 0.838, -0.05), pelvis=(34, 0, 0), trunk=(38, 0, 0), neck=(24, 0, 0), head=(8, 0, 0), ankleR=(-0.125, 1.06, -0.40), kneeR=(-0.15, -0.6, -1), toeR=(0, 0.95, -0.05), soleR=(0, 0.05, 1),
                onR=(-0.165, 1.075, -0.375), pressR=(0.95, 0, -0.1), intoR=(0.15, 0.1, -0.98), elbowR=(-0.5, 1, 0), onL=(0.20, 1.45, 0.83), pressL=(0, -1, 0.1), intoL=(0, 0.1, 1), elbowL=(0.6, -1, 0))
    return stretch((0, UPRIGHT), (0.18, heel), (0.4, held))


def happy_baby():
    up = dict(LIES, pelvis=(-92, 0, 0), **mirrored_sides(ankle=(-0.17, 0.52, 0.04), knee=(-0.3, 1, -0.3), toe=(0, 0.7, 0.4), sole=(0, 0.1, 1), on=(-0.26, 0.34, -0.10), press=(0.5, 0, 0.5), into=(0, 0.9, 0.5), elbow=(-1, 0.1, 0)))
    held = dict(LIES, hips=(0, 0.125, 0), pelvis=(-100, 0, 0), **mirrored_sides(ankle=(-0.275, 0.565, -0.215), knee=(-0.75, 0.3, -1), toe=(-0.1, 0.15, -1), sole=(0, 1, 0.1), on=(-0.325, 0.60, -0.275), press=(1, 0.05, 0), into=(0.1, 0.9, 0.35), elbow=(-1, 0.1, 0.1)))
    return stretch((0, LIES), (0.18, up), (0.4, held))


STRETCHES.update({"upward-dog": upward_dog, "camel-pose": camel_pose, "bow-pose": bow_pose, "eagle-pose": eagle_pose, "dancer-pose": dancer_pose, "happy-baby": happy_baby})


# ---------- the Hyrox stations (owner, 2026-12-26: "also adding the rest of the hyrox exercises"); running, the rowing machine and the farmer's carry are among the thirty above ----------


SKI_PULLEY = (2.02, 0.50)  # where the cords come out, up and along; src/lib/exercises/hyrox.ts draws the machine there


def ski_erg_sample(t):
    """SkiErg: from tall with the arms up, the trunk folded over the hips and the handles drawn down past the thighs together; then up again, the arms coming up in front."""
    k = lambda *v: splined(list(zip((0, 0.10, 0.20, 0.31, 0.40, 0.55, 0.72, 0.88, 1), v)), t)
    trunk = k(1, 13, 31, 46, 46, 28, 8, 1, 1)
    hips = (0.0, k(0.880, 0.845, 0.785, 0.735, 0.742, 0.80, 0.845, 0.870, 0.880), k(0.015, -0.04, -0.12, -0.185, -0.185, -0.11, -0.03, 0.008, 0.015))
    a, b = k(148, 112, 62, -2, -20, 24, 88, 134, 148), k(166, 156, 118, 38, -8, 40, 106, 150, 166)
    pitch = k(12, 4, 0, 0, 0, 0, 0, 5, 12)
    out = k(-0.18, -0.18, -0.24, -0.34, -0.37, -0.28, -0.18, -0.18, -0.18)  # the hands clear of the thighs
    arm = dict(up=(out, -math.cos(a * DEG), math.sin(a * DEG)), fo=(-0.02, -math.cos(b * DEG), math.sin(b * DEG)), thumb=(0.75, 0.66 * math.sin(b * DEG), 0.66 * math.cos(b * DEG)))
    return gym(hips, trunk, {"R": toe_foot(-0.12, 0.0, GYM_FEET[2] + TOE_JOINTS[2], pitch, knee=(-0.06, 0, 1))}, {"R": arm}, pelvis=trunk * 0.75, neck=trunk * 0.5, head=trunk * 0.3)


SLED_POLE = (0.20, 0.98, 0.94)  # where each hand has its pole


def sled_push_sample(t):
    """Sled push on the spot, the ground going by: the body leaned far into the sled's poles, driven by short strong steps off the balls of the feet."""
    bob = math.cos(4 * math.pi * (t - 0.06))
    hips, trunk = (0.0, 0.715 + 0.010 * bob, -0.055), 52
    def foot(m, u):
        u %= 1.0
        if u < 0.60:
            v = u / 0.60
            return toe_foot(m * 0.11, 0.0, 0.02 - 0.58 * v, splined([(0, 14), (0.5, 28), (1, 58)], v), knee=(m * 0.05, -0.2, 1))
        v = (u - 0.60) / 0.40
        z = -0.56 + 0.58 * loop_spline([(0, 0.0), (0.2, 0.06), (0.55, 0.62), (0.85, 1.04), (1, 1.0)], v)
        return toe_foot(m * 0.11, 0.15 * math.sin(math.pi * v) ** 1.5, z, splined([(0, 58), (0.35, 66), (0.8, 20), (1, 14)], v), knee=(m * 0.05, -0.2, 1))
    arm = dict(point=(-SLED_POLE[0], SLED_POLE[1], SLED_POLE[2]), axis=(0, 1, 0), elbow=(-0.7, -0.8, -0.2))
    return gym(hips, trunk, {"R": foot(-1, t), "L": foot(1, t + 0.5)}, {"R": arm}, pelvis=leaning(trunk, 0, 5 * math.cos(2 * math.pi * t)), neck=trunk * 0.7, head=trunk * 0.35)


def sled_pull_sample(t):
    """Sled pull: standing low and leaning back, the sled drawn in by its rope, hand over hand."""
    s = math.cos(2 * math.pi * t)  # 1 as the right hand is furthest ahead
    trunk, twist = 6, 15 * s  # the right shoulder ahead with its hand
    hips = (0.0, 0.70 + 0.008 * math.cos(4 * math.pi * t), -0.13)
    def hand(m, u):
        u %= 1.0  # drawn in from ahead to the hip until a half, then back out over the rope
        pull = 0.5 + 0.5 * math.cos(2 * math.pi * u)
        over = math.sin(2 * math.pi * (u - 0.5)) if u > 0.5 else 0.0
        at = np.array([m * 0.20, 0.93, 0.13]) * (1 - pull) + np.array([m * 0.045, 0.94, 0.50]) * pull + np.array([m * 0.05, 0.09, 0.0]) * over
        return dict(point=tuple(at), axis=(0, 1, 1), elbow=(m * 0.75, -0.6, -0.7))
    return gym(hips, trunk, squat_feet(0.20, 16), {"R": hand(-1, t), "L": hand(1, t + 0.5)}, pelvis=leaning(4, 0, 4 * s), neck=2, head=0, twist=twist)


LUNGE_STEP = 0.74  # from one foot to the next


def sandbag_lunge_sample(t):
    """Walking lunges on the spot, the ground going by, a sandbag across the shoulders: a long step ahead, the back knee lowered to just off the floor, and up over the front foot into the next."""
    gone = lambda u: LUNGE_STEP * (math.floor(u) + splined([(0, 0), (0.20, 0.27), (0.38, 0.46), (0.52, 0.52), (0.66, 0.60), (0.84, 0.82), (1, 1)], u % 1.0))
    half = 2 * t  # in steps: the right foot is swung ahead in the first, the left in the second
    k = lambda *v: splined(list(zip((0, 0.16, 0.32, 0.47, 0.53, 0.68, 0.84, 1), v)), half % 1.0)
    y = k(0.842, 0.80, 0.655, 0.475, 0.475, 0.62, 0.785, 0.842)
    def foot(m, u):
        """u in steps from when this foot, already passing under the hips, swings ahead; it lands a step on and is stood on until it swings again two later."""
        u %= 2.0
        if u < 0.34:
            v = u / 0.34
            z, up, pitch = LUNGE_STEP * smooth(0.12 + 0.88 * v) if v < 1 else LUNGE_STEP, 0.12 * (1 - v) ** 0.8 + 0.05 * math.sin(math.pi * v), splined([(0, 14), (0.5, -4), (1, -6)], v)
        elif u < 1.62:
            z, up, pitch = LUNGE_STEP, 0.0, splined([(0.34, -6), (0.42, 0), (0.98, 0), (1.14, 14), (1.34, 44), (1.46, 58), (1.62, 60)], u)
        else:
            v = (u - 1.62) / 0.38
            z, up, pitch = LUNGE_STEP * (1 + (1 + smooth(0.12)) * smooth(v) * 1.0), 0.12 * smooth(v), splined([(0, 60), (0.5, 48), (1, 14)], v)
            z = LUNGE_STEP + (LUNGE_STEP + LUNGE_STEP * smooth(0.12)) * smooth(v)
        return toe_foot(m * 0.10, up, TOE_JOINTS[2] - 0.045 + z - gone(u), pitch, knee=(m * 0.04, -0.1, 1))
    trunk = k(5, 7, 9, 9, 9, 13, 10, 5)
    hips = (0.0, y, 0.0)
    bag = gym_on_trunk(hips, trunk, (0.070, 0.030))  # its front, either side of the neck
    arm = dict(point=(-0.34, bag[1], bag[2]), axis=(1, 0, 0), elbow=(-0.8, -1, 0))
    return gym(hips, trunk, {"R": foot(-1, half), "L": foot(1, half + 1)}, {"R": arm}, pelvis=trunk * 0.7, neck=trunk * 0.4, head=0)


BALL_ROUND = 0.15  # the wall ball; the sloper's hand is shaped to one of 0.115


def wall_ball_sample(t):
    """Wall ball: caught overhead, taken down into a squat at the chest, and thrown up again out of it; the arms wait up for it (hyrox.ts has the ball's flight)."""
    k = lambda *v: splined(list(zip((0, 0.08, 0.20, 0.33, 0.40, 0.50, 0.58, 0.635, 0.70, 0.82, 0.93, 1), v)), t)
    f = k(0.02, 0.10, 0.55, 1, 1, 0.52, 0.06, 0, 0, 0, 0.02, 0.02)
    trunk = 1 + 20 * f
    pitch = k(0, 0, 0, 0, 0, 0, 14, 26, 8, 0, 0, 0)
    hips = (0.0, GYM_HIP - 0.012 - 0.42 * f + k(0, 0, 0, 0, 0, 0, 0.02, 0.046, 0.012, 0, 0, 0), -0.02 - 0.16 * math.sin(f * math.pi / 2) + k(0, 0, 0, 0, 0, 0, 0.02, 0.03, 0.01, 0, 0, 0))
    chest = gym_on_trunk(hips, trunk, (0, 0))
    up, ahead = k(0.46, 0.27, 0.03, -0.04, -0.04, -0.01, 0.24, 0.535, 0.52, 0.47, 0.46, 0.46), k(0.26, 0.31, 0.285, 0.27, 0.27, 0.28, 0.32, 0.25, 0.24, 0.24, 0.25, 0.26)
    high = min(max((up - 0.05) / 0.45, 0), 1)
    ball = chest + np.array([0.0, up, ahead])
    arm = dict(on=tuple(ball - np.array([BALL_ROUND - 0.115, 0, 0])), grip="sloper", press=(0.9, 0.15 + 0.10 * high, 0.15 + 0.30 * high), into=(0.0, 0.8 + 0.2 * high, 0.55 - 0.45 * high), elbow=(-0.6 - 0.3 * high, -1.0, -0.3 + 0.4 * high))
    feet = dict(squat_feet(0.17, 18)["R"])
    if pitch > 0.1:
        turn = qmul(q_axis([0, 1, 0], -18 * DEG), rx(pitch * DEG))
        joints = np.array(feet["ankle"]) + q_rot(q_axis([0, 1, 0], -18 * DEG), TOE_JOINTS)
        feet = dict(ankle=tuple(joints - q_rot(turn, TOE_JOINTS)), knee=(-0.35, 0, 1), turn=turn)
    return gym(hips, trunk, {"R": feet}, {"R": arm}, pelvis=trunk * 0.9, neck=trunk * 0.4 - 6 * high, head=-14 * high)


def broad_foot(x, up, z, pitch, knee):
    """Both feet, their balls over z, tipped `pitch` degrees, as stretch_pose has them."""
    a = pitch * DEG
    return mirrored_sides(ankle=toe_foot(-x, up, z, pitch)["ankle"], knee=knee, toe=(-0.04, -math.sin(a), math.cos(a)), sole=(0, -math.cos(a), -math.sin(a)))


BROAD_JUMP = (0.665, 0.775)  # in the air; the ground goes by then (hyrox.ts)


def burpee_broad_jump():
    """Burpee broad jump: down onto the hands, the feet back, the chest to the floor and up, the feet in again, and a long jump off both feet."""
    lean = lambda a, b=None, n=None: dict(pelvis=(a if b is None else b, 0, 0), trunk=(a, 0, 0), neck=((a * 0.6 if n is None else n), 0, 0), head=(a * 0.35, 0, 0))
    ball = GYM_FEET[2] + TOE_JOINTS[2]
    planted = mirrored_sides(on=(-0.255, 0.040, 0.40), press=(0, -1, 0), into=(0.05, 0, 1), elbow=(-0.6, 0.2, -1))
    away = lambda on, press, into, elbow: mirrored_sides(on=on, press=press, into=into, elbow=elbow)
    out, crouched = (0, -1, 0.3), (-0.35, 0.3, 1)
    back = -0.83  # the balls of the feet in the plank
    stand = dict(UPRIGHT)
    crouch = dict(hips=(0, 0.475, -0.15), **lean(80, 66), **planted, **broad_foot(0.12, 0.0, ball - 0.01, 42, crouched))
    hop = dict(hips=(0, 0.545, -0.12), **lean(74, 72), **planted, **broad_foot(0.11, 0.13, -0.38, 72, (-0.1, -0.4, 1)))
    plank = dict(hips=(0, 0.458, -0.085), **lean(66), **planted, **broad_foot(0.10, 0.032, back, 80, out))
    floor = dict(hips=(0, 0.150, -0.022), **lean(89, 89, 80), **planted, **broad_foot(0.10, 0.032, back, 80, out))
    load = dict(hips=(0, 0.555, -0.19), **lean(50, 44), **away((-0.25, 0.72, -0.46), (0.8, -0.3, 0.5), (0, -0.6, -0.8), (-0.4, 0.3, -1)), **broad_foot(0.12, 0.0, ball, 6, (-0.15, 0, 1)))
    leave = dict(hips=(0, 0.900, 0.185), **lean(20, 16), **away((-0.23, 1.70, 0.74), (0.8, -0.3, 0.3), (0.1, 0.8, 0.6), (-0.7, -0.8, 0)), **broad_foot(0.12, 0.0, ball, 50, (-0.08, 0, 1)))
    fly = dict(hips=(0, 0.99, 0.0), **lean(30, 24), **away((-0.25, 1.42, 0.62), (0.8, -0.5, 0.1), (0.1, 0.3, 0.9), (-0.7, -0.8, -0.1)), **broad_foot(0.12, 0.33, 0.02, 24, (-0.1, 0.3, 1)))
    land = dict(hips=(0, 0.665, -0.27), **lean(40, 32), **away((-0.24, 0.98, 0.42), (0.8, -0.5, 0), (0.1, 0, 1), (-0.7, -0.8, -0.3)), **broad_foot(0.12, 0.008, ball, -4, (-0.12, 0.1, 1)))
    sink = dict(hips=(0, 0.545, -0.20), **lean(48, 42), **away((-0.26, 0.74, 0.22), (0.8, -0.4, 0), (0, -0.4, 0.9), (-0.7, -0.6, -0.6)), **broad_foot(0.12, 0.0, ball, 0, (-0.15, 0, 1)))
    return keyed([(0, stand), (0.11, crouch), (0.155, hop), (0.20, plank), (0.30, floor), (0.42, plank), (0.465, hop), (0.51, crouch), (0.60, load), (BROAD_JUMP[0], leave), (0.72, fly), (BROAD_JUMP[1], land), (0.84, sink), (1, stand)], (0.11, 0.51))


GYM.update({"ski-erg": ski_erg_sample, "sled-push": sled_push_sample, "sled-pull": sled_pull_sample, "sandbag-lunge": sandbag_lunge_sample, "wall-ball": wall_ball_sample})
STRETCHES.update({"burpee-broad-jump": burpee_broad_jump})


# ---------- up a rope, along the bars, over a beam (owner, 2026-12-26: "add rope climb, monkey bar, balancing beam, jacob ladder") ----------
ROPE_PULL = 0.42  # how far one pull goes up the rope


def rope_climb_sample(t):
    """Rope climb, kept in view as the rope goes down past: hanging on straight arms with the rope between the feet, the knees
    drawn up; the feet clamp it, the legs straighten and the arms pull; then each hand reaches up in turn while the feet hold."""
    up = splined([(0, 0), (0.27, 0), (0.32, 0.06), (0.56, 0.97), (0.61, 1), (1, 1)], t)  # the pull
    knees = loop_spline([(0, 0.0), (0.03, 0.0), (0.14, 0.55), (0.24, 1.0), (0.29, 1.0), (0.33, 0.93), (0.56, 0.03), (0.61, 0.0), (0.8, 0.0), (1, 0.0)], t, monotone=False)
    knees = min(max(knees, 0.0), 1.0)
    trunk = -9 + 7 * math.sin(math.pi * min(max((t - 0.1) / 0.5, 0), 1)) * (1 - up) + 6 * up * splined([(0, 1), (0.61, 1), (0.95, 0), (1, 0)], t)
    hips = (0.0, 1.32, splined([(0, -0.10), (0.10, -0.12), (0.26, -0.235), (0.56, -0.135), (0.64, -0.12), (1, -0.10)], t))
    sh = gym_on_trunk(hips, trunk, (0, 0))[1]
    top, low = hips[1] + L_TRUNK + 0.50, hips[1] + L_TRUNK + 0.38
    def hand(m, high, a, b):
        reach = smooth(min(max((t - a) / (b - a), 0.0), 1.0))
        y = high - ROPE_PULL * (up - reach)
        off = math.sin(math.pi * reach)
        return dict(point=(m * (0.012 + 0.05 * off), y, 0.0 - 0.05 * off), axis=(0, 1, 0), elbow=(m * 0.45, -1.0, 0.1 - 0.2 * up))
    open_ = 0.03 * math.sin(math.pi * min(max((t - 0.02) / 0.24, 0), 1))
    foot = hips[1] - 0.768 + ROPE_PULL * knees
    leg = lambda m: dict(ankle=(m * (0.040 + open_), foot, -0.050), knee=(m * 0.55, 0.25, 1), pitch=24 - 6 * knees, yaw=-m * 3)
    return gym(hips, trunk, {"R": leg(-1), "L": leg(1)}, {"R": hand(-1, top, 0.62, 0.78), "L": hand(1, low, 0.80, 0.96)}, neck=trunk - 10, head=trunk - 18)


RUNG_GAP, RUNGS_UP, MONKEY_HOLD = 0.32, 2.35, 0.58  # the monkey bars' rungs; how much of a cycle each hand holds one


def monkey_bars_sample(t):
    """Monkey bars, kept in view as the rungs go by: hand over hand, each hand passing the other to the rung after, the body swinging under the one that holds."""
    c, s = math.cos(2 * math.pi * t), math.sin(2 * math.pi * t)  # the right hand takes its rung at 0
    far = RUNG_GAP * 2 * MONKEY_HOLD / 2
    def hand(m, u):
        u %= 1.0
        if u <= MONKEY_HOLD:
            z, y = far - RUNG_GAP * 2 * u, 0.0
        else:
            v = (u - MONKEY_HOLD) / (1 - MONKEY_HOLD)
            z = -far + 2 * far * loop_spline([(0, 0), (0.12, -0.05), (0.45, 0.42), (0.8, 0.98), (1, 1.0)], v)
            y = loop_spline([(0, 0), (0.15, -0.09), (0.45, -0.21), (0.75, -0.10), (0.9, -0.02), (1, 0)], v)
        return dict(point=(m * 0.185, RUNGS_UP + y, z), axis=(-m, 0, 0) if m > 0 else (1, 0, 0), elbow=(m * 0.6, -0.3, 1.0), grip="bar")
    hips = (0.030 * math.sin(2 * math.pi * (t - 0.52)) , RUNGS_UP - 0.602 - L_TRUNK - 0.008 * math.cos(4 * math.pi * (t - 0.04)), -0.015 + 0.02 * math.cos(4 * math.pi * (t - 0.2)))
    kick = 7 * math.sin(4 * math.pi * (t - 0.1))
    leg = lambda m: dict(angles=(-14 + kick + m * 9 * c, 34 + kick * 1.4 + m * 9 * c, 64 + kick * 1.4 + m * 9 * c))
    return gym(hips, 4, {"R": leg(1), "L": leg(-1)}, {"R": hand(-1, t), "L": hand(1, t + 0.5)}, pelvis=leaning(4, 0, -6 * c), twist=20 * c, neck=-4, head=-6)


BEAM = 0.30  # its top over the floor
BEAM_STEP = 0.29  # heel to toe
ON_BEAM = gait_foot(2 * BEAM_STEP, 0.66, 0.135, [(0, -7), (0.08, 0), (0.44, 0), (0.55, 14), (0.66, 40), (0.73, 40), (0.82, 16), (0.90, -2), (0.96, -8), (1, -7)],
                    [(0.74, 0.165, -0.17), (0.83, 0.150, -0.02), (0.91, 0.115, 0.10), (0.96, 0.088, 0.15)])


def balance_beam_sample(t):
    """Walking a balance beam, kept in view as it goes by under: heel to toe on one line, each foot passing round the other, the arms out to the sides and tipping a little to keep the balance."""
    c, s = math.cos(2 * math.pi * t), math.sin(2 * math.pi * t)
    legs = {}
    for S, m, d in (("R", -1, 0.0), ("L", 1, 0.5)):
        u = (t + d) % 1.0
        y, z, p = ON_BEAM(u)
        round_ = 0.085 * math.sin(math.pi * min(max((u - 0.64) / 0.33, 0), 1)) ** 1.3
        legs[S] = dict(ankle=(m * (0.012 + round_), y + BEAM, z), knee=(m * (0.10 + round_), 0, 1), pitch=p, yaw=m * 3)
    tip = 3.0 * math.sin(2 * math.pi * (t - 0.08)) + 1.6 * math.sin(4 * math.pi * t + 0.8)
    hips = (-0.010 * math.sin(2 * math.pi * (t - 0.05)), BEAM + 0.848 - 0.006 * math.cos(4 * math.pi * (t - 0.05)), 0.0)
    def arm(m):
        a = (84 + m * tip * 2.6) * DEG
        return dict(up=(m * math.sin(a), -math.cos(a), 0.10), fo=(m * math.sin(a - 0.10), -math.cos(a - 0.10), 0.26), thumb=(0, 0.1, 1))
    return gym(hips, leaning(2, -0.5 * tip, 0), legs, {"R": arm(-1), "L": arm(1)}, pelvis=leaning(2, 0.8 * tip, 4 * c), neck=9, head=14)


JACOB_TILT, JACOB_RUNG, JACOB_FOOT, JACOB_HOLD = 40.0, 0.28, 0.40, 0.58  # degrees from level; the rungs' spacing; how high the feet's rung is; how much of a cycle a limb holds one


def jacobs_ladder_sample(t):
    """Jacob's ladder: climbing on hands and feet a sloping ladder whose rungs run down as fast as they are climbed, the opposite hand and foot moving together."""
    a = JACOB_TILT * DEG
    along, off = np.array([0.0, math.sin(a), math.cos(a)]), np.array([0.0, math.cos(a), -math.sin(a)])
    foot0 = np.array([0.0, JACOB_FOOT, 0.0])
    c = math.cos(2 * math.pi * t)
    def limb(u, lift):
        """How far up the ladder from its middle, and how far off it."""
        u %= 1.0
        half = JACOB_RUNG * JACOB_HOLD
        if u <= JACOB_HOLD:
            return half - 2 * JACOB_RUNG * u, 0.0
        v = (u - JACOB_HOLD) / (1 - JACOB_HOLD)
        return -half + 2 * half * loop_spline([(0, 0), (0.1, -0.03), (0.5, 0.55), (0.85, 1.02), (1, 1.0)], v), lift * math.sin(math.pi * v) ** 1.2
    def foot(m, u):
        s, o = limb(u, 0.085)
        p = foot0 + along * s + off * o
        u %= 1.0
        return toe_foot(m * 0.095, p[1] + 0.02, p[2], loop_spline([(0, 8), (0.25, 14), (0.58, 34), (0.72, 40), (0.9, 14), (1, 8)], u), knee=(m * 0.12, 0.2, 1))
    def hand(m, u):
        s, o = limb(u, 0.09)
        p = foot0 + along * (4 * JACOB_RUNG + s) + off * o
        return dict(point=(m * 0.19, p[1], p[2]), axis=(-m, 0, 0), elbow=(m * 0.6, -0.7, -0.5), grip="bar")
    hips = (0.0, JACOB_FOOT + 0.672 + 0.006 * math.cos(4 * math.pi * (t - 0.05)), 0.072)
    trunk = 47
    return gym(hips, trunk, {"R": foot(-1, t), "L": foot(1, t + 0.5)}, {"R": hand(-1, t + 0.5), "L": hand(1, t)}, pelvis=leaning(trunk, 0, 5 * c), twist=-9 * c, neck=trunk * 0.6, head=trunk * 0.25)


GYM.update({"rope-climb": rope_climb_sample, "monkey-bars": monkey_bars_sample, "balance-beam": balance_beam_sample, "jacobs-ladder": jacobs_ladder_sample})

# ---------- calisthenics and gymnastics (owner, 2026-12-28: "more calisthenic and gymastic movements") ----------
# Most are one shape by a few angles, the same on both sides, and where the body then is follows from what it is held by:
# from a bar or on the hands its weight stays over or under them (weight_at), in the air it flies as thrown.
def by(t, *times):
    """k(v0, v1, ...): a number that is each v at its time, smoothly between."""
    return lambda *v: splined(list(zip(times, v)), t)


def out_and_back(t, *times, held=0.66):
    """by(), out through `times` (the last where the hold starts), held until `held` and back through the same."""
    back = [1 - x * (1 - held) / times[-1] for x in reversed(times)]
    return lambda *v: splined(list(zip(times, v)) + list(zip(back, reversed(v))), t)


def level(f, lo, hi, goal=0.0):
    """Where f, which climbs from lo to hi, comes to `goal`."""
    for _ in range(20):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if f(mid) < goal else (lo, mid)
    return (lo + hi) / 2


def on_bar(trunk, thigh, shin, foot, neck, head):
    """hung(), for a body that goes round past upside down: the elbows keep their side of the arms."""
    elbow = lambda a: (-0.8, 0.6 * math.sin(a), 0.6 * math.cos(a))
    return hung(trunk, thigh, shin, foot, neck, head, elbow=elbow)


def back_lever_sample(t):
    """A back lever: from a dead hang the knees tucked and the body turned back under the bar until it hangs upside down, then
    let down behind, face down, to level, held there on straight arms, and back the same way."""
    k = out_and_back(t, 0, 0.11, 0.22, 0.32, 0.46, held=0.70)
    trunk = k(2, -62, -165, -186, -270)
    thigh = k(-2, -160, -275, -212, -270)
    shin = k(-2, -62, -170, -208, -270)
    return on_bar(trunk, thigh, shin, shin + POINT, k(2, -50, -160, -190, -276), k(2, -40, -165, -200, -290))


def skin_the_cat_sample(t):
    """Skin the cat: tucked, the body turned back under the bar between the arms and on until it hangs from them behind, the feet to the floor, and turned back again."""
    k = out_and_back(t, 0, 0.12, 0.25, 0.36, 0.48, held=0.56)
    trunk = k(2, -62, -165, -222, -262)
    thigh = k(-2, -160, -285, -335, -330)
    shin = k(-2, -60, -170, -240, -300)
    return on_bar(trunk, thigh, shin, shin + POINT, k(2, -50, -155, -222, -262), k(2, -40, -150, -224, -270))


TTB = (-62, -190)  # the trunk and the legs with the feet at the bar


def toes_to_bar_sample(t):
    """Toes to bar: from a dead hang the straight legs lifted all the way until the feet touch the bar between the hands, and lowered."""
    k = by(t, 0, 0.22, 0.44, 0.50, 0.76, 1)
    leg = k(-2, -76, TTB[1], TTB[1], -76, -2)
    trunk = k(2, -14, TTB[0], TTB[0], -14, 2)
    return on_bar(trunk, leg, leg, leg + POINT, trunk * 0.7, trunk * 0.4)


RINGS = {"support": (1.50, 3.60), "hang": (2.30, 3.90)}  # how high the rings hang, to be pressed on or hung from, and what they hang from: src/lib/exercises/skills.ts
RING_OUT = 0.25  # half the space between them


def ring_at(out, use="support"):
    """A ring's height when it is drawn `out` from the middle: it swings on its strap."""
    low, top = RINGS[use]
    return top - math.sqrt((top - low) ** 2 - (out - RING_OUT) ** 2)


def archer_pull_up_side(u):
    """An archer pull-up on rings: pulled up to one hand while the other arm goes straight out to the side, and lowered."""
    f = rep(u, 0.42, 0.50)
    T = leaning(-2 - 6 * f, 5 * f)
    x, reach_ = -0.075 * f, 0.608
    y = HANG_BAR - 0.603 + 0.47 * f
    left = np.array([x, y, 0.0]) + q_rot(T, np.array([0.173, 0.0, 0.0]))
    # the left ring is wherever the straight arm takes it
    out = level(lambda o: math.hypot(o - left[0], ring_at(o, "hang") - left[1]) - reach_, 0.18, 0.95)
    z = -0.02 - 0.07 * f - 0.05 * math.sin(math.pi * f)
    hips = np.array([x, y, z]) - q_rot(T, (rig["shoulder.l"] + rig["shoulder.r"]) / 2 - (rig["hip.l"] + rig["hip.r"]) / 2)
    turn = (35 + 45 * f) * DEG  # hanging, the palms are half ahead; pulling, they face in
    arms = {"R": dict(point=(-RING_OUT, HANG_BAR, 0.0), axis=(math.cos(turn), 0, -math.sin(turn)), elbow=(-0.55, -0.7, 0.35), grip="bar"),
            "L": dict(point=(out, ring_at(out, "hang"), z * 0.5), axis=(-math.cos(turn), 0, -math.sin(turn)), elbow=(0.3, -1.0, 0.5 * (1 - f)), grip="bar")}
    legs = dict(angles=(-2 - 10 * f, 8 + 26 * f, 8 + 26 * f + POINT))
    return gym(tuple(hips), T, {"R": legs}, arms, pelvis=T, neck=leaning(-6 * f, 3 * f), head=leaning(-10 * f, 0))


def on_hands(shoulder_y, ahead, trunk, legs, neck, head, wide=0.21, yaw=-8.0, elbow=(-0.4, 0.0, -1.0)):
    """The body over the hands, palms down with the wrists at z = 0: the shoulders this high and this far ahead of them."""
    T = rx(trunk * DEG)
    hips = np.array([0.0, shoulder_y, ahead]) - q_rot(T, (rig["shoulder.l"] + rig["shoulder.r"]) / 2 - (rig["hip.l"] + rig["hip.r"]) / 2)
    return gym(tuple(hips), trunk, {"R": legs}, {S: dict(palm=(m * wide, FLOOR_HAND - 0.01, 0.0), yaw=-m * yaw, elbow=(-m * elbow[0], *elbow[1:])) for S, m in (("L", 1), ("R", -1))}, neck=neck, head=head)


def locked_over(ahead, wide):
    """How high straight arms hold the shoulders, this far ahead of hands this far apart."""
    return FLOOR_HAND - 0.01 + math.sqrt(LOCKED_ARM ** 2 - (wide - 0.173) ** 2 - ahead ** 2)


def handstand_push_up_sample(t):
    """A handstand push-up: from a handstand the head lowered to the floor just ahead of the hands, the legs leaning back to keep the weight over them, and pressed up."""
    f = splined([(0, 0), (0.05, 0), (0.44, 1), (0.50, 1), (0.92, 0), (1, 0)], t)
    ahead = 0.02 + 0.13 * f
    top = locked_over(0.02, 0.21)
    y = top + (0.335 - top) * f
    def at(a):
        return on_hands(y, ahead, a, dict(angles=(a + 2, a + 3, a + 3 + POINT)), a + (180 - a) * f - 22 * (1 - f), a + (180 - a) * f - 45 * (1 - f))
    return at(level(lambda a: weight_at(at(a)), 140, 200, 0.045))


def archer_push_up_side(u):
    """An archer push-up: the hands wide, the chest lowered to one of them while the other arm stays straight out to the side, and pressed back to the middle."""
    f = rep(u, 0.44, 0.50)
    wide, palm = 0.47, FLOOR_HAND - 0.01
    toes = lambda m: toe_foot(m * 0.17, 0.032, -0.68, 80, knee=(0, -1, 0.3))
    ankle = np.array(toes(1)["ankle"])[1:]
    body = L_TRUNK + L_THIGH + L_SHIN - 0.012
    top = palm + math.sqrt(LOCKED_ARM ** 2 - (wide - 0.173) ** 2)
    y = top + (0.25 - top) * f
    x = -(math.sqrt(LOCKED_ARM ** 2 - (y - palm) ** 2) - (wide - 0.173)) * 0.985
    z = ankle[1] + math.sqrt(body ** 2 - (y - ankle[0]) ** 2 - x ** 2)
    hand_z = ankle[1] + math.sqrt(body ** 2 - (top - ankle[0]) ** 2) - 0.02
    a = math.atan2(math.hypot(z - ankle[1], x), y - ankle[0])
    T = qmul(q_axis([0, 1, 0], math.atan2(x, z - ankle[1])), rx(a))
    hips = np.array([x, y, z]) - q_rot(T, np.array([0.0, L_TRUNK, 0.0]))
    hand = lambda m, way: dict(palm=(m * wide, palm, hand_z), yaw=m * 30, elbow=way)
    head = qmul(T, rx(-14 * DEG))
    return gym(tuple(hips), T, {"R": toes(-1), "L": toes(1)}, {"R": hand(-1, (-0.5, 0.2, -1.0)), "L": hand(1, (0.3, 0.3, -1.0))}, pelvis=T, neck=qmul(T, rx(-7 * DEG)), head=head)


def hindu_push_up_sample(t):
    """A Hindu push-up: from hips high, the chest swept down and forward between the hands and up into an arch, then the hips pushed back up; the hands and the feet stay where they are."""
    k = by(t, 0, 0.06, 0.24, 0.38, 0.52, 0.60, 0.78, 0.94, 1)
    pitch = k(46, 46, 66, 82, 86, 86, 70, 46, 46)
    foot = toe_foot(-0.10, 0.032, -0.74, pitch, knee=(0, -1, 0.4))
    leg = k(57, 57, 33, 13, 7, 7, 26, 57, 57) * DEG  # the legs' line from level
    trunk = k(142, 142, 118, 88, 22, 18, 72, 142, 142)
    long = (L_THIGH + L_SHIN) * 0.994
    ankle = np.array(foot["ankle"])
    hips = np.array([0.0, ankle[1] + long * math.sin(leg), ankle[2] + long * math.cos(leg)])
    pelvis = k(132, 132, 116, 88, 52, 48, 84, 132, 132)
    arm = lambda m: dict(palm=(m * 0.21, FLOOR_HAND - 0.01, 0.46), yaw=-m * 4, elbow=(m * 0.5, 0.25, -1.0))
    return gym(tuple(hips), trunk, {"R": foot}, {"R": arm(-1), "L": arm(1)}, pelvis=pelvis, neck=k(146, 146, 108, 66, 14, 8, 60, 146, 146), head=k(150, 150, 96, 48, -6, -12, 46, 150, 150))


NORDIC_BAR = (0.125, -0.42)  # the pad over the ankles: its middle's height and z


def nordic_curl_sample(t):
    """A Nordic curl: kneeling, the ankles held down behind, the body from the knees up lowered forward in one piece as slowly
    as the hamstrings can, caught on the hands near the floor, pushed off, and pulled back upright."""
    k = by(t, 0, 0.05, 0.30, 0.48, 0.55, 0.62, 0.92, 1)
    a = k(2, 2, 34, 66, 76, 66, 4, 2)
    down = k(0, 0, 0.05, 0.96, 1, 0.84, 0, 0)
    hips = np.array([0.0, KNEELING, 0.0]) + L_THIGH * np.array([0.0, math.cos(a * DEG), math.sin(a * DEG)])
    T = rx(a * DEG)
    chest = hips + q_rot(T, np.array([-0.17, L_TRUNK - 0.06, 0.27]))
    floor = np.array([-0.21, 0.018, 0.85])
    at = chest + (floor - chest) * down
    ahead, up = q_rot(T, np.array([0, 0, 1.0])), q_rot(T, np.array([0, 1.0, 0]))
    arm = dict(on=tuple(at), press=tuple(ahead * (1 - down) + np.array([0, -1.0, 0]) * down), into=tuple(up * (1 - down) + np.array([0.5, 0, 1.0]) * down), elbow=(-0.55, -0.6, -0.5), at=PALM)
    return gym(tuple(hips), a, {"R": dict(angles=(a, 88, 138))}, {"R": arm}, neck=a * 0.96, head=a * 0.86)


def shrimp_squat_sample(t):
    """A shrimp squat: standing on the right leg with the left foot held behind, lowered until the left knee touches the floor, and stood up again."""
    f = rep(t, 0.44, 0.50)
    hips = (-0.045 * 1.0, GYM_HIP + (0.425 - GYM_HIP) * f, -0.01 - 0.185 * f)
    trunk = 5 + 27 * f
    pelvis = 4 + 24 * f
    thigh, knee = 13 + 15 * f, 134 - 4 * f
    P = rx(pelvis * DEG)
    _, at = root_for_hip(np.array(hips), P)
    hip = at + q_rot(P, rig["hip.l"] - rig["pelvis"])
    k_ = hip + q_rot(rx(thigh * DEG), np.array([0, -L_THIGH, 0]))
    ankle = k_ + q_rot(rx((thigh + knee) * DEG), np.array([0, -L_SHIN, 0]))
    along = q_rot(rx((thigh + knee + 50) * DEG), np.array([0, 0, 1.0]))
    over = q_rot(rx((thigh + knee + 50) * DEG), np.array([0, 1.0, 0]))
    hold = ankle + along * 0.105 - over * 0.005
    left = dict(on=tuple(hold), press=tuple(-over * 0.5 + np.array([-0.85, 0, 0])), into=tuple(hold - shoulder_from(at, rx(trunk * DEG), "l") + np.array([-0.1, 0, 0])), elbow=(0.7, 0.1, -1.0), at=PALM, grip="flat")
    right = dict(up=(-0.12, -math.cos((20 + 62 * f) * DEG), math.sin((20 + 62 * f) * DEG)), fo=(0.02, -math.cos((40 + 52 * f) * DEG), math.sin((40 + 52 * f) * DEG)), thumb=(0.3, math.sin((40 + 52 * f) * DEG), math.cos((40 + 52 * f) * DEG)))
    return gym(hips, trunk, {"R": dict(ankle=(-0.075, 0.068, -0.03), knee=(-0.12, 0, 1)), "L": dict(angles=(thigh, thigh + knee, thigh + knee + 50))}, {"R": right, "L": left}, pelvis=pelvis, neck=trunk * 0.5, head=trunk * 0.2)


def elbow_lever_sample(t):
    """An elbow lever: from the knees the body leant onto the elbows, which are tucked in under the belly, until the feet leave
    the floor and it balances level on the forearms; held, and let down."""
    k = out_and_back(t, 0, 0.05, 0.20, 0.32, 0.44, held=0.68)
    trunk = k(68, 68, 82, 86, 88)
    thigh, shin = k(22, 22, 48, 80, 91), k(92, 92, 108, 100, 92)
    y = k(0.60, 0.60, 0.43, 0.405, 0.40)
    legs = dict(angles=(thigh, shin, shin + k(45, 45, 52, POINT, POINT)), spread=k(4, 4, 4, 4, 4))
    at = lambda ahead: on_hands(y, ahead, trunk, legs, trunk + k(-6, -6, -14, -16, -16), trunk + k(-14, -14, -28, -32, -34), wide=0.115, yaw=-112, elbow=(0.12, 0.35, -1.0))
    even = level(lambda z: weight_at(at(z)), 0.0, 0.55, -0.01)
    return at(even + (0.07 - even) * k(1, 1, 0.25, 0, 0))


FLAG_POLE = (0.0, 0.10)  # the upright a human flag is held from: its x and z
FLAG_HANDS = (0.86, 1.70)  # the right hand's height on it, and the left's


def human_flag_sample(t):
    """A human flag: standing beside a pole, the top hand over it and the bottom one pushing, the legs swung up tucked and
    straightened until the whole body is level out to the side; held, and lowered."""
    k = out_and_back(t, 0, 0.06, 0.20, 0.32, 0.45, held=0.68)
    side = k(-20, -22, -52, -82, -90)
    tail = k(-6, -8, -62, -92, -91)
    T, P = leaning(k(0, 2, 6, 3, 0), side), leaning(k(0, 4, 0, -4, 0), tail)
    shoulders = np.array([k(0.29, 0.30, 0.40, 0.49, 0.52), k(1.285, 1.29, 1.26, 1.25, 1.25), k(0.02, 0.0, 0.02, 0.05, 0.06)])
    hips = shoulders - q_rot(T, (rig["shoulder.l"] + rig["shoulder.r"]) / 2 - (rig["hip.l"] + rig["hip.r"]) / 2)
    legs = lambda m: dict(rel=(k(2, 26, 82, 48, 0), k(4, 46, 100, 62, 0), k(0, 10, 50, 58, 58)), spread=k(5, 5, 3, 2, 1))
    hand = lambda S, y, way, way2: dict(point=(FLAG_POLE[0], y, FLAG_POLE[1]), axis=way2, elbow=way, grip="bar", slant=12)
    arms = {"R": hand("R", FLAG_HANDS[0], (0.1, -0.9, -0.6), (0, 1, 0)), "L": hand("L", FLAG_HANDS[1], (0.3, 0.8, -0.6), (0, -1, 0))}
    return gym(tuple(hips), T, {"R": legs(-1), "L": legs(1)}, arms, pelvis=P, neck=leaning(0, side * 0.96), head=leaning(0, side * 0.9))


def ring_dip_sample(t):
    """A ring dip: from a straight-arm support on the rings lowered until the shoulders are under the elbows, the rings kept in by the ribs, and pressed up."""
    f = splined(DIP_DOWN, t)
    lean = 3 + 24 * f
    out = RING_OUT + 0.02 + 0.03 * f
    shoulders = np.array([0.0, ring_at(out) + 0.600 - 0.23 * f, 0.03 + 0.115 * f])
    hips = shoulders - q_rot(rx(lean * DEG), np.array([0.0, L_TRUNK, 0.0]))
    turn = 24 * (1 - f) * DEG  # turned out at the top
    arm = dict(point=(-out, ring_at(out), 0.0), axis=(-math.sin(turn), 0, math.cos(turn)), elbow=(-0.6, 0.1, -0.9), grip="bar")
    leg = -4 + 20 * f
    return gym(tuple(hips), lean, {"R": dict(angles=(leg, leg + 4 + 22 * f, leg + 4 + 22 * f + POINT))}, {"R": arm}, neck=lean * 0.5, head=0)


CROSS_ARM = 0.603  # the shoulder from the middle of the grip, the arm straight


def iron_cross_sample(t):
    """An iron cross: from a support on the rings the straight arms opened out to the sides until they are level, held there, and pressed back up."""
    a = splined([(0, 9), (0.06, 9), (0.42, 88), (0.62, 88), (0.94, 9), (1, 9)], t) * DEG
    out = 0.173 + CROSS_ARM * math.sin(a)
    y = ring_at(out) + CROSS_ARM * math.cos(a)
    f = math.sin(a) ** 2
    hips = np.array([0.0, y, 0.015]) - q_rot(rx(3 * DEG), np.array([0.0, L_TRUNK, 0.0]))
    arm = dict(point=(-out, ring_at(out), 0.0), axis=(-0.25 * (1 - f), 0, 1), elbow=(-0.3 * (1 - f), 0.4 * f, -1.0), grip="bar")
    return gym(tuple(hips), 3, {"R": dict(angles=(-2, 0, POINT))}, {"R": arm}, neck=2, head=-2)


def press_to_handstand_sample(t):
    """A straddle press to handstand: from a wide stand with the hands on the floor, the weight leant onto them until the feet
    come up without a jump, the legs opened round the sides and closed overhead; held, and lowered the same way."""
    k = out_and_back(t, 0, 0.05, 0.17, 0.28, 0.38, 0.48, held=0.66)
    trunk = k(114, 114, 150, 172, 178, 180)
    flex, spread = k(112, 112, 134, 100, 40, -2), k(29, 29, 46, 72, 56, 1)
    legs = dict(rel=(flex, 0, k(-12, -8, 40, POINT, POINT, POINT)), spread=spread)
    neck, head = trunk + k(-10, -10, -20, -22, -22, -22), trunk + k(-24, -24, -40, -45, -45, -45)
    at = lambda ahead: on_hands(locked_over(ahead, 0.21), ahead, trunk, legs, neck, head, yaw=-55.0)
    even = level(lambda z: weight_at(at(z)), -0.1, 0.46, 0.0)
    free = k(0, 0, 1, 1, 1, 1)
    return at(0.05 + (even - 0.05) * free)


CART_FEET, CART_HANDS = (0.98, 0.56), 0.20  # each foot's place off the middle before and after a cartwheel, and each hand's


def cartwheel_side(u):
    """A cartwheel to the figure's right: a step onto the right foot, the right hand down and then the left, the legs over wide apart, the left foot down and then the right."""
    k = by(u, 0, 0.10, 0.20, 0.32, 0.44, 0.50, 0.56, 0.68, 0.80, 0.90, 1)
    turn = k(0, 4, 22, 92, 160, 180, 200, 268, 338, 356, 360)
    x = k(0.77, 0.77, 0.74, 0.60, 0.15, 0, -0.15, -0.60, -0.74, -0.77, -0.77)
    # up over the straight leg, round over one straight arm and then the other, and down onto the other leg
    y = by(u, 0, 0.10, 0.20, 0.32, 0.38, 0.44, 0.50, 0.56, 0.62, 0.68, 0.80, 0.90, 1)(0.80, 0.80, 0.785, 0.93, 1.065, 1.13, 1.115, 1.13, 1.065, 0.93, 0.785, 0.80, 0.80)
    T = q_axis([0, 0, 1], turn * DEG)
    hips = np.array([x, y, 0.0])
    legs, arms = {}, {}
    stood = {"R": (0.35, CART_FEET[1], 0.90, -CART_FEET[0]), "L": (0.24, CART_FEET[0], 0.70, -CART_FEET[1])}
    for S, m in (("L", 1.0), ("R", -1.0)):
        off, first, on, last = stood[S]
        planted = 1 - smooth(min(max((u - off + 0.05) / 0.08, 0), 1)) if u < 0.5 else smooth(min(max((u - on + 0.05) / 0.08, 0), 1))
        place = np.array([first if u < 0.5 else last, 0.068, -0.03])
        wide = k(20, 22, 38, 56, 58, 58, 58, 56, 38, 22, 20) * DEG
        hip = hips + q_rot(T, (rig["hip.l"] - rig["hip.r"]) / 2 * m)
        flown = hip + q_rot(T, np.array([m * math.sin(wide), -math.cos(wide), 0.0])) * (L_THIGH + L_SHIN) * 0.992
        ankle = flown + (place - flown) * planted
        legs[S] = dict(ankle=tuple(ankle), knee=tuple(q_rot(T, np.array([m * 0.5, 0, 1.0]))), planted=planted)
        shin = ankle - hip
        way = rz_to(shin)
        legs[S]["turn"] = q_slerp(qmul(way, rx(POINT * DEG)), q_axis([0, 1, 0], m * 24 * DEG), smooth(planted))
        shoulder = hips + q_rot(T, np.array([m * 0.173, L_TRUNK, 0.0]))
        up = q_rot(T, np.array([m * 0.10, 1.0, 0.03]))
        spot = np.array([(CART_HANDS if S == "R" else -CART_HANDS), 0.018, -0.12])  # the wrists under the shoulders
        hold = {"R": (0.36, 0.56), "L": (0.42, 0.62)}[S]
        press = smooth(min(max((u - hold[0] + 0.13) / 0.13, 0), 1)) * (1 - smooth(min(max((u - hold[1]) / 0.13, 0), 1)))
        free = shoulder + up * 0.61
        fwd = np.array([0, 0, 1.0])
        reach_ = free + (spot - free) * press - shoulder  # round to the floor on a straight arm, not through the bend of the elbow
        reach_ *= (0.61 + (np.linalg.norm(spot - shoulder) - 0.61) * press) / np.linalg.norm(reach_)
        arms[S] = dict(on=tuple(shoulder + reach_), at=PALM, press=tuple(fwd * (1 - press) + np.array([0, -1.0, 0]) * press), into=tuple(up * (1 - press) + np.array([0, 0, -1.0]) * press),
                       elbow=tuple(q_rot(T, np.array([m * 0.8, 0.0, -0.5]))))
    return gym(tuple(hips), T, legs, arms, pelvis=T, neck=T, head=qmul(T, rx(-14 * math.sin(min(u, 1) * math.pi) ** 2 * DEG)))


def rz_to(v):
    """The turn that takes straight down to the way v goes, tipped sideways then ahead."""
    v = v / np.linalg.norm(v)
    return q_axis([0, 0, 1], math.atan2(v[0], -v[1])) if abs(v[2]) < 1e-6 else qmul(q_axis([0, 0, 1], math.atan2(v[0], -v[1])), rx(-math.asin(max(-1, min(1, v[2])))))


ROLL_ON = 1.5  # how far a forward roll takes it
ROLL_GONE = [(0, 0), (0.16, 0.05), (0.30, 0.42), (0.44, 0.86), (0.58, 1.22), (0.72, 1.40), (0.86, 1.49), (1, ROLL_ON)]


ROLL_LOWER = [(0, 0), (0.36, 0), (0.38, 0.0), (0.4, 0.019), (0.42, 0.025), (0.44, 0.001), (0.46, 0.0), (0.48, 0.038), (0.5, 0.093), (0.52, 0.077), (0.54, 0.069), (0.56, 0.066), (0.6, 0.045), (0.65, 0), (1, 0)]  # what the back was off the floor by, measured on the figure's skin (floor_clip.py)
ROLL_OUT = np.array([-0.30, 0.09, 0.0])  # how far round the hands and the elbows go
ON_FLOOR = np.array([-0.4, 0.2, -1.0])  # the way the elbows are with the hands on the floor
ROLL_LETS_GO = (0.285, 0.43)  # the shoulders on the floor, the hands come off it


ROLL_ELBOW_OUT = np.array([-0.4, 0.6, 0.0])


def forearm_turned(shoulder, wrist, way, turned):
    """The right forearm turned this far from full supination (held_arm), as the turn of a hand in line with it."""
    elbow = two_link_3d(shoulder, wrist, L_UPPER, L_FORE, np.asarray(way, float))
    f = (wrist - elbow) / np.linalg.norm(wrist - elbow)
    H = _qmat(aim(f, np.array([0.3, 0.5, 0.8])))
    return qmul(q_axis(-f, (turned - held_arm(shoulder, wrist, H, way)[1]) * DEG), q_from_matrix(H))


def turned_and_bent(shoulder, wrist, H, way):
    """How far a hand turned H has its forearm turned, and how the wrist is bent."""
    turned = held_arm(shoulder, wrist, H, way)[1]
    q = forearm_turned(shoulder, wrist, way, turned)
    return turned, qmul([-q[0], -q[1], -q[2], q[3]], q_from_matrix(H))


def forward_roll_sample(t):
    """A forward roll, kept in view as the floor goes by: down to a crouch, the hands on the floor, the head tucked in and the
    back rolled along from the shoulders to the hips, up over the feet to a crouch, and standing."""
    k = by(t, 0, 0.14, 0.24, 0.32, 0.40, 0.48, 0.57, 0.68, 0.80, 1)
    turn = k(0, 50, 104, 160, 212, 262, 312, 402, 398, 360)
    y = k(0.846, 0.42, 0.64, 0.67, 0.54, 0.21, 0.145, 0.33, 0.52, 0.846) - splined(ROLL_LOWER, t)
    z = k(-0.01, -0.12, 0.04, 0.30, 0.64, 0.93, 1.09, 1.30, 1.37, ROLL_ON - 0.01)
    legs = {}
    hip = np.array([0.0, y, z])
    stand = lambda at, pitch: two_link(hip, np.array([0.0, *(np.array(toe_foot(0.0, 0.0, at + GYM_FEET[2] + TOE_JOINTS[2], pitch)["ankle"])[1:])]), L_THIGH, L_SHIN, bend_forward=True)[:2]
    flex, knee = k(0, 110, 60, 62, 96, 118, 124, 118, 80, 0), k(0, 120, 26, 40, 104, 124, 116, 124, 90, 0)
    thigh, shin = (turn - flex) * DEG, (turn - flex + knee) * DEG
    pitch = k(0, 26, 58, 70, 60, 50, 20, 14, 0, 0)
    foot = shin + (0.35 + 0.65 * k(0, 0, 0, 1, 1, 1, 0, 0, 0, 0)) * 50 * DEG
    first, last = 1 - smooth(min(max((t - 0.20) / 0.08, 0), 1)), smooth(min(max((t - 0.50) / 0.09, 0), 1))
    if first > 0:
        a, b = stand(0.0, pitch)
        thigh, shin, foot = thigh + (a - thigh) * first, shin + (b - shin) * first, foot + (pitch * DEG - foot) * first
    if last > 0:
        a, b = stand(ROLL_ON, pitch)
        a, b = a + 2 * math.pi, b + 2 * math.pi
        thigh, shin, foot = thigh + (a - thigh) * last, shin + (b - shin) * last, foot + (pitch * DEG + 2 * math.pi - foot) * last
    T = rx(turn * DEG)
    shoulder = hip + q_rot(T, np.array([-0.173, L_TRUNK, 0.0]))
    ahead, up = q_rot(T, np.array([0, 0, 1.0])), q_rot(T, np.array([0, 1.0, 0]))
    down = splined([(0, 0), (0.14, 0.9), (0.22, 1), (1, 1)], t)
    a = k(4, 60, 70, 70, 72, 74, 80, 78, 60, 4) * DEG  # the free arm, from hanging along the trunk to ahead of it
    way = ahead * math.sin(a) - up * math.cos(a)
    free = shoulder + 0.55 * way + np.array([0.02, 0, 0])
    spot = np.array([-0.21, 0.018, 0.55])
    legs_ = {"R": dict(angles=(thigh / DEG, shin / DEG, foot / DEG))}
    neck, head = turn + k(0, 14, 44, 58, 48, 24, 10, -20, -18, 0), turn + k(0, 10, 66, 88, 70, 44, 16, -34, -26, 0)
    low = k(0, 0, 0, 1, 1, 1, 1, 0.5, 0, 0)  # the elbows behind the arms standing, and under them while it rolls
    folds = np.array([-0.8, *(-ahead * 0.6 * (1 - low) + up * (-0.2 - 0.5 * low))[1:]])

    def posed(on):
        """The hands on the floor (1) or free (0)."""
        lift_ = math.atan2(-way[1], way[2]) * (1 - on)
        arm = dict(on=tuple(free + (spot - free) * on), at=PALM, press=(1.0 - on, -math.cos(lift_) * on, -math.sin(lift_) * on),
                   into=(0.0, -math.sin(lift_), math.cos(lift_)), elbow=tuple(folds + (ON_FLOOR - folds) * on))
        return gym((0.0, y, z), turn, legs_, {"R": arm}, neck=neck, head=head)

    if ROLL_LETS_GO[0] <= t < ROLL_LETS_GO[1]:
        # off the floor and round the outside of the shoulder to ahead of it, the forearm turning evenly from one end to the other
        x = smooth((t - ROLL_LETS_GO[0]) / (ROLL_LETS_GO[1] - ROLL_LETS_GO[0]))
        mix = lambda a, b: np.array(a, float) * (1 - x) + np.array(b, float) * x
        ends = []
        for on, way_ in ((1.0, ON_FLOOR), (0.0, folds / np.linalg.norm(folds))):
            H = _qmat(posed(on)["q"]["hand.R"])
            wrist = (spot if on else free) - H @ np.array(PALM)
            ends.append((wrist, way_, *turned_and_bent(shoulder, wrist, H, way_)))
        (w0, e0, t0, b0), (w1, e1, t1, b1) = ends
        wrist, elbow = mix(w0, w1) + math.sin(math.pi * x) * ROLL_OUT, mix(e0, e1) + math.sin(math.pi * x) * ROLL_ELBOW_OUT
        hand = _qmat(qmul(forearm_turned(shoulder, wrist, elbow, t0 + (t1 - t0) * x), q_slerp(b0, b1, smooth(min(1.0, 2 * x)))))
        f = gym((0.0, y, z), turn, legs_, {"R": dict(on=tuple(wrist + hand @ np.array(PALM)), at=PALM, press=tuple(hand[:, 2]), into=tuple(-hand[:, 1]), elbow=tuple(elbow))}, neck=neck, head=head)
    else:
        f = posed(down if t < ROLL_LETS_GO[0] else 0.0)
    f["root"][2] = round(f["root"][2] - splined(ROLL_GONE, t), 4)
    return f


def middle_of_weight(s):
    """Where the body's weight is, height and z, of a pose the same on both sides."""
    q, at = s["q"], rig["pelvis"] + np.array(s["root"], float)
    link = lambda a, b, x: a + q_rot(q[x], rig[b[1]] - rig[b[0]])
    sh, hip = shoulder_from(at, q["spine"], "l"), at + q_rot(q["pelvis"], rig["hip.l"] - rig["pelvis"])
    elbow = link(sh, ("shoulder.l", "elbow.l"), "upper_arm.L")
    wrist = link(elbow, ("elbow.l", "wrist.l"), "forearm.L")
    knee = link(hip, ("hip.l", "knee.l"), "thigh.L")
    ankle = link(knee, ("knee.l", "ankle.l"), "shin.L")
    parts = {"head": sh + q_rot(q["neck"], np.array([0.0, 0.2, 0.0])), "trunk": 0.56 * sh + 0.44 * hip, "upper": (sh + elbow) / 2, "fore": (elbow + wrist) / 2,
             "thigh": 0.567 * hip + 0.433 * knee, "shin": 0.567 * knee + 0.433 * ankle, "foot": ankle}
    return sum(WEIGHTS[n] * v[1:] for n, v in parts.items())


TUCK_OFF, TUCK_DOWN, TUCK_RISE = 0.30, 0.66, 0.50  # when a back tuck leaves the floor and lands, and how high it is thrown


def back_tuck_pose(t):
    """Its shape alone, the hips at a fixed place."""
    k = by(t, 0, 0.08, 0.20, TUCK_OFF, 0.38, 0.46, 0.55, 0.61, TUCK_DOWN, 0.75, 0.88, 1)
    turn = k(0, 4, 36, -14, -78, -178, -292, -338, -346, -328, -350, -360)
    flex = k(0, 2, 84, -14, 84, 116, 112, 56, 26, 76, 34, 0)
    knee = k(0, 4, 84, 2, 78, 118, 112, 50, 26, 84, 36, 0)
    lift_ = k(0, 0, 0, 52, 50, 40, 40, 36, 30, 0, 0, 0)
    ground = k(1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1)
    thigh = turn - flex
    shin = thigh + knee
    whole = 0 if t < 0.5 else -360
    foot = (shin + lift_) * (1 - ground) + (whole + lift_) * ground
    a = k(4, 60, -50, 172, 150, 62, 60, 80, 84, 70, 30, 4)  # the arms, from hanging along the trunk to ahead and overhead
    b = a + k(8, 20, 6, 4, 10, 46, 46, 30, 20, 20, 14, 8)
    way = lambda x, o: tuple(q_rot(rx(turn * DEG), np.array([o, -math.cos(x * DEG), math.sin(x * DEG)])))
    arm = dict(up=way(a, -0.16), fo=way(b, -0.06), thumb=way(b + 90, 0.0))
    return gym((0, 1, 0), turn, {"R": dict(angles=(thigh, shin, foot))}, {"R": arm}, neck=turn + k(0, -6, -22, -10, 0, 14, 0, -4, 0, -10, -4, 0) , head=turn + k(0, -8, -34, -20, -6, 18, -10, -14, -4, -20, -8, 0)), foot


def thrown(pose, t, off, down, rise):
    """A jump: `pose` stands on the balls of its feet but between `off` and `down`, when its weight flies as anything thrown does, `rise` high."""
    def stood(t):
        f = pose(t)
        q = f["q"]
        at = rig["pelvis"] + np.array(f["root"], float)
        hip = at + q_rot(q["pelvis"], rig["hip.l"] - rig["pelvis"])
        ball = hip + q_rot(q["thigh.L"], rig["knee.l"] - rig["hip.l"]) + q_rot(q["shin.L"], rig["ankle.l"] - rig["knee.l"]) + q_rot(q["foot.L"], TOE_JOINTS)
        f["root"] = np.array(f["root"]) + np.array([0.0, GYM_FEET[1] + TOE_JOINTS[1] - ball[1], GYM_FEET[2] + TOE_JOINTS[2] - ball[2]])
        return f
    if t <= off or t >= down:
        f = stood(t)
    else:
        f = pose(t)
        v = (t - off) / (down - off)
        a, b = middle_of_weight(stood(off)), middle_of_weight(stood(down))
        goal = a + (b - a) * v + np.array([4 * rise * v * (1 - v), 0.0])
        f["root"] = np.array(f["root"]) + np.array([0.0, *(goal - middle_of_weight(f))])
    f["root"] = [round(float(v), 4) for v in f["root"]]
    return f


def back_tuck_sample(t):
    """A back tuck: a dip with the arms swung back, a jump straight up with the arms thrown overhead, the knees pulled in and the body turned once over backwards, opened, and landed on bent knees."""
    return thrown(lambda t: back_tuck_pose(t)[0], t, TUCK_OFF, TUCK_DOWN, TUCK_RISE)


GIANT_BAR = 2.75


def giant_turns(n=720, slow=1.22):
    """How far round a giant swing is at each moment, degrees: slow over the top, fast at the bottom, as falling makes it."""
    a = np.linspace(0, 360, n + 1)
    took = 1 / np.sqrt(slow - np.cos(np.radians(a)))  # from the handstand
    at = np.concatenate([[0], np.cumsum((took[1:] + took[:-1]) / 2)])
    return at / at[-1], a


GIANT = giant_turns()


def giant_swing_sample(t):
    """A giant swing, backward: from a handstand on the bar the whole body falls and swings right round it on straight arms, slow over the top and fast underneath."""
    round_ = float(np.interp(t, *GIANT))  # 0 the handstand, 180 hanging
    a = (round_ - 180) * DEG  # from hanging under the bar toward the front: it falls behind it, the front leading up
    k = lambda *v: splined(list(zip((0, 90, 150, 180, 225, 290, 360), v + (v[0],))), round_)
    bend = k(0, 6, 14, 8, -26, -12)  # the hips: arched into the bottom, then kicked through it
    shrug = k(0, -4, -8, -2, 14, 8)
    line = -(round_ - 180)
    trunk = line - shrug
    leg = trunk + bend
    sh = np.array([0.0, GIANT_BAR - HANG_ARM * math.cos(a), HANG_ARM * math.sin(a)])
    middle = (rig["shoulder.l"] + rig["shoulder.r"]) / 2 - (rig["hip.l"] + rig["hip.r"]) / 2
    hips = sh - q_rot(rx(trunk * DEG), middle)
    arm = dict(point=(-0.235, GIANT_BAR, 0.0), axis=(1, 0, 0), elbow=(-0.8, 0.6 * math.sin(a), 0.6 * math.cos(a)), grip="bar")
    return gym(tuple(hips), trunk, {"R": dict(angles=(leg, leg, leg + POINT))}, {"R": arm}, neck=trunk, head=trunk + k(-24, -10, 0, 4, 10, -8))


def front_split():
    """A front split: from a low kneeling lunge with the hands on the floor the front heel slid ahead and the back knee behind until both legs are down, the chest lifted, and out again."""
    lunge = dict(UPRIGHT, hips=(0, 0.40, -0.02), pelvis=(34, 0, 0), trunk=(44, 0, 0), neck=(30, 0, 0), head=(16, 0, 0),
                 ankleL=(0.09, 0.068, 0.34), kneeL=(0.1, 0.4, 1), toeL=(0, 0, 1), ankleR=(-0.09, 0.075, -0.50), kneeR=(-0.05, -1, 0.5), toeR=(0, -0.35, -1), soleR=(0, 1, -0.35),
                 onR=(-0.25, 0.02, 0.33), pressR=(0, -1, 0), intoR=(-0.2, 0, 1), elbowR=(-0.6, 0, -1), onL=(0.29, 0.02, 0.33), pressL=(0, -1, 0), intoL=(0.2, 0, 1), elbowL=(0.6, 0, -1))
    slid = dict(lunge, hips=(0, 0.26, -0.02), pelvis=(34, 0, 0), trunk=(36, 0, 0), ankleL=(0.09, 0.075, 0.66), toeL=(0, 0.75, 0.6), soleL=(0, -0.6, 0.75), ankleR=(-0.09, 0.062, -0.70), toeR=(0, -0.1, -1), soleR=(0, 1, -0.1))
    down = dict(slid, hips=(0, 0.115, 0.0), pelvis=(26, 0, 0), trunk=(8, 0, 0), neck=(4, 0, 0), head=(-2, 0, 0), ankleL=(0.09, 0.066, 0.80), toeL=(0, 0.6, 0.8), soleL=(0, -0.8, 0.6), ankleR=(-0.09, 0.060, -0.80),
                onR=(-0.27, 0.02, 0.10), onL=(0.27, 0.02, 0.10))
    return stretch((0, lunge), (0.05, lunge), (0.22, slid), (0.4, down), resting=True)


SKILLS = {"back-lever": back_lever_sample, "skin-the-cat": skin_the_cat_sample, "toes-to-bar": toes_to_bar_sample, "archer-pull-up": both_ways(archer_pull_up_side),
          "handstand-push-up": handstand_push_up_sample, "archer-push-up": both_ways(archer_push_up_side), "pseudo-planche-push-up": push_up(0.25, 0.20, (0.42, 0.1, -1.0), yaw=-176, ahead=-0.25),
          "hindu-push-up": hindu_push_up_sample, "nordic-curl": nordic_curl_sample, "shrimp-squat": shrimp_squat_sample, "elbow-lever": elbow_lever_sample, "human-flag": human_flag_sample,
          "ring-dip": ring_dip_sample, "iron-cross": iron_cross_sample, "press-to-handstand": press_to_handstand_sample, "cartwheel": both_ways(cartwheel_side), "forward-roll": forward_roll_sample,
          "back-tuck": back_tuck_sample, "giant-swing": giant_swing_sample, "front-split": front_split()}


# More from the rings and the bar (owner, 2026-12-28: "let's add more rings and bar exercises").
def bar_pull(shoulders, trunk, legs, arm, neck=None, head=None):
    """Hanging from a bar or rings on bent arms: the shoulders here, everything else from them. `arm`: the right one, or both."""
    T = as_turn(trunk)
    hips = np.array(shoulders, float) - q_rot(T, (rig["shoulder.l"] + rig["shoulder.r"]) / 2 - (rig["hip.l"] + rig["hip.r"]) / 2)
    return gym(tuple(hips), T, {"R": legs}, arm if "R" in arm else {"R": arm}, pelvis=T, neck=T if neck is None else as_turn(neck), head=T if head is None else as_turn(head))


def as_turn(v):
    return rx(v * DEG) if np.isscalar(v) else v


def hung_height(wide):
    """How far under the bar straight arms hold the shoulders, the hands this far from the middle."""
    return math.sqrt(0.606 ** 2 - (wide - 0.173) ** 2)


def wide_pull_up_sample(t):
    """A wide-grip pull-up: the hands well outside the shoulders, the elbows drawn down to the sides until the chin is over the bar, and lowered."""
    f, wide = rep(t, 0.44, 0.52), 0.325
    low = hung_height(wide)
    y = HANG_BAR - low + (low - 0.175) * f
    trunk = 2 - 14 * f
    leg = -4 - 4 * f
    arm = dict(point=(-wide, HANG_BAR, 0.0), axis=(1, 0, 0), elbow=(-0.9, -0.8, -0.3), grip="bar", slant=14 * (1 - f))  # hanging, the hands turn a little with the arms' slope
    return bar_pull((0, y, -0.02 - 0.12 * f - 0.05 * math.sin(math.pi * f)), trunk, dict(angles=(leg, leg + 16 + 14 * f, 56)), arm, neck=-4 * f, head=-12 * f)


def l_sit_pull_up_sample(t):
    """An L-sit pull-up: a pull-up with the straight legs held level in front all the way up and down."""
    f, wide = rep(t, 0.44, 0.52), 0.25
    low = hung_height(wide)
    y = HANG_BAR - low + (low - 0.185) * f
    trunk = -14 - 8 * f
    arm = dict(point=(-wide, HANG_BAR, 0.0), axis=(1, 0, 0), elbow=(-0.8, -0.9, 0.5 - 0.2 * f), grip="bar")
    return bar_pull((0, y, -0.12 - 0.06 * f - 0.04 * math.sin(math.pi * f)), trunk, dict(angles=(-89, -89, -89 + POINT)), arm, neck=-6 - 6 * f, head=-4 - 12 * f)


def commando_pull_up_sample(t):
    """A commando pull-up: hanging side-on under the bar, one hand in front of the other, pulled up until the head passes the bar on one side, lowered, and up again on the other. The hands stay where they are."""
    side = 1 if t < 0.5 else -1  # to the figure's left first
    f = rep(2 * t % 1, 0.44, 0.52)
    T = leaning(-4 * f * side, 0)
    legs = dict(angles=(-6 - 8 * f, 30 + 30 * f, 30 + 30 * f + POINT))
    def arm(m, z):
        far = f if m == side else 0.0  # the arm the body has gone past the bar on: its elbow points down and ahead, not out
        return dict(point=(0.0, HANG_BAR, z), axis=(0, 0, -1), elbow=(m * (0.9 - 0.8 * far), -0.9, 0.4 + 0.5 * far), grip="bar")
    return bar_pull((0.115 * f * side, HANG_BAR - 0.575 + 0.42 * f, -0.02 - 0.05 * f), T, legs, {"R": arm(-1, 0.075), "L": arm(1, -0.055)}, neck=leaning(-3 * f * side, 6 * f), head=leaning(-6 * f * side, 8 * f))


def kipping_pull_up_sample(t):
    """A kipping pull-up: swung from an arch into a hollow, and the kick of the hips carries the body up to the bar; pushed away from it into the next swing."""
    k = by(t, 0, 0.14, 0.30, 0.38, 0.52, 0.60, 0.72, 0.86, 1)
    wide = 0.26
    low = hung_height(wide)
    y = HANG_BAR - k(low, low - 0.015, low - 0.03, 0.44, 0.17, 0.19, 0.42, low - 0.01, low)
    z = k(0.0, 0.13, -0.17, -0.23, -0.10, -0.12, -0.22, -0.13, 0.0)
    trunk = k(4, 20, -20, -26, -14, -12, -16, -6, 4)
    thigh = k(4, 34, -44, -52, -14, -10, -22, -16, 4)
    knee = k(6, 16, 6, 24, 18, 16, 12, 6, 6)
    way = (k(-0.6, -0.6, -0.7, -0.8, -0.8, -0.8, -0.8, -0.7, -0.6), k(0, 0, -0.6, -0.8, -0.8, -0.8, -0.8, -0.4, 0), k(1, 1, 0.7, 0.5, 0.5, 0.5, 0.5, 0.8, 1))  # the elbows ahead in the arch
    arm = dict(point=(-wide, HANG_BAR, 0.0), axis=(1, 0, 0), elbow=way, grip="bar")
    return bar_pull((0, y, z), trunk, dict(angles=(thigh, thigh + knee, thigh + knee + POINT)), arm, neck=trunk * 0.5, head=k(0, 0, -6, -12, -12, -10, -8, -2, 0))


def hanging_knee_raise_sample(t):
    """A hanging knee raise: from a dead hang the bent knees lifted to the chest, the pelvis curling up under them, and lowered."""
    k = by(t, 0, 0.42, 0.52, 1)
    trunk, thigh, knee = k(2, -20, -20, 2), k(-2, -122, -122, -2), k(4, 98, 98, 4)
    return hung(trunk, thigh, thigh + knee, thigh + knee + POINT, k(0, -6, -6, 0), k(0, 2, 2, 0))


def front_lever_row_sample(t):
    """A tuck front lever row: face up under the bar, level, the knees tucked, the body pulled up until the bar meets the ribs and lowered to straight arms, level all through."""
    f = rep(t, 0.42, 0.50)
    y = HANG_BAR - 0.52 + 0.30 * f
    trunk = -88
    legs = dict(angles=(-198, -96, -96 + POINT))
    arm = dict(point=(-0.25, HANG_BAR, 0.0), axis=(1, 0, 0), elbow=(-0.7, -1.0, 0.2 - 0.5 * f), grip="bar")
    at = lambda z: bar_pull((0, y, z), trunk, legs, arm, neck=-74, head=-62)
    return at(level(lambda z: weight_at(at(z)), -0.6, 0.2))


def bar_wipers_sample(t):
    """Hanging windshield wipers: the body held level under the bar with the straight legs up, and the legs swung down to one side and across to the other."""
    s = math.sin(2 * math.pi * t)  # to the right first
    s = s * (1.25 - 0.25 * s * s)
    roll = 62 * s
    lean = -72
    T = qmul(q_axis([0, 0, 1], roll * 0.30 * DEG), rx(lean * DEG))
    P = qmul(q_axis([0, 0, 1], roll * 0.62 * DEG), rx((lean - 14) * DEG))
    up = lambda a: qmul(q_axis([0, 0, 1], roll * DEG), rx(a * DEG))
    middle = (rig["shoulder.l"] + rig["shoulder.r"]) / 2 - (rig["hip.l"] + rig["hip.r"]) / 2
    shoulders = np.array([0.015 * s, HANG_BAR - 0.555 + 0.02 * s * s, -0.22])
    hips = shoulders - q_rot(T, middle)
    arm = lambda m: dict(point=(m * 0.30, HANG_BAR, 0.0), axis=(-m, 0, 0), elbow=(m * 0.8, -0.35, 0.35), grip="bar")
    f = gym(tuple(hips), T, {"R": dict(angles=(180, 180, 180 + POINT))}, {"R": arm(-1), "L": arm(1)}, pelvis=P, neck=qmul(q_axis([0, 0, 1], roll * 0.1 * DEG), rx(-52 * DEG)), head=rx(-40 * DEG))
    for S in "LR":
        f["q"]["thigh." + S] = f["q"]["shin." + S] = up(178)
        f["q"]["foot." + S] = up(178 + POINT)
    return f


def straight_bar_dip_sample(t):
    """A straight-bar dip: from a support over one bar lowered until it touches the chest, the elbows bending behind, and pressed up: the top half of a muscle-up."""
    f = splined(DIP_DOWN, t)
    return muscle_up_sample(0.60 + 0.10 * f)


CIRCLE_HIPS = (0.110, -0.128)  # the hip joints from the bar in a support on it, along the trunk and behind it


def back_hip_circle_sample(t):
    """A back hip circle: from a support on the bar the legs swung up behind and back in, and the body turned once round the bar backwards, the hips against it all the way."""
    k = by(t, 0, 0.08, 0.22, 0.36, 0.44, 0.56, 0.72, 0.84, 1)
    turn = k(4, 6, 38, 4, -30, -140, -290, -346, -356)
    off = k(0, 0, 0.16, 0.01, 0, 0, 0, 0, 0)
    bend = k(0, -8, 14, -8, -26, -30, -24, -8, 0)  # the legs behind the trunk's line, and ahead of it round the bar
    T = rx(turn * DEG)
    wrapped = k(0, 0, 0, 0.1, 1, 1, 1, 0.4, 0)
    back = (CIRCLE_HIPS[0] - 0.045 * wrapped, CIRCLE_HIPS[1] - 0.012 * wrapped - off)  # folded at the hips, the bar lies in the fold
    hips = np.array([0.0, HANG_BAR, 0.0]) + q_rot(T, np.array([0.0, *back]))
    leg = turn + bend
    way = q_rot(T, np.array([0.0, 0.15, -1.0]))
    arm = dict(point=(-0.27, HANG_BAR, 0.0), axis=(1, 0, 0), elbow=(-0.75, *way[1:]), grip="bar")
    return gym(tuple(hips), turn, {"R": dict(angles=(leg, leg + 2, leg + 2 + POINT))}, {"R": arm}, neck=turn + k(0, 0, -14, 0, 8, 6, 0, -4, 0), head=turn + k(-4, -4, -26, -4, 10, 8, 0, -8, -4))


def neutral(m, pron):
    """The way a ring's grip lies over the head: 0 along the bar's, 90 with the palms facing in."""
    return (-m * math.cos(pron * DEG), 0, -math.sin(pron * DEG))


def ring_pull_up_sample(t):
    """A ring pull-up: from a hang with the palms turned ahead, pulled up until the hands are by the shoulders, the rings turning in as they rise."""
    f = rep(t, 0.44, 0.52)
    y = HANG_BAR - 0.60 + 0.455 * f
    trunk = 2 - 10 * f
    out = RING_OUT - 0.02 * f
    arm = dict(point=(-out, ring_at(out, "hang"), 0.0), axis=neutral(-1, 25 + 60 * f), elbow=(-0.5, -0.9, 0.5), grip="bar")
    return bar_pull((0, y, -0.02 - 0.07 * f - 0.05 * math.sin(math.pi * f)), trunk, dict(angles=(-4 - 6 * f, 10 + 16 * f, 10 + 16 * f + POINT)), arm, neck=-4 * f, head=-12 * f)


RING_UP = {  # as MUSCLE_UP, between two rings: the body comes up between the hands instead of round a bar
    "trunk": [2, -8, -18, 30, 48, 5, 5, 48, 30, -18, -8, 2],
    "down": [-0.6, -0.36, -0.1, 0.08, 0.3, 0.595, 0.595, 0.3, 0.08, -0.1, -0.36, -0.6],
    "ahead": [0.0, -0.08, -0.16, -0.14, 0.12, 0.03, 0.03, 0.12, -0.14, -0.16, -0.08, 0.0],  # the shoulders ahead of the rings
    "thigh": [-2, -12, -34, -34, -18, 0, 0, -16, -34, -32, -10, -2],
    "hand": [0, 4, 24, 104, 158, 180, 180, 158, 104, 24, 4, 0],
    "out": [0.25, 0.24, 0.22, 0.23, 0.26, 0.27, 0.27, 0.26, 0.23, 0.22, 0.24, 0.25],
    "ex": [-0.6, -0.6, -0.7, -0.7, -0.6, -0.6, -0.6, -0.6, -0.7, -0.7, -0.6, -0.6],
    "ey": [-0.4, -0.9, -1, -0.8, 0.2, 0.1, 0.1, 0.2, -0.8, -1, -0.9, -0.4],
    "ez": [0.6, 0.4, -0.1, -0.6, -1, -1, -1, -1, -0.6, -0.1, 0.4, 0.6],
}


def ring_muscle_up_sample(t):
    """A ring muscle-up: pulled high from a hang, the chest leant through between the rings as the elbows go from under them to behind, and pressed to a support; and back the same way."""
    k = lambda name: splined(list(zip(MU_T, RING_UP[name])), t)
    trunk, out = k("trunk"), k("out")
    ring = ring_at(out, "hang")
    pron = splined(list(zip(MU_T, [35, 60, 80, 85, 85, 66, 66, 85, 85, 80, 60, 35])), t) * DEG
    thigh = k("thigh")
    knee = -0.4 * thigh
    def held(along):
        arm = dict(point=(-out, ring, 0.0), axis=tuple(along), elbow=(k("ex"), k("ey"), k("ez")), grip="bar")
        return bar_pull((0, ring + k("down"), k("ahead")), trunk, dict(angles=(thigh, thigh + knee + 4, thigh + knee + 4 + POINT)), arm, neck=trunk * 0.55, head=trunk * 0.25)
    h = k("hand") * DEG
    along = np.array([math.cos(pron), math.sin(pron) * math.sin(h), -math.sin(pron) * math.cos(h)])
    for _ in range(6):  # a ring turns freely, so it lies square across the forearm wherever that points
        d = q_rot(held(along)["q"]["forearm.R"], np.array([0.0, -1.0, 0.0]))
        along = along + np.array([math.cos(pron), math.sin(pron) * d[2], -math.sin(pron) * d[1]])
        along -= d * (along @ d)
        along /= np.linalg.norm(along)
    return held(along)


def ring_l_sit_sample(t):
    """A ring L-sit: from a straight-arm support on the rings the straight legs lifted level in front, held and lowered."""
    f = splined([(0, 0), (0.06, 0), (0.40, 1), (0.66, 1), (0.94, 0), (1, 0)], t)
    lean, thigh = 2 + 8 * f, -2 - 90 * f
    ahead = 0.024 - 0.095 * f
    out = RING_OUT + 0.02
    ring = ring_at(out)
    shoulders = np.array([0.0, ring + math.sqrt(0.600 ** 2 - ahead ** 2), ahead])
    hips = shoulders - q_rot(rx(lean * DEG), np.array([0.0, L_TRUNK, 0.0]))
    arm = dict(point=(-out, ring, 0.0), axis=(-0.35, 0, 1), elbow=(-0.6, 0.1, -0.9), grip="bar")
    return gym(tuple(hips), lean, {"R": dict(angles=(thigh, thigh, thigh + POINT))}, {"R": arm}, neck=lean * 0.4, head=0)


def on_low_rings(shoulder_y, out, across, elbow, ahead=0.0, use="low"):
    """A plank from the balls of the feet to hands on rings: the shoulders this high, the rings `out` from the middle."""
    toes = toe_foot(-0.09, 0.032, -0.68, 80, knee=(0, -1, 0.3))
    ankle = np.array(toes["ankle"])[1:]
    body = L_TRUNK + L_THIGH + L_SHIN - 0.004
    place = lambda y: ankle[1] + math.sqrt(body ** 2 - (y - ankle[0]) ** 2)
    ring = ring_at(out, use)
    y, z = shoulder_y, place(shoulder_y)
    a = math.degrees(math.atan2(z - ankle[1], y - ankle[0]))
    back = np.array([0.0, ankle[0] - y, ankle[1] - z]) / body
    hips = np.array([0.0, y, z]) + back * L_TRUNK
    arm = dict(point=(-out, ring, RINGS_LOW_Z + ahead), axis=across, elbow=elbow, grip="bar")
    f = gym(tuple(hips), a, {"R": toes}, {"R": arm}, neck=a - 8, head=a - 18)
    f["root"][2] = round(f["root"][2] - RINGS_LOW_Z, 4)  # under what they hang from
    return f


RINGS["low"], RINGS["row"] = (0.22, 2.60), (0.90, 2.60)
RINGS_LOW_Z = 0.565  # the rings from the feet's place, in a plank


def ring_push_up_sample(t):
    """A ring push-up: a push-up with the hands on low rings, which are kept from drifting apart, and turned out at the top."""
    f = rep(t, 0.46, 0.50)
    out = 0.225 + 0.045 * f
    ring = ring_at(out, "low")
    top = ring + 0.592
    turn = (28 + 42 * f) * DEG
    return on_low_rings(top - 0.325 * f, out, (0.0 + math.cos(turn) * f + 0.25 * (1 - f), 0, 1.0 - 0.35 * f), (-0.75, 0.15, -1.0))


def ring_fly_sample(t):
    """A ring fly: from a plank on low rings the nearly straight arms opened out to the sides as the chest goes down between them, and drawn together again."""
    f = rep(t, 0.46, 0.50)
    out = 0.205 + 0.315 * f
    ring = ring_at(out, "low")
    return on_low_rings(ring + math.sqrt((0.598 - 0.035 * f) ** 2 - (out - 0.173) ** 2 - 0.0004), out, (0, 0, 1), (-0.45, 0.35 * f, -1.0))


def ring_row_sample(t):
    """A ring row: leaning back from rings at waist height with the heels on the floor and the body in one line, pulled up until the hands are at the ribs, and lowered."""
    f = rep(t)
    height, far = RINGS["row"][0] - 0.072, 1.18
    lift_ = (math.degrees(math.asin(height / far)) - (27.0 - 19.5 * f)) * DEG
    head = np.array([0, math.sin(lift_), -math.cos(lift_)])
    ankle = np.array([0, 0.072, math.sqrt(far ** 2 - height ** 2)])
    hips = ankle + head * (L_THIGH + L_SHIN - 0.004)
    a = math.degrees(lift_) - 90
    out = 0.235
    arm = dict(point=(-out, ring_at(out, "row"), 0.0), axis=neutral(-1, 20 + 62 * f), elbow=(-0.45, -1.0, 0.25), grip="bar")
    return gym(tuple(hips), a, {"R": dict(ankle=(-0.10, *ankle[1:]), knee=(0, 1, 0.3), pitch=a + 14)}, {"R": arm}, neck=a + 4, head=a + 8)


SKILLS.update({"wide-grip-pull-up": wide_pull_up_sample, "l-sit-pull-up": l_sit_pull_up_sample, "commando-pull-up": commando_pull_up_sample, "kipping-pull-up": kipping_pull_up_sample,
               "hanging-knee-raise": hanging_knee_raise_sample, "front-lever-row": front_lever_row_sample, "hanging-windshield-wipers": bar_wipers_sample, "straight-bar-dip": straight_bar_dip_sample,
               "back-hip-circle": back_hip_circle_sample, "ring-pull-up": ring_pull_up_sample, "ring-muscle-up": ring_muscle_up_sample, "ring-l-sit": ring_l_sit_sample, "ring-push-up": ring_push_up_sample,
               "ring-fly": ring_fly_sample, "ring-row": ring_row_sample})


# The ones named and left out before (owner, 2026-12-28: "then the exercises you mention").
def sissy_squat_sample(t):
    """A sissy squat: up on the balls of the feet, the knees pushed ahead and the trunk and thighs leant back in one line, down until the knees are well bent, and back up."""
    f = rep(t, 0.46, 0.52)
    back, pitch = 1 + 43 * f, 1 + 55 * f
    toes = toe_foot(-0.099, 0.0, GYM_FEET[2] + TOE_JOINTS[2], pitch)
    ankle = np.array(toes["ankle"])
    reach_ = (4 + 82 * f) * DEG
    arm = dict(up=(-0.14, -math.cos(reach_), math.sin(reach_)), fo=(-0.02, -math.cos(reach_ + 0.12), math.sin(reach_ + 0.12)), thumb=(0.25 * f, math.sin(reach_ + 0.12), math.cos(reach_ + 0.12)))

    def at(shin):
        knee = ankle[1:] + L_SHIN * np.array([math.cos(shin * DEG), math.sin(shin * DEG)])
        hip = knee + L_THIGH * np.array([math.cos(back * DEG), -math.sin(back * DEG)])
        return gym((0.0, *hip), -back, {"R": dict(angles=(-back, shin, pitch))}, {"R": arm}, neck=-back * 0.7, head=-back * 0.45)
    over = GYM_FEET[2] + 0.045 + (TOE_JOINTS[2] - 0.045) * smooth(min(1.0, 2.2 * f))  # the weight, from the middle of the feet to the balls of them
    return at(level(lambda a: weight_at(at(a)), -5, 85, over))


JUMP_OFF, JUMP_DOWN, JUMP_RISE = 0.33, 0.66, 0.42  # as a back tuck's


def tuck_jump_pose(t):
    k = by(t, 0, 0.09, 0.21, JUMP_OFF, 0.41, 0.48, 0.54, 0.61, JUMP_DOWN, 0.77, 0.90, 1)
    turn = k(2, 12, 36, 2, 8, 14, 12, 6, 8, 34, 12, 2)
    flex = k(0, 26, 88, -2, 84, 132, 126, 58, 26, 84, 30, 0)
    knee = k(0, 28, 88, 2, 84, 122, 118, 56, 26, 86, 34, 0)
    lift_ = k(0, 0, 0, 50, 44, 34, 34, 36, 32, 0, 0, 0)
    ground = k(1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1)
    thigh = turn - flex
    shin = thigh + knee
    foot = (shin + lift_) * (1 - ground) + lift_ * ground
    a = k(4, -4, -46, 122, 104, 66, 66, 84, 80, 52, 20, 4)
    b = a + k(8, 14, 10, 14, 30, 44, 44, 34, 30, 34, 22, 8)
    way = lambda x, o: tuple(q_rot(rx(turn * DEG), np.array([o, -math.cos(x * DEG), math.sin(x * DEG)])))
    arm = dict(up=way(a, -0.18), fo=way(b, -0.04), thumb=way(b + 90, 0.0))
    return gym((0, 1, 0), turn, {"R": dict(angles=(thigh, shin, foot))}, {"R": arm}, neck=turn * 0.6, head=turn * 0.3)


def tuck_jump_sample(t):
    """A tuck jump: a dip with the arms swung back, a jump straight up, the knees pulled to the chest at the top, opened, and landed softly on bent knees."""
    return thrown(tuck_jump_pose, t, JUMP_OFF, JUMP_DOWN, JUMP_RISE)


def v_sit_sample(t):
    """A V-sit on parallel bars: from a support the straight legs lifted level, and on up in front of the face as the trunk leans back and the hips come forward; held, and lowered the same way."""
    k = out_and_back(t, 0, 0.05, 0.24, 0.42, held=0.64)
    trunk, leg = k(2, 2, 4, -24), k(-1, -1, -90, -146)

    def at(ahead):
        shoulders = np.array([0.0, LSIT_BAR + math.sqrt(0.609 ** 2 - ahead ** 2), ahead])
        hips = shoulders - q_rot(rx(trunk * DEG), np.array([0.0, L_TRUNK, 0.0]))
        arm = dict(point=(-0.27, LSIT_BAR, 0.0), axis=(0, 0, 1), elbow=(-0.45, 0.1, -1.0), grip="bar")
        return gym(tuple(hips), trunk, {"R": dict(angles=(leg, leg, leg + POINT))}, {"R": arm}, neck=trunk * 0.3, head=k(0, 0, 4, 4))
    return at(level(lambda z: weight_at(at(z)), -0.45, 0.25))


TYPE_WIDE, TYPE_SIDE = 0.41, 0.235  # the hands from the middle, and how far the shoulders go to each side


def typewriter_pull_up_sample(t):
    """A typewriter pull-up: pulled up on a wide grip and kept up while the body goes along under the bar to one hand and across to the other, the arm it leaves going out nearly straight; back to the middle, and lowered."""
    f = by(t, 0, 0.17, 0.83, 1)(0, 1, 1, 0)
    x = -TYPE_SIDE * by(t, 0, 0.20, 0.35, 0.41, 0.59, 0.65, 0.80, 1)(0, 0, 1, 1, -1, -1, 0, 0)  # to the right first
    low = hung_height(TYPE_WIDE)
    y = HANG_BAR - low + (low - 0.215) * f - 0.095 * (x / TYPE_SIDE) ** 2  # lower at the ends, for the arm that goes out
    T = leaning(-10 * f, 10 * x / TYPE_SIDE)
    legs = dict(angles=(-6 - 6 * f, 12 + 18 * f, 12 + 18 * f + POINT))

    def arm(m):
        far, near = max(0.0, -m * x / TYPE_SIDE), max(0.0, m * x / TYPE_SIDE)  # 1 when the body has gone all the way to the other hand, or to this one
        return dict(point=(m * TYPE_WIDE, HANG_BAR, 0.0), axis=(-m, 0, 0), elbow=(m * (0.9 - 0.45 * near), -0.8 - 0.3 * far, -0.3 + 0.25 * near), grip="bar", slant=12 * (1 - f) + 30 * far)
    return bar_pull((x, y, -0.03 - 0.09 * f), T, legs, {"R": arm(-1), "L": arm(1)}, neck=leaning(-4 * f, 4 * x / TYPE_SIDE), head=leaning(-10 * f, 0))


KIP_T = [0, 0.09, 0.19, 0.28, 0.38, 0.47, 0.57, 0.67, 0.77, 0.87, 1]


def kip_sample(t):
    """A long-hang kip: from a support on the bar the body dropped back under it, folded, and stretched out into a swing ahead;
    on the way back the feet lifted to the bar, and slid up it to the hips as the straight arms press the shoulders up behind it and over, to the support again."""
    k = by(t, *KIP_T)
    a = k(-172, -150, -84, -8, 32, 6, -30, -76, -132, -166, -172) * DEG  # the shoulders round the bar on straight arms: 0 under it, the way back negative
    trunk = k(4, -12, -72, -66, -30, -44, -70, -78, -18, 16, 4)
    leg = k(4, -26, -142, -140, -36, -104, -184, -159, -64, 0, 4)
    long = k(0.613, 0.61, 0.606, 0.612, 0.613, 0.612, 0.61, 0.60, 0.60, 0.608, 0.613)
    shoulders = np.array([0.0, HANG_BAR - long * math.cos(a), long * math.sin(a)])
    arm = dict(point=(-0.25, HANG_BAR, 0.0), axis=(1, 0, 0), elbow=(-0.8, 0.6 * math.sin(a), 0.6 * math.cos(a)), grip="bar")
    return bar_pull(shoulders, trunk, dict(angles=(leg, leg + 3, leg + 3 + POINT)), arm, neck=trunk * 0.8, head=trunk * 0.5)


def over_backward(turn, pelvis, hips, legs, a, bend, cock, down, neck, head, spot=(-0.20, 0.06), out=-0.4, elbow=(-0.7, 0.6), late=2.4):
    """Going over backward from the feet to the hands to the feet. A leg is (thigh, shin and foot free; how far it is planted, its
    ball's z, its heel's lift); the arms are free, `a` from hanging along the trunk to ahead of it and overhead, their elbows bent by `bend` and their wrists back by `cock` (1, for the floor), or `down` on it, the right one
    at `spot` with its fingers `out` to the side, flat only `late` in the way down; `elbow`, how far out and how far behind the arm it points."""
    hip, T = np.array(hips), rx(turn * DEG)
    whole = 2 * math.pi * round(turn / 360)
    feet = {}
    for S, (thigh, shin, foot, on, z, pitch) in legs.items():
        ankle = np.array([0.0, *np.array(toe_foot(0.0, 0.0, z + TOE_JOINTS[2], pitch)["ankle"])[1:]])
        th, sh, _ = two_link(hip, ankle, L_THIGH, L_SHIN, bend_forward=True)
        near = lambda x, y: x + 2 * math.pi * round((y * DEG - x) / (2 * math.pi))
        mix = lambda free, planted: free + (planted / DEG - free) * on
        feet[S] = dict(angles=(mix(thigh, near(th, thigh)), mix(shin, near(sh, shin)), mix(foot, near(pitch * DEG, foot))))
    ahead, up = q_rot(T, np.array([0, 0, 1.0])), q_rot(T, np.array([0, 1.0, 0]))
    along = lambda x: ahead * math.sin(x * DEG) - up * math.cos(x * DEG)
    shoulder = hip + q_rot(T, np.array([-0.173, L_TRUNK, 0.0]))
    way = along(a + bend * 0.5)
    turned = smooth(min(1.0, max(0.0, a / 130)))
    free = shoulder + (0.622 - 0.0012 * bend) * along(a + bend * 0.5) + np.array([-0.05, 0, 0])
    palm = -(ahead * math.cos((a + bend) * DEG) + up * math.sin((a + bend) * DEG)) * turned + np.array([1.0, 0, 0]) * (1 - turned)
    on = free + (np.array([spot[0], 0.018, spot[1]]) - free) * down  # the wrists under the shoulders
    palm, e, flat = palm / np.linalg.norm(palm), 74 * cock * DEG, smooth(down) ** late
    arm = dict(on=tuple(on), at=PALM, press=tuple((palm * math.cos(e) + way * math.sin(e)) * (1 - flat) + np.array([0, -1.0, 0]) * flat),
               into=tuple((way * math.cos(e) - palm * math.sin(e)) * (1 - flat) + np.array([out, 0, 1.0]) * flat), elbow=tuple(np.array([elbow[0], 0, 0]) + along(a - 90) * elbow[1]))
    return gym(hips, turn, feet, {"R": arm}, pelvis=pelvis, neck=neck, head=head)


KICKOVER = (0.65, -0.35)  # the feet's places before and after, from the hands'
KICKOVER_GONE = [(0, 0), (0.12, 0), (0.24, -0.105), (0.36, -0.386), (0.48, -0.553), (0.6, -0.728), (0.74, -0.895), (0.88, -0.982), (1, -1.0)]


def bridge_kickover_sample(t):
    """A bridge kickover: from standing the arms reached up and the body arched back until the hands are on the floor behind, one leg
    kicked over and the other after it through a split handstand, the feet landing one by one, and standing up."""
    k = by(t, 0, 0.10, 0.22, 0.34, 0.42, 0.50, 0.58, 0.66, 0.74, 0.80, 0.90, 1)
    turn = k(0, -6, -58, -123, -123, -154, -180, -204, -230, -246, -318, -360)
    y = k(1.388, 1.382, 1.02, 0.556, 0.530, 0.586, 0.612, 0.612, 0.610, 0.63, 1.17, 1.388)
    z = KICKOVER[0] * k(1, 0.98, 0.693, 0.033, -0.020, -0.076, 0, 0, 0, 0, 0, 0) + k(0, 0, 0, 0, 0, 0, 0, -0.005, -0.01, -0.02, -0.13, KICKOVER[1] - 0.01)
    hips = np.array([0.0, y, z]) - q_rot(rx(turn * DEG), np.array([0.0, L_TRUNK, 0.0]))
    left = (k(-4, -10, -40, -52, -96, -146, -200, -250, -302, -340, -355, -360), k(-4, 6, 10, 0, -60, -128, -192, -236, -272, -320, -350, -360))
    right = (k(-4, -10, -40, -52, -56, -92, -132, -178, -226, -290, -340, -360), k(-4, 6, 10, 0, -16, -66, -118, -170, -214, -240, -320, -360))
    on = lambda gone, back: max(1 - smooth(min(max((t - gone) / 0.06, 0), 1)), smooth(min(max((t - back + 0.06) / 0.06, 0), 1)))
    place = GYM_FEET[2] + (KICKOVER[0] if t < 0.55 else KICKOVER[1])
    heel = lambda *v: k(*v)
    legs = {"L": (*left, left[1] + POINT, on(0.35, 0.745), place, heel(0, 0, 11, 22, 32, 20, 48, 48, 46, 20, 0, 0)),
            "R": (*right, right[1] + POINT, on(0.425, 0.87), place, heel(0, 0, 9, 32, 44, 40, 40, 40, 40, 40, 14, 0))}
    down = by(t, 0, 0.232, 0.355, 0.80, 0.86, 1)(0, 0, 1, 1, 0, 0)
    f = over_backward(turn, turn + k(0, 2, 16, 14, 8, 0, 0, 0, 0, 0, 0, 0), hips, legs, k(4, 140, 176, 184, 180, 176, 178, 172, 150, 128, 60, 4), k(8, 14, 6, 4, 4, 4, 4, 4, 4, 6, 14, 8), by(t, 0, 0.12, 0.31, 0.80, 0.89, 1)(0, 0, 1, 1, 0, 0), down,
                      turn + k(0, -8, -16, -14, -14, -14, -16, -14, -4, 8, 4, 0), turn + k(0, -16, -30, -28, -30, -34, -36, -30, -10, 14, 8, 0), spot=(-0.29, 0.039), out=-0.26, elbow=(-0.27, 0.92), late=2.7)
    f["root"][2] = round(f["root"][2] - KICKOVER[0] - splined(KICKOVER_GONE, t), 4)
    return f


SPRING = (1.05, -0.60)  # as KICKOVER
SPRING_GONE = [(0, 0), (0.10, 0), (0.21, -0.20), (0.31, -0.40), (0.41, -0.66), (0.48, -0.86), (0.56, -1.12), (0.64, -1.34), (0.75, -1.56), (0.88, -1.64), (1, -1.65)]


def back_handspring_sample(t):
    """A back handspring: the arms swung down as the body sits back off its balance, thrown up and over as the legs jump, the hands
    landing behind in an arch, over through a handstand, and the legs snapped down to the feet."""
    k = by(t, 0, 0.10, 0.21, 0.31, 0.40, 0.475, 0.55, 0.61, 0.65, 0.70, 0.76, 0.87, 1)
    turn = k(0, -2, 20, -30, -89, -146, -171, -206, -228, -268, -316, -344, -360)
    y = k(0.846, 0.846, 0.56, 0.79, 0.916, 0.963, 1.109, 1.09, 1.02, 0.84, 0.66, 0.74, 0.846)
    z = k(1.04, 1.03, 0.78, 0.69, 0.561, 0.317, -0.159, -0.20, -0.36, -0.52, -0.70, -0.66, -0.61)
    thigh = k(0, -4, -80, -22, -52, -104, -178, -214, -262, -330, -400, -384, -360)
    shin = k(0, 4, 18, -24, -26, -78, -164, -206, -250, -304, -336, -342, -360)
    on = max(1 - smooth(min(max((t - 0.315) / 0.05, 0), 1)), smooth(min(max((t - 0.70) / 0.05, 0), 1)))
    place = GYM_FEET[2] + (SPRING[0] if t < 0.55 else SPRING[1])
    legs = {"R": (thigh, shin, shin + POINT, on, place, k(0, 0, 0, 42, 40, 40, 40, 40, 40, 34, 24, 0, 0))}
    down = by(t, 0, 0.405, 0.488, 0.60, 0.65, 1)(0, 0, 1, 1, 0, 0)
    f = over_backward(turn, turn + k(0, 0, 0, 6, 16, 14, 0, -4, -6, 0, 0, 0, 0), (0.0, y, z), legs, k(4, 80, -26, 156, 186, 182, 178, 172, 168, 146, 104, 50, 4), k(8, 14, 8, 6, 4, 4, 4, 6, 8, 10, 16, 14, 8), by(t, 0, 0.30, 0.45, 0.60, 0.70, 1)(0, 0, 1, 1, 0, 0), down,
                      turn + k(0, 0, -8, -10, -18, -18, -14, -4, 6, 6, 0, 0, 0), turn + k(0, 0, -16, -20, -36, -38, -34, -14, 8, 10, 2, 0, 0))
    f["root"][2] = round(f["root"][2] - SPRING[0] - splined(SPRING_GONE, t), 4)
    return f


SKILLS.update({"sissy-squat": sissy_squat_sample, "tuck-jump": tuck_jump_sample, "v-sit": v_sit_sample, "typewriter-pull-up": typewriter_pull_up_sample,
               "kip": kip_sample, "bridge-kickover": bridge_kickover_sample, "back-handspring": back_handspring_sample})


# ---------- water sports ----------
# (owner, 2026-12-26: "SUP, surfing, wakeboard, what other common single movement ones?"; "how about back paddle?".) The
# water's surface is at WATER (the scull's lower), the deck of a board DECK. A paddle, an oar, a tow handle or a boom is given
# by its own place and way, and the hands by theirs on it, so that they never slide along it; src/components/water-gear.ts
# draws each from the hands. All in the figure's own place, x to its left, y up, z ahead; on a surfboard ridden, a wakeboard
# and a windsurfer the rider stands across the board, which runs to +x.
WATER, DECK = 0.50, 0.56
unit3 = lambda v: np.array(v, float) / np.linalg.norm(v)


def afloat(keys, arms):
    """A sample function through (time, stage) round the loop, the arms from what the stage says they hold."""
    def sample(t):
        k = _cable_params(keys, t)
        foot = lambda S: dict(ankle=k["ankle" + S], knee=k["knee" + S], turn=foot_turn(k["toe" + S], k["sole" + S]))
        return gym(k["hips"], leaning(*k["trunk"]), {S: foot(S) for S in "LR"}, arms(k), pelvis=leaning(*k["pelvis"]), neck=leaning(*k["neck"]), head=leaning(*k["head"]))
    return sample


def paddle_arms(between, turned, slant):
    """A single blade on the right: the left hand over the grip at its top, `top`, the right on the shaft `between` further
    down `way`, the thumb up."""
    def arms(k):
        way = unit3(k["way"])
        across = q_rot(q_axis(way, turned * DEG), np.array([-1.0, 0, 0]) + way[0] * way)
        return {"L": dict(point=k["top"], axis=tuple(across), elbow=(1, 0.1, 0)), "R": dict(point=tuple(np.array(k["top"]) + between * way), axis=tuple(-way), elbow=(-0.8, -0.8, -0.4), grip="bar", slant=slant)}
    return arms


def handle_arms(apart, elbow=(0.5, -1, -0.2)):
    """Both hands over a bar, `bar`, that runs `along` from the right hand to the left."""
    def arms(k):
        a, c = unit3(k["along"]), np.array(k["bar"], float)
        return {"R": dict(point=tuple(c - a * apart / 2), axis=tuple(a), elbow=(-elbow[0], *elbow[1:])), "L": dict(point=tuple(c + a * apart / 2), axis=tuple(-a), elbow=elbow)}
    return arms


def open_arms(k):
    """The hands on nothing, or flat on the board."""
    return {S: dict(on=k["on" + S], press=k["press" + S], into=k["into" + S], elbow=k["elbow" + S], at=PALM) for S in "LR"}


def both_feet(ankle, knee, toe, sole):
    """One foot's numbers and their mirror: the left's given."""
    return {n + S: (m * v[0], v[1], v[2]) for S, m in (("L", 1), ("R", -1)) for n, v in dict(ankle=ankle, knee=knee, toe=toe, sole=sole).items()}


def on_board(mid, edge=0.0, nose=0.0, stance=0.26, duck=(15.0, -6.0)):
    """Both feet across a board with its middle at `mid`, rolled `edge` onto its toe side, the nose (+x) lifted."""
    B, out = _board_frame(edge, nose), {}
    for S, m, d in (("L", 1, duck[0]), ("R", -1, duck[1])):
        toe = q_rot(qmul(B, q_axis([0, 1, 0], d * DEG)), np.array([0, 0, 1.0]))
        out.update({"ankle" + S: tuple(np.array(mid) + q_rot(B, np.array([m * stance, 0.068, -0.05]))), "toe" + S: tuple(toe),
                    "sole" + S: tuple(q_rot(B, np.array([0, -1.0, 0]))), "knee" + S: tuple(toe + np.array([m * 0.25, 0, 0]))})
    return out


SUP_BETWEEN, SUP_PADDLE = 0.47, 1.95
CANOE_BETWEEN, CANOE_PADDLE = 0.38, 1.40
# The forearms run close to a paddle's own line: square across the palm it bent the wrists 60 degrees sideways, so it lies
# as squarely as a barbell in the lower hand, a little turned toward the forearm, and the upper one is turned on the grip.
PADDLE_HANDS = dict(turned=40.0, slant=7.0)


def sup_paddling():
    feet = both_feet((0.14, DECK + 0.068, -0.03), (0.1, 0, 1), (0.06, 0, 1), (0, -1, 0))
    stage = lambda hips, pelvis, trunk, top, way: dict(feet, hips=(hips[0], DECK + hips[1], hips[2]), pelvis=pelvis, trunk=trunk, neck=(trunk[0] * 0.5, 0, trunk[2] * 0.4), head=(8, 0, 0), top=top, way=way)
    catch = stage((0, 0.78, -0.14), (22, 0, 8), (42, 0, 22), (-0.09, 1.92, 0.48), (-0.16, -0.94, 0.32))
    return afloat([
        (0, catch),
        (0.17, stage((0, 0.78, -0.12), (22, 0, 2), (40, 0, 4), (-0.10, 1.86, 0.53), (-0.14, -0.99, 0.02))),
        (0.32, stage((0, 0.79, -0.08), (16, 0, -4), (33, 0, -12), (-0.09, 1.84, 0.54), (-0.14, -0.95, -0.28))),
        (0.48, stage((0, 0.81, -0.06), (10, 0, -4), (22, 0, -10), (0.04, 1.82, 0.44), (-0.74, -0.55, -0.15))),
        (0.72, stage((0, 0.81, -0.08), (12, 0, 4), (26, 0, 10), (0.0, 1.86, 0.40), (-0.68, -0.62, 0.20))),
        (1, catch)], paddle_arms(SUP_BETWEEN, **PADDLE_HANDS))


def canoe_stroke():
    knees = both_feet((0.17, 0.505, -0.155), (0.4, -0.6, 1), (0, -0.5, -0.87), (0, 0.87, -0.5))
    stage = lambda pelvis, trunk, top, way: dict(knees, hips=(0, 0.80, 0), pelvis=pelvis, trunk=trunk, neck=(trunk[0] * 0.5, 0, trunk[2] * 0.4), head=(6, 0, 0), top=top, way=way)
    catch = stage((10, 0, 6), (28, 0, 22), (-0.10, 1.36, 0.47), (-0.17, -0.93, 0.34))
    return afloat([
        (0, catch),
        (0.18, stage((8, 0, 0), (22, 0, 2), (-0.10, 1.33, 0.47), (-0.17, -0.98, 0.0))),
        (0.34, stage((4, 0, -4), (14, 0, -16), (-0.09, 1.31, 0.43), (-0.20, -0.94, -0.30))),
        (0.50, stage((4, 0, -4), (10, 0, -12), (0.02, 1.32, 0.38), (-0.82, -0.44, -0.15))),
        (0.73, stage((8, 0, 2), (18, 0, 10), (0.0, 1.34, 0.42), (-0.76, -0.44, 0.45))),
        (1, catch)], paddle_arms(CANOE_BETWEEN, **PADDLE_HANDS))


OAR_LOCK, OAR_IN = (0.93, 0.76, 0.36), 0.88  # a rowlock (the left), and the oar's length inboard of it
ROW_WATER = 0.42


def rowing_stroke():
    """Sculling: facing the stern on a sliding seat, an oar in each hand."""
    def arms(k):
        a, y = k["sweep"][0] * DEG, k["sweep"][1]
        h = math.sqrt(OAR_IN ** 2 - (y - OAR_LOCK[1]) ** 2)
        out = {}
        for S, m in (("L", 1), ("R", -1)):
            p = np.array([m * (OAR_LOCK[0] - h * math.cos(a)), y, OAR_LOCK[2] + h * math.sin(a)])
            out[S] = dict(point=tuple(p), axis=tuple(p - np.array([m * OAR_LOCK[0], *OAR_LOCK[1:]])), elbow=(m * 0.7, -0.5, -0.5))
        return out
    stage = lambda z, pelvis, trunk, sweep, y: dict(both_feet((0.09, 0.50, 0.66), (0.12, 1, 0.2), (0, 0.72, 0.70), (0, -0.70, 0.72)), hips=(0, 0.62, z), pelvis=(pelvis, 0, 0), trunk=(trunk, 0, 0), neck=(trunk * 0.4, 0, 0), head=(2, 0, 0), sweep=(sweep, y))
    catch = stage(0.33, 16, 30, 54, 0.89)
    return afloat([
        (0, catch),
        (0.17, stage(0.05, 14, 24, 22, 0.90)),
        (0.36, stage(-0.09, -10, -20, -22, 0.90)),
        (0.43, stage(-0.09, -10, -20, -23, 0.80)),
        (0.60, stage(-0.07, 12, 24, 20, 0.80)),
        (0.94, stage(0.32, 16, 30, 53, 0.80)),
        (1, catch)], arms)


def tow_start():
    """Water skiing's deep-water start: from a crouch in the water, the skis' tips up, drawn up by the rope to stand."""
    stage = lambda hips, pelvis, trunk, ankle, toe, bar, knee=(0.05, 1, 0.6): dict(both_feet(ankle, knee, toe, (0, -toe[2], toe[1])), hips=hips, pelvis=(pelvis, 0, 0), trunk=(trunk, 0, 0), neck=(trunk * 0.3, 0, 0), head=(0, 0, 0), bar=bar, along=(1, 0, 0))
    low = stage((0, 0.46, -0.02), 0, 12, (0.10, 0.42, 0.42), (0, 0.72, 0.69), (0, 0.90, 0.60))
    up = stage((0, 0.72, -0.16), 6, 14, (0.10, 0.52, 0.24), (0, 0.42, 0.91), (0, 0.98, 0.50))
    rise = stage((0, 1.02, -0.24), 6, 8, (0.10, 0.57, 0.12), (0, 0.16, 0.99), (0, 1.14, 0.30))
    ride = stage((0, 1.22, -0.27), 2, -6, (0.11, WATER + 0.075, 0.04), (0, 0.05, 1), (0, 1.27, 0.08))
    give = stage((0, 1.17, -0.27), 4, -4, (0.11, WATER + 0.075, 0.04), (0, 0.05, 1), (0, 1.24, 0.10))
    return afloat([(0, low), (0.08, low), (0.22, up), (0.34, rise), (0.46, ride), (0.56, give), (0.66, ride), (0.78, rise), (0.88, up), (1, low)], handle_arms(0.24, (1, -0.8, -0.2)))


def wake_edge():
    """Wakeboarding: from riding flat, sinking onto the heel edge against the rope, then standing tall off it."""
    def stage(hips, pelvis, trunk, edge, bar, nose=0.0, y=WATER):
        return dict(on_board((0, y, 0), edge, nose), hips=(hips[0], y + hips[1], hips[2]), pelvis=pelvis, trunk=trunk, neck=(trunk[0] * 0.4, 0, 52), head=(0, 0, 78), bar=(bar[0], y + bar[1], bar[2]), along=(0.5, 0.12, -1))
    flat = stage((-0.03, 0.74, -0.04), (10, 0, 22), (12, -4, 42), 0, (0.42, 0.86, 0.16))
    deep = stage((-0.09, 0.60, -0.24), (6, 0, 22), (2, -12, 42), -24, (0.36, 0.74, 0.02), 4)
    tall = stage((-0.05, 0.80, -0.11), (2, 0, 22), (2, -6, 42), -10, (0.40, 0.90, 0.10), 6)
    return afloat([(0, flat), (0.36, deep), (0.50, deep), (0.68, tall), (1, flat)], handle_arms(0.16, (1, -0.9, 0.1)))


def windsurf_pump():
    """Windsurfing: hung back against the sail on long arms, and pumping it: the boom drawn in and let out again."""
    feet = on_board((0, DECK, 0), 0, 0, 0.24, (40.0, -5.0))
    stage = lambda hips, pelvis, trunk, bar: dict(feet, hips=(hips[0], DECK + hips[1], hips[2]), pelvis=(pelvis, 0, 0), trunk=(trunk, 0, 6), neck=(trunk * 0.3, 0, 20), head=(0, 0, 45), bar=(bar[0], DECK + bar[1], bar[2]), along=(1, 0, 0))
    out = stage((-0.02, 0.79, -0.27), -4, -16, (0.02, 1.27, 0.12))
    into = stage((-0.02, 0.81, -0.20), -10, -24, (0.02, 1.20, -0.06))
    return afloat([(0, out), (0.34, into), (0.44, into), (1, out)], handle_arms(0.46, (0.8, -0.8, -0.3)))


def surf_turns():
    """Surfing a wave, the left foot forward: a low bottom turn on the toe side, then up and round off the heels."""
    def stage(hips, pelvis, trunk, head, edge, handL, handR, nose=0.0, intoR=(-1, 0.05, 0.4)):
        return dict(on_board((0, WATER, 0), edge, nose, 0.25, (30.0, 4.0)), hips=(hips[0], WATER + hips[1], hips[2]), pelvis=pelvis, trunk=trunk, neck=(trunk[0] * 0.4, 0, (trunk[2] + head[2]) / 2), head=head,
                    onL=(handL[0], WATER + handL[1], handL[2]), pressL=(0, -1, 0.1), intoL=(1, 0.05, 0.4), elbowL=(0.3, -0.7, -0.8), onR=(handR[0], WATER + handR[1], handR[2]), pressR=(0, -1, 0.1), intoR=intoR, elbowR=(-0.3, -0.7, -0.8))
    flat = stage((0, 0.72, 0.0), (16, 0, 16), (24, 0, 28), (0, 0, 62), 0, (0.62, 1.02, 0.22), (-0.58, 0.92, 0.22))
    low = stage((0.02, 0.58, 0.13), (28, 0, 22), (42, 0, 44), (-4, 0, 74), 26, (0.62, 0.92, 0.42), (-0.30, 0.62, 0.66), 4, (-0.45, -0.2, 0.9))
    round_ = stage((-0.02, 0.66, -0.15), (6, 0, 8), (12, -4, 4), (0, 0, 36), -24, (0.62, 1.16, 0.10), (-0.64, 1.10, -0.02), 8)
    return afloat([(0, flat), (0.24, low), (0.34, low), (0.54, flat), (0.76, round_), (0.84, round_), (1, flat)], open_arms)


PRONE = dict(hips=(0, DECK + 0.105, -0.10), pelvis=(88, 0, 0), trunk=(72, 0, 0), neck=(44, 0, 0), head=(20, 0, 0), **both_feet((0.08, DECK + 0.095, -0.885), (0, -1, 0.1), (0, -0.5, -0.87), (0, 0.87, -0.5)))


def surf_paddling():
    """Lying on the board, the chest up, the arms drawing alternately down past the board's sides and coming over."""
    path = [  # the left palm: its place, the way it presses and the way its fingers point, the elbow's
        (0.0, (0.28, WATER + 0.03, 0.90), (0, -0.8, -0.6), (0, -0.45, 0.9), (0.9, 0.5, 0)),  # in, ahead
        (0.18, (0.36, WATER - 0.26, 0.70), (0, -0.2, -1), (0, -1, 0.2), (0.9, 0.4, 0.2)),  # caught
        (0.34, (0.37, WATER - 0.30, 0.40), (0, 0.1, -1), (0, -1, -0.1), (1, 0.4, 0)),  # past the shoulder
        (0.50, (0.40, WATER - 0.02, 0.12), (0, 0.4, -0.9), (0, -0.9, -0.4), (0.9, 0.7, 0)),  # out by the hip
        (0.68, (0.60, WATER + 0.20, 0.52), (0.1, -0.7, -0.6), (0.3, -0.6, 0.5), (0.7, 1.0, -0.2)),  # over
        (0.86, (0.50, WATER + 0.30, 0.72), (0, -0.9, -0.4), (0, -0.4, 0.9), (0.9, 0.8, 0)),
        (1.0, (0.28, WATER + 0.03, 0.90), (0, -0.8, -0.6), (0, -0.45, 0.9), (0.9, 0.5, 0))]

    def sample(t):
        arms = {}
        for S, m, at in (("L", 1, t % 1), ("R", -1, (t + 0.5) % 1)):
            v = [[loop_spline([(k[0], k[i][j]) for k in path], at) for j in range(3)] for i in range(1, 5)]
            on, press, into, elbow = [(m * a, b, c) for a, b, c in v]
            arms[S] = dict(on=on, press=press, into=into, elbow=elbow, at=PALM)
        roll = 7 * math.sin(2 * math.pi * (t - 0.05))  # toward the hand going in
        foot = lambda S: dict(ankle=PRONE["ankle" + S], knee=PRONE["knee" + S], turn=foot_turn(PRONE["toe" + S], PRONE["sole" + S]))
        return gym(PRONE["hips"], leaning(72, 0, roll), {S: foot(S) for S in "LR"}, arms, pelvis=leaning(88, 0, roll * 0.3), neck=leaning(44, 0, roll * 0.4), head=leaning(20, 0, 0))
    return sample


def surf_pop_up():
    """From lying on the board: the hands beside the chest, pushed up, the feet drawn under and landed, the front one
    between where the hands were, and up into a low stance; then back down the same way."""
    hands = {n + S: v for S, m in (("L", 1), ("R", -1)) for n, v in dict(on=(m * 0.23, DECK + 0.012, 0.32), press=(0, -1, 0), into=(m * 0.1, 0, 1), elbow=(m * 0.6, 0.6, -0.8)).items()}
    lie = dict(PRONE, **hands)
    push = dict(lie, hips=(0, DECK + 0.29, -0.14), pelvis=(74, 0, 0), trunk=(60, 0, 0), neck=(36, 0, 0), head=(14, 0, 0), **both_feet((0.08, DECK + 0.11, -0.86), (0, -1, 0.1), (0, -1, 0.1), (0, -0.1, -1)))
    feet = lambda aL, aR, tL, tR: dict(ankleL=aL, ankleR=aR, toeL=tL, toeR=tR, soleL=(0, -1, 0), soleR=(0, -1, 0))
    jump = dict(push, hips=(0, DECK + 0.47, -0.10), pelvis=(76, 0, -24), trunk=(84, 0, -8), neck=(56, 0, -4), head=(26, 0, 0), kneeL=(-0.1, -0.3, 1), kneeR=(-0.4, -0.4, 1), **feet((0.05, DECK + 0.20, -0.10), (-0.02, DECK + 0.20, -0.46), (-0.55, -0.35, 0.8), (-0.6, -0.6, 0.5)))
    away = lambda L, R: dict(onL=(L[0], DECK + L[1], L[2]), onR=(R[0], DECK + R[1], R[2]), pressL=(0.1, -1, 0.1), pressR=(-0.1, -1, 0.1), intoL=(0.15, 0, 1), intoR=(-1, 0, 0.1), elbowL=(0.7, -0.8, -0.4), elbowR=(-0.2, -0.8, -0.8))
    land = dict(jump, hips=(-0.03, DECK + 0.47, -0.10), pelvis=(32, 0, -52), trunk=(46, 0, -38), neck=(30, 0, -22), head=(10, 0, -6), kneeL=(-0.7, 0, 0.8), kneeR=(-1, 0, 0.35), **feet((0.03, DECK + 0.068, 0.20), (0.04, DECK + 0.068, -0.32), (-0.72, 0, 0.7), (-1, 0, 0.12)), **away((0.24, 0.66, 0.62), (-0.52, 0.62, 0.06)))
    stand = dict(land, hips=(-0.03, DECK + 0.67, -0.07), pelvis=(16, 0, -52), trunk=(24, 0, -40), neck=(14, 0, -20), head=(4, 0, -4), **away((0.16, 1.06, 0.62), (-0.56, 0.98, -0.12)))
    way = [(0, lie), (0.12, push), (0.23, jump), (0.33, land), (0.47, stand)]
    return afloat(way + [(0.62, stand), (0.74, land), (0.83, jump), (0.92, push), (1, lie)], open_arms)


WATER_SPORTS = {"sup": sup_paddling, "canoeing": canoe_stroke, "rowing": rowing_stroke, "water-skiing": tow_start, "wakeboarding": wake_edge,
                "windsurfing": windsurf_pump, "surf-turns": surf_turns, "surf-paddling": surf_paddling, "surf-pop-up": surf_pop_up,
                "kayak-back-paddle": lambda: lambda t: kayak_sample((1 - t) % 1.0)}  # the forward stroke run back: in at the hip, pushed to the feet


def free_hands(samples):
    """How free each hand is a frame, 0 on the floor to 1 clear of it, from the wrist's height."""
    if slug in ("crab-walk", "jumping-jacks", "calf-stretch"):  # before the chest; in the air; on the front thigh
        return {S: [1.0] * len(samples) for S in "LR"}
    if slug == "tree-pose":  # until the palms meet before the chest, and after they part
        at = [min(i, len(samples) - i) / len(samples) for i in range(len(samples))]
        at = [a if i < len(samples) / 2 else a * 1.6 for i, a in enumerate(at)]  # the way down is quicker
        return {S: [1 - smooth(min(max((a - 0.13) / 0.13, 0.0), 1.0)) for a in at] for S in "LR"}
    out = {"L": [], "R": []}
    for f in samples:
        for S, side in (("L", "l"), ("R", "r")):
            q = f["q"]
            at = shoulder_from(rig["pelvis"] + np.array(f["root"]), q["spine"], side)
            at = at + q_rot(q["upper_arm." + S], rig["elbow." + side] - rig["shoulder." + side])
            at = at + q_rot(q["forearm." + S], rig["wrist." + side] - rig["elbow." + side])
            out[S].append(smooth(min(max((float(at[1]) - 0.08) / 0.27, 0.0), 1.0)))
    return {S: settle_arms._around(np.array(v), 1.8) for S, v in out.items()}  # peeled off the floor, not flicked


CLIMB_SAMPLES = {"dyno": 160, "bridge-kickover": 160, "back-handspring": 160, "campus": 128}
CLIPS.update({n: (fn, "designed climbing movement, tools/myo/designed_clip.py") for n, fn in CLIMBS.items()})
CLIPS.update({n: (fn, "designed lift, tools/myo/designed_clip.py") for n, fn in GYM.items()})
CLIPS.update({n: (fn, "designed skill, tools/myo/designed_clip.py") for n, fn in SKILLS.items()})
CLIPS.update({n: (fn(), "designed stretch, tools/myo/designed_clip.py") for n, fn in STRETCHES.items()})
CLIPS.update({n: (fn(), "designed water sport, tools/myo/designed_clip.py") for n, fn in WATER_SPORTS.items()})
slug, out = sys.argv[1], sys.argv[2]
fn, source = CLIPS[slug]
N = SAMPLES.get("kayaking" if slug == "kayak-back-paddle" else slug, 128 if slug in WATER_SPORTS else CLIMB_SAMPLES.get(slug, 96) if slug in CLIMBS or slug in GYM or slug in SKILLS else N)
samples = [fn(i / N) for i in range(N)]
if slug in FLARE:
    samples = settle_arms.flare(samples, rig, FLARE[slug])
if settle_arms.out_of_range(samples, rig) or slug in EASED or slug in FLARE or slug in AIMED or slug in ONTO_HANDLE:
    samples = settle_arms.settle(samples, rig, free_hands(samples) if slug in EASED else None, ONTO_HANDLE.get(slug, 0.0))
clip = {"source": source, "fps": N, "cycle": {"start": 0, "end": N, "seconds": 1.0}, "samples": samples}
json.dump(clip, open(out, "w"))
roots = np.array([s["root"] for s in samples])
print("wrote", out, N, "samples; root y %.2f..%.2f z %.2f..%.2f" % (roots[:, 1].min(), roots[:, 1].max(), roots[:, 2].min(), roots[:, 2].max()))
if slug == "lunge":
    # The front knee must stay bent while the foot is in the air (t 0.12-0.30 and 0.82-0.95).
    bends = []
    for i in range(N):
        t = i / N
        if 0.12 <= t <= 0.36 or 0.78 <= t <= 0.95:
            hip_r, *_ = lunge_back_leg(t)
            hip_l = hip_r + (rig["hip.l"] - rig["hip.r"])
            target = rig["ankle.l"] + np.array([0.0, LUNGE_LIFT * keyed(LUNGE["front_lift"], t), LUNGE_STEP * keyed(LUNGE["front_z"], t)])
            th, sh, _ = two_link(hip_l, target, L_THIGH, L_SHIN, bend_forward=True)
            bends.append((t, math.degrees(sh - th)))
    print("lunge step %.2f m; front knee bend while the foot is in the air: %.0f..%.0f deg" % (LUNGE_STEP, min(b for _, b in bends), max(b for _, b in bends)))
    print("  " + "  ".join("%.2f:%.0f" % tb for tb in bends[::2]))
