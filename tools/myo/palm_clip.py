"""Lay a designed clip's hands flat on what they press.

usage: tools/myo/.venv/bin/python tools/myo/palm_clip.py <slug> [...]

Reads and rewrites tools/blender/out/clips/<slug>.glb, last of the clip tools. A designed pose turns the hand as a whole
and leaves the fingers with the droop they were modelled in, so a hand set "flat" stood on its fingertips with the wrist
9 cm up, where a captured push-up has it at 5 (owner, 2026-12-24). Wherever a palm is down, the fingers here take
grips.json's `flat` (fit_grip.py), the hand is levelled and the wrist comes down until the palm touches as the fingertips
did; a hand leaving the floor goes back to the clip's own. An arm that would not reach takes the body with it: tipped
about the hips where the legs or the pelvis are down, the hips following only along the trunk (a downward dog's arms run
in line with it) and only while they are off the floor, and the feet staying put; and lowered whole where only the hands are down. What is still
missing the shoulder blade gives, and an elbow that would go into the floor turns up out of it.
"""
import json, math, os, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation

from floor_clip import LIMBS, Clip, Figure
from plant_clip import bends, smooth
from settle_clip import MX, between

HERE = os.path.dirname(os.path.abspath(__file__))
FLAT = json.load(open(os.path.join(HERE, "..", "..", "src", "lib", "grips.json")))["flat"]
TOP = {"scale-pose": 0.133, "one-arm-dumbbell-row": 0.405, "bench-dip": 0.42, "incline-push-up": 0.42}  # what the hands press, if not the floor
AHEAD = {"shoulder-tap": 0.055}  # hands set down this much further ahead, under the shoulders: the wrists bent back past what they can
NEAR = (0.02, 0.07)  # a hand this near it is down; this far, in the air
# Elbows turned out by this many degrees once they bend, about the line from shoulder to hand: with the hands together
# under the chest the palms go flat only by turning the forearm further than it can.
OUTWARD = {"diamond-push-up": 22.0}
BLADE = math.radians(16)  # as far as a shoulder blade is moved
FACING = (0.55, 0.85)  # how squarely the palm faces it


