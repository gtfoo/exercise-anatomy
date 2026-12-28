import type { CurvePoint, Exercise, MuscleActivation } from "./types";
import { BRACE, GRIP, HELP, HOLD, LONG_AT_BOTTOM, LONG_AT_START, PRIME, RAISE, STEADY, UP, gripping, lift, m, scaled, t, type Muscle } from "./gym";
import { shifted } from "./types";

// Thirty more, and one (owner, 2026-12-26: "yes go ahead with the 20", "add
// the push-up variations too, and the yoga ones too", "clapping push up"), designed like gym.ts's
// (tools/myo/designed_clip.py). Each is one rep, one cycle, or one pose
// entered, held and left. The load is not modelled. Activation is qualitative.

type Curve = readonly CurvePoint[];
type Camera = NonNullable<Exercise["camera"]>;
const PLAIN = { props: undefined } as const;
const at = (position: Camera["position"], target: Camera["target"]): Camera => ({ position, target });
/** The right side does it first, landing or lifting at the start of the cycle; the left half a cycle later. */
const alternating = (id: string, group: string, role: Muscle["role"], right: Curve, note: string, long?: Curve): Muscle => ({
  ...m(id, group, role, shifted(right, 0.5), note, long ? { stretch: shifted(long, 0.5), stretchRight: long } : {}),
  right,
});
const EVEN = t([0, 0.6], [0.5, 0.7], [1, 0.6]);
const barGrip = [m("forearm-flexors", "Grip", HOLD, GRIP, "Grip the bar."), m("forearm-extensors", "Grip", HOLD, scaled(GRIP, 0.6), "Hold the wrists steady against the grip.")];
const handles = [m("forearm-flexors", "Grip", HOLD, scaled(GRIP, 0.6), "Hold the handles.")];

// ---------- presses and arms ----------
const PRESS = t([0, 0.8], [0.15, 1], [0.35, 0.75], [0.48, 0.45], [0.7, 0.55], [0.9, 0.75], [1, 0.8]);
const LOCK = t([0, 0.5], [0.2, 0.8], [0.42, 1], [0.5, 0.5], [0.75, 0.55], [1, 0.5]);
const PRESS_UP: Exercise["phases"] = [
  { name: "press", t0: 0, t1: 0.45 },
  { name: "top", t0: 0.45, t1: 0.52 },
  { name: "lower", t0: 0.52, t1: 1 },
];
export const dumbbellBenchPress = lift("dumbbell-bench-press", "Dumbbell bench press", "Weights", 3200, at([2.4, 1.5, 1.9], [0, 0.7, -0.15]), PRESS_UP, [
  m("pectoralis-major", "Chest", PRIME, PRESS, "Brings the upper arms up and together over the chest.", { stretch: scaled(LONG_AT_START, 1.2) }),
  m("anterior-deltoid", "Shoulder", PRIME, scaled(PRESS, 0.85), "Raises the upper arms with the chest.", { stretch: scaled(LONG_AT_START, 0.9) }),
  m("triceps-lateral-head", "Arm", HELP, LOCK, "Straightens the elbows, most toward the top."),
  m("triceps-medial-head", "Arm", HELP, LOCK, "The deep head: straightens the elbows."),
  m("triceps-long-head", "Arm", HELP, scaled(LOCK, 0.8), "Straightens the elbows with the other heads."),
  m("coracobrachialis", "Shoulder", HELP, scaled(PRESS, 0.5), "Helps draw the upper arms in."),
  m("serratus-anterior", "Shoulder blade", HOLD, scaled(LOCK, 0.6), "Steadies the shoulder blades on the bench."),
  m("biceps-brachii", "Arm", HOLD, scaled(STEADY, 0.9), "Keeps the forearms upright: each dumbbell can drift, where a bar cannot."),
  m("infraspinatus", "Shoulder", HOLD, STEADY, "Keeps the ball of the shoulder in the middle of its socket."),
  m("subscapularis", "Shoulder", HOLD, STEADY, "Steadies the shoulder from the front."),
  ...gripping,
], { scenery: { kind: "bench", top: 0.405, length: 1.12, z: -0.14 } });

const OUT_OF_CHEST = t([0, 0.45], [0.25, 0.5], [0.46, 0.8], [0.58, 1], [0.8, 0.8], [1, 0.45]);
const LOCK_OUT = t([0, 0.55], [0.25, 0.5], [0.46, 0.7], [0.62, 0.9], [0.85, 1], [1, 0.55]);
export const closeGripBenchPress = lift("close-grip-bench-press", "Close-grip bench press", "Weights", 3200, at([2.3, 1.5, 1.9], [0, 0.7, -0.2]), [
  { name: "lower", t0: 0, t1: 0.46 },
  { name: "at the chest", t0: 0.46, t1: 0.5 },
  { name: "press", t0: 0.5, t1: 1 },
], [
  m("triceps-lateral-head", "Arm", PRIME, LOCK_OUT, "Straightens the elbows; the narrow grip gives it more of the lift.", { stretch: scaled(LONG_AT_BOTTOM, 0.8) }),
  m("triceps-medial-head", "Arm", PRIME, LOCK_OUT, "The deep head: straightens the elbows.", { stretch: scaled(LONG_AT_BOTTOM, 0.8) }),
  m("triceps-long-head", "Arm", PRIME, scaled(LOCK_OUT, 0.85), "Straightens the elbows, and steadies the upper arms by the sides.", { stretch: scaled(LONG_AT_BOTTOM, 0.6) }),
  m("anterior-deltoid", "Shoulder", PRIME, OUT_OF_CHEST, "Raises the upper arms from beside the ribs.", { stretch: scaled(LONG_AT_BOTTOM, 0.8) }),
  m("pectoralis-major", "Chest", HELP, scaled(OUT_OF_CHEST, 0.75), "Helps raise the arms; less than with the hands wide.", { stretch: scaled(LONG_AT_BOTTOM, 0.7) }),
  m("coracobrachialis", "Shoulder", HELP, scaled(OUT_OF_CHEST, 0.5), "Helps lift the upper arms ahead."),
  m("serratus-anterior", "Shoulder blade", HOLD, scaled(BRACE, 0.6), "Steadies the shoulder blades on the bench."),
  m("latissimus-dorsi", "Back", HOLD, scaled(BRACE, 0.5), "Keeps the elbows by the sides on the way down."),
  m("infraspinatus", "Shoulder", HOLD, STEADY, "Keeps the ball of the shoulder in the middle of its socket."),
  ...barGrip,
], { props: "barbell", scenery: { kind: "bench", top: 0.405, length: 1.12, z: -0.14 } });

export const arnoldPress = lift("arnold-press", "Arnold press", "Weights", 3600, at([1.6, 1.4, 2.9], [0, 0.95, 0]), [
  { name: "open and press", t0: 0, t1: 0.45 },
  { name: "top", t0: 0.45, t1: 0.52 },
  { name: "lower and close", t0: 0.52, t1: 1 },
], [
  m("anterior-deltoid", "Shoulder", PRIME, t([0, 0.7], [0.15, 1], [0.35, 0.9], [0.48, 0.55], [0.75, 0.7], [1, 0.7]), "Raises the arms all the way; starting in front of the body keeps it busy from the first moment."),
  m("middle-deltoid", "Shoulder", PRIME, t([0, 0.25], [0.15, 0.7], [0.3, 1], [0.48, 0.6], [0.7, 0.7], [0.88, 0.45], [1, 0.25]), "Carries the elbows out to the sides and on up."),
  m("triceps-lateral-head", "Arm", HELP, LOCK, "Straightens the elbows toward the top."),
  m("triceps-long-head", "Arm", HELP, scaled(LOCK, 0.85), "Straightens the elbows with the other heads."),
  m("triceps-medial-head", "Arm", HELP, LOCK, "The deep head: straightens the elbows."),
  m("supraspinatus", "Shoulder", HELP, scaled(PRESS, 0.6), "Helps raise the arms and holds the joint together."),
  m("infraspinatus", "Shoulder", HELP, t([0, 0.3], [0.22, 0.75], [0.48, 0.5], [0.78, 0.6], [1, 0.3]), "Turns the arms outward as the elbows open."),
  m("teres-minor", "Shoulder", HELP, t([0, 0.25], [0.22, 0.65], [0.48, 0.45], [0.78, 0.5], [1, 0.25]), "Turns the arms outward with the infraspinatus."),
  m("biceps-brachii", "Arm", HOLD, t([0, 0.6], [0.25, 0.3], [0.48, 0.15], [0.75, 0.3], [1, 0.6]), "Holds the elbows bent, palms toward the face, at the start."),
  m("serratus-anterior", "Shoulder blade", HELP, scaled(LOCK, 0.8), "Turns the shoulder blades to follow the arms."),
  m("upper-trapezius", "Shoulder blade", HELP, scaled(LOCK, 0.75), "Turns the shoulder blades up under the load."),
  m("lower-trapezius", "Shoulder blade", HELP, scaled(LOCK, 0.65), "Turns the shoulder blades up from below."),
  m("rectus-abdominis", "Trunk", HOLD, STEADY, "Keeps the back from arching off the pad."),
  ...gripping,
], { scenery: { kind: "bench", top: 0.405, length: 0.34, z: 0.055, back: { tilt: 80, length: 0.8 } } });

