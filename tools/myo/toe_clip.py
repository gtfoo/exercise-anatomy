"""Bend the toes of a foot that stands on them, and set the ball of the foot down behind them.

usage: tools/myo/.venv/bin/python tools/myo/toe_clip.py <slug> [...]

Reads and rewrites tools/blender/out/clips/<slug>.glb, last of all, after floor_clip.py and plant_clip.py. The figure's
feet had been one piece to the tips of the toes, so a foot with its heel up stood on their very ends. Now each toe has a
bone (tools/blender/toe_bones.py). Where a foot is near the floor with its heel up, the ankle comes down until the ball
of the foot is on the floor, the leg following from the hip (and the body, where the leg is straight: BEARS), and each
toe is bent up just as far as lays it on the floor. The toes stay where they were on the floor, or the ball does, whichever the clip had held still. In the air they
lie as modelled. A clip already done is left alone.
"""
import math, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d, minimum_filter1d
from scipy.spatial.transform import Rotation

import floor_clip
from floor_clip import LIMBS, Clip, Figure, spread
from settle_clip import MX, between

floor_clip.THIN = 2
FLOOR = {"calf-raise": 0.12, "seated-calf-raise": 0.12, "decline-push-up": 0.36, "balance-beam": 0.30}  # what the feet stand on, where it is not the floor
HANGS = {"calf-raise", "seated-calf-raise"}  # heels go below the toes, which stay on the step
# in a plank the feet stand a little further in, by as much as leaves the legs as straight as they were
PLANK = {"ring-push-up", "ring-fly", "archer-push-up", "pseudo-planche-push-up", "hindu-push-up", "push-up", "shoulder-tap", "pike-push-up", "burpee", "plank", "pike-walk", "mountain-climber", "diamond-push-up", "wide-push-up", "incline-push-up", "decline-push-up", "clapping-push-up", "bear-crawl", "burpee-broad-jump"}
# where a straight leg cannot bring the ball of the foot down, the body comes down for it: not where the foot is only leaving
BEARS = {"ring-push-up", "ring-fly", "archer-push-up", "pseudo-planche-push-up", "hindu-push-up", "jumping-jacks", "pike-push-up", "clean-and-jerk", "snatch", "burpee", "pike-walk", "plank", "push-up", "shoulder-tap", "sun-salutation", "sprint", "calf-stretch", "calf-raise", "mountain-climber", "high-knees", "jump-squat", "diamond-push-up", "wide-push-up", "incline-push-up", "decline-push-up", "clapping-push-up", "bear-crawl", "walking", "running", "farmers-carry", "skipping-rope", "box-jump", "seated-calf-raise", "ski-erg", "sled-push", "sandbag-lunge", "wall-ball", "burpee-broad-jump", "balance-beam"}
MOST = math.radians(80)  # as far as toes bend up
LEAST = math.radians(-35)  # and down
STEEP = np.radians([62, 95])  # a foot steeper than this is let down to it, by MOST at the second
LEVEL = 0.8  # how much of a foot's lean onto one edge is taken out while it stands on its toes
OVER = np.radians([95, 125])  # and here it is rolling over, onto its top
NEAR = (0.045, 0.015)  # how high the foot's lowest point is where the toes begin to bend, and where they are down
smooth = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


class Foot:
    def __init__(self, fig, S):
        self.limb = S + "Foot"
        self.i = fig.at[MX(S + "Foot")]
        self.toes = [fig.at[MX("%sToes%d" % (S, k))] for k in range(1, 6)]
        self.rest = fig.world({}, fig.T[fig.at[MX("Hips")]])[0][self.i]
        j, W, V = fig.skin[self.limb]
        # in the foot's own frame, the toes straight
        V = V.copy()
        for t in self.toes:
            V[j == t] += fig.T[t]
        P = (W[:, :, None] * V).sum(1)
        of = np.array([(W * (j == t)).sum(1) for t in self.toes])
        own = ((W * np.isin(j, [self.i, *self.toes])).sum(1)) > 0.99
        front = (P @ self.rest.T)[:, 2] > (self.rest @ fig.T[self.toes[0]])[2] - 0.035  # the ball and the toes: a heel may hang
        self.sole = P[own & front & (of.sum(0) < 0.05)]
        self.toe = [P[own & (of[k] > 0.9)] - fig.T[t] for k, t in enumerate(self.toes)]
        self.toe = [v[np.linalg.norm(v, axis=1) > 0.5 * np.linalg.norm(v, axis=1).max()] for v in self.toe]  # what comes down on the floor
        self.base = fig.T[self.toes]
        self.front = P[own & front]

    def slope(self, R):
        """How far the heel is up, and the axis across the foot that it tips about."""
        D = R @ self.rest.T
        p = math.atan2(-D[1, 2], D[1, 1])  # past upright too, and whichever way the foot leans
        ahead = D[:, 2] * math.cos(p) + D[:, 1] * math.sin(p)
        ahead[1] = 0
        ahead /= max(np.linalg.norm(ahead), 1e-6)
        return p, ahead, np.cross([0, 1, 0], ahead)


