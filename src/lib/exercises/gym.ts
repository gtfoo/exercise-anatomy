import { MUSCLES } from "../muscles";
import type { CurvePoint, Exercise, MuscleRole } from "./types";

// The gym's free-weight exercises, designed (tools/myo/designed_clip.py's
// gym, tools/myo/gym_clip.py) because no free capture exists. Each is one
// rep. The load is not modelled. Activation is qualitative.

export const t = (...pts: [number, number][]): CurvePoint[] => pts;
export const scaled = (c: readonly CurvePoint[], k: number): CurvePoint[] => c.map(([x, y]) => [x, y * k] as CurvePoint);
const NAME = new Map(MUSCLES.map((m) => [m.id, m.name]));
export type Muscle = Exercise["muscles"][number];
export const m = (id: string, group: string, role: MuscleRole, curve: readonly CurvePoint[], note: string, extra: Partial<Muscle> = {}): Muscle => ({ id, name: NAME.get(id)!, group, role, note, curve, ...extra });
export const lift = (slug: string, name: string, category: Exercise["category"], durationMs: number, camera: Exercise["camera"], phases: Exercise["phases"], muscles: Exercise["muscles"], extra: Partial<Exercise> = {}): Exercise => ({
  slug,
  category,
  name,
  durationMs,
  anchor: "free",
  props: "dumbbells",
  native: { clip: `/models/clips/${slug}.glb` },
  camera,
  disclaimer: "",
  phases,
  muscles,
  ...extra,
});
export const PRIME = "prime-mover";
export const HELP = "synergist";
export const HOLD = "stabiliser";

// A lift from the bottom (designed_clip.py's rep): up by 0.42, held to 0.5, then lowered more slowly.
export const RAISE = t([0, 0.2], [0.12, 0.7], [0.3, 0.95], [0.42, 1], [0.5, 0.95], [0.7, 0.65], [0.9, 0.35], [1, 0.2]);
export const EASY = scaled(RAISE, 0.6);
export const STEADY = t([0, 0.35], [0.45, 0.5], [1, 0.35]);
export const GRIP = t([0, 0.55], [0.45, 0.65], [1, 0.55]);
export const LONG_AT_START = t([0, 0.7], [0.2, 0.35], [0.42, 0.05], [0.5, 0.05], [0.75, 0.35], [1, 0.7]);
const LONG_AT_HELD = t([0, 0.05], [0.2, 0.4], [0.42, 0.9], [0.5, 0.9], [0.75, 0.4], [1, 0.05]);
export const UP: Exercise["phases"] = [
  { name: "raise", t0: 0, t1: 0.42 },
  { name: "hold", t0: 0.42, t1: 0.5 },
  { name: "lower", t0: 0.5, t1: 1 },
];
const PULL: Exercise["phases"] = [{ name: "pull", t0: 0, t1: 0.42 }, ...UP.slice(1)];

// A squat from the top: lowered by 0.46, hardest driving out of the bottom.
export const DRIVE = t([0, 0.25], [0.25, 0.55], [0.46, 0.9], [0.58, 1], [0.78, 0.65], [1, 0.25]);
export const BRACE = t([0, 0.45], [0.46, 0.8], [0.62, 0.8], [1, 0.45]);
export const LONG_AT_BOTTOM = t([0, 0.05], [0.25, 0.4], [0.48, 0.85], [0.7, 0.4], [1, 0.05]);
export const DOWN: Exercise["phases"] = [
  { name: "lower", t0: 0, t1: 0.46 },
  { name: "bottom", t0: 0.46, t1: 0.5 },
  { name: "drive up", t0: 0.5, t1: 1 },
];

export const gripping = [
  m("forearm-flexors", "Grip", HOLD, GRIP, "Grip the dumbbells."),
  m("forearm-extensors", "Grip", HOLD, scaled(GRIP, 0.6), "Hold the wrists steady against the grip."),
];

