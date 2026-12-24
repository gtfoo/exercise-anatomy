"""The shoulders lifted in a dumbbell shrug, which designed_clip.py cannot say: it does not turn the shoulder blades.

usage: tools/myo/.venv/bin/python tools/myo/gym_clip.py

Reads and rewrites tools/blender/out/clips/dumbbell-shrug.glb, after convert_clip.py and floor_clip.py: each collarbone
turns up from the breastbone, and the arm under it goes on hanging as it did.
"""
import math
import numpy as np
from scipy.spatial.transform import Rotation

from floor_clip import Clip, Figure
from settle_clip import MX

N = 96
SHRUG = math.radians(25)  # as high as the shoulders go


def rep(t, there=0.42, held=0.5):
    """Up, held, and lowered, as src/lib/exercises/gym.ts says."""
    u = t / there if t < there else 1.0 if t < held else (1 - t) / (1 - held)
    return u * u * (3 - 2 * u)


fig = Figure()
c = Clip(fig, "dumbbell-shrug")
if c.g["asset"].get("extras", {}).get("shrugged"):
    raise SystemExit("done already; convert it again to start over")
if c.n < N:  # nothing moved, so the export kept only the ends
    c.times = np.linspace(c.times[0], c.times[-1], N + 1)
    c.rot = {b: np.tile(q[0], (N + 1, 1)) for b, q in c.rot.items()}
    c.hips, c.n = np.tile(c.hips[0], (N + 1, 1)), N + 1
    c.changed = set(c.rot)
high = []
for k in range(c.n):
    for S, sx in (("Left", 1.0), ("Right", -1.0)):
        q = Rotation.from_rotvec([0, 0, sx * SHRUG * rep(k / (c.n - 1))])
        w = c.turn(k, c.frame(k), MX(S + "Shoulder"), q)
        w = c.turn(k, w, MX(S + "Arm"), q.inv())
    high.append(w[1][fig.at[MX("RightArm")]][1])
print("dumbbell-shrug: shoulders up %.1f cm" % (100 * (max(high) - high[0])))
c.g["asset"].setdefault("extras", {})["shrugged"] = True
c.write()
