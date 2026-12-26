"""Put a floor exercise on the floor: nothing of the figure goes through it, and the palms it leans on lie flat.

usage: tools/myo/.venv/bin/python tools/myo/floor_clip.py <slug> [...] [--check]

Reads and rewrites tools/blender/out/clips/<slug>.glb, after convert_clip.py (and settle_clip.py). The designs and the
captures place wrists and ankles, not the skin round them: hands went up to 20 cm through the floor, which the viewer
draws only as a shadow, so it went unseen until 2026-12-23. Measured on the figure's own skin, a frame at a time:

- a hand that goes through the floor is turned until the palm (or its back) lies on it, and the wrist raised;
- a foot is turned at the ankle, its toes up, then raised;
- a straight leg or arm raised so takes the hips or the shoulders up with it, for the arms the body turning about the feet if they are on the floor;
- what is left, a knee, the hips, the head, lifts the whole body, while the hands and feet on the floor stay there.

The elbows and knees take up the difference in their own planes. Each correction is spread over the frames around, so
nothing jumps. A clip already done is left alone.
"""
import json, math, os, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d, maximum_filter1d
from scipy.spatial.transform import Rotation, Slerp

from settle_clip import MX, OUT, add, angle, between, load, save, unit

COMP = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
LIMBS = {S + part: tuple(MX(S + b) for b in bones) for S in ("Left", "Right")
         for part, bones in (("Hand", ("Arm", "ForeArm", "Hand")), ("Foot", ("UpLeg", "Leg", "Foot")))}
# what each elbow and knee bends about, in its upper bone's own frame (measured over the captures, where they are well bent)
HINGE = {"LeftHand": np.array([0.0, 0.0, 1.0]), "RightHand": np.array([0.0, 0.0, -1.0]), "LeftFoot": np.array([-1.0, 0.0, 0.0]), "RightFoot": np.array([-1.0, 0.0, 0.0])}
BACK = math.radians(78)  # as far as a palm bends back under the arm; past it the heel of the hand comes up instead
THIN = 8  # one skin vertex in this many


def read(g, b, i):
    a = g["accessors"][i]
    v = g["bufferViews"][a["bufferView"]]
    t, k = np.dtype(COMP[a["componentType"]]), WIDTH[a["type"]]
    stride = v.get("byteStride") or t.itemsize * k
    at = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    raw = np.frombuffer(bytes(b[at: at + stride * (a["count"] - 1) + t.itemsize * k]), np.uint8)
    out = np.lib.stride_tricks.as_strided(raw, (a["count"], t.itemsize * k), (stride, 1)).copy().view(t).reshape(-1, k)
    return out.astype(float) / np.iinfo(t).max if a.get("normalized") else out.astype(float)


