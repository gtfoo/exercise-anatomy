"""Put a climber's hands and feet on holds on one wall, and keep them there until they let go.

usage: tools/myo/.venv/bin/python tools/myo/climb_clip.py

Reads and rewrites tools/blender/out/clips/wall-climb.glb, after loop_clip.py. The two captured clips had been acted
in the air: a hand or a foot meant to be holding drifted by up to 20 cm, the hands held on 30 cm nearer than the feet
stood, and the second clip began 8 cm further on than the first ended. No wall fitted that (owner, 2026-12-24: "the
model isn't holding onto the holds properly"). HOLDS says where each limb holds and from when to when (fractions of the
clip; past 1 it runs on through the loop); the page draws the same holds and closes the hands on them
(src/lib/exercises/wall-climb.ts). In between a limb travels as captured, and the body gives way only where an arm or a
leg would not reach.
"""
import json, math, os
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation

from floor_clip import LIMBS, Clip, Figure
from plant_clip import ball, bends, smooth
from settle_clip import MX, between

HERE = os.path.dirname(os.path.abspath(__file__))
FACE = 0.50  # the wall
BAR, STEP = FACE - 0.085, FACE - 0.075  # what the fingers close round; the ball of the foot, the toes just short of the wall
HOLDS = {
    "LeftHand": [(0.97, 1.02, (0.30, 1.30, BAR)), (0.18, 0.85, (0.33, 2.40, BAR))],
    "RightHand": [(0.69, 1.31, (0.00, 1.90, BAR)), (0.44, 0.56, (-0.12, 2.99, BAR))],
    "LeftFoot": [(0.70, 1.29, (0.24, 0.58, STEP)), (0.43, 0.565, (0.26, 1.82, STEP))],
    "RightFoot": [(0.98, 1.01, (-0.05, 0.0, 0.28)), (0.165, 0.835, (-0.06, 1.20, STEP))],
}
FORWARD = -0.02  # the whole body toward the wall
KNEE_OUT = math.radians(46)  # a well bent knee turned out, clear of the wall, as climbers stand
PITCH = np.radians([-28, 22])  # a foot on a hold: the toes no further down or up than this


