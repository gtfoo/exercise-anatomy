"""settle_arms.py for a clip that is already on the site's skeleton: a Mixamo capture, converted bone for bone.

usage: tools/myo/.venv/bin/python tools/myo/settle_clip.py <slug> [...]

Reads tools/blender/out/clips/<slug>.glb (kept beside it as <slug>.captured.glb the first time, and always read from
there), turns the upper arms and forearms about their own length until the elbows are hinges and the shoulders and
forearms are in range, and writes the clip back. Elbows, wrists and hands stay exactly where the capture has them,
but on a barbell (BAR): there the site turns each hand onto the bar (src/components/grip.ts), which wrung a forearm
settled for the captured hand, so the same hold is made here first and the arms are settled for that. Two things the
captures got wrong are put right on the way: elbows left bent under a bar held overhead, which a lifter locks (lock),
and a sprinter's elbows thrown further behind than a shoulder goes (rein).
"""
import json, math, os, shutil, struct, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation, Slerp

import settle_arms

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "blender", "out")
MX = lambda n: "mixamorig:" + n
SIDES = {"L": "Left", "R": "Right"}
BAR = {"clean-and-jerk", "snatch", "overhead-squat"}
REIN = {"sprint": 45.0}  # degrees behind the trunk; past it, two fifths of the way
# grip.ts: WRIST_BEND, ROLL_FADE and BAR_LIE
WRIST_BEND, ROLL_FADE, LIE, SLACK = math.radians(60), np.radians([8, 35]), np.radians([68, 104]), math.radians(20)


def load(path):
    data = open(path, "rb").read()
    off, chunks = 12, []
    while off < len(data):
        n, _ = struct.unpack_from("<II", data, off)
        chunks.append(data[off + 8: off + 8 + n])
        off += 8 + n
    return json.loads(chunks[0]), bytearray(chunks[1])


def save(path, g, b):
    b = bytes(b) + b"\0" * (-len(b) % 4)
    g["buffers"][0]["byteLength"] = len(b)
    j = json.dumps(g, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(j) + 8 + len(b)))
        f.write(struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(b), 0x004E4942) + b)


def read(g, b, i):
    a = g["accessors"][i]
    v = g["bufferViews"][a["bufferView"]]
    k = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
    assert a["componentType"] == 5126 and not v.get("byteStride")
    return np.frombuffer(bytes(b), "<f4", a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k).astype(float)


def add(g, b, arr, kind):
    b += b"\0" * (-len(b) % 4)
    raw = np.asarray(arr, dtype="<f4").tobytes()
    g["bufferViews"].append({"buffer": 0, "byteOffset": len(b), "byteLength": len(raw)})
    b += raw
    acc = {"bufferView": len(g["bufferViews"]) - 1, "componentType": 5126, "count": len(arr), "type": kind}
    if kind == "SCALAR":
        acc.update(min=[float(np.min(arr))], max=[float(np.max(arr))])
    g["accessors"].append(acc)
    return len(g["accessors"]) - 1


def world_rest(g):
    """Each bone's rest turn in the world and its parent's name, from the figure the site plays."""
    names = [n.get("name", "") for n in g["nodes"]]
    parent = {c: i for i, n in enumerate(g["nodes"]) for c in n.get("children", [])}
    R = {}

    def of(i):
        if i not in R:
            own = Rotation.from_quat(g["nodes"][i].get("rotation", [0, 0, 0, 1]))
            R[i] = of(parent[i]) * own if i in parent else own
        return R[i]
    return {names[i]: of(i) for i in range(len(names))}, {names[c]: names[p] for c, p in parent.items()}, {n.get("name", ""): n.get("rotation", [0, 0, 0, 1]) for n in g["nodes"]}


def unit(v):
    v = np.asarray(v, dtype=float)
    return v / max(float(np.linalg.norm(v)), 1e-12)


def between(a, b):
    """The least turn from a to b."""
    a, b = unit(a), unit(b)
    n, c = np.cross(a, b), float(a @ b)
    s = np.linalg.norm(n)
    return Rotation.from_rotvec(n / s * math.atan2(s, c)) if s > 1e-9 else Rotation.identity()


def angle(a, b):
    return math.atan2(np.linalg.norm(np.cross(a, b)), a @ b)


def move(a, k, B, A, w):
    """Turn a frame's forearm by B about the elbow, then the whole arm by A about the shoulder; the hand keeps its turn
    unless w."""
    s, e = a["s"][k], a["e"][k]
    a["w"][k] = s + A.apply(e + B.apply(a["w"][k] - e) - s)
    a["e"][k] = s + A.apply(e - s)
    a["up"][k], a["fore"][k] = A * a["up"][k], A * B * a["fore"][k]
    if w:
        a["hand"][k] = A * B * a["hand"][k]