export const uprightRow = lift("upright-row", "Upright row", "Weights", 2800, at([1.7, 1.5, 2.8], [0, 1.0, 0]), [{ name: "pull", t0: 0, t1: 0.42 }, ...UP.slice(1)], [
  m("middle-deltoid", "Shoulder", PRIME, RAISE, "Lifts the elbows out to the sides."),
  m("upper-trapezius", "Shoulder blade", PRIME, scaled(RAISE, 0.9), "Lifts and turns the shoulder blades as the elbows rise.", { stretch: scaled(LONG_AT_START, 0.4) }),
  m("anterior-deltoid", "Shoulder", HELP, scaled(RAISE, 0.6), "Helps lift the arms, the bar in front of the body."),
  m("supraspinatus", "Shoulder", HELP, scaled(RAISE, 0.7), "Starts the arms on their way up and holds the joint together."),
  m("biceps-brachii", "Arm", HELP, scaled(RAISE, 0.6), "Bends the elbows as the bar comes up."),
  m("brachialis", "Arm", HELP, scaled(RAISE, 0.65), "Bends the elbows with the palms toward the body."),
  m("brachioradialis", "Arm", HELP, scaled(RAISE, 0.6), "Bends the elbows from the forearm."),
  m("serratus-anterior", "Shoulder blade", HELP, scaled(RAISE, 0.5), "Turns the shoulder blades up with the trapezius."),
  m("lower-trapezius", "Shoulder blade", HELP, scaled(RAISE, 0.45), "Turns the shoulder blades from below."),
  m("subscapularis", "Shoulder", HOLD, STEADY, "Holds the joint: the arms are turned inward all the way."),
  m("erector-spinae", "Trunk", HOLD, STEADY, "Keeps the trunk upright, without a swing."),
  m("rectus-abdominis", "Trunk", HOLD, STEADY, "Braces the trunk with the back muscles."),
  ...barGrip,
], { props: "barbell" });

