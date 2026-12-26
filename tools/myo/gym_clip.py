"""What designed_clip.py cannot say of a gym lift, since it does not turn the shoulder blades: the shoulders lifted in a
dumbbell shrug, and drawn back and down under a bar on the upper back.

usage: tools/myo/.venv/bin/python tools/myo/gym_clip.py [slug ...]   (dumbbell-shrug, back-squat, good-morning)

Reads and rewrites tools/blender/out/clips/<slug>.glb, after convert_clip.py and floor_clip.py: each collarbone turns
about the breastbone and takes the shoulder blade along (tools/blender/blade_bones.py), and the arm under it goes on
pointing as it did. The design starts the arms of a drawn-back pair
from where this puts them (its BLADES; keep the two the same), so the hands stay on the bar.
"""
import math, sys
import numpy as np
from scipy.spatial.transform import Rotation

from floor_clip import Clip, Figure
from settle_clip import MX

N = 96
SHRUG = math.radians(25)  # as high as the shoulders go
BLADE = 0.45  # in a shrug the blade mostly rises: this much of the collarbone's turn it does not make
BACK, DOWN = 25, 8  # degrees


def rep(t, there=0.42, held=0.5):
    """Up, held, and lowered, as src/lib/exercises/gym.ts says."""
    u = t / there if t < there else 1.0 if t < held else (1 - t) / (1 - held)
    return u * u * (3 - 2 * u)


def turned(slug, sx, t, chest):
    """A collarbone's turn in the world: the left's with sx 1, the right's with -1; `chest` how the chest is turned."""
    if slug == "dumbbell-shrug":
        return Rotation.from_rotvec([0, 0, sx * SHRUG * rep(t)])
    q = Rotation.from_euler("y", sx * BACK, degrees=True) * Rotation.from_euler("z", -sx * DOWN, degrees=True)
    return chest * q * chest.inv()


def new_bone(c, name, parent):
    """A track for a bone the clip does not have, at rest."""
    c.rot[name] = np.tile([0.0, 0.0, 0.0, 1.0], (c.n, 1))
    c.g["nodes"].append({"name": name, "translation": [float(v) for v in c.fig.T[c.fig.at[name]]]})
    next(x for x in c.g["nodes"] if x.get("name") == parent).setdefault("children", []).append(len(c.g["nodes"]) - 1)
    channel = {"sampler": 0, "target": {"node": len(c.g["nodes"]) - 1, "path": "rotation"}}
    c.anim["channels"].append(channel)
    c.ch[(name, "rotation")] = channel


def shoulders(fig, slug):
    c = Clip(fig, slug)
    if c.g["asset"].get("extras", {}).get("shrugged"):
        raise SystemExit("done already; convert it again to start over")
    if c.n < N:  # nothing moved, so the export kept only the ends
        c.times = np.linspace(c.times[0], c.times[-1], N + 1)
        c.rot = {b: np.tile(q[0], (N + 1, 1)) for b, q in c.rot.items()}
        c.hips, c.n = np.tile(c.hips[0], (N + 1, 1)), N + 1
        c.changed = set(c.rot)
    spine = fig.at[MX("Spine2")]
    rest = fig.world({}, fig.T[fig.at[MX("Hips")]])[0][spine]
    moved = []
    if slug == "dumbbell-shrug":
        for S in ("Left", "Right"):
            new_bone(c, MX(S + "Blade"), MX(S + "Shoulder"))
    for k in range(c.n):
        w = c.frame(k)
        was, chest = w[1][fig.at[MX("RightArm")]], Rotation.from_matrix(w[0][spine] @ rest.T)
        for S, sx in (("Left", 1.0), ("Right", -1.0)):
            q = turned(slug, sx, k / (c.n - 1), chest)
            w = c.turn(k, c.frame(k), MX(S + "Shoulder"), q)
            w = c.turn(k, w, MX(S + "Arm"), q.inv())
            if slug == "dumbbell-shrug":
                w = c.turn(k, w, MX(S + "Blade"), Rotation.from_rotvec(-BLADE * q.as_rotvec()))
        moved.append(np.linalg.norm(w[1][fig.at[MX("RightArm")]] - was))
    print("%s: shoulders moved up to %.1f cm" % (slug, 100 * max(moved)))
    c.g["asset"].setdefault("extras", {})["shrugged"] = True
    c.write()


if __name__ == "__main__":
    FIG = Figure()
    for name in sys.argv[1:] or ["dumbbell-shrug"]:
        shoulders(FIG, name)
