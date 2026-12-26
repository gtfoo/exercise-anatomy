"""Bring a bar held overhead back over the body where a capture carried it too far behind the head.

usage: tools/myo/.venv/bin/python tools/myo/upright_clip.py <slug> [...]   (snatch, overhead-squat, clean-and-jerk)

Reads and rewrites tools/blender/out/clips/<slug>.glb, last of all. The captures sit in the squat with the trunk well
over and the arms straight up, or behind that: 55 to 65 degrees behind the line of the trunk, where a shoulder stops
near 35. The trunk sits up by some of what is too much and the arms come forward by the rest, so the bar stays about
where it was over the feet, the arms stay straight and the head goes on looking the same way. Both sides turn alike,
or the bar would tilt. Then, wherever the bar is overhead, it is levelled and pushed up until the elbows lock: the
overhead squat was captured with them bent 40 degrees throughout, and the jerk's bar lay askew. A clip already done is
left alone.
"""
import math, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation

from floor_clip import LIMBS, Clip, Figure, spread
from plant_clip import bends
from settle_clip import MX, between

BEHIND = math.radians(27)  # as far behind the trunk's line as a raised arm goes; drawn, it is some 6 more
MOST = math.radians(32)
TRUNK = 0.55  # the trunk's share; the arms take the rest
LOCKED = 0.9985  # of the arm's length, the elbow straight
RAISED = 112, 130  # the arm's line from the hanging one, degrees: not overhead yet, and overhead
smooth = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


def too_far(fig, w, rest, S):
    """How far one arm has to come forward against the chest."""
    s, e = (w[1][fig.at[MX(S + b)]] for b in ("Arm", "ForeArm"))
    x, y, z = Rotation.from_matrix(w[0][fig.at[MX("Spine2")]] @ rest.T).inv().apply((e - s) / np.linalg.norm(e - s))
    r = math.hypot(y, z)
    raised = smooth((math.degrees(math.acos(np.clip(-y, -1, 1))) - 75) / 25)
    return raised * max(0.0, math.atan2(-z, y) - math.asin(min(1.0, math.sin(BEHIND) / max(r, 1e-6))))


def overhead(c, rest):
    """The bar levelled and the elbows locked under it, as far as it is overhead: pushed up from between the shoulders,
    and slid along itself until both arms are straight. The hands stay as far apart."""
    fig, sides = c.fig, ("Left", "Right")
    at = {S: [fig.at[b] for b in LIMBS[S + "Hand"]] for S in sides}
    base = [c.frame(k) for k in range(c.n)]
    axis = {S: bends(fig, base, S + "Hand") for S in sides}
    on = np.ones(c.n)
    for k, (R, T, _) in enumerate(base):
        for S in sides:
            line = R[fig.at[MX("Spine2")]] @ rest.T
            line = line.T @ (T[at[S][2]] - T[at[S][0]])
            far = np.linalg.norm(line)
            long = np.linalg.norm(T[at[S][1]] - T[at[S][0]]) + np.linalg.norm(T[at[S][2]] - T[at[S][1]])
            on[k] = min(on[k], smooth((math.degrees(math.acos(np.clip(-line[1] / far, -1, 1))) - RAISED[0]) / (RAISED[1] - RAISED[0])) * smooth((far / long - 0.8) / 0.12))  # not in the rack
    on = gaussian_filter1d(on, c.wide, mode="wrap" if c.closed else "nearest")
    most, slid = [0.0, 0.0], 0.0
    for k in np.flatnonzero(on > 1e-3):
        w = base[k]
        s, p = ({S: w[1][at[S][i]] for S in sides} for i in (0, 2))
        full = {S: LOCKED * (np.linalg.norm(w[1][at[S][1]] - s[S]) + np.linalg.norm(p[S] - w[1][at[S][1]])) for S in sides}
        d = p["Left"] - p["Right"]
        flat = d * [1, 0, 1]
        flat *= np.linalg.norm(d) / np.linalg.norm(flat)
        mid, frm = (p["Left"] + p["Right"]) / 2, (s["Left"] + s["Right"]) / 2
        ray = (mid - frm) / np.linalg.norm(mid - frm)
        # the middle's place, up along the ray and sideways along the bar, that makes both arms straight
        x = np.array([np.linalg.norm(mid - frm), 0.0])
        ways, half = np.stack([ray, flat / np.linalg.norm(flat)]), {"Left": flat / 2, "Right": -flat / 2}
        for _ in range(12):
            v = [frm + x @ ways + half[S] - s[S] for S in sides]
            J = np.array([ways @ u / np.linalg.norm(u) for u in v])
            x -= np.linalg.solve(J, [np.linalg.norm(u) - full[S] for u, S in zip(v, sides)])
        slid = max(slid, abs(x[1]))
        turn = between(d, flat)
        for S in sides:
            goal = p[S] + on[k] * (frm + x @ ways + half[S] - p[S])
            end = Rotation.from_rotvec(turn.as_rotvec() * on[k]) * Rotation.from_matrix(base[k][0][at[S][2]])
            for _ in range(2):
                w = c.carry(k, w, S + "Hand", goal, end, axis[S])
            most[0] = max(most[0], np.linalg.norm(goal - p[S]))
        most[1] = max(most[1], on[k] * turn.magnitude())
    print("   overhead: the bar levelled by up to %.0f degrees, slid %.1f cm, the hands moved up to %.1f cm" % (math.degrees(most[1]), 100 * slid, 100 * most[0]))


def upright(fig, slug):
    c = Clip(fig, slug)
    if c.g["asset"].get("extras", {}).get("upright") == 2:
        print("%s: done already" % slug)
        return
    rest = fig.world({}, fig.T[fig.at[MX("Hips")]])[0][fig.at[MX("Spine2")]]
    need = np.array([max(too_far(fig, c.frame(k), rest, S) for S in ("Left", "Right")) for k in range(c.n)])
    need = np.minimum(spread(np.minimum(need, MOST), 2 * c.wide, c.closed), MOST)
    moved = 0.0
    for k in np.flatnonzero(need > 1e-4):
        w = c.frame(k)
        was = w[1][fig.at[MX("RightHand")]]
        side = Rotation.from_matrix(w[0][fig.at[MX("Hips")]] @ fig.world({}, fig.T[fig.at[MX("Hips")]])[0][fig.at[MX("Hips")]].T).apply([1, 0, 0])
        side[1] = 0  # level, so the bar stays so
        turn = lambda a: Rotation.from_rotvec(side / np.linalg.norm(side) * a)
        back = -TRUNK * need[k]
        for b in ("Spine", "Spine1", "Spine2"):
            w = c.turn(k, w, MX(b), turn(back / 3))
        w = c.turn(k, w, MX("Neck"), turn(-back / 2))
        w = c.turn(k, w, MX("Head"), turn(-back / 2))
        for S in ("Left", "Right"):
            w = c.turn(k, w, MX(S + "Arm"), turn(need[k]))  # against the trunk: what the trunk went back, and the rest
        moved = max(moved, np.linalg.norm(w[1][fig.at[MX("RightHand")]] - was))
    print("%s: shoulders brought in by up to %.0f degrees, the hands moved up to %.1f cm" % (slug, math.degrees(need.max()), 100 * moved))
    overhead(c, rest)
    c.g["asset"].setdefault("extras", {})["upright"] = 2
    c.write()


if __name__ == "__main__":
    FIG = Figure()
    for name in sys.argv[1:]:
        upright(FIG, name)