export const hammerCurl = lift("hammer-curl", "Hammer curl", "Weights", 3000, { position: [1.6, 1.5, 2.8], target: [0, 1.05, 0] }, [{ name: "curl", t0: 0, t1: 0.42 }, ...UP.slice(1)], [
  m("brachioradialis", "Arm", PRIME, RAISE, "At its strongest with the thumb up: the muscle this grip brings in.", { stretch: scaled(LONG_AT_START, 0.6) }),
  m("brachialis", "Arm", PRIME, RAISE, "Bends the elbow whatever way the palm faces.", { stretch: scaled(LONG_AT_START, 0.6) }),
  m("biceps-brachii", "Arm", PRIME, scaled(RAISE, 0.85), "Bends the elbow, with less advantage than when the palm is turned up.", { stretch: scaled(LONG_AT_START, 0.6) }),
  ...gripping,
  m("anterior-deltoid", "Shoulder", HOLD, scaled(RAISE, 0.4), "Keeps the upper arm from drifting back."),
  m("upper-trapezius", "Shoulder", HOLD, STEADY, "Holds the shoulders up under the load."),
  m("erector-spinae", "Trunk", HOLD, STEADY, "Keeps the trunk upright, without a swing."),
  m("rectus-abdominis", "Trunk", HOLD, STEADY, "Braces the trunk with the back muscles."),
]);

export const dumbbellShrug = lift("dumbbell-shrug", "Dumbbell shrug", "Weights", 2600, { position: [1.2, 1.7, 2.6], target: [0, 1.2, 0] }, UP, [
  m("upper-trapezius", "Shoulder blade", PRIME, RAISE, "Lifts the shoulder blades and collarbones straight up; the muscle the exercise is for.", { stretch: scaled(LONG_AT_START, 0.6) }),
  m("middle-trapezius", "Shoulder blade", HELP, EASY, "Keeps the shoulder blades from sliding forward as they rise."),
  m("rhomboids", "Shoulder blade", HELP, EASY, "Help lift the inner edge of the shoulder blades."),
  m("serratus-anterior", "Shoulder blade", HOLD, STEADY, "Holds the shoulder blades against the ribs."),
  m("supraspinatus", "Shoulder", HOLD, STEADY, "Keeps the arm from being drawn down out of the socket."),
  ...gripping,
  m("erector-spinae", "Trunk", HOLD, STEADY, "Keeps the trunk upright under the load."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(STEADY, 0.8), "Braces the trunk with the back muscles."),
]);

export const calfRaise = lift("calf-raise", "Standing calf raise", "Legs and hips", 2800, { position: [2.4, 0.9, 1.7], target: [0, 0.65, 0] }, UP, [
  m("gastrocnemius-medial", "Calf", PRIME, RAISE, "Lifts the heel; working hard here because the knee is straight.", { stretch: LONG_AT_START }),
  m("gastrocnemius-lateral", "Calf", PRIME, RAISE, "Lifts the heel with the medial head.", { stretch: LONG_AT_START }),
  m("soleus", "Calf", PRIME, scaled(RAISE, 0.95), "The deep calf muscle: lifts the heel with the gastrocnemius.", { stretch: LONG_AT_START }),
  m("fibularis", "Lower leg", HELP, EASY, "Help point the foot, and keep the weight over the big toe's side."),
  m("tibialis-anterior", "Lower leg", HOLD, scaled(STEADY, 0.5), "Steadies the ankle from the front."),
  m("vastus-lateralis", "Knee", HOLD, STEADY, "Keeps the knee straight."),
  m("vastus-medialis", "Knee", HOLD, STEADY, "Keeps the knee straight with the other vasti."),
  m("gluteus-medius", "Trunk and hips", HOLD, STEADY, "Keeps the pelvis level over the feet."),
  m("erector-spinae", "Trunk and hips", HOLD, STEADY, "Keeps the trunk upright."),
  m("forearm-flexors", "Grip", HOLD, GRIP, "Grip the dumbbells."),
], { scenery: { kind: "step", height: 0.12, back: 0.06, depth: 0.34, half: 0.32 } });

