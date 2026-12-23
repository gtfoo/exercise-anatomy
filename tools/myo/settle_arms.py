"""Turn a clip's arm bones about their own length the way a real arm would be turned, leaving where they are alone.

A clip made by aiming each arm bone at a point (the older designs, a pose read off a video) puts the elbow and the
hand where they belong but says nothing true of how the bones are turned: elbows bent sideways or backwards across
the upper arm's own hinge, and the forearm was wrung past what it can turn (owner, 2026-12-23: "check for realistic
bends"). Here the elbow, the wrist and the hand's own turn stay, and for the whole loop at once the upper arm's turn
is chosen so that

- the elbow is a hinge: the forearm leaves the upper arm toward its crease, not sideways or backwards;
- the shoulder's turn (in and out) and the forearm's (from the thumb-up neutral) stay within a person's range;
- neither jumps from frame to frame, the last to the first included.

An almost straight elbow says nothing of its hinge, so there the ranges and the frames on either side decide. The
forearm bone then carries all of the hand's turn, and the wrist only bends. designed_clip.py calls settle() on any
clip out of range; by hand, for a clip from elsewhere:

usage: tools/myo/.venv/bin/python tools/myo/settle_arms.py clip-3d.json [...] [--check] [--straighten]

--straighten is for a capture whose hands hold nothing (the swims): where no turn of the upper arm gives the elbow a
hinge, the arm is straightened there until it needs none. The hand keeps its way from the shoulder, a little further out.
"""
import json, math, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DOWN = np.array([0.0, -1.0, 0.0])
STEP = 5  # degrees between the turns tried
TURN_OUT, TURN_IN, PRON = 90.0, 75.0, 80.0  # the shoulder's and the forearm's ranges, degrees
REST_PRON, REST_BACK = 20.0, 10.0  # a hand holding nothing: near thumb-up, the wrist a little back


def _mat(q):
    x, y, z, w = np.moveaxis(np.asarray(q, dtype=float), -1, 0)
    return np.stack([np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], -1),
                     np.stack([2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], -1),
                     np.stack([2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1)], -2)


def _quat(R):
    from scipy.spatial.transform import Rotation
    q = Rotation.from_matrix(R).as_quat()
    for k in range(1, len(q)):  # the same side of the sphere all along
        if q[k] @ q[k - 1] < 0:
            q[k] = -q[k]
    return q


def _swing(a, b):
    """Per row, the least rotation taking unit a to unit b."""
    v, c = np.cross(a, b), np.sum(a * b, -1)
    K = np.zeros(a.shape[:-1] + (3, 3))
    K[..., 0, 1], K[..., 0, 2], K[..., 1, 0], K[..., 1, 2], K[..., 2, 0], K[..., 2, 1] = -v[..., 2], v[..., 1], v[..., 2], -v[..., 0], -v[..., 1], v[..., 0]
    return np.eye(3) + K + K @ K / np.maximum(1 + c, 1e-6)[..., None, None]


def _dot(a, b):
    return np.sum(a * b, -1)


def _angle(a, b, axis):
    """Signed angle from a to b about axis, degrees."""
    return np.degrees(np.arctan2(_dot(np.cross(a, b), axis), _dot(a, b)))


def _about(axis, a):
    """Per row, a turn of a radians about unit axis."""
    h = np.asarray(a)[..., None] / 2
    return _mat(np.concatenate([axis * np.sin(h), np.cos(h)], -1))


def _rest_fix(rig, a, b):
    u = rig[b] - rig[a]
    return _swing((u / np.linalg.norm(u))[None], DOWN[None])[0]