def main():
    fig = Figure()
    c = Clip(fig, "wall-climb")
    if c.g["asset"].get("extras", {}).get("planted"):
        raise SystemExit("wall-climb is done already; loop it again to start over")
    n, N = c.n, c.n - 1
    # the second clip begins where the first ended
    j = N // 2
    step = c.hips[j + 1] - c.hips[j] - (c.hips[j] - c.hips[j - 1] + c.hips[j + 2] - c.hips[j + 1]) / 2
    for k in range(j + 1, n):
        c.hips[k] -= step * (1 - smooth((k - j - 1) / (n - j - 2)))
    c.hips += np.array([0, 0, FORWARD]) / fig.S[fig.up[fig.at[MX("Hips")]]]
    base = [c.frame(k) for k in range(n)]
    grips = json.load(open(os.path.join(HERE, "..", "..", "src", "lib", "grips.json")))["handle"]
    aims, turns, held, axis = {}, {}, {}, {}
    for limb, spots in HOLDS.items():
        i, S = fig.at[LIMBS[limb][2]], limb[:-4]
        hand = limb.endswith("Hand")
        R = Rotation.from_matrix(np.array([w[0][i] for w in base]))
        at = np.array(grips[S]["point"]) if hand else ball(fig, S)
        now = np.array([w[1][i] for w in base]) + R.apply(at)
        on, off = np.zeros(n), np.zeros((n, 3))
        spans = sorted((int(round(a * N)), int(round(b * N)), np.array(p)) for a, b, p in spots)
        spans = [(a - N * m, b - N * m, p) for a, b, p in spans for m in (1, 0, -1)]
        spans.sort(key=lambda s: s[0])
        ease = 0.035 * N
        for k in range(n):
            inside = [p for a, b, p in spans if a <= k <= b]
            if inside:
                on[k], off[k] = 1, inside[0] - now[k]
                continue
            A, B = max((s for s in spans if s[1] < k), key=lambda s: s[1]), min((s for s in spans if s[0] > k), key=lambda s: s[0])
            s = smooth((k - A[1]) / (B[0] - A[1]))
            off[k] = (A[2] - now[A[1] % N]) * (1 - s) + (B[2] - now[B[0] % N]) * s
            on[k] = max(smooth(max(0, 1 - (k - A[1]) / ease)), smooth(max(0, 1 - (B[0] - k) / ease)))
        # how it is turned: a hand with its grip along the hold, a foot not tipped far
        new = []
        for k in range(n):
            if hand:
                thumb = R[k].apply(np.array(grips[S]["axis"]))
                q = between(thumb, np.array([-1.0 if S == "Left" else 1.0, 0, 0]))
            else:
                w = base[k]
                d = w[1][fig.at[MX(S + "ToeBase")]] - w[1][i]
                tip = math.atan2(d[1], math.hypot(d[0], d[2])) - FLAT[S]
                side = np.cross([0, 1, 0], d)
                q = Rotation.from_rotvec(side / np.linalg.norm(side) * (tip - np.clip(tip, *PITCH)))
            new.append((Rotation.from_rotvec(q.as_rotvec() * on[k]) * R[k]).as_quat())
        turns[limb] = Rotation.from_quat(np.array(new))
        aims[limb] = now + off - turns[limb].apply(at)
        held[limb], axis[limb] = on, bends(fig, base, limb)
    # the body gives way where a limb would not reach
    pull = np.zeros((n, 3))
    for it in range(60):
        want, count = np.zeros((n, 3)), np.zeros(n)
        for k in range(n):
            for limb in HOLDS:
                if held[limb][k] < 0.999:
                    continue
                s, e, f = (base[k][1][fig.at[b]] for b in LIMBS[limb])
                far = aims[limb][k] - s - pull[k]
                d, full = np.linalg.norm(far), 0.985 * (np.linalg.norm(e - s) + np.linalg.norm(f - e))
                if d > full:
                    want[k] += far / d * (d - full) * 0.7
        pull[:N] = pull[:N] + want[:N]
        if it < 54:
            pull[:N] = gaussian_filter1d(pull[:N], 2.5, axis=0, mode="wrap")
        pull[N] = pull[0]
    u = fig.up[fig.at[MX("Hips")]]
    for k in range(n):
        c.hips[k] += np.linalg.solve(base[k][2][u] * base[k][0][u], pull[k])
    for k in range(n):
        for S in ("Left", "Right"):  # no foot under the floor
            c.carry(k, c.frame(k), S + "Foot", aims[S + "Foot"][k], turns[S + "Foot"][k], axis[S + "Foot"])
    low = c.lows()
    for S in ("Left", "Right"):
        aims[S + "Foot"][:, 1] += np.maximum(0, -low[S + "Foot"])
    short = {}
    for k in range(n):
        for limb in HOLDS:
            for _ in range(2):
                c.carry(k, c.frame(k), limb, aims[limb][k], turns[limb][k], axis[limb])
        for S, side in (("Left", 1), ("Right", -1)):
            w = c.frame(k)
            hip, knee, foot = (w[1][fig.at[b]] for b in LIMBS[S + "Foot"])
            bent = math.degrees(math.acos(np.clip((knee - hip) @ (foot - knee) / np.linalg.norm(knee - hip) / np.linalg.norm(foot - knee), -1, 1)))
            line = (foot - hip) / np.linalg.norm(foot - hip)
            out = np.cross(line, knee - hip)
            way = side * np.clip(out[0] / max(np.linalg.norm(out), 1e-6) / 0.5, -1, 1) * held[S + "Foot"][k]  # none left once it points out
            w = c.turn(k, w, LIMBS[S + "Foot"][0], Rotation.from_rotvec(line * way * KNEE_OUT * smooth(np.clip((bent - 12) / 45, 0, 1))))
            c.turn(k, w, LIMBS[S + "Foot"][2], turns[S + "Foot"][k] * Rotation.from_matrix(w[0][fig.at[LIMBS[S + "Foot"][2]]]).inv())
        w = c.frame(k)
        for limb in HOLDS:
            if held[limb][k] > 0.999:
                short[limb] = max(short.get(limb, 0), 100 * float(np.linalg.norm(w[1][fig.at[LIMBS[limb][2]]] - aims[limb][k])))
    print("the body gave way by up to %.1f cm; off the holds by up to" % (100 * np.linalg.norm(pull, axis=1).max()), {k: round(v, 1) for k, v in short.items()})
    c.g["asset"].setdefault("extras", {})["planted"] = True
    c.write()


def flat(fig, S):
    """The pitch of the ankle-to-toe line with the foot flat."""
    _, T, _ = fig.world({}, fig.T[fig.at[MX("Hips")]])
    d = T[fig.at[MX(S + "ToeBase")]] - T[fig.at[MX(S + "Foot")]]
    return math.atan2(d[1], math.hypot(d[0], d[2]))


if __name__ == "__main__":
    FLAT = {S: flat(Figure(), S) for S in ("Left", "Right")}
    main()