def lock(arms):
    """The elbows straightened as the bar passes overhead, pushing it up along the line it is on."""
    for a in arms.values():
        full = np.linalg.norm(a["e"] - a["s"], axis=1) + np.linalg.norm(a["w"] - a["e"], axis=1)
        high = np.clip(((a["w"] - a["s"])[:, 1] / full - 0.4) / 0.42, 0, 1)
        high = gaussian_filter1d(high * high * (3 - 2 * high), 2.5, mode="nearest")
        for k in range(len(a["s"])):
            s, e, w, f = a["s"][k], a["e"][k], a["w"][k], high[k]
            l1, l2, line = np.linalg.norm(e - s), np.linalg.norm(w - e), w - s
            x = np.linalg.norm(line)
            hinge = np.cross(e - s, w - e)
            if f < 1e-3 or hinge @ hinge < 1e-8:
                continue
            inner = lambda x: math.acos(np.clip((l1 * l1 + l2 * l2 - x * x) / (2 * l1 * l2), -1, 1))
            to = max(x, x + (0.998 * (l1 + l2) - x) * f)
            B = Rotation.from_rotvec(unit(hinge) * (inner(x) - inner(to)))
            move(a, k, B, between(e + B.apply(w - e) - s, line), False)


def rein(arms, trunk, most):
    """The upper arms brought in from behind the trunk where they go past `most` degrees, the forearms and hands with
    them, and the loose hands half way to straight."""
    for a in arms.values():
        for k in range(len(a["s"])):
            u = trunk[k].inv().apply(unit(a["e"][k] - a["s"][k]))
            back = math.degrees(math.atan2(-u[2], -u[1]))
            over = 0.6 * max(0.0, back - most) if back < 150 else 0.0
            move(a, k, Rotation.identity(), Rotation.from_rotvec(trunk[k].apply([-1.0, 0, 0]) * math.radians(over)), True)
            far = a["hand"][k].apply([0, 1, 0])
            a["hand"][k] = Rotation.from_rotvec(between(far, a["w"][k] - a["e"][k]).as_rotvec() * 0.5) * a["hand"][k]


def hold_bar(arms):
    """grip.ts's hold on a bar from hand to hand, a frame at a time. `arms`: per side, the shoulder's, elbow's and
    wrist's places and the three bones' world turns; the turns are changed in place."""
    grips = json.load(open(os.path.join(HERE, "..", "..", "src", "lib", "grips.json")))["handle"]
    point = {S: np.array(grips[SIDES[S]]["point"]) for S in "LR"}
    axis = {S: unit(np.array(grips[SIDES[S]]["axis"])) for S in "LR"}
    n = len(arms["L"]["s"])
    at = {S: arms[S]["w"] + arms[S]["hand"].apply(point[S]) for S in "LR"}
    line = np.array([unit(d) for d in at["L"] - at["R"]])
    for S in "LR":
        a = arms[S]
        sense = np.sign(np.sum(a["hand"].apply(axis[S]) * line))
        up, fo, ha = ([r[k] for k in range(n)] for r in (a["up"], a["fore"], a["hand"]))
        for k in range(n):
            s, e, w = a["s"][k], a["e"][k], a["w"][k]
            U, F, H, d = up[k], fo[k], ha[k], line[k] * sense
            for _ in range(6):
                along = unit(w - e)
                apart, out = angle(along if along @ d > 0 else -along, d), angle(along, d)
                askew = np.clip(np.clip(out, *LIE) - out, -SLACK, SLACK)
                to = Rotation.from_rotvec(unit(np.cross(along, d)) * askew).apply(d)
                T = between(H.apply(axis[S]), to)
                q = T.as_quat()
                t = along @ q[:3]
                H = T * H
                F = Rotation.from_quat([*(along * t), q[3]]) * F
                far = H.apply([0, 1, 0])
                bend = angle(far, along)
                if bend > WRIST_BEND:
                    x, y = far - d * (far @ d), along - d * (along @ d)
                    roll = math.atan2(np.cross(x, y) @ d, x @ y)
                    f = np.clip((apart - ROLL_FADE[0]) / (ROLL_FADE[1] - ROLL_FADE[0]), 0, 1)
                    H = Rotation.from_rotvec(d * roll * (bend - WRIST_BEND) * f * f * (3 - 2 * f) / bend) * H
                goal = at[S][k] - H.apply(point[S])
                l1, l2 = np.linalg.norm(e - s), np.linalg.norm(w - e)
                reach = np.clip(np.linalg.norm(goal - s), abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4)
                inner = lambda x: math.acos(np.clip((l1 * l1 + l2 * l2 - x * x) / (2 * l1 * l2), -1, 1))
                hinge = np.cross(e - s, w - e)
                if hinge @ hinge > 1e-8:
                    B = Rotation.from_rotvec(unit(hinge) * (inner(np.linalg.norm(w - s)) - inner(reach)))
                    F, w = B * F, e + B.apply(w - e)
                A = between(w - s, goal - s)
                U, F, e, w = A * U, A * F, s + A.apply(e - s), s + A.apply(w - s)
            up[k], fo[k], ha[k] = U, F, H
        a["up"], a["fore"], a["hand"] = (Rotation.concatenate(x) for x in (up, fo, ha))