def lay(fig, slug):
    c = Clip(fig, slug)
    REST = fig.world({}, fig.T[fig.at[MX("Hips")]])
    if c.g["asset"].get("extras", {}).get("palms"):
        raise SystemExit(slug + " is done already; convert it again to start over")
    n, top = c.n, TOP.get(slug, 0.0)
    base = [c.frame(k) for k in range(n)]
    ease = lambda v: gaussian_filter1d(np.array(v, float), 1.5, axis=0, mode="wrap" if c.closed else "nearest")
    unit = lambda v: v / np.linalg.norm(v)
    on, aims, ends, before = {}, {}, {}, {}
    for S in ("Left", "Right"):
        limb, i = S + "Hand", fig.at[MX(S + "Hand")]
        press, into = np.array(FLAT[S]["press"]), np.array(FLAT[S]["into"])
        low = np.array([fig.low(w, (limb,))[limb] for w in base]) - top
        facing = np.array([-(w[0][i] @ press)[1] for w in base])
        on[S] = ease(smooth(np.clip((NEAR[1] - low) / (NEAR[1] - NEAR[0]), 0, 1)) * smooth(np.clip((facing - FACING[0]) / (FACING[1] - FACING[0]), 0, 1)))
        if on[S].max() < 0.5:
            on[S][:] = 0
            continue
        on[S] = np.where(on[S] > 0.97, 1, on[S])
        for digit, q in FLAT[S]["fingers"].items():
            bone, q = MX(limb) + digit, np.array(q)
            for k in range(n):
                a = Rotation.from_quat(c.rot[bone][k])
                c.rot[bone][k] = (a * Rotation.from_rotvec((a.inv() * Rotation.from_quat(q)).as_rotvec() * on[S][k])).as_quat()
            c.changed.add(bone)
        aims[S], ends[S] = np.zeros((n, 3)), []
        for k in range(n):
            R, T, _ = base[k]
            level = Rotation.from_rotvec(between(R[i] @ press, np.array([0, -1.0, 0])).as_rotvec() * on[S][k])
            ends[S].append(level * Rotation.from_matrix(R[i]))
            w = c.turn(k, c.frame(k), MX(limb), level)
            aims[S][k] = T[i] + [0, low[k] + top - fig.low(w, (limb,))[limb], AHEAD.get(slug, 0.0) * on[S][k]]
        before[S] = (T[i][1], low)
    if not aims:
        print(slug + ": no palm down")
        return
    # how far the shoulders come down for the arms to reach, and whether the body tips or comes down whole
    lows = [fig.low(w, ("LeftFoot", "RightFoot", "LeftShin", "RightShin", "Body")) for w in base]
    held = ease([smooth(np.clip((0.09 - min(v.values())) / 0.06, 0, 1)) for v in lows])
    sat = ease([smooth(np.clip((0.06 - min(v["Body"], v["LeftShin"], v["RightShin"])) / 0.04, 0, 1)) for v in lows])
    hip = np.array([(w[1][fig.at[MX("LeftUpLeg")]] + w[1][fig.at[MX("RightUpLeg")]]) / 2 for w in base])
    chest = np.array([(w[1][fig.at[MX("LeftArm")]] + w[1][fig.at[MX("RightArm")]]) / 2 for w in base])

    foot = {S: ease([smooth(np.clip((0.08 - v[S + "Foot"]) / 0.05, 0, 1)) for v in lows]) for S in ("Left", "Right")}
    legs = {S: [[w[1][fig.at[b]] for b in LIMBS[S + "Foot"]] for w in base] for S in foot}
    # a leg on the floor that is straight already (a plank's) cannot give: its knee went backwards
    stiff = {S: foot[S] * [smooth(np.clip((np.linalg.norm(f - h) / (np.linalg.norm(m - h) + np.linalg.norm(f - m)) - 0.9975) / 0.0015, 0, 1)) for h, m, f in legs[S]] for S in foot}

    def move(k, by):
        """The turn about the hips and the shift that bring the shoulders by `by`."""
        r = chest[k] - hip[k]
        slide = r * (r @ by) / (r @ r) * held[k] * (1 - sat[k])
        for S in foot:
            e = unit(legs[S][k][2] - legs[S][k][0])
            slide = slide - e * max(slide @ e, 0) * stiff[S][k]
        return Rotation.from_rotvec(np.cross(r, by) / (r @ r) * held[k]), by * (1 - held[k]) + slide
    pull = np.zeros((n, 3))
    for it in range(80):
        want, count = np.zeros((n, 3)), np.zeros(n)
        for k in range(n):
            q, d = move(k, pull[k])
            for S in aims:
                if on[S][k] < 0.05:
                    continue
                s, e, f = (base[k][1][fig.at[b]] for b in LIMBS[S + "Hand"])
                length = np.linalg.norm(e - s) + np.linalg.norm(f - e)
                far = aims[S][k] - (hip[k] + q.apply(s - hip[k]) + d)
                most = max(0.985 * length, min(np.linalg.norm(f - s), 0.998 * length))
                over = np.linalg.norm(far) - most
                if over > 0:
                    want[k] += unit(far) * over * on[S][k]
                count[k] += on[S][k]
        pull += want / np.maximum(count, 1)[:, None]
        if np.linalg.norm(want, axis=1).max() < 4e-4 or (it > 25 and np.linalg.norm(pull, axis=1).max() > 0.12):
            break
        if it < 70:
            pull = gaussian_filter1d(pull, 1.0, axis=0, mode="wrap" if c.closed else "nearest")
    knee = {S: bends(fig, base, S + "Foot") for S in foot}
    knee = {S: a if a[0] < -0.95 else np.array([-1.0, 0, 0]) for S, a in knee.items()}  # the way a knee bends, whatever a straight one says
    u = fig.up[fig.at[MX("Hips")]]
    for k in range(n):
        q, d = move(k, pull[k])
        w = c.turn(k, c.frame(k), MX("Hips"), q)
        at = base[k][1][fig.at[MX("Hips")]]
        c.hips[k] += np.linalg.solve(base[k][2][u] * base[k][0][u], hip[k] + q.apply(at - hip[k]) + d - at)
        for S in foot:
            c.turn(k, c.frame(k), MX(S + "UpLeg"), q.inv())
        for S in foot:
            if np.linalg.norm(pull[k]) > 1e-4 and foot[S][k] > 1e-3:
                w, i = c.frame(k), fig.at[MX(S + "Foot")]
                c.carry(k, w, S + "Foot", w[1][i] + (base[k][1][i] - w[1][i]) * foot[S][k], Rotation.from_matrix(base[k][0][i]), knee[S], (0.2, 0.5))
    for k in range(n):
        w = c.frame(k)
        for S in aims:
            blade, s, e, f = (w[1][fig.at[b]] for b in (MX(S + "Shoulder"), *LIMBS[S + "Hand"]))
            far = aims[S][k] - s
            most = max(0.985 * (np.linalg.norm(e - s) + np.linalg.norm(f - e)), np.linalg.norm(base[k][1][fig.at[MX(S + "Hand")]] - base[k][1][fig.at[MX(S + "Arm")]]))
            over = (np.linalg.norm(far) - most) * on[S][k]
            if over > 0:
                r = s - blade
                way = unit(far) - r * (unit(far) @ r) / (r @ r)
                turn = np.cross(r, way) / (r @ r) * over / max(way @ unit(far), 0.35)
                size = np.linalg.norm(turn)
                c.turn(k, c.frame(k), MX(S + "Shoulder"), Rotation.from_rotvec(turn * min(1, BLADE / max(size, 1e-9))))
    short = {}
    for S in aims:
        axis = bends(fig, base, S + "Hand")
        for k in range(n):
            if on[S][k] < 1e-3 and np.linalg.norm(pull[k]) < 1e-4:  # else even a hand in the air stays where the clip has it
                continue
            for _ in range(2):
                c.carry(k, c.frame(k), S + "Hand", aims[S][k], ends[S][k], axis)
            short[S] = max(short.get(S, 0), 1000 * float(np.linalg.norm(c.frame(k)[1][fig.at[MX(S + "Hand")]] - aims[S][k])))

    def swivel(S, turned):
        """The arm turned about the line from the shoulder to the hand, the hand staying as it is."""
        for k in np.flatnonzero(np.abs(turned) > 1e-3):
            w = c.frame(k)
            s, f = (w[1][fig.at[b]] for b in LIMBS[S + "Hand"][::2])
            w = c.turn(k, w, LIMBS[S + "Hand"][0], Rotation.from_rotvec(unit(f - s) * turned[k]))
            c.turn(k, w, LIMBS[S + "Hand"][2], ends[S][k] * Rotation.from_matrix(w[0][fig.at[LIMBS[S + "Hand"][2]]]).inv())
    # an elbow in the floor, turned up about the line from the shoulder to the hand
    arms = [fig.low(w, ("Arm",))["Arm"] for w in base]
    under = np.maximum(0, np.minimum(arms, -0.004) - np.array([fig.low(c.frame(k), ("Arm",))["Arm"] for k in range(n)]))
    under = np.maximum(under, ease(under))
    for S in aims if under.max() > 0.002 else ():
        turned = np.zeros(n)
        for k in np.flatnonzero(under > 1e-4):
            s, e, f = (c.frame(k)[1][fig.at[b]] for b in LIMBS[S + "Hand"])
            line, r = unit(f - s), e - s
            r = r - unit(f - s) * (r @ unit(f - s))
            tries = np.radians(np.arange(0, 61, 1.0))
            side = 1.0 if np.cross(line, r)[1] > 0 else -1.0
            rise = np.array([(Rotation.from_rotvec(line * side * a).apply(r) - r)[1] for a in tries])
            good = np.flatnonzero(rise >= under[k] * 1.3)
            turned[k] = side * tries[good[0] if len(good) else int(np.argmax(rise))]
        swivel(S, ease(turned))
    for S in aims if slug in OUTWARD else ():
        turned = np.zeros(n)
        for k in range(n):
            s, e, f = (c.frame(k)[1][fig.at[b]] for b in LIMBS[S + "Hand"])
            bent = math.degrees(math.acos(np.clip(unit(e - s) @ unit(f - e), -1, 1)))
            out = np.cross(unit(f - s), e - s)[0] * (1 if S == "Left" else -1)  # which way about the line takes the elbow from the middle
            turned[k] = math.copysign(math.radians(OUTWARD[slug]), out) * smooth(np.clip((bent - 20) / 50, 0, 1)) * on[S][k]
        swivel(S, ease(turned))
    if slug in AHEAD:  # an almost straight elbow that bends out of its hinge: the upper arm turned until it does not
        for S, sx in (("Left", 1.0), ("Right", -1.0)):
            arm, rest = fig.at[MX(S + "Arm")], REST[0][fig.at[MX(S + "Arm")]]
            at = np.array([rest @ R[arm].T @ unit(T[fig.at[MX(S + "Hand")]] - T[fig.at[MX(S + "ForeArm")]]) for R, T, _ in map(c.frame, range(n))])
            out = np.arctan2(at[:, 1], np.maximum(at[:, 2], 0.02)) * on[S] * 0.45  # sideways, against toward the crease
            out = gaussian_filter1d(out, 4.0, mode="wrap")  # slowly: quicker, the upper arm spun
            for k in range(n):
                w = c.frame(k)
                q = Rotation.from_rotvec(w[0][arm] @ rest.T @ np.array([1.0, 0, 0]) * -out[k])
                w = c.turn(k, w, MX(S + "Arm"), q)
                c.turn(k, w, MX(S + "ForeArm"), q.inv())
    after = c.lows()
    was = {p: min(v[p] for v in [fig.low(w) for w in base]) for p in after}
    down = {S: int(np.argmax(on[S])) for S in aims}
    print("%-20s %s | shoulders moved %.1f cm, body held %.2f | hand off by mm %s | lows cm %s" % (
        slug, " ".join("%s wrist %.1f -> %.1f" % (S, 100 * (base[k][1][fig.at[MX(S + "Hand")]][1] - top), 100 * (aims[S][k][1] - top)) for S, k in down.items()),
        100 * np.linalg.norm(pull, axis=1).max(), held.mean(), {S: round(v, 1) for S, v in short.items()},
        " ".join("%s %.1f>%.1f" % (p, 100 * was[p], 100 * after[p].min()) for p in after if after[p].min() < min(was[p], 0) - 0.004)), flush=True)
    c.g["asset"].setdefault("extras", {})["palms"] = True
    c.write()


if __name__ == "__main__":
    FIG = Figure()
    for name in sys.argv[1:]:
        lay(FIG, name)
