"""Make a captured clip run round without a jump: cut it, let it go back the way it came, close it.

usage: tools/myo/.venv/bin/python tools/myo/loop_clip.py <slug> [...]

Reads and rewrites tools/blender/out/clips/<slug>.glb. The page plays every clip as a loop, so one that ends somewhere
else than it began snaps back once a round (four did, found 2026-12-24). LOOPS says for each:

- keep: the frames wanted, first and last; the rest goes;
- back: play this stretch again the other way round at the end, `quick` times as fast (the way out of a pose);
- step: over these frames (both feet are moving anyway) the body is carried to where the clip began, over the floor;
- close: the last so many frames ease into the first one. `both`: the first ones too, each half way to the other;
- stay: a climb held in place, the stairs going by under it instead (Scene.tsx's Stairs): what the body gains over the
  clip is taken away evenly, and it is raised by this much, to have steps below it;
- calm: a bone that jumps where two captures were joined: (frame, frames either side), eased across it.

Frames are the clip's own, before anything is cut. After it: floor_clip.py and plant_clip.py where they are wanted.
"""
import math, sys
import numpy as np
from scipy.spatial.transform import Rotation, Slerp

from floor_clip import Clip, Figure
from settle_clip import MX, save

LOOPS = {
    # the squat alone: the pick-up, the press and the setting down were nine of its eleven seconds, the bar askew
    "overhead-squat": {"keep": (173, 227), "close": 7, "both": True, "calm": {b: (174, 6) for b in ("Neck", "Head", "LeftArm", "LeftForeArm", "LeftHand", "RightArm", "RightForeArm", "RightHand")}},
    # ends as the bar is set down, not on the way back up; the split jerk had carried the lifter 14 cm back
    "clean-and-jerk": {"keep": (0, 382), "step": (262, 304), "close": 16},
    # up again the way it went down
    "plank": {"back": (0, 147), "quick": 1.3},
    # four steps, two of them under the climber
    "stairs": {"stay": 0.452, "close": 3},
    "wall-climb": {"close": 9, "both": True, "calm": {"Neck": (60, 8), "Head": (60, 8)}},
}
smooth = lambda x: x * x * (3 - 2 * x)


def between(a, b, f):
    """Quaternion rows a to b by f (a row each)."""
    a, b = Rotation.from_quat(a), Rotation.from_quat(b)
    return (Rotation.from_rotvec((b * a.inv()).as_rotvec() * np.asarray(f)[:, None]) * a).as_quat()


