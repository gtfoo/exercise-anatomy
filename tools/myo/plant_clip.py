"""Hold the hands and feet of a captured clip still while they are down, and lift them when they travel.

usage: tools/myo/.venv/bin/python tools/myo/plant_clip.py <slug> [...]

Reads and rewrites tools/blender/out/clips/<slug>.glb, after floor_clip.py. A capture lets hands and feet skate over
the floor. PLANTS says when each one is down (fractions of the clip; past 1 it runs on through the loop). There it
stays at the middle of where the capture had it, on the floor: a foot by its ball, so the heel may still roll, a hand
by its wrist, the palm still. Between two such spots it goes over the floor in an arc, or, if the capture lifts it
well clear, as captured. The body keeps its movement and gives way only where an arm or a leg would not reach.
"""
import math, os, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation, Slerp

from floor_clip import LIMBS, Clip, Figure
from settle_clip import MX, unit

# slug: how high a step or a jump goes, then where each limb is down
PLANTS = {
    "side-plank": (0.0, {"LeftHand": [(0, 1)]}),
    # the right foot steps back, both hands come down, the left foot follows
    "plank": (0.07, {"LeftFoot": [(0, 0.33), (0.41, 1)], "RightFoot": [(0, 0.08), (0.19, 1)], "LeftHand": [(0.275, 1)], "RightHand": [(0.2, 1)]}),
    # the hands are down before the feet jump back, and until they have jumped in
    "burpee": (0.10, {"LeftFoot": [(0.235, 0.39), (0.575, 0.775), (0.9, 1.13)], "RightFoot": [(0.235, 0.39), (0.575, 0.775), (0.9, 1.13)],
                      "LeftHand": [(0.765, 1.235)], "RightHand": [(0.765, 1.235)]}),
    "overhead-squat": (0.0, {"LeftFoot": [(0, 1)], "RightFoot": [(0, 1)]}),
    "kettlebell-swing": (0.0, {"LeftFoot": [(0, 1)], "RightFoot": [(0, 1)]}),
    "snatch": (0.0, {"LeftFoot": [(0, 1)], "RightFoot": [(0, 1)]}),
    # a hand, then a foot, in to the pike and out again
    "pike-walk": (0.04, {"LeftHand": [(0.13, 0.25), (0.305, 0.63), (0.70, 0.825), (0.87, 1.085)], "RightHand": [(0.215, 0.34), (0.39, 0.52), (0.61, 0.73), (0.785, 1.165)],
                         "LeftFoot": [(0.175, 0.28), (0.365, 0.58), (0.665, 0.765), (0.84, 1.105)], "RightFoot": [(0.265, 0.665), (0.75, 0.855), (0.925, 1.185)]}),
}
BALL_AHEAD = 0.13  # the ball of the foot in front of the ankle, the foot flat
smooth = lambda x: x * x * (3 - 2 * x)


def ball(fig, S):
    """The ball of the foot in the foot bone's own frame, from the figure standing."""
    R, T, _ = fig.world({}, fig.T[fig.at[MX("Hips")]])
    i, toe = fig.at[MX(S + "Foot")], fig.at[MX(S + "ToeBase")]
    way = (T[toe] - T[i]) * [1, 0, 1]
    floor = fig.low((R, T, np.array(_)), (S + "Foot",))[S + "Foot"]
    p = T[i] + way / np.linalg.norm(way) * BALL_AHEAD
    p[1] = floor
    return R[i].T @ (p - T[i])


def bends(fig, base, limb):
    """What a knee or an elbow bends about, in the upper bone's frame, from the frames where it is well bent."""
    a, m, b = (fig.at[x] for x in LIMBS[limb])
    h = np.array([R[a].T @ np.cross(T[m] - T[a], T[b] - T[m]) for R, T, _ in base])
    size = np.linalg.norm(h, axis=1)
    return unit(h[size >= np.quantile(size, 0.8)].sum(0))