def bend(foot, R, T, floor, p, axis, least):
    """How far each toe is turned up from the foot to lie on the floor."""
    out = []
    for k in range(5):
        base = T + R @ foot.base[k]
        lo, hi = least, min(MOST, max(p, 0) + math.radians(8))
        low = lambda b: base[1] + (Rotation.from_rotvec(-axis * b).as_matrix() @ R @ foot.toe[k].T)[1].min() - floor
        if low(lo) >= 0:
            hi = lo
        for _ in range(14):
            mid = (lo + hi) / 2
            lo, hi = (lo, mid) if low(mid) >= 0 else (mid, hi)
        out.append(hi)
    return out


def steady(at, on, want, closed):
    """One shift for as long as a foot stays in its place, whether its heel is up or not; between places, from one to the next."""
    n = len(at)
    step = np.linalg.norm(np.diff(at[:, [0, 2]], axis=0), axis=1) * n / 64
    stay = (at[:, 1] < 0.06) & (np.r_[step, step[-1]] < 0.006) & (np.r_[step[0], step] < 0.006)
    keys, vals, k = [], [], 0
    while k < n:
        if not stay[k]:
            k += 1
            continue
        e = k
        while e + 1 < n and stay[e + 1]:
            e += 1
        w = on[k : e + 1]
        if e - k >= n / 40:
            v = (want[k : e + 1] * w[:, None]).sum(0) / max(w.sum(), 1.0)
            keys += [k, e]
            vals += [v, v]
        k = e + 1
    if not keys:
        return want * on[:, None]
    if closed and len(keys) > 2 and stay[0] and stay[-1]:  # the same place at both ends
        v = (vals[0] * (keys[1] - keys[0]) + vals[-1] * (keys[-1] - keys[-2])) / max(keys[1] - keys[0] + keys[-1] - keys[-2], 1)
        vals[0] = vals[1] = vals[-1] = vals[-2] = v
    return np.array([np.interp(np.arange(n), keys, np.array(vals)[:, i], period=n if closed else None) for i in range(3)]).T


def wanting(c, goals):
    """How far down the hips would have to come for the legs to reach, a frame at a time."""
    fig, need, base = c.fig, np.zeros(c.n), [c.frame(k) for k in range(c.n)]
    for limb, goal in goals.items():
        a, m, b = (fig.at[x] for x in LIMBS[limb])
        for k, (R, T, _) in enumerate(base):
            if goal[k] is None:
                continue
            long = 0.998 * (np.linalg.norm(T[m] - T[a]) + np.linalg.norm(T[b] - T[m]))
            v = T[a] - goal[k]
            flat = math.hypot(v[0], v[2])
            if np.linalg.norm(v) > long and v[1] > 0:
                # a leg lying level gains nothing by it: its foot stays a few millimetres short
                need[k] = max(need[k], (v[1] - math.sqrt(max(long ** 2 - flat ** 2, 0))) * smooth((v[1] / np.linalg.norm(v) - 0.5) / 0.3))
    return need


def lower(c, goals):
    """The hips down until the legs reach, the hands that are on the floor staying there."""
    fig = c.fig
    hips, u = fig.at[MX("Hips")], fig.up[fig.at[MX("Hips")]]
    base = [c.frame(k) for k in range(c.n)]
    # no further than the body and the knees are clear of the floor
    knees = [fig.at[MX(S + "Leg")] for S in ("Left", "Right")]
    room = np.array([min(fig.low(w, ("Body",))["Body"], w[1][knees, 1].min() - 0.065) for w in base])
    need = np.minimum(wanting(c, goals), np.clip(room, 0, 0.05))
    need = np.minimum(spread(need, 0.5 * c.wide, c.closed), gaussian_filter1d(minimum_filter1d(np.clip(room, 0, 0.05), 2 * math.ceil(0.5 * c.wide) + 1), 0.5 * c.wide))
    if need.max() < 0.002:
        return 0.0
    hands = {h: spread(np.clip((0.05 - np.array([fig.low(w, (h,))[h] for w in base])) / 0.03, 0, 1), 0.5 * c.wide, c.closed) for h in ("LeftHand", "RightHand")}
    for k, (R, T, S) in enumerate(base):
        c.hips[k] += np.linalg.solve(S[u] * R[u], [0, -need[k], 0])
        for h, on in hands.items():
            i = fig.at[LIMBS[h][2]]
            if on[k] > 1e-3:
                c.carry(k, c.frame(k), h, T[i] - [0, need[k] * (1 - on[k]), 0], Rotation.from_matrix(R[i]))
    return need.max()