def loop(c, keep=None, back=None, quick=1.0, step=None, stay=None, close=0, both=False, calm=None):
    n, dt = c.n, (c.times[-1] - c.times[0]) / (c.n - 1)
    hips, rot = c.hips.copy(), {m: q.copy() for m, q in c.rot.items()}
    for bone, (at, w) in (calm or {}).items():
        q = rot[MX(bone)]
        a, b = at - w, at + w + 1
        # the jump shared out: what came before leans toward what follows, and the other way round
        jump = (Rotation.from_quat(q[at + 1]) * Rotation.from_quat(q[at]).inv()).as_rotvec()
        for k in range(a, b + 1):
            f = 0.5 * smooth((k - a) / (at + 0.5 - a)) if k <= at else -0.5 * smooth((b - k) / (b - at - 0.5))
            q[k] = (Rotation.from_rotvec(jump * f) * Rotation.from_quat(q[k])).as_quat()
    first, last = keep or (0, n - 1)
    u = c.fig.up[c.fig.at[MX("Hips")]]
    R, _, S = c.frame(first)
    world = lambda v: np.linalg.solve(S[u] * R[u], np.asarray(v, dtype=float))
    if step:
        a, b = step
        feet = [np.mean([c.frame(k)[1][c.fig.at[MX(S + "Foot")]] for S in ("Left", "Right")], 0) for k in (first, last)]
        off = world((feet[0] - feet[1]) * [1, 0, 1])
        for k in range(n):
            hips[k] += off * smooth(min(max((k - a) / (b - a), 0.0), 1.0))
    if stay is not None:
        i = c.fig.at[MX("Hips")]
        gain = (c.frame(last)[1][i] - c.frame(first)[1][i]) * [0, 1, 1]
        print("a clip's climb: rise %.4f, run %.4f" % (gain[1], gain[2]))
        for k in range(n):
            hips[k] += world([0, stay, 0]) - world(gain) * (k - first) / (last - first)
    ks = np.arange(first, last + 1, dtype=float)
    if back:
        a, b = back
        ret = np.linspace(b, a, int(round((b - a) / quick)) + 1)
        w = np.linspace(0, 1, 13)  # out of the hold's last frame into the frame it is left from
        ks = np.concatenate([ks, np.full(len(w) - 2, np.nan), ret])
    at = np.arange(n, dtype=float)
    ok = ~np.isnan(ks)
    out = {}
    for m, q in rot.items():
        v = np.empty((len(ks), 4))
        v[ok] = Slerp(at, Rotation.from_quat(q))(ks[ok]).as_quat()
        if not ok.all():
            v[~ok] = between(np.tile(q[last], (len(w) - 2, 1)), np.tile(q[back[1]], (len(w) - 2, 1)), smooth(w[1:-1]))
        out[m] = v
    h = np.empty((len(ks), 3))
    h[ok] = np.stack([np.interp(ks[ok], at, hips[:, i]) for i in range(3)], 1)
    if not ok.all():
        h[~ok] = hips[last] + smooth(w[1:-1])[:, None] * (hips[back[1]] - hips[last])
    if close:
        N = len(ks) - 1
        f = smooth(np.arange(close + 1) / close)  # 0 .. 1 over the last `close` frames
        tail, head = np.arange(N - close, N + 1), np.arange(close + 1)
        mix = 0.5 if both else 1.0
        for v in out.values():
            gap = (Rotation.from_quat(v[0]) * Rotation.from_quat(v[N]).inv()).as_rotvec()
            v[tail] = (Rotation.from_rotvec(gap * (mix * f)[:, None]) * Rotation.from_quat(v[tail])).as_quat()
            if both:
                v[head] = (Rotation.from_rotvec(gap * ((mix - 1) * f[::-1])[:, None]) * Rotation.from_quat(v[head])).as_quat()
        gap = h[0] - h[N]
        h[tail] += gap * (mix * f)[:, None]
        if both:
            h[head] += gap * ((mix - 1) * f[::-1])[:, None]
    c.hips, c.rot, c.n = h, out, len(ks)
    c.times = np.arange(len(ks)) * dt
    c.changed = set(out)
    if close:
        c.knees()  # an almost straight one can be averaged past straight


def main():
    fig = Figure()
    for slug in sys.argv[1:]:
        c = Clip(fig, slug)
        if c.g["asset"].get("extras", {}).get("looped"):
            print(slug, "is done already; convert it again to start over")
            continue
        was = c.n
        loop(c, **LOOPS[slug])
        c.g["asset"].setdefault("extras", {})["looped"] = True
        floored = c.g["asset"]["extras"].get("floored")
        # Every other track (scales, the other bones' places) still runs on the capture's own clock, and the page takes the
        # clip's length from the longest: a cut clip stood still for the rest of it. The page plays none of them.
        c.anim["channels"] = [x for x in c.anim["channels"] if any(x is y for y in c.ch.values())]
        c.write()
        if not floored:  # write() says it is
            c.g["asset"]["extras"].pop("floored")
            save(c.path, c.g, c.b)
        gap = max(math.degrees((Rotation.from_quat(q[-1]) * Rotation.from_quat(q[0]).inv()).magnitude()) for q in c.rot.values())
        print("%s: %d frames to %d, %.2f s; the ends %.1f degrees and %.1f cm apart; floored: %s" % (
            slug, was, c.n, c.times[-1], gap, 100 * np.linalg.norm(c.hips[-1] - c.hips[0]), bool(floored)))


if __name__ == "__main__":
    main()