export const preacherCurl = lift("preacher-curl", "Preacher curl", "Weights", 3200, at([2.2, 1.4, 2.0], [0, 0.85, 0.15]), [{ name: "curl", t0: 0, t1: 0.42 }, ...UP.slice(1)], [
  m("biceps-brachii", "Arm", PRIME, t([0, 0.6], [0.12, 1], [0.28, 0.9], [0.42, 0.6], [0.5, 0.55], [0.75, 0.8], [0.92, 0.85], [1, 0.6]), "Bends the elbows, palms up. On the sloped pad it is hardest near the bottom, where the forearms are closest to level.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("brachialis", "Arm", PRIME, t([0, 0.6], [0.12, 1], [0.28, 0.9], [0.42, 0.6], [0.5, 0.55], [0.75, 0.8], [0.92, 0.85], [1, 0.6]), "Bends the elbows under the biceps; the arms held ahead of the body leave it more to do.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("brachioradialis", "Arm", HELP, scaled(RAISE, 0.55), "Helps bend the elbows from the forearm."),
  ...barGrip,
  m("anterior-deltoid", "Shoulder", HOLD, scaled(STEADY, 0.8), "Keeps the arms on the pad."),
  m("pectoralis-major", "Shoulder", HOLD, scaled(STEADY, 0.5), "Holds the upper arms side by side."),
  m("upper-trapezius", "Shoulder blade", HOLD, scaled(STEADY, 0.7), "Steadies the shoulders over the pad."),
  m("erector-spinae", "Trunk", HOLD, STEADY, "Holds the trunk against the pad without rounding."),
], { props: "barbell", scenery: { kind: "gym-machine", moves: "preacher", hips: [0.52, 0], tilt: 48, at: [0.928, 0.146] } });

const FLY_IN = t([0, 0.55], [0.12, 0.9], [0.3, 1], [0.42, 0.95], [0.5, 0.85], [0.75, 0.6], [1, 0.55]);
export const pecDeck = lift("pec-deck", "Pec deck", "Weights", 3000, at([1.7, 1.6, 2.7], [0, 0.95, 0.1]), [{ name: "bring together", t0: 0, t1: 0.42 }, { name: "squeeze", t0: 0.42, t1: 0.5 }, { name: "open", t0: 0.5, t1: 1 }], [
  m("pectoralis-major", "Chest", PRIME, FLY_IN, "Sweeps the arms together in front of the chest.", { stretch: scaled(LONG_AT_START, 1.25) }),
  m("anterior-deltoid", "Shoulder", HELP, scaled(FLY_IN, 0.7), "Brings the arms ahead with the chest.", { stretch: scaled(LONG_AT_START, 0.9) }),
  m("coracobrachialis", "Shoulder", HELP, scaled(FLY_IN, 0.6), "Draws the upper arms toward the middle."),
  m("pectoralis-minor", "Shoulder blade", HELP, scaled(FLY_IN, 0.5), "Draws the shoulder blades forward at the end."),
  m("serratus-anterior", "Shoulder blade", HELP, scaled(FLY_IN, 0.55), "Slides the shoulder blades forward round the ribs."),
  m("biceps-brachii", "Arm", HOLD, scaled(FLY_IN, 0.5), "Keeps the softly bent elbows from opening.", { stretch: scaled(LONG_AT_START, 0.4) }),
  m("subscapularis", "Shoulder", HOLD, scaled(STEADY, 0.9), "Steadies the front of the joint while the arms are wide."),
  m("middle-deltoid", "Shoulder", HOLD, scaled(STEADY, 0.7), "Holds the arms up level."),
  m("rectus-abdominis", "Trunk", HOLD, STEADY, "Keeps the back against the pad."),
  ...handles,
], { props: undefined, scenery: { kind: "gym-machine", moves: "pec", hips: [0.52, 0], tilt: 84 } });

// ---------- hips and legs ----------
const FROM_SEAT = (moves: "abduct" | "adduct") => ({ props: undefined, scenery: { kind: "gym-machine", moves, hips: [0.6, 0], tilt: 78, grip: [0.27, 0.57, -0.02], along: [0, 0.2, 1] } }) satisfies Partial<Exercise>;
export const hipAbduction = lift("hip-abduction", "Hip abduction machine", "Legs and hips", 2800, at([1.3, 1.6, 2.6], [0, 0.65, 0.15]), [{ name: "press apart", t0: 0, t1: 0.42 }, ...UP.slice(1)], [
  m("gluteus-medius", "Outer hip", PRIME, RAISE, "Presses the thighs apart; sitting, its back part does most.", { stretch: scaled(LONG_AT_START, 0.6) }),
  m("gluteus-minimus", "Outer hip", PRIME, scaled(RAISE, 0.85), "The deep partner of the gluteus medius.", { stretch: scaled(LONG_AT_START, 0.6) }),
  m("gluteus-maximus", "Outer hip", PRIME, scaled(RAISE, 0.8), "Its upper part draws the bent thighs outward.", { stretch: scaled(LONG_AT_START, 0.6) }),
  m("tensor-fasciae-latae", "Outer hip", HELP, scaled(RAISE, 0.65), "Helps from the front of the hip."),
  m("transversus-abdominis", "Trunk", HOLD, STEADY, "Keeps the belly drawn in and the pelvis still."),
  m("erector-spinae", "Trunk", HOLD, scaled(STEADY, 0.8), "Keeps the back tall against the pad."),
  m("latissimus-dorsi", "Arms", HOLD, scaled(STEADY, 0.6), "Pulls on the handles to keep the hips on the seat."),
  ...handles,
], FROM_SEAT("abduct"));

export const hipAdduction = lift("hip-adduction", "Hip adduction machine", "Legs and hips", 2800, at([1.3, 1.6, 2.6], [0, 0.65, 0.15]), [{ name: "squeeze together", t0: 0, t1: 0.42 }, { name: "hold", t0: 0.42, t1: 0.5 }, { name: "let open", t0: 0.5, t1: 1 }], [
  m("adductor-magnus", "Inner thigh", PRIME, RAISE, "The largest of the inner thigh: draws the thighs together.", { stretch: scaled(LONG_AT_START, 1.1) }),
  m("adductor-longus", "Inner thigh", PRIME, RAISE, "Draws the thighs together.", { stretch: scaled(LONG_AT_START, 1.2) }),
  m("adductor-brevis", "Inner thigh", PRIME, scaled(RAISE, 0.9), "The short one, under the adductor longus.", { stretch: scaled(LONG_AT_START, 1.1) }),
  m("gracilis", "Inner thigh", HELP, scaled(RAISE, 0.75), "Runs from the pelvis to below the knee along the inside.", { stretch: scaled(LONG_AT_START, 1.1) }),
  m("pectineus", "Inner thigh", HELP, scaled(RAISE, 0.7), "Helps from the top of the thigh.", { stretch: scaled(LONG_AT_START, 1.0) }),
  m("transversus-abdominis", "Trunk", HOLD, STEADY, "Keeps the belly drawn in and the pelvis still."),
  m("erector-spinae", "Trunk", HOLD, scaled(STEADY, 0.8), "Keeps the back tall against the pad."),
  m("latissimus-dorsi", "Arms", HOLD, scaled(STEADY, 0.6), "Pulls on the handles to keep the hips on the seat."),
  ...handles,
], FROM_SEAT("adduct"));

export const seatedCalfRaise = lift("seated-calf-raise", "Seated calf raise", "Legs and hips", 2600, at([2.3, 1.0, 1.9], [0, 0.5, 0.25]), UP, [
  m("soleus", "Calf", PRIME, RAISE, "Lifts the heels. With the knees bent the gastrocnemius is slack, so the soleus does most of the work.", { stretch: scaled(LONG_AT_START, 1.25) }),
  m("gastrocnemius-medial", "Calf", HELP, scaled(RAISE, 0.35), "Helps little: it is shortened by the bent knee."),
  m("gastrocnemius-lateral", "Calf", HELP, scaled(RAISE, 0.35), "Helps little, like the inner head."),
  m("fibularis", "Ankle", HELP, scaled(RAISE, 0.45), "Keeps the weight over the big toe as the heel rises."),
  m("tibialis-anterior", "Ankle", HOLD, scaled(STEADY, 0.4), "Steadies the ankle from the front."),
  m("erector-spinae", "Trunk", HOLD, scaled(STEADY, 0.7), "Keeps the trunk upright on the seat."),
  ...handles,
], { props: undefined, scenery: { kind: "gym-machine", moves: "calf", hips: [0.535, 0], tilt: 90, at: [0.12, 0.6] } });

const EXTEND = t([0, 0.35], [0.12, 0.85], [0.28, 1], [0.42, 0.9], [0.5, 0.8], [0.75, 0.65], [1, 0.35]);
export const backExtension = lift("back-extension", "Back extension", "Core", 3200, at([2.9, 1.2, 1.2], [0, 0.65, 0.1]), UP, [
  m("erector-spinae", "Back", PRIME, EXTEND, "Holds the back straight as the trunk rises.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("gluteus-maximus", "Hips", PRIME, EXTEND, "Raises the trunk by straightening the hips.", { stretch: scaled(LONG_AT_START, 1.1) }),
  m("biceps-femoris", "Hips", PRIME, scaled(EXTEND, 0.85), "Straightens the hips with the glutes, the heels held by the roller.", { stretch: scaled(LONG_AT_START, 1.2) }),
  m("semitendinosus", "Hips", HELP, scaled(EXTEND, 0.8), "Straightens the hips with the biceps femoris.", { stretch: scaled(LONG_AT_START, 1.2) }),
  m("semimembranosus", "Hips", HELP, scaled(EXTEND, 0.8), "Straightens the hips with the other hamstrings.", { stretch: scaled(LONG_AT_START, 1.2) }),
  m("adductor-magnus", "Hips", HELP, scaled(EXTEND, 0.5), "Its back part helps straighten the hips."),
  m("rhomboids", "Upper back", HOLD, scaled(EXTEND, 0.4), "Hold the shoulder blades still, the arms crossed."),
  m("middle-trapezius", "Upper back", HOLD, scaled(EXTEND, 0.4), "Hold the shoulder blades with the rhomboids."),
  m("transversus-abdominis", "Trunk", HOLD, STEADY, "Braces the trunk from the front."),
  m("soleus", "Lower leg", HOLD, scaled(STEADY, 0.7), "Presses the feet into the plate."),
], { props: undefined, scenery: { kind: "gym-machine", moves: "back-extension", hips: [0.24, -0.555], tilt: 45 } });

const KICK = t([0, 0.3], [0.1, 0.75], [0.21, 1], [0.26, 1], [0.38, 0.6], [0.5, 0.3], [1, 0.3]);
const KNEELING_SIDE = t([0, 0.35], [0.21, 0.7], [0.26, 0.7], [0.5, 0.35], [1, 0.35]);
const kicking = (id: string, group: string, role: Muscle["role"], k: number, note: string): Muscle => alternating(id, group, role, scaled(KICK, k), note);
export const donkeyKick = lift("donkey-kick", "Donkey kick", "Legs and hips", 4400, at([-2.7, 1.1, 1.2], [0, 0.45, 0]), [
  { name: "right leg up", t0: 0, t1: 0.21 },
  { name: "hold", t0: 0.21, t1: 0.26 },
  { name: "lower", t0: 0.26, t1: 0.5 },
  { name: "left leg up", t0: 0.5, t1: 0.71 },
  { name: "hold", t0: 0.71, t1: 0.76 },
  { name: "lower", t0: 0.76, t1: 1 },
], [
  kicking("gluteus-maximus", "Hips", PRIME, 1, "Lifts the thigh behind; with the knee bent the hamstrings can help less."),
  kicking("biceps-femoris", "Hips", HELP, 0.55, "Helps lift the thigh and keeps the knee bent."),
  kicking("semitendinosus", "Hips", HELP, 0.55, "Helps lift the thigh and keeps the knee bent."),
  kicking("semimembranosus", "Hips", HELP, 0.5, "Helps with the other hamstrings."),
  alternating("gluteus-medius", "Hips", HOLD, shifted(KNEELING_SIDE, 0.5), "On the kneeling side: keeps the pelvis level."),
  m("erector-spinae", "Trunk", HOLD, scaled(EVEN, 0.8), "Keeps the back level."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(EVEN, 0.7), "Keeps the lower back from sagging as the leg rises."),
  m("internal-obliques", "Trunk", HOLD, scaled(EVEN, 0.75), "Keep the pelvis from turning."),
  m("external-obliques", "Trunk", HOLD, scaled(EVEN, 0.75), "Keep the pelvis from turning with the internal obliques."),
  m("serratus-anterior", "Arms", HOLD, scaled(EVEN, 0.7), "Presses the body up from the hands."),
  m("triceps-long-head", "Arms", HOLD, scaled(EVEN, 0.55), "Keeps the elbows straight."),
], PLAIN);

// ---------- core and the whole body ----------
export const reverseCrunch = lift("reverse-crunch", "Reverse crunch", "Core", 2800, at([2.5, 1.0, 1.0], [0, 0.35, -0.15]), [{ name: "curl up", t0: 0, t1: 0.42 }, ...UP.slice(1)], [
  m("rectus-abdominis", "Abdominals", PRIME, RAISE, "Draws the pelvis toward the ribs, curling the hips off the floor."),
  m("external-obliques", "Abdominals", HELP, scaled(RAISE, 0.75), "Curl the pelvis with the rectus, both sides at once."),
  m("internal-obliques", "Abdominals", HELP, scaled(RAISE, 0.65), "Curl the pelvis with the external obliques."),
  m("transversus-abdominis", "Abdominals", HOLD, STEADY, "Keeps the belly drawn in."),
  m("rectus-femoris", "Hips", HELP, scaled(RAISE, 0.5), "Keeps the knees over the hips."),
  m("tensor-fasciae-latae", "Hips", HELP, scaled(RAISE, 0.4), "Helps hold the thighs up."),
  m("pectineus", "Hips", HELP, scaled(RAISE, 0.4), "Helps draw the thighs in."),
  m("latissimus-dorsi", "Arms", HOLD, scaled(RAISE, 0.45), "Presses the arms into the floor to steady the shoulders."),
  m("triceps-long-head", "Arms", HOLD, scaled(RAISE, 0.4), "Presses the arms down with the lats."),
  m("erector-spinae", "Back", HOLD, t([0, 0.1], [1, 0.1]), "Quiet: it is lengthened as the back curls.", { stretch: t([0, 0.05], [0.42, 0.6], [0.5, 0.6], [1, 0.05]) }),
], PLAIN);

const THRUST = t([0, 0.25], [0.16, 0.5], [0.32, 0.85], [0.42, 1], [0.54, 0.6], [0.64, 0.25], [0.86, 0.2], [1, 0.25]);
const OVERHEAD = t([0, 0.4], [0.32, 0.45], [0.5, 0.6], [0.6, 1], [0.7, 0.8], [0.78, 0.6], [0.9, 0.55], [1, 0.4]);
const DEEP = t([0, 0.05], [0.16, 0.4], [0.33, 0.9], [0.48, 0.4], [0.6, 0.05], [1, 0.05]);
const WHOLE = t([0, 0.5], [0.34, 0.8], [0.65, 0.7], [1, 0.5]);
export const thruster = lift("thruster", "Dumbbell thruster", "Weights", 3000, at([2.4, 1.4, 2.6], [0, 1.0, 0]), [
  { name: "squat", t0: 0, t1: 0.34 },
  { name: "drive up", t0: 0.34, t1: 0.56 },
  { name: "press", t0: 0.56, t1: 0.74 },
  { name: "lower", t0: 0.74, t1: 1 },
], [
  m("vastus-lateralis", "Knees", PRIME, THRUST, "Straightens the knees out of the squat.", { stretch: DEEP }),
  m("vastus-medialis", "Knees", PRIME, THRUST, "Straightens the knees with the other vasti.", { stretch: DEEP }),
  m("vastus-intermedius", "Knees", PRIME, scaled(THRUST, 0.95), "The deep part of the quadriceps.", { stretch: DEEP }),
  m("rectus-femoris", "Knees", HELP, scaled(THRUST, 0.65), "Helps straighten the knees."),
  m("gluteus-maximus", "Hips", PRIME, scaled(THRUST, 0.9), "Drives the hips up; that speed starts the dumbbells on their way.", { stretch: DEEP }),
  m("adductor-magnus", "Hips", HELP, scaled(THRUST, 0.75), "Helps straighten the hips from the bottom.", { stretch: scaled(DEEP, 0.8) }),
  m("gluteus-medius", "Hips", HOLD, scaled(THRUST, 0.5), "Keeps the knees out over the toes."),
  m("anterior-deltoid", "Shoulders", PRIME, OVERHEAD, "Presses the dumbbells overhead."),
  m("middle-deltoid", "Shoulders", PRIME, scaled(OVERHEAD, 0.85), "Presses with the front part."),
  m("triceps-lateral-head", "Shoulders", HELP, scaled(OVERHEAD, 0.9), "Straightens the elbows at the top."),
  m("triceps-long-head", "Shoulders", HELP, scaled(OVERHEAD, 0.8), "Straightens the elbows with the other heads."),
  m("serratus-anterior", "Shoulders", HELP, scaled(OVERHEAD, 0.7), "Turns the shoulder blades under the raised arms."),
  m("upper-trapezius", "Shoulders", HELP, scaled(OVERHEAD, 0.65), "Lifts and turns the shoulder blades."),
  m("erector-spinae", "Trunk", HOLD, WHOLE, "Keeps the back straight through the squat."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(WHOLE, 0.9), "Braces the trunk under the weights overhead."),
  m("soleus", "Lower leg", HELP, scaled(THRUST, 0.6), "Steadies the shins and finishes the drive.", { stretch: scaled(DEEP, 0.6) }),
  ...gripping,
]);

// ---------- push-ups ----------
const PUSH = t([0, 0.4], [0.25, 0.6], [0.46, 0.85], [0.58, 1], [0.8, 0.75], [1, 0.4]);
const PLANKED = t([0, 0.5], [0.48, 0.65], [1, 0.5]);
const LOWERED: Exercise["phases"] = [{ name: "lower", t0: 0, t1: 0.46 }, { name: "bottom", t0: 0.46, t1: 0.5 }, { name: "push", t0: 0.5, t1: 1 }];
/** What the variations share, each with how much the chest, the front of the shoulder and the triceps do. */
const pushUp = (slug: string, name: string, camera: Camera, load: { chest: number; front: number; triceps: number; trunk?: number; push?: Curve; deep?: Curve }, notes: { chest: string; front: string; triceps: string }, extra: Partial<Exercise> = {}): Exercise => {
  const push = load.push ?? PUSH;
  const deep = load.deep ?? LONG_AT_BOTTOM;
  return lift(slug, name, "Push and pull", 2600, camera, LOWERED, [
    m("pectoralis-major", "Chest", PRIME, scaled(push, load.chest), notes.chest, { stretch: scaled(deep, load.chest) }),
    m("pectoralis-minor", "Chest", HOLD, scaled(push, load.chest * 0.55), "Steadies the shoulder blades under the pectoralis major."),
    m("anterior-deltoid", "Shoulder", PRIME, scaled(push, load.front), notes.front, { stretch: scaled(deep, 0.8) }),
    m("coracobrachialis", "Shoulder", HELP, scaled(push, 0.45), "Helps bring the upper arms forward."),
    m("serratus-anterior", "Shoulder", HELP, scaled(push, 0.7), "Holds the shoulder blades to the ribs and slides them forward at the top."),
    m("triceps-lateral-head", "Arm", PRIME, scaled(push, load.triceps), notes.triceps, { stretch: scaled(deep, 0.7) }),
    m("triceps-medial-head", "Arm", PRIME, scaled(push, load.triceps), "The deep head: straightens the elbows.", { stretch: scaled(deep, 0.7) }),
    m("triceps-long-head", "Arm", HELP, scaled(push, load.triceps * 0.9), "Straightens the elbows with the other heads.", { stretch: scaled(deep, 0.6) }),
    m("infraspinatus", "Shoulder", HOLD, scaled(PLANKED, 0.8), "Keeps the ball of the shoulder in the middle of its socket."),
    m("subscapularis", "Shoulder", HOLD, scaled(PLANKED, 0.8), "Steadies the shoulder from the front."),
    m("rectus-abdominis", "Trunk", HOLD, scaled(PLANKED, load.trunk ?? 1), "Keeps the hips from sagging: the plank inside the push-up."),
    m("external-obliques", "Trunk", HOLD, scaled(PLANKED, 0.85 * (load.trunk ?? 1)), "Brace the trunk with the rectus."),
    m("transversus-abdominis", "Trunk", HOLD, scaled(PLANKED, 0.85), "Keeps the belly drawn in."),
    m("gluteus-maximus", "Legs", HOLD, scaled(PLANKED, 0.6), "Keeps the hips in line."),
    m("rectus-femoris", "Legs", HOLD, scaled(PLANKED, 0.6), "Keeps the knees straight."),
    m("forearm-flexors", "Arm", HOLD, scaled(PLANKED, 0.7), "Steady the wrists over the hands."),
  ], { props: undefined, ...extra });
};

export const diamondPushUp = pushUp("diamond-push-up", "Diamond push-up", at([2.9, 1.3, 1.9], [0, 0.3, 0.05]), { chest: 0.9, front: 0.85, triceps: 1 }, {
  chest: "Presses with the arms close in; with the hands together it works at least as hard as with them wide.",
  front: "Raises the upper arms from beside the ribs.",
  triceps: "Straightens the elbows; with the hands together it does more than in any other push-up here.",
});
export const widePushUp = pushUp("wide-push-up", "Wide push-up", at([2.9, 1.4, 1.9], [0, 0.3, 0.05]), { chest: 0.9, front: 0.8, triceps: 0.6 }, {
  chest: "Draws the wide-set arms toward each other; it is stretched most at the bottom.",
  front: "Presses with the chest.",
  triceps: "Straightens the elbows; with the hands wide they bend less, so it does less.",
});
export const inclinePushUp = pushUp("incline-push-up", "Incline push-up", at([3.0, 1.4, 1.2], [0, 0.5, 0]), { chest: 0.7, front: 0.6, triceps: 0.6, trunk: 0.7 }, {
  chest: "Presses the body up; the raised hands leave more of its weight on the feet.",
  front: "Presses with the chest.",
  triceps: "Straightens the elbows.",
}, { scenery: { kind: "step", height: 0.42, back: 0.4, depth: 0.36, half: 0.45 } });
export const declinePushUp = pushUp("decline-push-up", "Decline push-up", at([3.0, 1.3, 1.5], [0, 0.4, 0]), { chest: 0.85, front: 1, triceps: 0.85, trunk: 1.15 }, {
  chest: "Presses the body up, its upper part most: the arms push toward the head.",
  front: "Works hardest here: the raised feet put more of the weight over the shoulders.",
  triceps: "Straightens the elbows.",
}, { scenery: { kind: "step", height: 0.36, back: -0.95, depth: 0.4, half: 0.4 } });

const CLAP = t([0, 0.4], [0.18, 0.5], [0.3, 0.85], [0.37, 1], [0.44, 0.9], [0.48, 0.35], [0.525, 0.45], [0.57, 0.4], [0.62, 0.9], [0.7, 1], [0.82, 0.8], [1, 0.4]);
const CLAP_DEEP = t([0, 0.05], [0.15, 0.4], [0.3, 0.9], [0.42, 0.2], [0.58, 0.05], [0.7, 0.4], [0.85, 0.1], [1, 0.05]);
export const clappingPushUp = pushUp("clapping-push-up", "Clapping push-up", at([2.9, 1.3, 1.9], [0, 0.35, 0.05]), { chest: 1, front: 0.95, triceps: 0.95, trunk: 1.2, push: CLAP, deep: CLAP_DEEP }, {
  chest: "Throws the body up off the hands, draws them together for the clap, then catches the landing.",
  front: "Throws the body up with the chest and catches the landing.",
  triceps: "Straightens the elbows as fast as it can, then gives slowly on landing.",
}, {
  durationMs: 2400,
  phases: [
    { name: "lower", t0: 0, t1: 0.3 },
    { name: "push off", t0: 0.3, t1: 0.45 },
    { name: "clap", t0: 0.45, t1: 0.6 },
    { name: "land and press up", t0: 0.6, t1: 1 },
  ],
});

// ---------- on the move ----------
const STEPS: Exercise["phases"] = [
  { name: "right foot lands", t0: 0, t1: 0.12 },
  { name: "right leg carries", t0: 0.12, t1: 0.5 },
  { name: "left foot lands", t0: 0.5, t1: 0.62 },
  { name: "left leg carries", t0: 0.62, t1: 1 },
];
// One leg's work from its own landing at 0; off the ground from 0.62.
const LAND_KNEE = t([0, 0.6], [0.08, 0.85], [0.2, 0.45], [0.35, 0.1], [0.85, 0.05], [0.94, 0.4], [1, 0.6]);
const LAND_HIP = t([0, 0.65], [0.08, 0.75], [0.25, 0.4], [0.4, 0.1], [0.88, 0.1], [1, 0.65]);
const LEVEL = t([0, 0.45], [0.1, 0.8], [0.35, 0.7], [0.5, 0.3], [0.62, 0.1], [0.9, 0.15], [1, 0.45]);
const PUSH_OFF = t([0, 0.1], [0.15, 0.3], [0.35, 0.65], [0.47, 1], [0.56, 0.4], [0.64, 0.05], [1, 0.1]);
const CALF_LONG = t([0, 0.1], [0.25, 0.35], [0.44, 0.7], [0.6, 0.05], [1, 0.1]);
const TOES_UP = t([0, 0.9], [0.08, 0.7], [0.18, 0.15], [0.55, 0.1], [0.66, 0.55], [0.8, 0.45], [1, 0.9]);
const BRAKE = t([0, 0.6], [0.1, 0.4], [0.25, 0.15], [0.75, 0.1], [0.88, 0.7], [1, 0.6]);
const SWING_ON = t([0, 0.1], [0.4, 0.15], [0.56, 0.7], [0.68, 0.6], [0.8, 0.2], [1, 0.1]);
const HIP_OPEN = t([0, 0.05], [0.3, 0.2], [0.52, 0.65], [0.66, 0.2], [0.8, 0.05], [1, 0.05]);
const TALL = t([0, 0.5], [0.06, 0.65], [0.3, 0.4], [0.5, 0.5], [0.56, 0.65], [0.8, 0.4], [1, 0.5]);
const ARM_BACK = t([0, 0.2], [0.5, 0.15], [0.75, 0.6], [1, 0.2]); // the right arm swings back over the cycle's second half
const ARM_ON = t([0, 0.15], [0.25, 0.55], [0.5, 0.2], [1, 0.15]);
const stepping = (k: number): Muscle[] => [
  alternating("soleus", "Calf", PRIME, scaled(PUSH_OFF, k), "Checks the shin as the body passes over the foot, then pushes off.", CALF_LONG),
  alternating("gastrocnemius-medial", "Calf", PRIME, scaled(PUSH_OFF, 0.9 * k), "Pushes off with the soleus.", CALF_LONG),
  alternating("gastrocnemius-lateral", "Calf", HELP, scaled(PUSH_OFF, 0.75 * k), "Pushes off with the inner head.", CALF_LONG),
  alternating("tibialis-anterior", "Shin", PRIME, scaled(TOES_UP, 0.8), "Lets the foot down gently after the heel lands, and lifts the toes clear on the way through."),
  alternating("fibularis", "Calf", HOLD, scaled(PUSH_OFF, 0.6 * k), "Steadies the ankle from the outside."),
  alternating("vastus-lateralis", "Thigh", PRIME, scaled(LAND_KNEE, 0.8 * k), "Takes the weight as the knee gives a little on landing."),
  alternating("vastus-medialis", "Thigh", PRIME, scaled(LAND_KNEE, 0.8 * k), "Takes the weight with the other vasti."),
  alternating("rectus-femoris", "Thigh", HELP, t([0, 0.35], [0.1, 0.4], [0.3, 0.1], [0.5, 0.2], [0.6, 0.5], [0.75, 0.15], [1, 0.35]), "Helps the knee at landing, and starts the leg on its way forward."),
  alternating("biceps-femoris", "Thigh", HELP, scaled(BRAKE, k), "Slows the leg before it lands."),
  alternating("semitendinosus", "Thigh", HELP, scaled(BRAKE, k), "Slows the leg with the other hamstrings."),
  alternating("semimembranosus", "Thigh", HELP, scaled(BRAKE, 0.95 * k), "Slows the leg with the other hamstrings."),
  alternating("gluteus-maximus", "Hip", PRIME, scaled(LAND_HIP, 0.75 * k), "Holds the hip from folding as the foot lands, and carries the body over it."),
  alternating("gluteus-medius", "Hip", PRIME, scaled(LEVEL, k), "Keeps the pelvis level while only that leg is down."),
  alternating("gluteus-minimus", "Hip", HELP, scaled(LEVEL, 0.8 * k), "Keeps the pelvis level with the gluteus medius."),
  alternating("tensor-fasciae-latae", "Hip", HOLD, scaled(LEVEL, 0.5 * k), "Steadies the hip from the side."),
  alternating("adductor-longus", "Hip", HELP, scaled(SWING_ON, 0.8), "Helps start the leg forward.", HIP_OPEN),
  alternating("pectineus", "Hip", HELP, scaled(SWING_ON, 0.7), "Helps draw the thigh forward.", HIP_OPEN),
];
export const walking = lift("walking", "Walking", "Cardio", 1500, at([3.0, 1.2, 1.4], [0, 0.85, 0]), STEPS, [
  ...stepping(0.6),
  m("erector-spinae", "Trunk", HOLD, scaled(TALL, 0.6), "Keeps the trunk upright at each landing."),
  m("external-obliques", "Trunk", HOLD, scaled(TALL, 0.4), "Let the chest turn a little against the pelvis."),
  m("internal-obliques", "Trunk", HOLD, scaled(TALL, 0.4), "Steady the pelvis on the standing leg."),
  alternating("posterior-deltoid", "Arms", HELP, scaled(ARM_BACK, 0.5), "Swings the arm back, against the leg on the same side."),
  alternating("anterior-deltoid", "Arms", HELP, scaled(ARM_ON, 0.35), "Checks the arm as it swings forward."),
], PLAIN);

const R_LAND = t([0, 0.75], [0.08, 1], [0.2, 0.75], [0.34, 0.25], [0.5, 0.05], [0.88, 0.2], [1, 0.75]);
const R_PUSH = t([0, 0.55], [0.1, 0.85], [0.24, 1], [0.34, 0.5], [0.44, 0.1], [0.85, 0.1], [1, 0.55]);
const R_SWING = t([0, 0.1], [0.3, 0.2], [0.42, 0.85], [0.6, 0.8], [0.75, 0.3], [1, 0.1]);
const R_BRAKE = t([0, 0.7], [0.15, 0.5], [0.36, 0.25], [0.5, 0.35], [0.7, 0.4], [0.85, 0.95], [1, 0.7]);
const R_OPEN = t([0, 0.05], [0.2, 0.2], [0.4, 0.8], [0.55, 0.3], [0.7, 0.05], [1, 0.05]);
const R_CALF_LONG = t([0, 0.2], [0.14, 0.75], [0.3, 0.1], [1, 0.2]);
export const running = lift("running", "Running", "Cardio", 900, at([3.0, 1.2, 1.5], [0, 0.85, 0]), [
  { name: "right foot down", t0: 0, t1: 0.36 },
  { name: "in the air", t0: 0.36, t1: 0.5 },
  { name: "left foot down", t0: 0.5, t1: 0.86 },
  { name: "in the air", t0: 0.86, t1: 1 },
], [
  alternating("soleus", "Calf", PRIME, R_PUSH, "Takes the load on landing and gives most of the push off the ground.", R_CALF_LONG),
  alternating("gastrocnemius-medial", "Calf", PRIME, scaled(R_PUSH, 0.95), "Pushes off with the soleus.", R_CALF_LONG),
  alternating("gastrocnemius-lateral", "Calf", PRIME, scaled(R_PUSH, 0.85), "Pushes off with the inner head.", R_CALF_LONG),
  alternating("tibialis-anterior", "Shin", HELP, t([0, 0.5], [0.12, 0.2], [0.38, 0.1], [0.55, 0.5], [0.8, 0.5], [1, 0.5]), "Lifts the toes clear as the leg swings through."),
  alternating("vastus-lateralis", "Thigh", PRIME, R_LAND, "Takes the weight on the bent knee, then straightens it."),
  alternating("vastus-medialis", "Thigh", PRIME, R_LAND, "Takes the weight with the other vasti."),
  alternating("vastus-intermedius", "Thigh", PRIME, scaled(R_LAND, 0.95), "The deep part of the quadriceps."),
  alternating("rectus-femoris", "Thigh", HELP, t([0, 0.6], [0.1, 0.7], [0.3, 0.25], [0.44, 0.65], [0.6, 0.5], [0.8, 0.2], [1, 0.6]), "Works twice: on landing, and drawing the thigh forward.", R_OPEN),
  alternating("biceps-femoris", "Thigh", PRIME, R_BRAKE, "Slows the swinging shin and draws the leg back to the ground."),
  alternating("semitendinosus", "Thigh", HELP, R_BRAKE, "Slows the leg with the other hamstrings."),
  alternating("semimembranosus", "Thigh", HELP, scaled(R_BRAKE, 0.95), "Slows the leg with the other hamstrings."),
  alternating("gluteus-maximus", "Hip", PRIME, t([0, 0.85], [0.1, 0.9], [0.26, 0.6], [0.4, 0.2], [0.8, 0.2], [0.9, 0.6], [1, 0.85]), "Carries the body over the foot and keeps the trunk from tipping forward."),
  alternating("gluteus-medius", "Hip", PRIME, t([0, 0.7], [0.1, 1], [0.28, 0.6], [0.4, 0.15], [0.85, 0.25], [1, 0.7]), "Keeps the pelvis level on one leg."),
  alternating("adductor-longus", "Hip", HELP, scaled(R_SWING, 0.8), "Helps bring the thigh forward.", R_OPEN),
  alternating("pectineus", "Hip", HELP, scaled(R_SWING, 0.75), "Helps draw the thigh up and forward.", R_OPEN),
  alternating("tensor-fasciae-latae", "Hip", HELP, scaled(R_SWING, 0.6), "Helps lift the thigh from the outside."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(TALL, 0.7), "Keeps the pelvis from tipping."),
  m("external-obliques", "Trunk", HOLD, scaled(TALL, 0.9), "Turn the chest against the pelvis with each step."),
  m("internal-obliques", "Trunk", HOLD, scaled(TALL, 0.85), "Turn the chest with the external obliques opposite."),
  m("erector-spinae", "Trunk", HOLD, scaled(TALL, 1.0), "Holds the slight lean of the trunk."),
  alternating("posterior-deltoid", "Arms", HELP, scaled(ARM_BACK, 0.9), "Drives the elbow back."),
  alternating("anterior-deltoid", "Arms", HELP, scaled(ARM_ON, 0.9), "Brings the arm forward."),
  m("biceps-brachii", "Arms", HOLD, scaled(EVEN, 0.5), "Holds the elbows bent."),
], PLAIN);

export const farmersCarry = lift("farmers-carry", "Farmer\u2019s carry", "Weights", 1500, at([2.5, 1.3, 2.3], [0, 0.85, 0]), STEPS, [
  m("forearm-flexors", "Grip", PRIME, t([0, 0.9], [0.5, 0.95], [1, 0.9]), "Hold on to the heavy dumbbells; the grip usually gives out first."),
  m("forearm-extensors", "Grip", HELP, t([0, 0.55], [1, 0.55]), "Hold the wrists straight against the grip."),
  m("upper-trapezius", "Shoulders", PRIME, t([0, 0.8], [0.5, 0.85], [1, 0.8]), "Holds the shoulders up against the pull of the weights."),
  m("middle-trapezius", "Shoulders", HELP, t([0, 0.55], [1, 0.55]), "Holds the shoulder blades back."),
  m("rhomboids", "Shoulders", HELP, t([0, 0.5], [1, 0.5]), "Hold the shoulder blades with the middle trapezius."),
  m("supraspinatus", "Shoulders", HOLD, t([0, 0.5], [1, 0.5]), "Holds the ball of the shoulder up in its socket."),
  alternating("external-obliques", "Trunk", PRIME, t([0, 0.6], [0.2, 0.85], [0.5, 0.6], [1, 0.6]), "Keep the trunk from tipping as each foot leaves the ground."),
  alternating("internal-obliques", "Trunk", PRIME, t([0, 0.55], [0.2, 0.8], [0.5, 0.55], [1, 0.55]), "Keep the trunk upright with the external obliques."),
  m("erector-spinae", "Trunk", HELP, t([0, 0.75], [0.25, 0.65], [0.5, 0.75], [0.75, 0.65], [1, 0.75]), "Keeps the back tall under the load."),
  m("rectus-abdominis", "Trunk", HOLD, t([0, 0.5], [1, 0.5]), "Braces the trunk from the front."),
  ...stepping(0.85),
]);

const ON_HAND = t([0, 0.7], [0.12, 0.75], [0.3, 0.3], [0.44, 0.25], [0.5, 0.6], [0.8, 0.85], [1, 0.7]); // the right hand carries through the second half
const ON_FOOT = t([0, 0.55], [0.3, 0.8], [0.6, 0.6], [0.72, 0.25], [0.9, 0.3], [1, 0.55]);
const DRAW_IN = t([0, 0.2], [0.55, 0.25], [0.7, 0.85], [0.85, 0.8], [1, 0.2]);
export const bearCrawl = lift("bear-crawl", "Bear crawl", "Core", 2200, at([2.7, 1.2, 1.6], [0, 0.4, 0]), [
  { name: "left hand, right foot carry", t0: 0, t1: 0.12 },
  { name: "right hand and left foot step", t0: 0.12, t1: 0.5 },
  { name: "right hand, left foot carry", t0: 0.5, t1: 0.62 },
  { name: "left hand and right foot step", t0: 0.62, t1: 1 },
], [
  m("rectus-abdominis", "Trunk", PRIME, scaled(EVEN, 1.15), "Keeps the back level with the knees off the floor."),
  m("external-obliques", "Trunk", PRIME, scaled(EVEN, 1.1), "Keep the trunk from turning while one hand and the opposite foot are lifted."),
  m("internal-obliques", "Trunk", PRIME, scaled(EVEN, 1.05), "Resist the turn with the external obliques."),
  m("transversus-abdominis", "Trunk", HOLD, scaled(EVEN, 0.9), "Keeps the belly from sagging."),
  alternating("serratus-anterior", "Shoulders", PRIME, ON_HAND, "Presses the body up from the hand that is down."),
  alternating("anterior-deltoid", "Shoulders", PRIME, ON_HAND, "Carries the weight over the hand and brings the arm forward."),
  alternating("triceps-long-head", "Shoulders", HELP, scaled(ON_HAND, 0.7), "Keeps the elbow straight."),
  alternating("triceps-lateral-head", "Shoulders", HELP, scaled(ON_HAND, 0.7), "Keeps the elbow straight with the long head."),
  alternating("pectoralis-major", "Shoulders", HELP, scaled(ON_HAND, 0.5), "Steadies the arm under the body."),
  alternating("vastus-lateralis", "Legs", PRIME, ON_FOOT, "Holds the bent knee off the floor."),
  alternating("vastus-medialis", "Legs", PRIME, ON_FOOT, "Holds the knee with the other vasti."),
  alternating("rectus-femoris", "Legs", HELP, scaled(DRAW_IN, 0.9), "Draws the knee forward for the next step."),
  alternating("soleus", "Legs", HELP, scaled(ON_FOOT, 0.7), "Holds the heel up over the ball of the foot."),
  alternating("gluteus-maximus", "Legs", HELP, scaled(ON_FOOT, 0.5), "Pushes the body along over the foot."),
], PLAIN);

const HOP = t([0, 0.5], [0.14, 0.75], [0.25, 1], [0.32, 0.3], [0.5, 0.1], [0.66, 0.3], [0.76, 0.8], [0.9, 0.7], [1, 0.5]);
export const skippingRope = lift("skipping-rope", "Skipping rope", "Cardio", 900, at([2.4, 1.3, 2.9], [0, 0.95, 0]), [
  { name: "push off", t0: 0, t1: 0.29 },
  { name: "over the rope", t0: 0.29, t1: 0.71 },
  { name: "land", t0: 0.71, t1: 1 },
], [
  m("soleus", "Calves", PRIME, HOP, "Pushes off and catches the landing, over and over, on the balls of the feet."),
  m("gastrocnemius-medial", "Calves", PRIME, scaled(HOP, 0.95), "Pushes off with the soleus."),
  m("gastrocnemius-lateral", "Calves", PRIME, scaled(HOP, 0.9), "Pushes off with the inner head."),
  m("fibularis", "Calves", HOLD, scaled(HOP, 0.55), "Steadies the ankles from the outside."),
  m("tibialis-anterior", "Calves", HOLD, scaled(HOP, 0.35), "Steadies the ankles from the front."),
  m("vastus-lateralis", "Thighs", HELP, scaled(HOP, 0.55), "Keeps the knees softly bent and springs with the calves."),
  m("vastus-medialis", "Thighs", HELP, scaled(HOP, 0.55), "Springs with the other vasti."),
  m("gluteus-maximus", "Thighs", HOLD, scaled(HOP, 0.35), "Keeps the hips straight."),
  m("forearm-extensors", "Arms", HELP, t([0, 0.6], [0.5, 0.65], [1, 0.6]), "Turn the rope from the wrists."),
  m("forearm-flexors", "Arms", HELP, t([0, 0.6], [0.5, 0.65], [1, 0.6]), "Hold the handles and turn the rope with the extensors."),
  m("biceps-brachii", "Arms", HOLD, t([0, 0.4], [1, 0.4]), "Holds the elbows bent by the sides."),
  m("middle-deltoid", "Arms", HOLD, t([0, 0.3], [1, 0.3]), "Holds the hands out from the body."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(HOP, 0.45), "Braces the trunk at each landing."),
  m("erector-spinae", "Trunk", HOLD, scaled(HOP, 0.5), "Keeps the trunk upright."),
], { props: "rope" });

const LEAP = t([0, 0.15], [0.1, 0.4], [0.19, 0.75], [0.26, 1], [0.31, 0.4], [0.37, 0.15], [0.44, 0.7], [0.5, 0.85], [0.58, 0.5], [0.65, 0.2], [0.74, 0.55], [0.81, 0.35], [0.9, 0.45], [1, 0.15]);
const SPRING = t([0, 0.15], [0.19, 0.4], [0.26, 0.95], [0.3, 0.8], [0.36, 0.1], [0.44, 0.6], [0.55, 0.3], [0.7, 0.25], [0.8, 0.5], [0.92, 0.45], [1, 0.15]);
const FOLD = t([0, 0.05], [0.19, 0.75], [0.29, 0.05], [0.5, 0.7], [0.62, 0.05], [1, 0.05]);
export const boxJump = lift("box-jump", "Box jump", "Cardio", 4000, at([3.1, 1.5, 1.8], [0, 0.9, 0.2]), [
  { name: "load", t0: 0, t1: 0.19 },
  { name: "jump", t0: 0.19, t1: 0.43 },
  { name: "land and stand", t0: 0.43, t1: 0.66 },
  { name: "step down", t0: 0.66, t1: 1 },
], [
  m("vastus-lateralis", "Knees", PRIME, LEAP, "Straightens the knees for the jump, then softens the landing.", { stretch: FOLD }),
  m("vastus-medialis", "Knees", PRIME, LEAP, "Straightens the knees with the other vasti.", { stretch: FOLD }),
  m("vastus-intermedius", "Knees", PRIME, scaled(LEAP, 0.95), "The deep part of the quadriceps.", { stretch: FOLD }),
  m("rectus-femoris", "Knees", HELP, t([0, 0.15], [0.2, 0.45], [0.27, 0.55], [0.35, 0.8], [0.44, 0.45], [0.6, 0.2], [1, 0.15]), "Draws the knees up in the air."),
  m("gluteus-maximus", "Hips", PRIME, scaled(LEAP, 0.95), "Drives the hips up and forward.", { stretch: FOLD }),
  m("biceps-femoris", "Hips", HELP, scaled(LEAP, 0.55), "Helps straighten the hips."),
  m("semitendinosus", "Hips", HELP, scaled(LEAP, 0.5), "Helps straighten the hips."),
  m("adductor-magnus", "Hips", HELP, scaled(LEAP, 0.5), "Helps straighten the hips from the bottom."),
  m("gluteus-medius", "Hips", HOLD, scaled(LEAP, 0.55), "Keeps the knees over the feet on landing, and the pelvis level stepping down."),
  m("soleus", "Calves", PRIME, SPRING, "Finishes the push off the floor."),
  m("gastrocnemius-medial", "Calves", PRIME, SPRING, "Finishes the push with the soleus."),
  m("gastrocnemius-lateral", "Calves", HELP, scaled(SPRING, 0.9), "Finishes the push with the inner head."),
  m("anterior-deltoid", "Arms", HELP, t([0, 0.1], [0.2, 0.2], [0.28, 0.8], [0.38, 0.5], [0.55, 0.2], [1, 0.1]), "Swings the arms up, which adds height."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(LEAP, 0.55), "Braces the trunk and helps bring the knees up."),
  m("erector-spinae", "Trunk", HOLD, scaled(LEAP, 0.65), "Keeps the back straight as the hips fold."),
], { props: undefined, scenery: { kind: "step", height: 0.36, back: 0.28, depth: 0.42, half: 0.32 } });

const LEG_DRIVE = t([0, 0.7], [0.06, 1], [0.18, 0.85], [0.28, 0.4], [0.4, 0.2], [0.6, 0.15], [0.9, 0.25], [1, 0.7]);
const SWING_BACK = t([0, 0.45], [0.12, 0.75], [0.24, 1], [0.34, 0.6], [0.45, 0.2], [0.8, 0.2], [1, 0.45]);
const DRAW = t([0, 0.3], [0.15, 0.45], [0.26, 0.95], [0.34, 1], [0.42, 0.4], [0.55, 0.15], [0.9, 0.15], [1, 0.3]);
const CATCH_LONG = t([0, 0.75], [0.15, 0.45], [0.3, 0.05], [0.5, 0.05], [0.75, 0.4], [1, 0.75]);
const LEAN_HELD = t([0, 0.2], [0.2, 0.3], [0.33, 0.8], [0.45, 0.85], [0.58, 0.45], [0.8, 0.2], [1, 0.2]);
export const rowingMachine = lift("rowing-machine", "Rowing machine", "Cardio", 2800, at([3.2, 1.2, 1.1], [0, 0.5, 0.35]), [
  { name: "drive: legs", t0: 0, t1: 0.2 },
  { name: "lean and pull", t0: 0.2, t1: 0.37 },
  { name: "arms away, lean on", t0: 0.37, t1: 0.6 },
  { name: "slide forward", t0: 0.6, t1: 1 },
], [
  m("vastus-lateralis", "Legs", PRIME, LEG_DRIVE, "Pushes the seat back by straightening the knees: most of the stroke's power.", { stretch: CATCH_LONG }),
  m("vastus-medialis", "Legs", PRIME, LEG_DRIVE, "Straightens the knees with the other vasti.", { stretch: CATCH_LONG }),
  m("vastus-intermedius", "Legs", PRIME, scaled(LEG_DRIVE, 0.95), "The deep part of the quadriceps.", { stretch: CATCH_LONG }),
  m("gluteus-maximus", "Legs", PRIME, SWING_BACK, "Swings the trunk back over the hips.", { stretch: CATCH_LONG }),
  m("biceps-femoris", "Legs", HELP, scaled(SWING_BACK, 0.75), "Swings the trunk back, and draws the seat forward again."),
  m("semitendinosus", "Legs", HELP, scaled(SWING_BACK, 0.7), "Works with the biceps femoris."),
  m("soleus", "Legs", HELP, scaled(LEG_DRIVE, 0.6), "Presses the feet into the plates.", { stretch: scaled(CATCH_LONG, 0.8) }),
  m("erector-spinae", "Trunk", PRIME, scaled(SWING_BACK, 0.9), "Holds the back firm so that the legs' push reaches the handle."),
  m("rectus-abdominis", "Trunk", HELP, LEAN_HELD, "Holds the lean at the end and brings the trunk forward again."),
  m("latissimus-dorsi", "Back", PRIME, DRAW, "Draws the elbows back past the ribs.", { stretch: scaled(CATCH_LONG, 0.8) }),
  m("rhomboids", "Back", HELP, scaled(DRAW, 0.85), "Draw the shoulder blades together."),
  m("middle-trapezius", "Back", HELP, scaled(DRAW, 0.85), "Draws the shoulder blades together."),
  m("posterior-deltoid", "Back", HELP, scaled(DRAW, 0.8), "Draws the upper arms back."),
  m("biceps-brachii", "Arms", HELP, scaled(DRAW, 0.65), "Bends the elbows at the end of the stroke."),
  m("brachialis", "Arms", HELP, scaled(DRAW, 0.7), "Bends the elbows with the biceps."),
  m("forearm-flexors", "Arms", HOLD, t([0, 0.6], [0.3, 0.65], [0.5, 0.35], [0.85, 0.35], [1, 0.6]), "Hold the handle."),
], { props: undefined, scenery: { kind: "gym-machine", moves: "row", hips: [0.39, 0], tilt: 90, at: [0.6, 1.28] } });

// ---------- yoga ----------
const ENTER = 0.4;
const RELEASE = 0.75;
const held = (v: number) => t([0, Math.min(v, 0.15)], [ENTER, v], [RELEASE, v], [1, Math.min(v, 0.15)]);
/** v and long are the left side's, vr and longR the right's where the pose is one-sided. */
const y = (id: string, group: string, role: MuscleActivation["role"], v: number, note: string, o: { vr?: number; long?: number; longR?: number } = {}): Muscle => ({
  ...m(id, group, role, held(v), note),
  ...(o.vr === undefined ? {} : { right: held(o.vr) }),
  ...(o.long === undefined && o.longR === undefined ? {} : { stretch: held(o.long ?? 0) }),
  ...(o.longR === undefined ? {} : { stretchRight: held(o.longR) }),
});
const pose = (slug: string, name: string, sanskrit: string, camera: Camera, muscles: Muscle[]): Exercise =>
  lift(slug, name, "Yoga", 6000, camera, [
    { name: "enter", t0: 0, t1: ENTER },
    { name: "hold", t0: ENTER, t1: RELEASE },
    { name: "release", t0: RELEASE, t1: 1 },
  ], muscles, { props: undefined, disclaimer: `Entered from rest, held, released. ${sanskrit}.` });

export const upwardDog = pose("upward-dog", "Upward-facing dog", "Urdhva Mukha Svanasana", at([2.9, 0.9, 1.6], [0, 0.35, 0]), [
  y("triceps-long-head", "Arms", PRIME, 0.75, "Straightens the elbows to lift the chest."),
  y("triceps-lateral-head", "Arms", PRIME, 0.75, "Straightens the elbows with the other heads."),
  y("triceps-medial-head", "Arms", PRIME, 0.7, "The deep head: straightens the elbows."),
  y("lower-trapezius", "Shoulders", HELP, 0.65, "Draws the shoulders down away from the ears."),
  y("middle-trapezius", "Shoulders", HELP, 0.5, "Draws the shoulder blades back to open the chest."),
  y("serratus-anterior", "Shoulders", HOLD, 0.5, "Steadies the shoulder blades over the hands."),
  y("pectoralis-major", "Front of the body", HOLD, 0.3, "Lengthened as the chest opens; presses the hands down a little.", { long: 0.5 }),
  y("rectus-abdominis", "Front of the body", HOLD, 0.3, "Lengthened along the front of the trunk; keeps the lower back from pinching.", { long: 0.8 }),
  y("rectus-femoris", "Front of the body", HOLD, 0.45, "Keeps the knees straight and off the floor.", { long: 0.5 }),
  y("erector-spinae", "Back", PRIME, 0.7, "Arches the back."),
  y("gluteus-maximus", "Legs", HELP, 0.45, "Keeps the hips open; the thighs stay off the floor."),
  y("vastus-lateralis", "Legs", HOLD, 0.5, "Keeps the knees straight."),
]);
export const camelPose = pose("camel-pose", "Camel pose", "Ustrasana", at([2.9, 1.0, 1.2], [0, 0.55, -0.1]), [
  y("rectus-abdominis", "Front of the body", HOLD, 0.35, "Lengthened from the ribs to the pelvis; lets the trunk back slowly.", { long: 0.95 }),
  y("external-obliques", "Front of the body", HOLD, 0.35, "Lengthened with the rectus.", { long: 0.7 }),
  y("rectus-femoris", "Front of the body", HELP, 0.5, "Holds the thighs from falling back with the trunk; lengthened over the hip and the bent knee.", { long: 0.9 }),
  y("vastus-lateralis", "Front of the body", HELP, 0.5, "Holds the thighs upright over the knees.", { long: 0.5 }),
  y("pectoralis-major", "Front of the body", HOLD, 0.15, "Lengthened as the arms reach back.", { long: 0.7 }),
  y("anterior-deltoid", "Front of the body", HOLD, 0.15, "Lengthened as the arms reach back.", { long: 0.75 }),
  y("biceps-brachii", "Front of the body", HOLD, 0.15, "Lengthened with the arms straight behind.", { long: 0.6 }),
  y("gluteus-maximus", "Back of the body", PRIME, 0.75, "Presses the hips forward over the knees."),
  y("biceps-femoris", "Back of the body", HELP, 0.5, "Keeps the hips open with the glutes."),
  y("erector-spinae", "Back of the body", PRIME, 0.75, "Arches the back up and over."),
  y("rhomboids", "Back of the body", HELP, 0.6, "Draw the shoulder blades together under the lifted chest."),
  y("posterior-deltoid", "Back of the body", HELP, 0.45, "Reaches the arms back to the heels."),
]);
export const bowPose = pose("bow-pose", "Bow pose", "Dhanurasana", at([2.7, 0.9, 1.4], [0, 0.35, 0]), [
  y("erector-spinae", "Back of the body", PRIME, 0.9, "Lifts the chest."),
  y("gluteus-maximus", "Back of the body", PRIME, 0.8, "Lifts the thighs."),
  y("biceps-femoris", "Back of the body", HELP, 0.55, "Lifts the thighs and keeps the knees bent."),
  y("semitendinosus", "Back of the body", HELP, 0.55, "Lifts the thighs with the biceps femoris."),
  y("vastus-lateralis", "Front of the body", HELP, 0.6, "Presses the feet back into the hands: that is what draws the bow.", { long: 0.6 }),
  y("rectus-femoris", "Front of the body", HELP, 0.45, "Presses the feet back; lengthened over the open hip and the bent knee.", { long: 0.9 }),
  y("rectus-abdominis", "Front of the body", HOLD, 0.2, "Lengthened along the front of the trunk.", { long: 0.8 }),
  y("pectoralis-major", "Front of the body", HOLD, 0.15, "Lengthened as the arms are drawn back.", { long: 0.8 }),
  y("anterior-deltoid", "Front of the body", HOLD, 0.15, "Lengthened as the arms are drawn back.", { long: 0.85 }),
  y("rhomboids", "Shoulders and arms", HELP, 0.6, "Draw the shoulder blades together."),
  y("posterior-deltoid", "Shoulders and arms", HELP, 0.5, "Holds the arms back."),
  y("forearm-flexors", "Shoulders and arms", HOLD, 0.6, "Hold on to the ankles."),
]);
export const eaglePose = pose("eagle-pose", "Eagle pose", "Garudasana, standing on the left leg", at([1.6, 1.3, 2.9], [0, 0.85, 0]), [
  y("vastus-lateralis", "Legs", PRIME, 0.75, "Left: holds the standing knee bent.", { vr: 0.2 }),
  y("vastus-medialis", "Legs", PRIME, 0.75, "Left: holds the standing knee with the other vasti.", { vr: 0.2 }),
  y("gluteus-maximus", "Hips", HELP, 0.6, "Left: holds the bent hip. Right: lengthened by the crossed thigh.", { vr: 0.1, long: 0.3, longR: 0.6 }),
  y("gluteus-medius", "Hips", PRIME, 0.8, "Left: keeps the pelvis level on one leg. Right: lengthened by the crossed thigh.", { vr: 0.15, long: 0.2, longR: 0.75 }),
  y("gluteus-minimus", "Hips", HELP, 0.65, "Works and lengthens with the gluteus medius.", { vr: 0.15, long: 0.2, longR: 0.7 }),
  y("adductor-longus", "Hips", PRIME, 0.35, "Right: squeezes the crossed thigh over the other.", { vr: 0.65 }),
  y("adductor-magnus", "Hips", HELP, 0.35, "Right: squeezes the thighs together.", { vr: 0.6 }),
  y("soleus", "Standing foot", HOLD, 0.6, "Left: balances over the foot.", { vr: 0.1 }),
  y("fibularis", "Standing foot", HOLD, 0.6, "Left: steadies the ankle from the outside.", { vr: 0.15 }),
  y("tibialis-anterior", "Standing foot", HOLD, 0.5, "Left: steadies the ankle from the front. Right: hooks the foot behind the calf.", { vr: 0.4 }),
  y("pectoralis-major", "Arms and upper back", HELP, 0.5, "Crosses the arms in front of the chest."),
  y("anterior-deltoid", "Arms and upper back", HELP, 0.55, "Holds the elbows up."),
  y("rhomboids", "Arms and upper back", HOLD, 0.1, "Lengthened between the shoulder blades.", { long: 0.75 }),
  y("posterior-deltoid", "Arms and upper back", HOLD, 0.1, "Lengthened across the back of the shoulder.", { long: 0.8 }),
  y("middle-trapezius", "Arms and upper back", HOLD, 0.15, "Lengthened as the shoulder blades part.", { long: 0.7 }),
  y("erector-spinae", "Trunk", HOLD, 0.5, "Keeps the back tall over the bent leg."),
]);
export const dancerPose = pose("dancer-pose", "Dancer pose", "Natarajasana, standing on the left leg", at([3.0, 1.4, 1.2], [0, 0.95, 0]), [
  y("gluteus-medius", "Standing leg", PRIME, 0.85, "Left: keeps the pelvis level on one leg.", { vr: 0.3 }),
  y("biceps-femoris", "Standing leg", HELP, 0.55, "Left: holds the tipped trunk, lengthened. Right: helps lift the leg.", { vr: 0.5, long: 0.5, longR: 0 }),
  y("semitendinosus", "Standing leg", HELP, 0.55, "Left: holds the tipped trunk, lengthened. Right: helps lift the leg.", { vr: 0.5, long: 0.5, longR: 0 }),
  y("vastus-lateralis", "Standing leg", HELP, 0.55, "Left: keeps the standing knee straight. Right: presses the foot back into the hand.", { vr: 0.45, long: 0, longR: 0.5 }),
  y("soleus", "Standing leg", HOLD, 0.65, "Left: balances over the foot.", { vr: 0.1 }),
  y("fibularis", "Standing leg", HOLD, 0.6, "Left: steadies the ankle.", { vr: 0.1 }),
  y("gluteus-maximus", "Lifted leg", PRIME, 0.5, "Right: lifts the thigh behind. Left: holds the standing hip.", { vr: 0.85 }),
  y("rectus-femoris", "Lifted leg", HOLD, 0.35, "Right: lengthened over the open hip and the bent knee.", { vr: 0.35, long: 0, longR: 0.95 }),
  y("pectineus", "Lifted leg", HOLD, 0.2, "Right: lengthened as the thigh goes back.", { vr: 0.1, long: 0, longR: 0.6 }),
  y("erector-spinae", "Trunk", PRIME, 0.8, "Keeps the chest lifted as the trunk tips forward."),
  y("rectus-abdominis", "Trunk", HOLD, 0.35, "Lengthened along the front; steadies the arch.", { long: 0.5 }),
  y("middle-deltoid", "Arms", HELP, 0.45, "Left: helps hold the arm up.", { vr: 0.1 }),
  y("anterior-deltoid", "Arms", PRIME, 0.7, "Left: reaches the arm ahead. Right: lengthened by the arm held back.", { vr: 0.1, long: 0, longR: 0.8 }),
  y("posterior-deltoid", "Arms", HELP, 0.1, "Right: holds the arm back to the foot.", { vr: 0.5 }),
  y("forearm-flexors", "Arms", HOLD, 0.1, "Right: hold on to the foot.", { vr: 0.6 }),
]);
export const happyBaby = pose("happy-baby", "Happy baby", "Ananda Balasana", at([1.8, 1.4, 1.9], [0, 0.3, -0.15]), [
  y("adductor-magnus", "Hips", HOLD, 0.1, "Lengthened as the knees are drawn down beside the ribs.", { long: 0.95 }),
  y("adductor-longus", "Hips", HOLD, 0.1, "Lengthened with the thighs apart.", { long: 0.7 }),
  y("gracilis", "Hips", HOLD, 0.05, "Lengthened along the inner thigh.", { long: 0.7 }),
  y("gluteus-maximus", "Hips", HOLD, 0.1, "Lengthened by the deeply bent hips.", { long: 0.9 }),
  y("biceps-femoris", "Hips", HOLD, 0.05, "Lengthened over the back of the hip.", { long: 0.5 }),
  y("semitendinosus", "Hips", HOLD, 0.05, "Lengthened with the other hamstrings.", { long: 0.5 }),
  y("erector-spinae", "Trunk", HOLD, 0.05, "Lengthened along the lower back as the pelvis tips.", { long: 0.45 }),
  y("transversus-abdominis", "Trunk", HOLD, 0.25, "Keeps the lower back long on the floor."),
  y("biceps-brachii", "Arms", PRIME, 0.45, "Draws the feet down toward the floor."),
  y("brachialis", "Arms", PRIME, 0.45, "Draws the feet down with the biceps."),
  y("latissimus-dorsi", "Arms", HELP, 0.35, "Draws the arms down toward the sides."),
  y("forearm-flexors", "Arms", HOLD, 0.5, "Hold on to the feet."),
]);