class _Arm:
    """One arm through a clip: its bones' directions, and what each turn of the upper arm would ask of the joints."""

    def __init__(self, samples, rig, S):
        s = S.lower()
        q = lambda n: _mat([f["q"][n] for f in samples])
        self.S, self.sign = S, 1.0 if S == "R" else -1.0
        self.fu, self.ff = _rest_fix(rig, "shoulder." + s, "elbow." + s), _rest_fix(rig, "elbow." + s, "wrist." + s)
        self.U, self.F, self.H = q("upper_arm." + S) @ self.fu.T, q("forearm." + S) @ self.ff.T, q("hand." + S)
        self.u, self.d, h = self.U @ DOWN, self.F @ DOWN, self.H @ DOWN
        T = q("spine")
        swing = _swing(T @ DOWN, self.u)
        self.n0 = (swing @ T)[..., 2]  # neutral: the hanging arm, forearm ahead, swung the shortest way
        self.sure = 1 - np.maximum(0.0, -_dot(self.u, T @ DOWN)) ** 4  # an arm straight overhead has no neutral
        self.Hs = _swing(h, self.d) @ self.H  # the hand with the wrist's bend taken out
        self.bend = np.degrees(np.arccos(np.clip(_dot(self.u, self.d), -1, 1)))

    def now(self):
        """The upper arm's turn as the clip has it, degrees out from neutral."""
        z = self.U[..., 2]
        return _angle(self.n0, z, self.u) * self.sign

    def wrist(self):
        """The wrist's bend toward the palm (back, negative) and to the side, degrees."""
        d = np.einsum("nji,nj->ni", self.H, self.d)  # the forearm's way in the hand's frame, whose fingers are -y
        return np.degrees(np.arctan2(-d[:, 2], -d[:, 1])), np.degrees(np.arcsin(np.clip(-d[:, 0], -1, 1)))

    def ease(self, turn, free):
        """The hand let go to its rest where it is free (0..1 a frame): it went on holding the turn of a palm on the
        floor, or blended between two of them, while it crossed the air."""
        from scipy.spatial.transform import Rotation, Slerp
        x = np.array([1.0, 0.0, 0.0])
        F0 = _swing(self.u, self.d) @ self.frame(turn)
        # palm toward the body's middle (F0's x, by side), then down by REST_PRON
        rest = _about(self.d, np.full(len(self.d), -math.radians(REST_PRON) * self.sign)) @ F0 @ _about(np.array([[0.0, 1.0, 0.0]]), [self.sign * math.pi / 2])
        rest = rest @ _about(x[None], [math.radians(REST_BACK)])
        self.H = np.array([Slerp([0, 1], Rotation.from_matrix([h, w]))(f).as_matrix() for h, w, f in zip(self.H, rest, free)])
        self.Hs = _swing(self.H @ DOWN, self.d) @ self.H

    def frame(self, turn):
        a = np.radians(turn * self.sign)[..., None]
        z = self.n0 * np.cos(a) + np.cross(self.u, self.n0) * np.sin(a)
        return np.stack([np.cross(-self.u, z), -self.u, z], -1)

    def joints(self, turn):
        """For a turn per frame: how far the elbow bends out of its hinge, and backwards, and the forearm's turn."""
        U = self.frame(turn)
        x, z = U[..., 0], U[..., 2]
        side = np.degrees(np.arcsin(np.clip(_dot(self.d, x), -1, 1)))
        flex = np.degrees(np.arctan2(_dot(self.d, z), _dot(self.d, self.u)))
        F0 = _swing(self.u, self.d) @ U
        # thumb-up neutral: the palm (+z of the hand) toward the body's middle
        palm = F0[..., 0] * self.sign
        pron = -_angle(palm, self.Hs[..., 2], self.d) * self.sign
        return side, flex, pron


def _over(x, lo, hi):
    return np.maximum(lo - x, 0) + np.maximum(x - hi, 0)


def report(samples, rig):
    """The worst of each joint over the clip, as the clip has it."""
    out = {}
    for S in "RL":
        a = _Arm(samples, rig, S)
        t = a.now()
        side, flex, pron = a.joints(t)
        bent = a.bend > 12
        out[S] = {"sideways": float(np.max(np.abs(side) * bent)), "backwards": float(np.max(np.maximum(-flex, 0) * bent)),
                  "turned": float(np.max(_over(t, -TURN_IN, TURN_OUT) * (a.sure > 0.4))), "wrung": float(np.max(_over(pron, -PRON, PRON))),
                  "wrist": float(np.min(a.wrist()[0])), "in": float(np.max(a.wrist()[0])), "side": float(np.max(np.abs(a.wrist()[1])))}
    return out


def out_of_range(samples, rig):
    return any(r["sideways"] > 14 or r["backwards"] > 8 or r["wrung"] > 12 for r in report(samples, rig).values())