class Figure:
    def __init__(self):
        g, b = load(os.path.join(OUT, "figure-mixamo.glb"))
        self.names = [n.get("name", "") for n in g["nodes"]]
        self.at = {n: i for i, n in enumerate(self.names)}
        self.up = [-1] * len(self.names)
        for i, n in enumerate(g["nodes"]):
            for c in n.get("children", []):
                self.up[c] = i
        self.T = np.array([n.get("translation", [0, 0, 0]) for n in g["nodes"]], dtype=float)
        self.R = np.array([n.get("rotation", [0, 0, 0, 1]) for n in g["nodes"]], dtype=float)
        self.S = np.array([n.get("scale", [1, 1, 1])[0] for n in g["nodes"]], dtype=float)
        skin = g["skins"][0]
        self.joints = skin["joints"]
        ibm = read(g, b, skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
        P, J, W = [], [], []
        for n in g["nodes"]:
            if "mesh" not in n or n.get("name", "").startswith(("lig", "tendon", "nerve")):
                continue
            for p in g["meshes"][n["mesh"]]["primitives"]:
                a = p["attributes"]
                if "JOINTS_0" in a:
                    P.append(read(g, b, a["POSITION"])[::THIN])
                    J.append(read(g, b, a["JOINTS_0"])[::THIN].astype(int))
                    W.append(read(g, b, a["WEIGHTS_0"])[::THIN])
        P, J, W = np.concatenate(P), np.concatenate(J), np.concatenate(W)
        W /= W.sum(1, keepdims=True)
        # each vertex in the frame of each bone that moves it, for its height alone is wanted
        self.J, self.W = J, W
        self.V = np.einsum("vkij,vj->vki", ibm[J][:, :, :3, :], np.c_[P, np.ones(len(P))])
        top = np.array([self.names[self.joints[j]] for j in J[np.arange(len(J)), W.argmax(1)]])
        self.part = np.array([next((s + p for s in ("Left", "Right") for p, keys in (("Hand", ("Hand",)), ("Foot", ("Foot", "Toe"))) if s in t and any(k in t for k in keys)), "Arm" if "Arm" in t else "LeftShin" if "LeftLeg" in t or "LeftKnee" in t else "RightShin" if "RightLeg" in t or "RightKnee" in t else "Body") for t in top])
        self.mine = {p: np.flatnonzero(self.part == p) for p in (*LIMBS, "Body", "Arm", "LeftShin", "RightShin")}
        bones = np.asarray(self.joints)
        self.skin = {p: (bones[self.J[v]], self.W[v], self.V[v]) for p, v in self.mine.items()}
        need = set()
        for j in self.joints:  # the bones and what carries them; the meshes hang from nothing that moves
            while j >= 0 and j not in need:
                need.add(j)
                j = self.up[j]
        self.order = []
        todo = [i for i, u in enumerate(self.up) if u < 0]
        kids = {}
        for i, u in enumerate(self.up):
            kids.setdefault(u, []).append(i)
        while todo:
            i = todo.pop()
            if i not in need:
                continue
            self.order.append(i)
            todo += kids.get(i, [])

    def world(self, rot, hips):
        """Every node's place and turn in the world, for one frame's own turns."""
        R, T, S = np.zeros((len(self.names), 3, 3)), np.zeros((len(self.names), 3)), np.ones(len(self.names))
        own = self.R.copy()
        for n, q in rot.items():
            own[self.at[n]] = q
        own = Rotation.from_quat(own).as_matrix()
        t = self.T.copy()
        t[self.at[MX("Hips")]] = hips
        for i in self.order:
            u = self.up[i]
            if u < 0:
                R[i], T[i], S[i] = own[i], t[i], self.S[i]
            else:
                R[i], T[i], S[i] = R[u] @ own[i], T[u] + S[u] * R[u] @ t[i], S[u] * self.S[i]
        return R, T, S

    def low(self, w, parts=None):
        """The lowest point of each part."""
        R, T, S = w
        return {p: float(np.sum(W * (S[j] * np.sum(R[j][:, :, 1, :] * V, -1) + T[j][:, :, 1]), 1).min())
                for p, (j, W, V) in self.skin.items() if parts is None or p in parts}


def spread(x, w, closed):
    """The most asked for over the frames around, then eased."""
    k = 2 * int(math.ceil(w)) + 1
    mode = "wrap" if closed else "nearest"
    return gaussian_filter1d(maximum_filter1d(x, k, mode=mode), w, mode=mode)


class Clip:
    def __init__(self, fig, slug):
        self.fig, self.path = fig, os.path.join(OUT, "clips", slug + ".glb")
        self.g, self.b = load(self.path)
        self.anim = self.g["animations"][0]
        self.ch, raw = {}, {}
        for c in self.anim["channels"]:
            n, p = self.g["nodes"][c["target"]["node"]]["name"], c["target"]["path"]
            s = self.anim["samplers"][c["sampler"]]
            if p == "rotation" or (p == "translation" and n == MX("Hips")):
                self.ch[(n, p)] = c
                raw[(n, p)] = (read(self.g, self.b, s["input"])[:, 0], read(self.g, self.b, s["output"]))
        self.times = max((t for t, _ in raw.values()), key=len)
        n = self.n = len(self.times)
        self.rot, self.hips = {}, None
        for (name, p), (t, v) in raw.items():
            if p == "translation":
                self.hips = np.stack([np.interp(self.times, t, v[:, k]) for k in range(3)], 1)
            else:
                self.rot[name] = Slerp(t, Rotation.from_quat(v))(np.clip(self.times, t[0], t[-1])).as_quat() if len(t) > 1 else np.tile(v[0], (n, 1))
        if self.hips is None:
            self.hips = np.tile(fig.T[fig.at[MX("Hips")]], (n, 1))
        self.closed = all(abs(q[0] @ q[-1]) > 0.999 for q in self.rot.values())
        self.wide = max(1.0, 1.5 * n / 64 if n <= 160 else 3.0)
        self.changed = set()

    def frame(self, k):
        return self.fig.world({m: q[k] for m, q in self.rot.items()}, self.hips[k])

    def lows(self):
        rows = [self.fig.low(self.frame(k)) for k in range(self.n)]
        return {p: np.array([r[p] for r in rows]) for p in rows[0]}

    def turn(self, k, w, name, q):
        """Turn a bone by a rotation of the world; returns the frame anew."""
        i = self.fig.at[name]
        up = Rotation.from_matrix(w[0][self.fig.up[i]])
        self.rot[name][k] = (up.inv() * q * Rotation.from_matrix(w[0][i])).as_quat()
        self.changed.add(name)
        return self.frame(k)

    def carry(self, k, w, limb, goal, end, axis=None, sure=(0.0, 0.35)):
        """The limb's end joint to `goal`, the middle joint staying in its plane, the end bone turned as `end`. `axis`, in
        the upper bone's frame, is what the joint bends about where it is too straight for a plane of its own: its bend's
        sine below `sure`."""
        at = [self.fig.at[b] for b in LIMBS[limb]]
        s, e, f = (w[1][i] for i in at)
        l1, l2 = np.linalg.norm(e - s), np.linalg.norm(f - e)
        d = np.clip(np.linalg.norm(goal - s), abs(l1 - l2) + 1e-3, 0.9995 * (l1 + l2))
        inner = lambda x: math.acos(np.clip((l1 * l1 + l2 * l2 - x * x) / (2 * l1 * l2), -1, 1))
        hinge = np.cross(e - s, f - e)
        if np.linalg.norm(hinge) < 1e-3 * l1 * l2:  # straight: an elbow bends toward its crease, a knee back
            hinge = w[0][at[0]] @ (HINGE[limb] if axis is None else axis)
        elif axis is not None:
            own = min(1.0, max(0.0, np.linalg.norm(hinge) / (l1 * l2) - sure[0]) / (sure[1] - sure[0]))
            hinge = unit(hinge) * own + w[0][at[0]] @ axis * (1 - own)
        elif limb.endswith("Foot") and hinge @ (w[0][at[0]] @ HINGE[limb]) < 0:  # a hair past straight: a knee does not bend that way
            hinge = w[0][at[0]] @ HINGE[limb]
        w = self.turn(k, w, LIMBS[limb][1], Rotation.from_rotvec(unit(hinge) * (inner(np.linalg.norm(f - s)) - inner(d))))
        w = self.turn(k, w, LIMBS[limb][0], between(w[1][at[2]] - s, goal - s))
        return self.turn(k, w, LIMBS[limb][2], end * Rotation.from_matrix(w[0][at[2]]).inv())

    def knees(self):
        """Any knee bent backwards bent as far forwards instead, the hip and the foot staying where they are."""
        for limb in ("LeftFoot", "RightFoot"):
            at = [self.fig.at[b] for b in LIMBS[limb]]
            for k in range(self.n):
                w = self.frame(k)
                s, e, f = (w[1][i] for i in at)
                own = unit(w[0][at[0]] @ HINGE[limb])
                bend = math.atan2(np.cross(e - s, f - e) @ own, (e - s) @ (f - e))
                if bend < 0:
                    end = Rotation.from_matrix(w[0][at[2]])
                    w = self.turn(k, w, LIMBS[limb][1], Rotation.from_rotvec(own * -2 * bend))
                    w = self.turn(k, w, LIMBS[limb][0], between(w[1][at[2]] - s, f - s))
                    self.turn(k, w, LIMBS[limb][2], end * Rotation.from_matrix(w[0][at[2]]).inv())

    def settle(self, last=False):
        fig, n = self.fig, self.n
        low = self.lows()
        base = [self.frame(k) for k in range(n)]
        end = {}
        # 1. the palms and soles turned
        for limb, bones in LIMBS.items():
            i = fig.at[bones[2]]
            R = Rotation.from_matrix(np.array([w[0][i] for w in base]))
            deep = spread(np.clip((-low[limb] - 0.015) / 0.035, 0, 1), self.wide, self.closed)
            ease = lambda v: gaussian_filter1d(np.array(v), self.wide, axis=0, mode="wrap" if self.closed else "nearest")
            up = 1.0 if np.sum(deep * R.apply([0, 0, 1])[:, 1]) > 0.15 * np.sum(deep) else -1.0  # which side of the hand lies down
            new = []
            for k in range(n):
                if limb.endswith("Hand"):
                    palm = R[k].apply([0, 0, 1])
                    q = between(palm, [0, up, 0]).as_rotvec() * deep[k]
                    fore = unit(base[k][1][i] - base[k][1][fig.at[bones[1]]])
                    bend = lambda f: angle(Rotation.from_rotvec(q * f).apply(R[k].apply([0, 1, 0])), fore)
                    most, lo, hi = max(BACK, bend(0)), 0.0, 1.0
                    if bend(1) > most:
                        for _ in range(12):
                            mid = (lo + hi) / 2
                            lo, hi = (mid, hi) if bend(mid) < most else (lo, mid)
                        q = q * lo
                else:
                    toe = fig.at[bones[2].replace("Foot", "ToeBase")]
                    way = base[k][1][toe] - base[k][1][i]
                    flat = np.array([way[0], 0, way[2]])
                    down = math.atan2(-way[1], np.linalg.norm(flat))
                    most = max(0.0, down - math.radians(24))  # as a foot flat on the floor slopes from ankle to toe
                    # a foot hanging straight down could turn up either way: it is raised instead
                    q = unit(np.cross([0, 1, 0], flat)) * -min(most, math.radians(45)) * deep[k] * np.clip((math.radians(75) - down) / math.radians(25), 0, 1)
                new.append(q)
            end[limb] = [Rotation.from_rotvec(q) * R[k] for k, q in enumerate(ease(new))]
        # 2. the body lifted, 3. the hands and feet kept where they were, or raised to the floor
        under = np.minimum(low["Body"], low["Arm"]) if last else low["Body"]  # an arm mostly comes up with its hand
        lift = spread(np.maximum(0, -under - 0.004), self.wide, self.closed)
        for k in range(n):
            u = fig.up[fig.at[MX("Hips")]]
            self.hips[k] += np.linalg.solve(base[k][2][u] * base[k][0][u], [0, lift[k], 0])
        raised = {}
        for limb, bones in LIMBS.items():
            i = fig.at[bones[2]]
            need = np.zeros(n)
            for k in range(n):
                w = self.turn(k, base[k], bones[2], end[limb][k] * Rotation.from_matrix(base[k][0][i]).inv())
                need[k] = max(0.0, -(fig.low(w, (limb,))[limb] - lift[k]) - 0.004)
            if limb.endswith("Foot"):  # a calf in the floor comes up with its ankle
                need = np.maximum(need, -low[limb.replace("Foot", "Shin")] - 0.01)
            raised[limb] = spread(need, self.wide, self.closed)
        touch = {limb: spread(np.clip((0.05 - low[limb]) / 0.03, 0, 1), self.wide, self.closed) for limb in LIMBS}
        hipy, rise, by, turned = np.zeros(n), np.zeros(n), np.zeros(n), []
        for k in range(n):
            place = lambda b: base[k][1][fig.at[MX(b)]]

            def bears(limb, lo, hi):
                a, m, b = (base[k][1][fig.at[x]] for x in LIMBS[limb])
                full = np.linalg.norm(b - a) / (np.linalg.norm(m - a) + np.linalg.norm(b - m))
                return touch[limb][k] * np.clip((full - lo) / (hi - lo), 0, 1), (a - b)[1]
            for S in ("Left", "Right"):
                hipy[k] = max(hipy[k], bears(S + "Foot", 0.9, 0.98)[0] * (raised[S + "Foot"][k] - lift[k]))
            total = most = 0.0
            for S in ("Left", "Right"):
                w, over = bears(S + "Hand", 0.86, 0.96)
                w *= np.clip(over / 0.25 - 0.4, 0, 1)
                total, most = total + w * max(0.0, raised[S + "Hand"][k] - lift[k] - hipy[k]), most + w
            rise[k] = total / max(most, 1.0)
            tl, tr = touch["LeftFoot"][k], touch["RightFoot"][k]
            pivot = (tl * place("LeftFoot") + tr * place("RightFoot")) / max(tl + tr, 1e-6)
            arm = (place("LeftArm") + place("RightArm")) / 2 - pivot
            arm[1] = 0
            far = float(np.linalg.norm(arm))
            by[k] = max(tl, tr) * np.clip((far - 0.35) / 0.3, 0, 1)
            turned.append((pivot, arm / max(far, 1e-6), max(far, 0.3)))
        hipy, rise, by = ease(hipy), ease(rise), ease(by)
        for k in range(n):
            pivot, arm, far = turned[k]
            u = fig.up[fig.at[MX("Hips")]]
            hips = self.frame(k)[1][fig.at[MX("Hips")]]
            to = hips + [0, hipy[k] + rise[k] * (1 - by[k]), 0]
            if by[k] * rise[k] > 1e-4:
                q = Rotation.from_rotvec(np.cross(arm, [0, 1, 0]) * by[k] * math.atan2(rise[k], far))
                to = to + q.apply(hips - pivot) - (hips - pivot)
                self.turn(k, self.frame(k), MX("Hips"), q)
            self.hips[k] += np.linalg.solve(base[k][2][u] * base[k][0][u], to - hips)
        for limb, bones in LIMBS.items():
            i = fig.at[bones[2]]
            on = touch[limb]
            for k in range(n):
                if on[k] < 1e-3:  # in the air: it goes with the body
                    continue
                w = self.frame(k)
                there = w[1][i] + on[k] * (base[k][1][i] + [0, raised[limb][k], 0] - w[1][i])
                now = Rotation.from_matrix(w[0][i])
                self.carry(k, w, limb, there, Rotation.from_rotvec((end[limb][k] * now.inv()).as_rotvec() * on[k]) * now)

    def write(self):
        g, b = self.g, self.b
        clock = add(g, b, self.times, "SCALAR")
        for (name, p), c in self.ch.items():
            if p == "translation" or name in self.changed:
                q = self.hips if p == "translation" else self.rot[name].copy()
                if p == "rotation":
                    for k in range(1, len(q)):
                        if q[k] @ q[k - 1] < 0:
                            q[k] = -q[k]
                self.anim["samplers"].append({"input": clock, "output": add(g, b, q, "VEC3" if p == "translation" else "VEC4"), "interpolation": "LINEAR"})
                c["sampler"] = len(self.anim["samplers"]) - 1
        # the samplers replaced above, and their data with them when the clip is compressed for the site
        used = sorted({x["sampler"] for x in self.anim["channels"]})
        self.anim["samplers"] = [self.anim["samplers"][i] for i in used]
        for x in self.anim["channels"]:
            x["sampler"] = used.index(x["sampler"])
        g["asset"].setdefault("extras", {})["floored"] = True
        save(self.path, g, b)


def main():
    fig = Figure()
    for slug in [a for a in sys.argv[1:] if not a.startswith("--")]:
        c = Clip(fig, slug)
        show = lambda low: " ".join("%s %.0f" % (p, 100 * v.min()) for p, v in low.items())
        print("%-20s %s" % (slug, show(c.lows())), flush=True)
        if "--check" in sys.argv or c.g["asset"].get("extras", {}).get("floored"):
            continue
        for last in (False, True, True):
            c.settle(last)
        print("%-20s -> %s" % ("", show(c.lows())), flush=True)
        c.write()


if __name__ == "__main__":
    main()