def plan(xz, low, R, spots, height, N, closed, hand):
    """Where one limb goes: its place over the floor, its height off it, how it is turned."""
    n = len(xz)
    goal, up, turn = xz.copy(), low.copy(), R.as_quat()
    down = np.zeros(n, bool)  # on the floor or stepping: the body follows
    at = lambda t: int(round(t * N))
    held = []
    for a, b in spots:
        ks = np.array([k % N if closed else k for k in range(at(a), at(b) + 1)])
        still = ks[low[ks] < 0.012] if np.any(low[ks] < 0.012) else ks
        held.append((at(a), at(b), xz[ks].mean(0), R[still].mean()))
        goal[ks], up[ks], down[ks] = held[-1][2], 0.0, True
        if hand:
            turn[ks] = held[-1][3].as_quat()
    gaps = [(held[i], held[i + 1]) for i in range(len(held) - 1)]
    if closed:
        a = held[0]
        gaps.append((held[-1], (a[0] + N, a[1] + N, a[2], a[3])))
    else:
        gaps += [(None, held[0]), (held[-1], None)]
    for A, B in gaps:
        a, b = A[1] if A else -1, B[0] if B else n
        ks = list(range(a + 1, b))
        if not ks:
            continue
        ix = [k % N if closed else k for k in ks]
        reach = max(1.0, min(0.12 * N, (b - a) / 2))  # how long before and after a spot its pull is felt
        step = A and B and low[ix].max() < 0.10
        for k, j in zip(ks, ix):
            wa, wb = (smooth(max(0.0, 1 - (k - a) / reach)) if A else 0.0), (smooth(max(0.0, 1 - (b - k) / reach)) if B else 0.0)
            if step:
                down[j] = True
                s = (k - a) / (b - a)
                arc = math.sin(math.pi * s)
                goal[j] = A[2] + (B[2] - A[2]) * smooth(s)
                up[j] = max(low[j] * math.sqrt(arc), height * arc)
            else:
                goal[j] = xz[j] + (wa * (A[2] - xz[a % n]) if A else 0) + (wb * (B[2] - xz[b % N if closed else b]) if B else 0)
                up[j] = max(0.0, low[j] - (wa * low[a % n] if A else 0) - (wb * low[b % N if closed else b] if B else 0))
            if hand:
                for w, P in ((wa, A), (wb, B)):
                    if w > 0:
                        now = Rotation.from_quat(turn[j])
                        turn[j] = (Rotation.from_rotvec((P[3] * now.inv()).as_rotvec() * w) * now).as_quat()
    if closed:
        goal[N], up[N], turn[N], down[N] = goal[0], up[0], turn[0], down[0]
    return goal, up, Rotation.from_quat(turn), down


def plant(c, height, plants):
    fig, n, N = c.fig, c.n, c.n - 1
    mode = "wrap" if c.closed else "nearest"
    base, low = [c.frame(k) for k in range(n)], c.lows()
    own = {S + "Foot": ball(fig, S) for S in ("Left", "Right")}
    ways, tall, axis = {}, {}, {limb: bends(fig, base, limb) for limb in plants}
    for limb, spots in plants.items():
        i = fig.at[LIMBS[limb][2]]
        R = Rotation.from_matrix(np.array([w[0][i] for w in base]))
        arm = own.get(limb, np.zeros(3))
        point = np.array([w[1][i] for w in base]) + R.apply(arm)
        goal, up, turn, down = plan(point[:, [0, 2]], low[limb], R, spots, height, N, c.closed, limb.endswith("Hand"))
        ways[limb] = goal, up, turn, down, arm
        tall[limb] = point[:, 1] + up - low[limb]
    hips = c.hips.copy()
    rot = {m: q.copy() for m, q in c.rot.items()}
    for last in range(4):
        # the body gives way where a limb does not reach
        c.hips, c.rot = hips.copy(), {m: q.copy() for m, q in rot.items()}
        aim = {limb: np.c_[g[:, 0], tall[limb], g[:, 1]] - t.apply(arm) for limb, (g, _, t, _, arm) in ways.items()}
        pull = np.zeros((n, 3))
        for _ in range(12):
            for k in range(n):
                for limb in ways:
                    if not ways[limb][3][k]:
                        continue
                    s, e, f = (base[k][1][fig.at[b]] for b in LIMBS[limb])
                    far = aim[limb][k] - s - pull[k]
                    d, full = np.linalg.norm(far), 0.992 * (np.linalg.norm(e - s) + np.linalg.norm(f - e))
                    full = max(full, min(np.linalg.norm(f - s), 0.9985 / 0.992 * full))  # as straight as the capture had it
                    if d > full:
                        pull[k] += far / d * (d - full) * 0.6
            pull[:N] = gaussian_filter1d(pull[:N], 2.0, axis=0, mode=mode) if _ < 9 else pull[:N]
            pull[N] = pull[0] if c.closed else pull[N]
        u = fig.up[fig.at[MX("Hips")]]
        for k in range(n):
            c.hips[k] += np.linalg.solve(base[k][2][u] * base[k][0][u], pull[k])
            for limb in ways:
                for _ in range(2):  # the second time for what bending about the joint's own axis left over
                    c.carry(k, c.frame(k), limb, aim[limb][k], ways[limb][2][k], axis[limb])
        now = c.lows()
        for limb in ways:
            tall[limb] += ways[limb][1] - now[limb]
    print("   the body gave way by up to %.1f cm" % (100 * np.linalg.norm(pull, axis=1).max()), flush=True)


def main():
    fig = Figure()
    for slug in sys.argv[1:]:
        c = Clip(fig, slug)
        if c.g["asset"].get("extras", {}).get("planted"):
            print(slug, "is done already; convert and floor it again to start over")
            continue
        print(slug, flush=True)
        plant(c, *PLANTS[slug])
        c.g["asset"].setdefault("extras", {})["planted"] = True
        c.write()


if __name__ == "__main__":
    main()