def _set(out, name, S, q):
    for f, v in zip(out, q):
        f["q"][name + S] = [round(float(x), 5) for x in v]


def _copy(samples):
    return [dict(f, q=dict(f["q"])) for f in samples]


def _around(x, w):
    """x averaged over the frames around, the loop closed."""
    ks = np.arange(-int(3 * w), int(3 * w) + 1)
    g = np.exp(-0.5 * (ks / w) ** 2)
    return sum(gk * np.roll(x, k, 0) for k, gk in zip(ks, g)) / g.sum()


def flare(samples, rig, degrees):
    """The elbows carried out from the body, each about the line from its shoulder to its wrist; the hands stay."""
    out = _copy(samples)
    for S in "RL":
        a, s = _Arm(samples, rig, S), S.lower()
        l1, l2 = np.linalg.norm(rig["elbow." + s] - rig["shoulder." + s]), np.linalg.norm(rig["wrist." + s] - rig["elbow." + s])
        line = l1 * a.u + l2 * a.d
        line /= np.linalg.norm(line, axis=1, keepdims=True)
        outward = _mat([f["q"]["spine"] for f in samples])[..., 0] * -a.sign
        way = np.sign(np.sum(_dot(np.cross(line, a.u), outward)))
        R = _about(line, np.full(len(samples), math.radians(degrees) * way))
        _set(out, "upper_arm.", S, _quat(R @ a.U @ a.fu))
        _set(out, "forearm.", S, _quat(R @ a.F @ a.ff))
    return out


def straighten(samples, rig, most=8.0):
    """The arms of a settled clip straightened where the elbow still bends out of its hinge, by more than `most`."""
    out = _copy(samples)
    for S in "RL":
        a, s = _Arm(samples, rig, S), S.lower()
        hand = _around(_quat(a.H), len(samples) / 43)  # and the capture's jerks taken out of the hand
        hand /= np.linalg.norm(hand, axis=1, keepdims=True)
        _set(out, "hand.", S, hand)
        _set(out, "fingers.", S, hand)
        side = np.abs(a.joints(a.now())[0]) * (a.bend > 12)
        if side.max() <= most + 2:
            continue
        l1, l2 = np.linalg.norm(rig["elbow." + s] - rig["shoulder." + s]), np.linalg.norm(rig["wrist." + s] - rig["elbow." + s])
        keep = np.minimum(1.0, most / np.maximum(side, most))
        w = max(1.0, len(samples) / 32)
        keep = _around(np.min([np.roll(keep, k) for k in range(-int(w), int(w) + 1)], axis=0), w)
        b = np.radians(a.bend) * keep
        line = l1 * a.u + l2 * a.d
        line /= np.linalg.norm(line, axis=1, keepdims=True)
        n = np.cross(a.u, a.d)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        up = np.arctan2(l2 * np.sin(b), l1 + l2 * np.cos(b))
        turn = lambda v, x: np.einsum("nij,nj->ni", _about(n, x), v)
        _set(out, "upper_arm.", S, _quat(_swing(a.u, turn(line, -up)) @ a.U @ a.fu))
        _set(out, "forearm.", S, _quat(_swing(a.d, turn(line, b - up)) @ a.F @ a.ff))
    return out