same = lambda a, b: np.abs(a - b).max() < 1e-6


def tread(c, slug):
    fig, n, floor = c.fig, c.n, FLOOR.get(slug, 0.0)
    ease = lambda v, w: gaussian_filter1d(v, w, axis=0, mode="wrap" if c.closed else "nearest")
    todo, goals = [], {}
    old = {S: [(w[1][fig.at[MX(S + "Foot")]], w[0][fig.at[MX(S + "Foot")]]) for w in (c.frame(k) for k in range(n))] for S in ("Left", "Right")}
    for S in ("Left", "Right"):
        foot = Foot(fig, S)
        base = [c.frame(k) for k in range(n)]
        slope = [foot.slope(w[0][foot.i]) for w in base]
        p = np.array([s[0] for s in slope])
        low = np.array([(w[0][foot.i] @ foot.front.T)[1].min() + w[1][foot.i][1] for w in base]) - floor
        up = np.abs(p) if slug in HANGS else p
        on = smooth((NEAR[0] - low) / (NEAR[0] - NEAR[1])) * smooth((up - math.radians(3)) / math.radians(9)) * smooth((OVER[1] - p) / (OVER[1] - OVER[0]))
        on = ease(on, 0.5 * c.wide)
        if on.max() < 0.55 or up[on > 0.3].max() < math.radians(14):
            continue
        # a foot too steep for its toes to lie flat is let down about its ball
        x = np.clip((p - STEEP[0]) / (STEEP[1] - STEEP[0]), 0, 1)
        gone = STEEP[1] - MOST  # what is taken off at the second, none at the first and as smoothly as may be
        lean = [Rotation.from_rotvec(between(a, a * [1, 0, 1]).as_rotvec() * LEVEL * on[k]).as_matrix() for k, a in enumerate(w[0][foot.i] @ foot.rest.T[:, 0] for w in base)]
        flat = ease((x ** 1.5 * gone + np.maximum(0, p - STEEP[1])) * on, 0.3 * c.wide)
        turned = [Rotation.from_rotvec(-slope[k][2] * flat[k]).as_matrix() @ lean[k] @ base[k][0][foot.i] for k in range(n)]
        slope = [foot.slope(q) for q in turned]
        p = np.array([a[0] for a in slope])
        ankle = np.array([w[1][foot.i] + (w[0][foot.i] - q) @ foot.base[1] for w, q in zip(base, turned)])
        sole = np.array([(q @ foot.sole.T)[1].min() for q in turned])
        drop = np.minimum(floor + 0.002 - sole - ankle[:, 1], 0.02)
        # back by what the toes, now lying down, reach further ahead
        reach = np.linalg.norm(foot.toe[1], axis=1).max()
        back = np.array([-s[1] * reach * (1 - math.cos(min(max(s[0], 0), MOST))) for s in slope])
        toes = np.array([w[1][foot.i] + w[0][foot.i] @ foot.base[1] for w in base])
        roam = lambda v: sum(np.linalg.norm(np.diff(v[:, [0, 2]], axis=0), axis=1) * np.minimum(on[1:], on[:-1]) ** 2)
        ball, tip = roam(toes), roam(toes + back)
        held = tip < 0.9 * ball
        shift = np.c_[np.zeros(n), drop, np.zeros(n)] + (back if held else 0)
        shift = ease(shift * on[:, None], 0.4 * c.wide)
        if slug in PLANK:
            hip, want = fig.at[MX(S + "UpLeg")], np.zeros(n)
            for k, w in enumerate(base):
                v, was = w[1][hip] - ankle[k] - shift[k], np.linalg.norm(w[1][hip] - w[1][foot.i])
                along = v @ slope[k][1]
                level = smooth((0.85 - v[1] / was) / 0.25)
                want[k] = level * np.clip(along - math.sqrt(max(was ** 2 - v @ v + along ** 2, 0)), -0.05, 0.14)
            shift += ease(steady(toes, on, want[:, None] * np.array([s[1] for s in slope]), c.closed), 0.4 * c.wide)
        goals[foot.limb] = [ankle[k] + shift[k] if on[k] > 0.05 or slug in PLANK else None for k in range(n)]
        todo.append((foot, on, slope, p, turned, ankle, shift, held, ball, tip))
    down = lower(c, goals) if slug in BEARS and todo else 0.0
    # with the hips lowered both feet are put back, the one that bends no toes too
    for S in ("Left", "Right"):
        if down and S + "Foot" not in goals:
            still = [c.frame(k) for k in range(n)]
            for k in range(n):
                c.carry(k, still[k], S + "Foot", old[S][k][0], Rotation.from_matrix(old[S][k][1]))
    for foot, on, slope, p, turned, ankle, shift, held, ball, tip in todo:
        S = foot.limb[:-4]
        miss = 0.0
        for k in range(n):
            if not down and on[k] < 1e-3 and np.linalg.norm(shift[k]) < 1e-5 and same(turned[k], old[S][k][1]):
                continue
            goal = ankle[k] + shift[k]
            w = c.carry(k, c.frame(k), foot.limb, goal, Rotation.from_matrix(turned[k]))
            miss = max(miss, on[k] * np.linalg.norm(w[1][foot.i] - goal))
        rows = np.zeros((n, 5))
        after = [c.frame(k) for k in range(n)]
        for k in range(n):
            R, T = after[k][0][foot.i], after[k][1][foot.i]
            if on[k] > 1e-3:
                rows[k] = np.array(bend(foot, R, T, floor, p[k], slope[k][2], LEAST if slug in HANGS else math.radians(-8))) * on[k]
            if low[k] < NEAR[0] and p[k] > 0 and slug not in HANGS:  # coming down or leaving, never through the floor
                rows[k] = np.maximum(rows[k], bend(foot, R, T, floor, p[k], slope[k][2], 0.0))
        rows = ease(rows, 0.5 * c.wide)
        for k in range(n):  # what easing took off a foot that leaves or lands fast
            if low[k] < NEAR[0] and p[k] > 0 and slug not in HANGS:
                rows[k] = np.maximum(rows[k], bend(foot, after[k][0][foot.i], after[k][1][foot.i], floor, p[k], slope[k][2], 0.0))
        for i, t in enumerate(foot.toes):
            name = fig.names[t]
            q = np.empty((n, 4))
            for k in range(n):
                R = after[k][0][foot.i]
                q[k] = Rotation.from_rotvec(R.T @ (-slope[k][2] * rows[k, i])).as_quat()
            c.rot[name] = q
            c.changed.add(name)
            c.g["nodes"].append({"name": name, "translation": [float(v) for v in fig.T[t]]})
            at = next(x for x in c.g["nodes"] if x.get("name") == fig.names[foot.i])
            at.setdefault("children", []).append(len(c.g["nodes"]) - 1)
            channel = {"sampler": 0, "target": {"node": len(c.g["nodes"]) - 1, "path": "rotation"}}
            c.anim["channels"].append(channel)
            c.ch[(name, "rotation")] = channel
        end = [(w[0][foot.i] @ foot.sole.T)[1].min() + w[1][foot.i][1] - floor for w in (c.frame(k) for k in range(n))]
        hard = on > 0.9
        print("%-22s %-5s down %3d%%, heel up to %3.0f, big toe bent %3.0f..%2.0f, little %3.0f..%2.0f, ankle moved %.1f cm (%s held %.1f/%.1f), short %.1f, body down %.1f, ball %.1f..%.1f"
              % (slug, S, 100 * np.mean(on > 0.5), np.degrees(p[on > 0.5].max()), *np.degrees([rows[:, 0].min(), rows[:, 0].max(), rows[:, 4].min(), rows[:, 4].max()]),
                 100 * np.linalg.norm(shift, axis=1).max(), "tips" if held else "ball", 100 * ball, 100 * tip, 100 * miss, 100 * down, *(100 * np.array([np.min(np.array(end)[hard]), np.max(np.array(end)[hard])]) if hard.any() else (0, 0))), flush=True)


def main():
    fig = Figure()
    for slug in sys.argv[1:]:
        c = Clip(fig, slug)
        if c.g["asset"].get("extras", {}).get("toes"):
            print("%-22s has them already" % slug)
            continue
        tread(c, slug)
        if not any("Toes" in n for n in c.changed):
            print("%-22s never stands on them" % slug)
            continue
        c.g["asset"].setdefault("extras", {})["toes"] = True
        c.write()


if __name__ == "__main__":
    main()