// From the arms together over the chest: opened by 0.42, held to 0.5, closed by 1.
const CLOSE = t([0, 0.45], [0.2, 0.55], [0.42, 0.85], [0.56, 1], [0.8, 0.8], [1, 0.45]);
export const dumbbellFly = lift("dumbbell-fly", "Dumbbell fly", "Weights", 3400, { position: [1.7, 1.7, 2.6], target: [0, 0.7, -0.15] }, [
  { name: "open", t0: 0, t1: 0.42 },
  { name: "stretch", t0: 0.42, t1: 0.5 },
  { name: "close", t0: 0.5, t1: 1 },
], [
  m("pectoralis-major", "Chest", PRIME, CLOSE, "Draws the arms back together over the chest; loaded at its longest when they are wide.", { stretch: LONG_AT_HELD }),
  m("anterior-deltoid", "Shoulder", HELP, scaled(CLOSE, 0.75), "Brings the arms in with the chest.", { stretch: scaled(LONG_AT_HELD, 0.8) }),
  m("coracobrachialis", "Shoulder", HELP, scaled(CLOSE, 0.6), "Draws the upper arm in across the body."),
  m("biceps-brachii", "Arm", HELP, scaled(CLOSE, 0.55), "Holds the soft bend of the elbow and helps at the shoulder.", { stretch: scaled(LONG_AT_HELD, 0.6) }),
  m("brachialis", "Arm", HOLD, scaled(CLOSE, 0.5), "Keeps the elbow from being pulled straight."),
  m("serratus-anterior", "Shoulder blade", HOLD, STEADY, "Steadies the shoulder blades on the bench."),
  m("middle-trapezius", "Shoulder blade", HOLD, STEADY, "Keeps the shoulder blades drawn together."),
  m("subscapularis", "Shoulder", HOLD, STEADY, "Holds the ball of the shoulder in its socket from the front."),
  ...gripping,
], { scenery: { kind: "bench", top: 0.405, length: 1.12, z: -0.14 } });

const PRESS = t([0, 0.8], [0.15, 1], [0.35, 0.75], [0.48, 0.45], [0.7, 0.55], [0.9, 0.75], [1, 0.8]);
const LOCK = t([0, 0.55], [0.2, 0.8], [0.42, 1], [0.5, 0.5], [0.75, 0.55], [1, 0.55]);
export const inclineDumbbellPress = lift("incline-dumbbell-press", "Incline dumbbell press", "Weights", 3200, { position: [2.5, 1.4, 1.9], target: [0, 0.8, -0.1] }, [
  { name: "press", t0: 0, t1: 0.45 },
  { name: "top", t0: 0.45, t1: 0.52 },
  { name: "lower", t0: 0.52, t1: 1 },
], [
  m("pectoralis-major", "Chest", PRIME, PRESS, "Presses the arms up and in; the incline puts more of the work on its upper part.", { stretch: scaled(LONG_AT_START, 1.1) }),
  m("anterior-deltoid", "Shoulder", PRIME, PRESS, "Raises the arms with the chest, more than on a flat bench.", { stretch: LONG_AT_START }),
  m("triceps-long-head", "Arm", HELP, LOCK, "Straightens the elbows, most toward the top."),
  m("triceps-lateral-head", "Arm", PRIME, LOCK, "Straightens the elbows with the other heads."),
  m("triceps-medial-head", "Arm", HELP, LOCK, "The deep head: straightens the elbows."),
  m("coracobrachialis", "Shoulder", HELP, scaled(PRESS, 0.5), "Helps bring the upper arm forward."),
  m("serratus-anterior", "Shoulder blade", HELP, scaled(LOCK, 0.7), "Turns the shoulder blades to follow the arms up."),
  m("middle-trapezius", "Shoulder blade", HOLD, STEADY, "Keeps the shoulder blades set against the bench."),
  m("infraspinatus", "Shoulder", HOLD, STEADY, "Holds the ball of the shoulder in its socket from behind."),
  ...gripping,
], { scenery: { kind: "bench", top: 0.405, length: 0.34, z: 0.284, back: { tilt: 35, length: 0.86 } } });