def settle(samples, rig, free=None, more=0.0, rep=None, overhead=False):
    """The clip with its arms' turns settled; the elbows and wrists stay where they are, and the hands' own turn too,
    but for the frames where free says a hand touches nothing: {"L"/"R": 0..1 a frame}. `more`: degrees further palm
    down than the clip says, for a hand the site turns onto its handle (grip.ts). `rep`: the frames in about three
    seconds, where the clip is longer than one repetition; the arms' turns are steadied over a fortieth of that.
    `overhead`: a bar thrown overhead, whose shoulders turn out as far as they go; they get there from turned in by
    way of neutral, never round the back."""
    n = len(samples)
    rep = rep or n
    turn_out = 110.0 if overhead else TURN_OUT
    grid = np.arange(-180, 180, STEP)
    out = _copy(samples)
    for S in "RL":
        a = _Arm(samples, rig, S)
        loose = np.asarray(free[S], dtype=float) if free else np.zeros(n)
        cost = np.zeros((n, len(grid)))
        for j, t in enumerate(grid):
            side, flex, pron = a.joints(np.full(n, float(t)))
            pron = pron + more
            cost[:, j] = (side / 6) ** 2 + (np.maximum(-flex, 0) / 6) ** 2
            cost[:, j] += a.sure * ((_over(t, -TURN_IN, turn_out) / 10) ** 2 + 0.2 * (t / 60) ** 2)
            cost[:, j] += ((_over(pron, -PRON, PRON) / 10) ** 2 + 0.2 * (pron / 60) ** 2) * (1 - loose)
        # The cheapest closed loop of turns: from every start, the cost of a step growing with its square. The neutral
        # itself swings round near overhead, so a step is measured between the frames, not the angles.
        ref = _angle(np.roll(a.n0, 1, 0) - _dot(np.roll(a.n0, 1, 0), a.u)[:, None] * a.u, a.n0, a.u) * a.sign
        diff = grid[:, None] - grid[None, :]  # to, from
        near = (lambda x: x) if overhead else (lambda x: (x + 180) % 360 - 180)
        step = [(near(diff + (r + 180) % 360 - 180) * rep / 64 / 9) ** 2 * 0.5 for r in ref]
        best = None
        for start in np.argsort(cost[0])[:: max(1, len(grid) // 24)][:12]:
            c = np.full(len(grid), np.inf)
            c[start] = cost[0, start]
            back = []
            for k in range(1, n):
                m = step[k] + c[None, :]
                b = np.argmin(m, 1)
                back.append(b)
                c = m[np.arange(len(grid)), b] + cost[k]
            m = step[0][start] + c
            e = int(np.argmin(m))
            if best is None or m[e] < best[0]:
                path = [e]
                for b in reversed(back):
                    path.append(int(b[path[-1]]))
                best = (m[e], path[::-1])
        turn = grid[best[1]].astype(float)
        # The grid's steps taken out: the crease's direction averaged over the frames around, on the arm's own axis.
        z = a.frame(turn)[..., 2]
        z = _around(z, max(1.0, rep / 40))
        z -= _dot(z, a.u)[:, None] * a.u
        z /= np.linalg.norm(z, axis=1, keepdims=True)
        U = np.stack([np.cross(-a.u, z), -a.u, z], -1)
        if loose.any():
            turn = _angle(a.n0, z, a.u) * a.sign
            a.ease(turn, loose)
            # Under a palm pressed flat the forearm's turn jumps for a small tilt of the wrist: spread over the frames around.
            pron = np.unwrap(np.radians(a.joints(turn)[2]))
            if abs(pron[0] - pron[-1]) < math.pi:
                a.Hs = _about(a.d, (_around(pron, rep / 32) - pron) * -a.sign) @ a.Hs
        qu, qf, qh = _quat(U @ a.fu), _quat(a.Hs @ a.ff), _quat(a.H)
        _set(out, "upper_arm.", S, qu)
        _set(out, "forearm.", S, qf)
        if loose.any():
            _set(out, "hand.", S, qh)
            _set(out, "fingers.", S, qh)
    return out


def load_rig():
    J = json.load(open(os.path.join(HERE, "..", "blender", "out", "joints.json")))
    return {k: np.array([v[0], v[2], -v[1]]) for k, v in J.items()}  # Blender's Z-up to the app's Y-up


def main():
    rig = load_rig()
    for path in [a for a in sys.argv[1:] if not a.startswith("--")]:
        clip = json.load(open(path))
        name = os.path.basename(path)[: -len("-3d.json")]
        show = lambda r: "  ".join("%s %s" % (S, " ".join("%s %.0f" % kv for kv in v.items())) for S, v in r.items())
        before, bad = report(clip["samples"], rig), out_of_range(clip["samples"], rig)
        print("%-20s %s %s" % (name, "OUT" if bad else "ok ", show(before)))
        if "--check" not in sys.argv and bad:
            clip["samples"] = settle(clip["samples"], rig)
            if "--straighten" in sys.argv:
                clip["samples"] = settle(straighten(clip["samples"], rig), rig)
            print("%-20s  -> %s" % ("", show(report(clip["samples"], rig))))
            json.dump(clip, open(path, "w"))


if __name__ == "__main__":
    main()