def main():
    fig, _ = load(os.path.join(OUT, "figure-mixamo.glb"))
    rest, parent, local = world_rest(fig)
    place = {x.get("name", ""): np.array(x.get("translation", [0, 0, 0])) for x in fig["nodes"]}
    cb = {k: Rotation.from_quat([v[1], v[3], -v[2], v[0]]) for k, v in json.load(open(os.path.join(OUT, "mixamo-rig.json")))["cb"].items()}
    rig = settle_arms.load_rig()
    for slug in sys.argv[1:]:
        path = os.path.join(OUT, "clips", slug + ".glb")
        kept = os.path.join(OUT, "clips", slug + ".captured.glb")
        if not os.path.exists(kept):
            shutil.copy2(path, kept)
        g, b = load(kept)
        anim = g["animations"][0]
        track = {}
        for ch in anim["channels"]:
            if ch["target"]["path"] == "rotation":
                smp = anim["samplers"][ch["sampler"]]
                track[g["nodes"][ch["target"]["node"]]["name"]] = (read(g, b, smp["input"])[:, 0], read(g, b, smp["output"]), ch)
        times = max((t for t, _, _ in track.values()), key=len)
        n = len(times)
        W = {}

        def world(name):
            if name not in W:
                if name in track and len(track[name][0]) > 1:
                    t, q, _ = track[name]
                    own = Slerp(t, Rotation.from_quat(q))(np.clip(times, t[0], t[-1]))
                else:
                    own = Rotation.from_quat(np.tile(track[name][1][0] if name in track else local[name], (n, 1)))
                W[name] = world(parent[name]) * own if name in parent else own
            return W[name]
        P = {}

        def spot(name):
            """Where a bone starts, measured from the hips."""
            if name == MX("Hips"):
                return np.zeros((n, 3))
            if name not in P:
                P[name] = spot(parent[name]) + world(parent[name]).apply(place[name])
            return P[name]
        if slug in BAR or slug in REIN:
            arms = {S: {"s": spot(MX(side + "Arm")), "e": spot(MX(side + "ForeArm")), "w": spot(MX(side + "Hand")),
                        "up": world(MX(side + "Arm")), "fore": world(MX(side + "ForeArm")), "hand": world(MX(side + "Hand"))} for S, side in SIDES.items()}
            for a in arms.values():
                a.update({b_: [a[b_][k] for k in range(n)] for b_ in ("up", "fore", "hand")}, s=a["s"].copy(), e=a["e"].copy(), w=a["w"].copy())
            if slug in REIN:
                rein(arms, world(MX("Spine2")) * rest[MX("Spine2")].inv(), REIN[slug])
            else:
                lock(arms)
            for a in arms.values():
                a.update({b_: Rotation.concatenate(a[b_]) for b_ in ("up", "fore", "hand")})
            if slug in BAR:
                hold_bar(arms)
            for S, side in SIDES.items():
                W.update({MX(side + "Arm"): arms[S]["up"], MX(side + "ForeArm"): arms[S]["fore"], MX(side + "Hand"): arms[S]["hand"]})
        ours = lambda name, bone: (world(MX(name)) * rest[MX(name)].inv() * cb[bone]).as_quat()
        bones = {"spine": ours("Spine2", "spine")}
        for S, side in SIDES.items():
            for b_, m in (("upper_arm.", "Arm"), ("forearm.", "ForeArm"), ("hand.", "Hand")):
                bones[b_ + S] = ours(side + m, b_ + S)
        samples = [{"q": {k: list(v[i]) for k, v in bones.items()}} for i in range(n)]
        show = lambda r: "  ".join("%s %s" % (S, " ".join("%s %.0f" % kv for kv in v.items())) for S, v in r.items())
        print("%-16s %d frames  %s" % (slug, n, show(settle_arms.report(samples, rig))))
        done = settle_arms.settle(samples, rig, rep=min(n, round(3 * (n - 1) / (times[-1] - times[0]))), overhead=slug in BAR)
        print("%-16s        ->  %s" % ("", show(settle_arms.report(done, rig))))
        if all((Rotation.from_quat(q[-1]) * Rotation.from_quat(q[0]).inv()).magnitude() < 0.1 for _, q, _ in track.values() if len(q) > 1):
            done[-1] = done[0]  # a loop that ends on its first frame goes on doing so
        clock = add(g, b, times, "SCALAR")
        for S, side in SIDES.items():
            up = Rotation.from_quat([f["q"]["upper_arm." + S] for f in done]) * cb["upper_arm." + S].inv() * rest[MX(side + "Arm")]
            fo = Rotation.from_quat([f["q"]["forearm." + S] for f in done]) * cb["forearm." + S].inv() * rest[MX(side + "ForeArm")]
            new = {side + "Arm": world(parent[MX(side + "Arm")]).inv() * up, side + "ForeArm": up.inv() * fo, side + "Hand": fo.inv() * world(MX(side + "Hand"))}
            for name, q in new.items():
                q = q.as_quat()
                for k in range(1, n):
                    if q[k] @ q[k - 1] < 0:
                        q[k] = -q[k]
                ch = track[MX(name)][2]
                anim["samplers"].append({"input": clock, "output": add(g, b, q, "VEC4"), "interpolation": "LINEAR"})
                ch["sampler"] = len(anim["samplers"]) - 1
        save(path, g, b)


if __name__ == "__main__":
    main()