export const rearDeltFly = lift("rear-delt-fly", "Rear delt fly", "Weights", 3000, { position: [2.0, 1.5, 2.4], target: [0, 0.85, 0.1] }, UP, [
  m("posterior-deltoid", "Shoulder", PRIME, RAISE, "Raises the arms out to the sides and back; the muscle the exercise is for.", { stretch: LONG_AT_START }),
  m("infraspinatus", "Shoulder", HELP, scaled(RAISE, 0.7), "Turns the arm outward and steadies the joint."),
  m("teres-minor", "Shoulder", HELP, scaled(RAISE, 0.65), "With the infraspinatus."),
  m("middle-deltoid", "Shoulder", HELP, scaled(RAISE, 0.6), "Helps lift the arms to the sides."),
  m("middle-trapezius", "Shoulder blade", PRIME, scaled(RAISE, 0.85), "Draws the shoulder blades together as the arms rise.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("rhomboids", "Shoulder blade", HELP, scaled(RAISE, 0.8), "Draw the shoulder blades together with the middle trapezius.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("lower-trapezius", "Shoulder blade", HELP, EASY, "Keeps the shoulders away from the ears."),
  m("erector-spinae", "Back and hips", HOLD, t([0, 0.6], [0.45, 0.7], [1, 0.6]), "Holds the back flat while bent over."),
  m("gluteus-maximus", "Back and hips", HOLD, STEADY, "Holds the hinge at the hips."),
  m("biceps-femoris", "Back and hips", HOLD, STEADY, "Holds the hinge with the glutes, a little lengthened.", { stretch: t([0, 0.5], [1, 0.5]) }),
  ...gripping,
]);

// The right arm rows; the left hand and knee are on the bench.
const REST = t([0, 0.15], [1, 0.15]);
const right = (c: readonly CurvePoint[], other: readonly CurvePoint[] = REST): Partial<Muscle> & { curve: readonly CurvePoint[] } => ({ curve: other, right: c });
const rows = (id: string, group: string, role: MuscleRole, c: readonly CurvePoint[], note: string, extra: Partial<Muscle> = {}): Muscle => ({ ...m(id, group, role, c, note, extra), ...right(c) });
const rowLong = { stretch: t([0, 0], [1, 0]), stretchRight: LONG_AT_START };
export const oneArmDumbbellRow = lift("one-arm-dumbbell-row", "One-arm dumbbell row", "Weights", 3000, { position: [-2.7, 1.4, 1.7], target: [0, 0.75, 0.1] }, PULL, [
  rows("latissimus-dorsi", "Back", PRIME, RAISE, "Right: draws the elbow back toward the hip.", rowLong),
  rows("teres-major", "Back", HELP, scaled(RAISE, 0.75), "Right: pulls the upper arm back with the lat.", rowLong),
  rows("rhomboids", "Back", PRIME, scaled(RAISE, 0.85), "Right: draw the shoulder blade toward the spine.", rowLong),
  rows("middle-trapezius", "Back", PRIME, scaled(RAISE, 0.85), "Right: draws the shoulder blade back.", rowLong),
  rows("lower-trapezius", "Back", HELP, EASY, "Right: keeps the shoulder down as the elbow rises."),
  rows("posterior-deltoid", "Shoulder", HELP, scaled(RAISE, 0.8), "Right: pulls the upper arm back past the body."),
  rows("biceps-brachii", "Arm", HELP, scaled(RAISE, 0.65), "Right: bends the elbow."),
  rows("brachialis", "Arm", HELP, scaled(RAISE, 0.7), "Right: bends the elbow under the biceps."),
  rows("brachioradialis", "Arm", HELP, scaled(RAISE, 0.65), "Right: bends the elbow with the thumb forward."),
  rows("forearm-flexors", "Arm", HOLD, GRIP, "Right: grip the dumbbell."),
  { ...m("triceps-long-head", "Arm", HOLD, STEADY, "Left: keeps the supporting arm straight."), right: scaled(RAISE, 0.3) },
  { ...m("serratus-anterior", "Shoulder", HOLD, STEADY, "Left: holds the shoulder blade steady over the supporting arm."), right: REST },
  m("erector-spinae", "Trunk", HOLD, t([0, 0.5], [0.45, 0.65], [1, 0.5]), "Holds the back flat."),
  m("external-obliques", "Trunk", HOLD, STEADY, "Keep the trunk from turning toward the weight."),
  m("internal-obliques", "Trunk", HOLD, STEADY, "Resist the turn with the external obliques."),
], { props: "dumbbell", scenery: { kind: "bench", top: 0.405, length: 1.2, z: 0.1, x: 0.14 } });

const LEGS_LONG = { stretch: scaled(LONG_AT_BOTTOM, 0.8) };
export const backSquat = lift("back-squat", "Barbell back squat", "Weights", 3400, { position: [2.9, 1.4, 2.2], target: [0, 0.85, -0.05] }, DOWN, [
  m("vastus-lateralis", "Knees", PRIME, DRIVE, "Straightens the knees out of the bottom.", LEGS_LONG),
  m("vastus-medialis", "Knees", PRIME, DRIVE, "Straightens the knees with the other vasti.", LEGS_LONG),
  m("vastus-intermedius", "Knees", PRIME, scaled(DRIVE, 0.95), "The deep part of the quadriceps.", LEGS_LONG),
  m("rectus-femoris", "Knees", HELP, scaled(DRIVE, 0.65), "Straightens the knee, less freely because it also crosses the hip."),
  m("gluteus-maximus", "Hips", PRIME, DRIVE, "Drives the hips up and forward from the bottom.", { stretch: LONG_AT_BOTTOM }),
  m("adductor-magnus", "Hips", PRIME, scaled(DRIVE, 0.9), "A strong hip extensor from the bottom of a squat.", { stretch: scaled(LONG_AT_BOTTOM, 0.8) }),
  m("biceps-femoris", "Hips", HELP, scaled(DRIVE, 0.5), "Helps extend the hips; it hardly changes length, since the knees bend with them."),
  m("semitendinosus", "Hips", HELP, scaled(DRIVE, 0.5), "With the biceps femoris."),
  m("gluteus-medius", "Hips", HOLD, scaled(DRIVE, 0.6), "Keeps the knees out over the toes."),
  m("erector-spinae", "Trunk", PRIME, t([0, 0.45], [0.3, 0.75], [0.5, 0.95], [0.65, 0.95], [1, 0.45]), "Holds the back straight against the bar, whose lever grows as the trunk leans."),
  m("rectus-abdominis", "Trunk", HOLD, BRACE, "Braces the trunk from the front."),
  m("external-obliques", "Trunk", HOLD, BRACE, "Brace the trunk from the sides."),
  m("transversus-abdominis", "Trunk", HOLD, BRACE, "The deep corset of the brace."),
  m("upper-trapezius", "Upper back", HOLD, STEADY, "The shelf the bar rests on."),
  m("rhomboids", "Upper back", HOLD, STEADY, "Hold the shoulder blades together under the bar."),
  m("soleus", "Lower leg", HELP, scaled(DRIVE, 0.6), "Steadies the shin over the foot and helps straighten the ankle.", { stretch: scaled(LONG_AT_BOTTOM, 0.6) }),
], { props: "barbell" });

export const frontSquat = lift("front-squat", "Front squat", "Weights", 3400, { position: [2.9, 1.4, 2.2], target: [0, 0.85, 0] }, DOWN, [
  m("vastus-lateralis", "Knees", PRIME, DRIVE, "Straightens the knees; the upright trunk gives the quadriceps more of the work.", { stretch: scaled(LONG_AT_BOTTOM, 0.95) }),
  m("vastus-medialis", "Knees", PRIME, DRIVE, "Straightens the knees with the other vasti.", { stretch: scaled(LONG_AT_BOTTOM, 0.95) }),
  m("vastus-intermedius", "Knees", PRIME, scaled(DRIVE, 0.95), "The deep part of the quadriceps.", { stretch: scaled(LONG_AT_BOTTOM, 0.95) }),
  m("rectus-femoris", "Knees", HELP, scaled(DRIVE, 0.75), "Straightens the knee, less freely because it also crosses the hip."),
  m("gluteus-maximus", "Hips", PRIME, scaled(DRIVE, 0.85), "Drives the hips up from the bottom.", { stretch: scaled(LONG_AT_BOTTOM, 0.9) }),
  m("adductor-magnus", "Hips", HELP, scaled(DRIVE, 0.75), "Helps extend the hips from the bottom.", { stretch: scaled(LONG_AT_BOTTOM, 0.7) }),
  m("biceps-femoris", "Hips", HELP, scaled(DRIVE, 0.4), "Helps extend the hips."),
  m("gluteus-medius", "Hips", HOLD, scaled(DRIVE, 0.6), "Keeps the knees out over the toes."),
  m("erector-spinae", "Trunk", HELP, t([0, 0.5], [0.3, 0.75], [0.5, 0.9], [0.65, 0.9], [1, 0.5]), "Keeps the upper back from rounding under a bar held in front."),
  m("rectus-abdominis", "Trunk", HOLD, BRACE, "Braces the trunk from the front."),
  m("external-obliques", "Trunk", HOLD, BRACE, "Brace the trunk from the sides."),
  m("anterior-deltoid", "Upper back and shoulders", HOLD, t([0, 0.5], [0.5, 0.65], [1, 0.5]), "Holds the elbows up in front; the bar sits on it."),
  m("middle-trapezius", "Upper back and shoulders", HOLD, BRACE, "Keeps the shoulder blades from being drawn forward."),
  m("rhomboids", "Upper back and shoulders", HOLD, scaled(BRACE, 0.9), "Hold the upper back with the middle trapezius."),
  m("soleus", "Lower leg", HELP, scaled(DRIVE, 0.65), "Steadies the shin, which leans further forward here.", { stretch: scaled(LONG_AT_BOTTOM, 0.75) }),
], { props: "barbell", crossed: true });

const front = (id: string, group: string, role: MuscleRole, c: readonly CurvePoint[], other: number, note: string, extra: Partial<Muscle> = {}): Muscle => ({ ...m(id, group, role, c, note, extra), right: scaled(c, other) });
export const bulgarianSplitSquat = lift("bulgarian-split-squat", "Bulgarian split squat", "Legs and hips", 3400, { position: [2.8, 1.2, 1.8], target: [0, 0.75, -0.05] }, DOWN, [
  front("vastus-lateralis", "Front leg", PRIME, DRIVE, 0.25, "Left: straightens the front knee.", { stretch: scaled(LONG_AT_BOTTOM, 0.8), stretchRight: t([0, 0.3], [0.48, 0.6], [1, 0.3]) }),
  front("vastus-medialis", "Front leg", PRIME, DRIVE, 0.25, "Left: straightens the front knee and steers the kneecap.", { stretch: scaled(LONG_AT_BOTTOM, 0.8), stretchRight: t([0, 0.3], [0.48, 0.6], [1, 0.3]) }),
  front("gluteus-maximus", "Front leg", PRIME, DRIVE, 0.2, "Left: drives the hip up from the bottom.", { stretch: LONG_AT_BOTTOM, stretchRight: t([0, 0], [1, 0]) }),
  front("adductor-magnus", "Front leg", HELP, scaled(DRIVE, 0.8), 0.25, "Left: helps extend the hip and keeps the thigh in line."),
  front("biceps-femoris", "Front leg", HELP, scaled(DRIVE, 0.6), 0.2, "Left: helps extend the hip."),
  front("gluteus-medius", "Front leg", HELP, t([0, 0.5], [0.46, 0.8], [0.65, 0.8], [1, 0.5]), 0.3, "Left: keeps the pelvis level and the knee over the foot."),
  front("gluteus-minimus", "Front leg", HOLD, t([0, 0.4], [0.46, 0.65], [1, 0.4]), 0.3, "Left: steadies the hip with the medius."),
  front("soleus", "Front leg", HOLD, scaled(DRIVE, 0.6), 0.2, "Left: steadies the shin over the foot."),
  front("rectus-femoris", "Back leg", HELP, scaled(DRIVE, 0.5), 0.6, "Right: at its longest here, with the knee bent and the hip open behind.", { stretch: t([0, 0], [1, 0]), stretchRight: t([0, 0.55], [0.48, 1], [1, 0.55]) }),
  m("erector-spinae", "Trunk", HOLD, BRACE, "Holds the trunk still."),
  m("external-obliques", "Trunk", HOLD, scaled(BRACE, 0.8), "Keep the trunk from tipping to either side."),
  m("forearm-flexors", "Grip", HOLD, GRIP, "Grip the dumbbells."),
], { scenery: { kind: "bench", top: 0.405, length: 0.7, z: -0.89 } });

export const chinUp = lift("chin-up", "Chin-up", "Push and pull", 3600, { position: [0, 2.0, 3.9], target: [0, 1.55, 0] }, [
  { name: "pull", t0: 0, t1: 0.44 },
  { name: "top", t0: 0.44, t1: 0.52 },
  { name: "lower", t0: 0.52, t1: 1 },
], [
  m("latissimus-dorsi", "Back", PRIME, RAISE, "Pulls the elbows down in front and back to the sides.", { stretch: scaled(LONG_AT_START, 1.25) }),
  m("teres-major", "Back", HELP, scaled(RAISE, 0.7), "Pulls the arm down with the lat.", { stretch: scaled(LONG_AT_START, 1.1) }),
  m("lower-trapezius", "Back", HELP, scaled(RAISE, 0.75), "Draws the shoulder blades down."),
  m("middle-trapezius", "Back", HELP, scaled(RAISE, 0.65), "Draws the shoulder blades together toward the top."),
  m("rhomboids", "Back", HELP, scaled(RAISE, 0.7), "Turn the shoulder blades down and in."),
  m("biceps-brachii", "Arm", PRIME, RAISE, "Bends the elbow; with the palms turned toward the face it can pull its hardest.", { stretch: scaled(LONG_AT_START, 0.6) }),
  m("brachialis", "Arm", PRIME, scaled(RAISE, 0.95), "Bends the elbow under the biceps.", { stretch: scaled(LONG_AT_START, 0.6) }),
  m("brachioradialis", "Arm", HELP, scaled(RAISE, 0.55), "Bends the elbow, less than with an overhand grip."),
  m("pectoralis-major", "Chest", HELP, t([0, 0.2], [0.2, 0.6], [0.35, 0.55], [0.5, 0.4], [0.75, 0.3], [1, 0.2]), "Its lower part helps pull the arms down from overhead."),
  m("posterior-deltoid", "Shoulder", HELP, scaled(RAISE, 0.5), "Helps bring the elbows back toward the top."),
  m("infraspinatus", "Shoulder", HOLD, STEADY, "Holds the ball of the shoulder in its socket."),
  m("forearm-flexors", "Grip", HOLD, t([0, 0.6], [0.45, 0.75], [1, 0.6]), "Hold the bar for the whole rep."),
  m("rectus-abdominis", "Trunk", HOLD, STEADY, "Keeps the legs and ribs from swinging."),
  m("external-obliques", "Trunk", HOLD, scaled(STEADY, 0.8), "Resist swinging with the abdominals."),
], { anchor: "hands", barHeight: 2.3, props: undefined });

// The leg machines: the seats, grips and slopes are designed_clip.py's LEG_SEAT and PRESS_SEAT.
const SEATED = { kind: "leg-machine", hips: [0.6, 0], tilt: 78, grip: [0.27, 0.57, 0.05], along: [0, 0.2, 1] } as const;
const SEAT_GRIP = m("forearm-flexors", "Arms", HOLD, scaled(GRIP, 0.7), "Hold the handles, to keep the hips on the seat.");

export const legExtension = lift("leg-extension", "Leg extension", "Legs and hips", 2800, { position: [2.3, 1.2, 2.0], target: [0, 0.65, 0.2] }, [{ name: "extend", t0: 0, t1: 0.42 }, ...UP.slice(1)], [
  m("vastus-lateralis", "Front of the thigh", PRIME, RAISE, "Straightens the knee.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("vastus-medialis", "Front of the thigh", PRIME, RAISE, "Straightens the knee and steers the kneecap.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("vastus-intermedius", "Front of the thigh", PRIME, scaled(RAISE, 0.95), "The deep part: straightens the knee.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("rectus-femoris", "Front of the thigh", PRIME, scaled(RAISE, 0.9), "Straightens the knee; sitting slackens it at the hip, so it is short of its best length."),
  m("tibialis-anterior", "Lower leg", HOLD, scaled(STEADY, 0.6), "Keeps the foot drawn up behind the pad."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(STEADY, 0.7), "Keeps the back on its pad."),
  SEAT_GRIP,
], { props: undefined, scenery: { ...SEATED, moves: "extension" } });

export const legCurl = lift("leg-curl", "Seated leg curl", "Legs and hips", 2800, { position: [2.3, 1.2, 2.0], target: [0, 0.65, 0.2] }, [{ name: "curl", t0: 0, t1: 0.42 }, ...UP.slice(1)], [
  m("biceps-femoris", "Back of the thigh", PRIME, RAISE, "Bends the knee; sitting keeps it long at the hip.", { stretch: scaled(LONG_AT_START, 1.2) }),
  m("semitendinosus", "Back of the thigh", PRIME, RAISE, "Bends the knee with the biceps femoris.", { stretch: scaled(LONG_AT_START, 1.2) }),
  m("semimembranosus", "Back of the thigh", PRIME, scaled(RAISE, 0.95), "Bends the knee from the inner side.", { stretch: scaled(LONG_AT_START, 1.2) }),
  m("gastrocnemius-medial", "Calf", HELP, scaled(RAISE, 0.55), "Crosses the knee too, and helps bend it.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("gastrocnemius-lateral", "Calf", HELP, scaled(RAISE, 0.55), "Helps bend the knee with the medial head.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("gracilis", "Inner thigh", HELP, scaled(RAISE, 0.45), "Helps bend the knee from the inner side."),
  m("tibialis-anterior", "Calf", HOLD, scaled(STEADY, 0.6), "Keeps the foot drawn up."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(STEADY, 0.7), "Keeps the back on its pad."),
  SEAT_GRIP,
], { props: undefined, scenery: { ...SEATED, moves: "curl" } });

export const legPress = lift("leg-press", "Leg press", "Legs and hips", 3400, { position: [2.9, 1.5, -0.7], target: [0, 0.65, -0.05] }, [
  { name: "lower", t0: 0, t1: 0.46 },
  { name: "bottom", t0: 0.46, t1: 0.5 },
  { name: "press", t0: 0.5, t1: 1 },
], [
  m("vastus-lateralis", "Knees", PRIME, DRIVE, "Straightens the knees against the sled.", LEGS_LONG),
  m("vastus-medialis", "Knees", PRIME, DRIVE, "Straightens the knees with the other vasti.", LEGS_LONG),
  m("vastus-intermedius", "Knees", PRIME, scaled(DRIVE, 0.95), "The deep part of the quadriceps.", LEGS_LONG),
  m("rectus-femoris", "Knees", HELP, scaled(DRIVE, 0.55), "Straightens the knee, held back because it also bends the hip."),
  m("gluteus-maximus", "Hips", PRIME, scaled(DRIVE, 0.85), "Straightens the hips, most out of the bottom.", { stretch: LONG_AT_BOTTOM }),
  m("adductor-magnus", "Hips", HELP, scaled(DRIVE, 0.75), "Helps straighten the hips.", { stretch: scaled(LONG_AT_BOTTOM, 0.8) }),
  m("biceps-femoris", "Hips", HELP, scaled(DRIVE, 0.4), "Helps straighten the hips."),
  m("gluteus-medius", "Hips", HOLD, scaled(DRIVE, 0.45), "Keeps the knees in line with the feet."),
  m("soleus", "Lower leg", HELP, scaled(DRIVE, 0.5), "Presses through the foot."),
  m("gastrocnemius-medial", "Lower leg", HOLD, scaled(DRIVE, 0.35), "Steadies the ankle on the plate."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(BRACE, 0.7), "Keeps the lower back on its pad at the bottom."),
  SEAT_GRIP,
], { props: undefined, scenery: { kind: "leg-machine", moves: "press", hips: [0.36, -0.35], tilt: 38, grip: [0.3, 0.37, -0.46], along: [0, 0.64, 0.77] } });
