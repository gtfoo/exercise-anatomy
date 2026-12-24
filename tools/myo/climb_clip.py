"""Put a climber's hands and feet on holds on one wall, and keep them there until they let go.

usage: tools/myo/.venv/bin/python tools/myo/climb_clip.py <slug> ...

Reads and rewrites tools/blender/out/clips/<slug>.glb. src/lib/holds.json says where each limb holds and from when to
when (fractions of the clip; past 1 it runs on through the loop); the page draws the same holds and closes the hands on
them. In between a limb travels as it did, and the body gives way only where an arm or a leg would not reach.

A designed climb (designed_clip.py's CLIMBS) is close already. wall-climb, after loop_clip.py, is two captured clips acted
in the air: a hand or a foot meant to be holding drifted by up to 20 cm, the hands held on 30 cm nearer than the feet
stood, and the second clip began 8 cm further on than the first ended (owner, 2026-12-24: "the model isn't holding onto
the holds properly").
"""
import json, math, os, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation

from floor_clip import LIMBS, Clip, Figure
from plant_clip import ball, bends, smooth
from settle_clip import MX, between

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "..", "src", "lib")
CAPTURED = {"wall-climb"}
FORWARD = -0.02  # the whole body toward the wall
KNEE_OUT = math.radians(46)  # a well bent knee turned out, clear of the wall, as climbers stand
PITCH = np.radians([-28, 22])  # a foot on a hold: the toes no further down or up than this
# the back of the heel and the top of the forefoot from the ankle, the foot flat and pointing ahead (designed_clip.py's SOLE)
ON_FOOT = {"heel": np.array([0.0, -0.05, -0.045]), "top": np.array([0.0, -0.02, 0.10])}


def on_foot(fig, S, part):
    """The heel's back or the forefoot's top in the foot bone's own frame, from the figure standing."""
    R, T, _ = fig.world({}, fig.T[fig.at[MX("Hips")]])
    i, toe = fig.at[MX(S + "Foot")], fig.at[MX(S + "ToeBase")]
    way = (T[toe] - T[i]) * [1, 0, 1]
    way /= np.linalg.norm(way)
    return R[i].T @ (way * ON_FOOT[part][2] + [0, ON_FOOT[part][1], 0])


