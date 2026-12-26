"""Bring a bar held overhead back over the body where a capture carried it too far behind the head.

usage: tools/myo/.venv/bin/python tools/myo/upright_clip.py <slug> [...]   (snatch, overhead-squat)

Reads and rewrites tools/blender/out/clips/<slug>.glb, last of all. The captures sit in the squat with the trunk well
over and the arms straight up, or behind that: 55 to 65 degrees behind the line of the trunk, where a shoulder stops
near 35. The trunk sits up by some of what is too much and the arms come forward by the rest, so the bar stays about
where it was over the feet, the arms stay straight and the head goes on looking the same way. Both sides turn alike,
or the bar would tilt. A clip already done is left alone.
"""
import math, sys
import numpy as np
from scipy.spatial.transform import Rotation

from floor_clip import Clip, Figure, spread
from settle_clip import MX

BEHIND = math.radians(33)  # as far behind the trunk's line as a raised arm goes
MOST = math.radians(32)
TRUNK = 0.55  # the trunk's share; the arms take the rest
smooth = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


def too_far(fig, w, rest, S):
    """How far one arm has to come forward against the chest."""
    s, e = (w[1][fig.at[MX(S + b)]] for b in ("Arm", "ForeArm"))
    x, y, z = Rotation.from_matrix(w[0][fig.at[MX("Spine2")]] @ rest.T).inv().apply((e - s) / np.linalg.norm(e - s))
    r = math.hypot(y, z)
    raised = smooth((math.degrees(math.acos(np.clip(-y, -1, 1))) - 75) / 25)
    return raised * max(0.0, math.atan2(-z, y) - math.asin(min(1.0, math.sin(BEHIND) / max(r, 1e-6))))


def upright(fig, slug):
    c = Clip(fig, slug)
    if c.g["asset"].get("extras", {}).get("upright"):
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
    c.g["asset"].setdefault("extras", {})["upright"] = True
    c.write()


if __name__ == "__main__":
    FIG = Figure()
    for name in sys.argv[1:]:
        upright(FIG, name)