def climb(fig, slug):
    holds = {}
    for h in json.load(open(os.path.join(SRC, "holds.json")))[slug]:
        holds.setdefault(h["limb"], []).append((h["from"], h["to"], np.array(h["at"], float), h.get("part"), h.get("grip") and (h["grip"], h["into"], h["press"])))
    captured = slug in CAPTURED
    c = Clip(fig, slug)
    if c.g["asset"].get("extras", {}).get("planted"):
        raise SystemExit(slug + " is done already; convert it again to start over")
    n, N = c.n, c.n - 1
    if captured:  # the second clip begins where the first ended
        j = N // 2
        step = c.hips[j + 1] - c.hips[j] - (c.hips[j] - c.hips[j - 1] + c.hips[j + 2] - c.hips[j + 1]) / 2
        for k in range(j + 1, n):
            c.hips[k] -= step * (1 - smooth((k - j - 1) / (n - j - 2)))
        c.hips += np.array([0, 0, FORWARD]) / fig.S[fig.up[fig.at[MX("Hips")]]]
    base = [c.frame(k) for k in range(n)]
    grips = json.load(open(os.path.join(SRC, "grips.json")))
    aims, turns, held, axis = {}, {}, {}, {}
    for limb, spots in holds.items():
        i, S = fig.at[LIMBS[limb][2]], limb[:-4]
        hand = limb.endswith("Hand")
        R = Rotation.from_matrix(np.array([w[0][i] for w in base]))
        palm = any(part == "palm" for *_, part, _ in spots)  # pressing on an edge: the wrist is what is placed
        if palm:  # the fingers flat as in the captured push-up: a designed hand's droop, and stood it on its fingertips
            for bone, q in Clip(fig, "push-up").rot.items():
                if MX(limb) in bone and bone != MX(limb):
                    c.rot[bone] = np.tile(q[0], (n, 1))
                    c.changed.add(bone)
        point = lambda part, grip: np.zeros(3) if palm else np.array(grips[grip[0] if grip else "handle"][S]["point"]) if hand else on_foot(fig, S, part) if part in ON_FOOT else ball(fig, S)
        wrist = np.array([w[1][i] for w in base])
        on, off, shape = np.zeros(n), np.zeros((n, 3)), {}
        spans = [(int(round(a * N)) - N * m, int(round(b * N)) - N * m, (p, point(part, grip), grip)) for a, b, p, part, grip in spots for m in (1, 0, -1)]
        spans.sort(key=lambda s: s[0])
        ease = (0.035 if captured else 0.09) * N
        for k in range(n):
            inside = [s for s in spans if s[0] <= k <= s[1]]
            if inside:
                on[k], shape[k] = 1, inside[0][2][2]
                continue
            A, B = max((s for s in spans if s[1] < k), key=lambda s: s[1]), min((s for s in spans if s[0] > k), key=lambda s: s[0])
            on[k] = max(smooth(max(0, 1 - (k - A[1]) / ease)), smooth(max(0, 1 - (B[0] - k) / ease)))
            shape[k] = (A if k - A[1] < B[0] - k else B)[2][2]
        # how it is turned: a hand with its grip along the hold, a foot not tipped far
        new = []
        for k in range(n):
            if palm:
                q = Rotation.identity()
            elif hand and shape[k]:  # a climbing grip fixes the whole hand
                name, into, press = shape[k]
                z = np.array(into, float) / np.linalg.norm(into)
                p = np.array(press, float) - np.dot(press, z) * z
                p /= np.linalg.norm(p)
                own = np.column_stack([grips[name][S][v] for v in ("into", "press", "axis")])
                q = Rotation.from_matrix(np.column_stack([z, p, np.cross(z, p) * (-1 if S == "Left" else 1)]) @ own.T) * R[k].inv()
            elif hand:
                thumb = R[k].apply(np.array(grips["handle"][S]["axis"]))
                q = between(thumb, np.array([-1.0 if S == "Left" else 1.0, 0, 0]))
            elif not captured:
                q = Rotation.identity()
            else:
                w = base[k]
                d = w[1][fig.at[MX(S + "ToeBase")]] - w[1][i]
                tip = math.atan2(d[1], math.hypot(d[0], d[2])) - FLAT[S]
                side = np.cross([0, 1, 0], d)
                q = Rotation.from_rotvec(side / np.linalg.norm(side) * (tip - np.clip(tip, *PITCH)))
            new.append((Rotation.from_rotvec(q.as_rotvec() * on[k]) * R[k]).as_quat())
        turns[limb] = Rotation.from_quat(np.array(new))
        # how far each hold is from where the limb was, eased from one to the next while it travels
        miss = lambda k, hold: hold[0] - turns[limb][k % N].apply(hold[1]) - wrist[k % N]
        for k in range(n):
            inside = [hold for a, b, hold in spans if a <= k <= b]
            if inside:
                off[k] = inside[0][0] - turns[limb][k].apply(inside[0][1]) - wrist[k]
                continue
            A, B = max((s for s in spans if s[1] < k), key=lambda s: s[1]), min((s for s in spans if s[0] > k), key=lambda s: s[0])
            s = smooth((k - A[1]) / (B[0] - A[1]))
            off[k] = miss(A[1], A[2]) * (1 - s) + miss(B[0], B[2]) * s
        aims[limb] = wrist + off
        held[limb], axis[limb] = on, bends(fig, base, limb)
    # the body gives way where a limb would not reach
    pull = np.zeros((n, 3))
    for it in range(60):
        want, count = np.zeros((n, 3)), np.zeros(n)
        for k in range(n):
            for limb in holds:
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
    feet = [S for S in ("Left", "Right") if S + "Foot" in holds]
    for k in range(n):
        for S in feet:  # no foot under the floor
            c.carry(k, c.frame(k), S + "Foot", aims[S + "Foot"][k], turns[S + "Foot"][k], axis[S + "Foot"])
    low = c.lows()
    for S in feet:
        aims[S + "Foot"][:, 1] += np.maximum(0, -low[S + "Foot"])
    short = {}
    for k in range(n):
        for limb in holds:
            for _ in range(2):
                c.carry(k, c.frame(k), limb, aims[limb][k], turns[limb][k], axis[limb])
        for S, side in (("Left", 1), ("Right", -1)) if captured else ():
            w = c.frame(k)
            hip, knee, foot = (w[1][fig.at[b]] for b in LIMBS[S + "Foot"])
            bent = math.degrees(math.acos(np.clip((knee - hip) @ (foot - knee) / np.linalg.norm(knee - hip) / np.linalg.norm(foot - knee), -1, 1)))
            line = (foot - hip) / np.linalg.norm(foot - hip)
            out = np.cross(line, knee - hip)
            way = side * np.clip(out[0] / max(np.linalg.norm(out), 1e-6) / 0.5, -1, 1) * held[S + "Foot"][k]  # none left once it points out
            w = c.turn(k, w, LIMBS[S + "Foot"][0], Rotation.from_rotvec(line * way * KNEE_OUT * smooth(np.clip((bent - 12) / 45, 0, 1))))
            c.turn(k, w, LIMBS[S + "Foot"][2], turns[S + "Foot"][k] * Rotation.from_matrix(w[0][fig.at[LIMBS[S + "Foot"][2]]]).inv())
        w = c.frame(k)
        for limb in holds:
            if held[limb][k] > 0.999:
                short[limb] = max(short.get(limb, 0), 100 * float(np.linalg.norm(w[1][fig.at[LIMBS[limb][2]]] - aims[limb][k])))
    print(slug + ": the body gave way by up to %.1f cm; off the holds by up to" % (100 * np.linalg.norm(pull, axis=1).max()), {k: round(v, 1) for k, v in short.items()})
    c.g["asset"].setdefault("extras", {})["planted"] = True
    c.write()


def flat(fig, S):
    """The pitch of the ankle-to-toe line with the foot flat."""
    _, T, _ = fig.world({}, fig.T[fig.at[MX("Hips")]])
    d = T[fig.at[MX(S + "ToeBase")]] - T[fig.at[MX(S + "Foot")]]
    return math.atan2(d[1], math.hypot(d[0], d[2]))


if __name__ == "__main__":
    FIG = Figure()
    FLAT = {S: flat(FIG, S) for S in ("Left", "Right")}
    for name in sys.argv[1:]:
        climb(FIG, name)
