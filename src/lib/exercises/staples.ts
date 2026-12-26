import type { CurvePoint } from "./types";
import { BRACE, DOWN, DRIVE, EASY, GRIP, HELP, HOLD, LONG_AT_BOTTOM, LONG_AT_START, PRIME, RAISE, STEADY, UP, gripping, lift, m, scaled, t, type Muscle } from "./gym";

// The common exercises the site still lacked (owner, 2026-12-26), designed
// like gym.ts's (tools/myo/designed_clip.py). Each is one rep, or one on each
// side. The load is not modelled. Activation is qualitative.

type Curve = readonly CurvePoint[];
/** A curve run in the cycle's first half and at rest in the second, or the other way round. It starts and ends at its resting level. */
const firstHalf = (c: Curve): CurvePoint[] => [...c.map(([x, y]) => [x / 2, y] as CurvePoint), [1, c[c.length - 1][1]]];
const secondHalf = (c: Curve): CurvePoint[] => [[0, c[0][1]], ...c.map(([x, y]) => [0.5 + x / 2, y] as CurvePoint)];
/** The same work done by the left in the first half and the right in the second, or by the right first. */
const leftFirst = (c: Curve): { curve: Curve; right: Curve } => ({ curve: firstHalf(c), right: secondHalf(c) });
const rightFirst = (c: Curve): { curve: Curve; right: Curve } => ({ curve: secondHalf(c), right: firstHalf(c) });
const turns = (id: string, group: string, role: Muscle["role"], c: { curve: Curve; right: Curve }, note: string, long?: { curve: Curve; right: Curve }): Muscle => ({
  ...m(id, group, role, c.curve, note, long ? { stretch: long.curve, stretchRight: long.right } : {}),
  right: c.right,
});
/** Both halves alike: once for each side. */
const twice = (c: Curve): CurvePoint[] => [...c.map(([x, y]) => [x / 2, y] as CurvePoint), ...c.slice(1).map(([x, y]) => [0.5 + x / 2, y] as CurvePoint)];
const EVEN = t([0, 0.6], [0.5, 0.7], [1, 0.6]);

const ON_FLOOR = { props: undefined } as const;

export const crunch = lift("crunch", "Crunch", "Core", 2600, { position: [2.3, 1.1, 1.5], target: [0, 0.25, 0] }, [{ name: "curl up", t0: 0, t1: 0.42 }, ...UP.slice(1)], [
  m("rectus-abdominis", "Abdominals", PRIME, RAISE, "Draws the ribs toward the pelvis, curling the shoulders off the floor.", { stretch: scaled(LONG_AT_START, 0.4) }),
  m("external-obliques", "Abdominals", HELP, scaled(RAISE, 0.7), "Curl the trunk with the rectus, both sides at once."),
  m("internal-obliques", "Abdominals", HELP, scaled(RAISE, 0.65), "Curl the trunk with the external obliques."),
  m("transversus-abdominis", "Abdominals", HOLD, STEADY, "Keeps the belly drawn in."),
  m("pectoralis-major", "Arms", HOLD, scaled(STEADY, 0.4), "Helps hold the arms reaching forward."),
  m("anterior-deltoid", "Arms", HOLD, scaled(STEADY, 0.7), "Holds the arms off the floor."),
  m("biceps-femoris", "Legs", HOLD, scaled(STEADY, 0.4), "Keeps the feet drawn in on the floor."),
], ON_FLOOR);

// Turning right first (to the figure's left, at a quarter of the cycle), then left.
const TURN = t([0, 0.55], [0.12, 0.8], [0.25, 1], [0.38, 0.75], [0.5, 0.55], [0.75, 0.6], [1, 0.55]);
const TURN_BACK = t([0, 0.55], [0.25, 0.6], [0.5, 0.55], [0.62, 0.8], [0.75, 1], [0.88, 0.75], [1, 0.55]);
export const russianTwist = lift("russian-twist", "Russian twist", "Core", 3200, { position: [1.9, 1.3, 2.3], target: [0, 0.4, 0] }, [
  { name: "turn left", t0: 0, t1: 0.25 },
  { name: "back to the middle", t0: 0.25, t1: 0.5 },
  { name: "turn right", t0: 0.5, t1: 0.75 },
  { name: "back to the middle", t0: 0.75, t1: 1 },
], [
  { ...m("external-obliques", "Trunk", PRIME, TURN_BACK, "Turn the chest toward the other side."), right: TURN },
  { ...m("internal-obliques", "Trunk", PRIME, TURN, "Turn the chest toward their own side, with the external obliques opposite."), right: TURN_BACK },
  m("rectus-abdominis", "Trunk", HELP, t([0, 0.65], [0.5, 0.7], [1, 0.65]), "Holds the trunk leaned back against its own weight."),
  m("transversus-abdominis", "Trunk", HOLD, EVEN, "Keeps the belly drawn in."),
  m("erector-spinae", "Trunk", HOLD, scaled(EVEN, 0.6), "Keeps the back long, and helps the turn."),
  m("rectus-femoris", "Hips", HOLD, scaled(EVEN, 0.75), "Holds the trunk from falling back at the hips."),
  m("tensor-fasciae-latae", "Hips", HOLD, scaled(EVEN, 0.5), "Helps hold the lean at the hips."),
  m("anterior-deltoid", "Arms", HOLD, scaled(EVEN, 0.7), "Carries the ball in front of the chest."),
  m("pectoralis-major", "Arms", HOLD, scaled(EVEN, 0.55), "Presses the hands in on the ball."),
  m("biceps-brachii", "Arms", HOLD, scaled(EVEN, 0.5), "Keeps the elbows bent under the ball."),
], { props: "ball" });

const DB_ARM = rightFirst(t([0, 0.25], [0.25, 0.4], [0.45, 0.6], [0.55, 0.65], [0.8, 0.4], [1, 0.25]));
const DB_LEG = leftFirst(t([0, 0.45], [0.25, 0.65], [0.45, 0.9], [0.55, 0.9], [0.8, 0.65], [1, 0.45]));
const DB_BRACE = twice(t([0, 0.5], [0.25, 0.7], [0.45, 1], [0.55, 1], [0.8, 0.7], [1, 0.5]));
export const deadBug = lift("dead-bug", "Dead bug", "Core", 6000, { position: [2.3, 1.4, 1.5], target: [0, 0.35, 0] }, [
  { name: "reach: right arm, left leg", t0: 0, t1: 0.26 },
  { name: "bring back", t0: 0.26, t1: 0.5 },
  { name: "reach: left arm, right leg", t0: 0.5, t1: 0.76 },
  { name: "bring back", t0: 0.76, t1: 1 },
], [
  m("transversus-abdominis", "Trunk", PRIME, DB_BRACE, "Holds the lower back down on the floor as the limbs move away."),
  m("rectus-abdominis", "Trunk", PRIME, scaled(DB_BRACE, 0.9), "Keeps the pelvis from tipping under the lowered leg."),
  m("external-obliques", "Trunk", HELP, scaled(DB_BRACE, 0.8), "Keep the trunk from turning: an arm and the opposite leg pull across it."),
  m("internal-obliques", "Trunk", HELP, scaled(DB_BRACE, 0.75), "Resist the turn with the external obliques."),
  turns("rectus-femoris", "Hips", HELP, DB_LEG, "Lowers the leg slowly and draws it back up."),
  turns("tensor-fasciae-latae", "Hips", HELP, { curve: scaled(DB_LEG.curve, 0.7), right: scaled(DB_LEG.right, 0.7) }, "Holds the thigh with the rectus femoris."),
  turns("vastus-lateralis", "Knees", HOLD, { curve: scaled(DB_LEG.curve, 0.6), right: scaled(DB_LEG.right, 0.6) }, "Straightens the knee of the reaching leg."),
  turns("latissimus-dorsi", "Arms", HELP, DB_ARM, "Lowers the arm overhead under control and helps bring it back."),
  turns("anterior-deltoid", "Arms", HOLD, { curve: scaled(DB_ARM.curve, 0.8), right: scaled(DB_ARM.right, 0.8) }, "Holds the arm up and brings it back over the shoulder."),
  turns("serratus-anterior", "Arms", HOLD, { curve: scaled(DB_ARM.curve, 0.8), right: scaled(DB_ARM.right, 0.8) }, "Turns the shoulder blade with the arm."),
], ON_FLOOR);

const REACH = t([0, 0.2], [0.2, 0.6], [0.42, 0.9], [0.56, 0.95], [0.8, 0.5], [1, 0.2]);
const BD_LEG = leftFirst(REACH);
const BD_ARM = rightFirst(REACH);
const BD_PROP = leftFirst(t([0, 0.45], [0.42, 0.75], [0.56, 0.75], [1, 0.45])); // the arm left on the floor
export const birdDog = lift("bird-dog", "Bird dog", "Core", 6000, { position: [2.6, 1.2, 1.2], target: [0, 0.45, 0.05] }, [
  { name: "reach: right arm, left leg", t0: 0, t1: 0.21 },
  { name: "hold", t0: 0.21, t1: 0.28 },
  { name: "return", t0: 0.28, t1: 0.5 },
  { name: "reach: left arm, right leg", t0: 0.5, t1: 0.71 },
  { name: "hold", t0: 0.71, t1: 0.78 },
  { name: "return", t0: 0.78, t1: 1 },
], [
  m("erector-spinae", "Trunk", PRIME, twice(t([0, 0.4], [0.42, 0.85], [0.56, 0.85], [1, 0.4])), "Holds the back level as an arm and a leg leave the floor."),
  turns("gluteus-maximus", "Hips", PRIME, BD_LEG, "Lifts the leg behind to the height of the hips."),
  turns("biceps-femoris", "Hips", HELP, { curve: scaled(BD_LEG.curve, 0.7), right: scaled(BD_LEG.right, 0.7) }, "Lifts the leg with the glute."),
  turns("semitendinosus", "Hips", HELP, { curve: scaled(BD_LEG.curve, 0.65), right: scaled(BD_LEG.right, 0.65) }, "Lifts the leg with the biceps femoris."),
  turns("gluteus-medius", "Hips", HOLD, rightFirst(t([0, 0.3], [0.42, 0.7], [0.56, 0.7], [1, 0.3])), "On the kneeling side: keeps the pelvis level."),
  m("internal-obliques", "Trunk", HOLD, twice(t([0, 0.35], [0.45, 0.7], [1, 0.35])), "Keep the trunk from rolling toward the lifted side."),
  m("external-obliques", "Trunk", HOLD, twice(t([0, 0.35], [0.45, 0.7], [1, 0.35])), "Keep the trunk from rolling with the internal obliques."),
  m("transversus-abdominis", "Trunk", HOLD, EVEN, "Keeps the belly from sagging."),
  turns("middle-deltoid", "Shoulders", HELP, { curve: scaled(BD_ARM.curve, 0.6), right: scaled(BD_ARM.right, 0.6) }, "Holds the reaching arm up."),
  turns("lower-trapezius", "Shoulders", HELP, { curve: scaled(BD_ARM.curve, 0.8), right: scaled(BD_ARM.right, 0.8) }, "Turns the shoulder blade as the arm rises in line with the ear."),
  turns("anterior-deltoid", "Shoulders", HELP, { curve: scaled(BD_ARM.curve, 0.75), right: scaled(BD_ARM.right, 0.75) }, "Raises the reaching arm."),
  turns("serratus-anterior", "Shoulders", HOLD, BD_PROP, "On the supporting side: presses the body up from the hand."),
  turns("triceps-long-head", "Shoulders", HOLD, { curve: scaled(BD_PROP.curve, 0.7), right: scaled(BD_PROP.right, 0.7) }, "Keeps the supporting elbow straight."),
], ON_FLOOR);

const ARCH = t([0, 0.15], [0.12, 0.7], [0.36, 1], [0.6, 0.95], [0.8, 0.5], [1, 0.15]);
export const superman = lift("superman", "Superman", "Core", 3600, { position: [2.6, 0.95, 1.6], target: [0, 0.2, 0.1] }, [
  { name: "lift", t0: 0, t1: 0.36 },
  { name: "hold", t0: 0.36, t1: 0.6 },
  { name: "lower", t0: 0.6, t1: 1 },
], [
  m("erector-spinae", "Back", PRIME, ARCH, "Lifts the chest off the floor."),
  m("gluteus-maximus", "Hips", PRIME, scaled(ARCH, 0.9), "Lifts the legs from the hips."),
  m("biceps-femoris", "Hips", HELP, scaled(ARCH, 0.7), "Lifts the legs with the glutes."),
  m("semitendinosus", "Hips", HELP, scaled(ARCH, 0.7), "Lifts the legs with the biceps femoris."),
  m("semimembranosus", "Hips", HELP, scaled(ARCH, 0.65), "Lifts the legs with the other hamstrings."),
  m("lower-trapezius", "Shoulders", HELP, scaled(ARCH, 0.75), "Draws the shoulder blades down as the arms lift overhead."),
  m("middle-trapezius", "Shoulders", HELP, scaled(ARCH, 0.6), "Holds the shoulder blades back."),
  m("middle-deltoid", "Shoulders", HELP, scaled(ARCH, 0.55), "Holds the arms up beside the head."),
  m("posterior-deltoid", "Shoulders", HELP, scaled(ARCH, 0.5), "Helps hold the arms off the floor."),
  m("soleus", "Legs", HOLD, scaled(ARCH, 0.3), "Keeps the feet pointed."),
], ON_FLOOR);

const DRIVE_IN = t([0, 0.3], [0.25, 0.85], [0.5, 1], [0.75, 0.5], [1, 0.3]);
const MC_KNEE = rightFirst(DRIVE_IN);
const MC_POST = leftFirst(t([0, 0.4], [0.5, 0.7], [1, 0.4]));
export const mountainClimber = lift("mountain-climber", "Mountain climber", "Core", 1500, { position: [2.6, 1.1, 1.3], target: [0, 0.4, 0] }, [
  { name: "right knee in", t0: 0, t1: 0.25 },
  { name: "and back", t0: 0.25, t1: 0.5 },
  { name: "left knee in", t0: 0.5, t1: 0.75 },
  { name: "and back", t0: 0.75, t1: 1 },
], [
  m("rectus-abdominis", "Trunk", PRIME, twice(t([0, 0.6], [0.5, 0.9], [1, 0.6])), "Holds the plank, and curls the pelvis as each knee comes in."),
  m("external-obliques", "Trunk", HELP, twice(t([0, 0.55], [0.5, 0.75], [1, 0.55])), "Keep the hips from twisting while one foot is off the floor."),
  m("internal-obliques", "Trunk", HELP, twice(t([0, 0.5], [0.5, 0.7], [1, 0.5])), "Resist the twist with the external obliques."),
  m("transversus-abdominis", "Trunk", HOLD, t([0, 0.65], [1, 0.65]), "Keeps the belly from sagging."),
  turns("rectus-femoris", "Hips", PRIME, MC_KNEE, "Drives the knee toward the chest."),
  turns("tensor-fasciae-latae", "Hips", HELP, { curve: scaled(MC_KNEE.curve, 0.75), right: scaled(MC_KNEE.right, 0.75) }, "Bends the hip with the rectus femoris."),
  turns("vastus-lateralis", "Legs", HOLD, MC_POST, "Keeps the knee of the leg behind straight."),
  turns("gluteus-maximus", "Legs", HELP, { curve: scaled(MC_POST.curve, 0.7), right: scaled(MC_POST.right, 0.7) }, "Holds the hip of the leg behind open."),
  turns("soleus", "Legs", HOLD, { curve: scaled(MC_POST.curve, 0.8), right: scaled(MC_POST.right, 0.8) }, "Holds the heel up over the ball of the foot."),
  m("serratus-anterior", "Shoulders", HOLD, t([0, 0.6], [1, 0.6]), "Presses the floor away and holds the shoulder blades to the ribs."),
  m("anterior-deltoid", "Shoulders", HOLD, t([0, 0.55], [1, 0.55]), "Holds the body over the hands."),
  m("triceps-long-head", "Shoulders", HOLD, t([0, 0.5], [1, 0.5]), "Keeps the elbows straight."),
], ON_FLOOR);

const PUSH_OFF = t([0, 0.15], [0.2, 0.4], [0.46, 0.85], [0.58, 1], [0.74, 0.6], [1, 0.15]);
const INNER_LONG = t([0, 0.05], [0.25, 0.4], [0.48, 1], [0.72, 0.4], [1, 0.05]);
export const sideLunge = lift("side-lunge", "Side lunge", "Legs and hips", 3400, { position: [0.9, 1.2, 3.4], target: [-0.35, 0.75, 0] }, [
  { name: "step out", t0: 0, t1: 0.25 },
  { name: "sit back", t0: 0.25, t1: 0.52 },
  { name: "push up", t0: 0.52, t1: 0.72 },
  { name: "step in", t0: 0.72, t1: 1 },
], [
  { ...m("vastus-lateralis", "Stepping leg", PRIME, scaled(PUSH_OFF, 0.35), "Right: takes the landing and straightens the knee to push off."), right: PUSH_OFF },
  { ...m("vastus-medialis", "Stepping leg", PRIME, scaled(PUSH_OFF, 0.35), "Right: straightens the knee with the other vasti."), right: PUSH_OFF },
  { ...m("gluteus-maximus", "Stepping leg", PRIME, scaled(PUSH_OFF, 0.2), "Right: drives the hips up out of the bottom."), right: PUSH_OFF, stretch: t([0, 0], [1, 0]), stretchRight: LONG_AT_BOTTOM },
  { ...m("gluteus-medius", "Stepping leg", PRIME, scaled(PUSH_OFF, 0.4), "Right: pushes the body back to the middle and keeps the knee over the foot."), right: scaled(PUSH_OFF, 0.9) },
  { ...m("biceps-femoris", "Stepping leg", HELP, scaled(PUSH_OFF, 0.2), "Right: helps extend the hip."), right: scaled(PUSH_OFF, 0.5) },
  { ...m("adductor-longus", "Straight leg", HELP, scaled(PUSH_OFF, 0.65), "Left: lengthens as the hips move away, then helps draw the body back.", { stretch: INNER_LONG, stretchRight: t([0, 0], [1, 0]) }), right: scaled(PUSH_OFF, 0.4) },
  { ...m("adductor-magnus", "Straight leg", HELP, scaled(PUSH_OFF, 0.7), "Left: controls the lengthening; on the right it helps extend the hip.", { stretch: INNER_LONG, stretchRight: scaled(LONG_AT_BOTTOM, 0.6) }), right: scaled(PUSH_OFF, 0.75) },
  { ...m("gracilis", "Straight leg", HELP, scaled(PUSH_OFF, 0.5), "Left: the longest inner-thigh muscle, stretched with the knee straight.", { stretch: INNER_LONG, stretchRight: t([0, 0], [1, 0]) }), right: scaled(PUSH_OFF, 0.25) },
  { ...m("soleus", "Lower leg", HOLD, scaled(PUSH_OFF, 0.3), "Right: steadies the shin over the foot."), right: scaled(PUSH_OFF, 0.6) },
  m("erector-spinae", "Trunk", HOLD, BRACE, "Keeps the back long as the trunk leans."),
  m("external-obliques", "Trunk", HOLD, scaled(BRACE, 0.7), "Keep the trunk from tipping to the side."),
], ON_FLOOR);

const RL_FRONT = leftFirst(t([0, 0.2], [0.26, 0.6], [0.46, 0.9], [0.58, 1], [0.76, 0.65], [1, 0.2]));
const rlf = (k: number) => ({ curve: scaled(RL_FRONT.curve, k), right: scaled(RL_FRONT.right, k) });
const RL_BACK = rightFirst(t([0, 0.15], [0.26, 0.4], [0.5, 0.6], [0.76, 0.4], [1, 0.15]));
export const reverseLunge = lift("reverse-lunge", "Reverse lunge", "Legs and hips", 5600, { position: [2.9, 1.2, 1.5], target: [0, 0.75, -0.2] }, [
  { name: "right foot back, lower", t0: 0, t1: 0.25 },
  { name: "drive up, step in", t0: 0.25, t1: 0.5 },
  { name: "left foot back, lower", t0: 0.5, t1: 0.75 },
  { name: "drive up, step in", t0: 0.75, t1: 1 },
], [
  turns("gluteus-maximus", "Front leg", PRIME, rlf(1), "Drives the hip up from the bottom; stepping back rather than forward gives it more of the work.", leftFirst(LONG_AT_BOTTOM)),
  turns("vastus-lateralis", "Front leg", PRIME, rlf(1), "Straightens the front knee.", leftFirst(scaled(LONG_AT_BOTTOM, 0.7))),
  turns("vastus-medialis", "Front leg", PRIME, rlf(1), "Straightens the front knee and steers the kneecap.", leftFirst(scaled(LONG_AT_BOTTOM, 0.7))),
  turns("adductor-magnus", "Front leg", HELP, rlf(0.8), "Helps extend the front hip."),
  turns("biceps-femoris", "Front leg", HELP, rlf(0.6), "Helps extend the front hip."),
  turns("gluteus-medius", "Front leg", HELP, rlf(0.75), "Keeps the pelvis level while the other foot is in the air."),
  turns("soleus", "Front leg", HOLD, rlf(0.55), "Steadies the shin over the foot."),
  turns("rectus-femoris", "Back leg", HELP, RL_BACK, "Lengthened over the open hip and the bent knee of the leg behind.", rightFirst(t([0, 0], [0.5, 0.8], [1, 0]))),
  turns("gastrocnemius-medial", "Back leg", HOLD, { curve: scaled(RL_BACK.curve, 0.8), right: scaled(RL_BACK.right, 0.8) }, "Steadies the raised heel."),
  m("erector-spinae", "Trunk", HOLD, twice(BRACE), "Keeps the trunk upright."),
  m("external-obliques", "Trunk", HOLD, scaled(twice(BRACE), 0.8), "Keep the trunk from tipping to either side."),
  m("forearm-flexors", "Grip", HOLD, GRIP, "Grip the dumbbells."),
]);

const CLIMB = t([0, 0.3], [0.1, 0.85], [0.22, 1], [0.38, 0.6], [0.48, 0.35], [0.65, 0.65], [0.85, 0.75], [1, 0.3]);
const lead = (id: string, group: string, role: Muscle["role"], k: number, other: number, note: string, extra: Partial<Muscle> = {}): Muscle => ({ ...m(id, group, role, scaled(CLIMB, k), note, extra), right: scaled(CLIMB, k * other) });
const STEP_LONG = { stretch: t([0, 0.7], [0.24, 0.35], [0.45, 0.05], [0.52, 0.05], [0.75, 0.35], [1, 0.7]), stretchRight: t([0, 0.05], [0.25, 0.3], [0.45, 0.05], [0.75, 0.3], [1, 0.05]) };
export const stepUp = lift("step-up", "Step-up", "Legs and hips", 3600, { position: [2.9, 1.4, 1.9], target: [0, 0.95, 0.1] }, [
  { name: "drive up", t0: 0, t1: 0.34 },
  { name: "stand", t0: 0.34, t1: 0.56 },
  { name: "step down", t0: 0.56, t1: 1 },
], [
  lead("vastus-lateralis", "Leg on the box", PRIME, 1, 0.25, "Left: straightens the knee, lifting the body.", STEP_LONG),
  lead("vastus-medialis", "Leg on the box", PRIME, 1, 0.25, "Left: straightens the knee and steers the kneecap.", STEP_LONG),
  lead("gluteus-maximus", "Leg on the box", PRIME, 1, 0.2, "Left: straightens the hip over the box.", STEP_LONG),
  lead("adductor-magnus", "Leg on the box", HELP, 0.75, 0.25, "Left: helps extend the hip."),
  lead("biceps-femoris", "Leg on the box", HELP, 0.6, 0.3, "Left: helps extend the hip."),
  lead("gluteus-medius", "Leg on the box", HELP, 0.75, 0.35, "Left: keeps the pelvis level while the other foot is in the air."),
  lead("soleus", "Leg on the box", HELP, 0.6, 0.5, "Left: draws the shin upright over the foot."),
  { ...m("rectus-femoris", "Trailing leg", HELP, scaled(CLIMB, 0.55), "Right: lifts the knee to bring the foot onto the box."), right: t([0, 0.15], [0.2, 0.6], [0.32, 0.65], [0.45, 0.25], [0.6, 0.55], [0.75, 0.4], [1, 0.15]) },
  { ...m("gastrocnemius-medial", "Trailing leg", HOLD, scaled(CLIMB, 0.45), "Right: gives a small push off the floor."), right: t([0, 0.3], [0.1, 0.6], [0.2, 0.2], [0.8, 0.2], [0.9, 0.5], [1, 0.3]) },
  m("erector-spinae", "Trunk", HOLD, t([0, 0.5], [0.2, 0.7], [0.45, 0.4], [0.8, 0.65], [1, 0.5]), "Holds the lean over the box."),
  m("external-obliques", "Trunk", HOLD, STEADY, "Keep the trunk from tipping to the side."),
  m("forearm-flexors", "Grip", HOLD, GRIP, "Grip the dumbbells."),
], { scenery: { kind: "step", height: 0.36, back: 0.08, depth: 0.38, half: 0.3 } });

const KNEE_LONG = { stretch: scaled(LONG_AT_BOTTOM, 0.9) };
export const gobletSquat = lift("goblet-squat", "Goblet squat", "Weights", 3200, { position: [2.5, 1.3, 2.3], target: [0, 0.8, 0] }, DOWN, [
  m("vastus-lateralis", "Knees", PRIME, DRIVE, "Straightens the knees.", KNEE_LONG),
  m("vastus-medialis", "Knees", PRIME, DRIVE, "Straightens the knees with the other vasti.", KNEE_LONG),
  m("vastus-intermedius", "Knees", PRIME, scaled(DRIVE, 0.95), "The deep part of the quadriceps.", KNEE_LONG),
  m("gluteus-maximus", "Hips", PRIME, scaled(DRIVE, 0.9), "Drives the hips up from the bottom.", { stretch: scaled(LONG_AT_BOTTOM, 0.95) }),
  m("adductor-magnus", "Hips", HELP, scaled(DRIVE, 0.8), "Helps extend the hips from the bottom.", { stretch: scaled(LONG_AT_BOTTOM, 0.8) }),
  m("biceps-femoris", "Hips", HELP, scaled(DRIVE, 0.4), "Helps extend the hips."),
  m("gluteus-medius", "Hips", HOLD, scaled(DRIVE, 0.6), "Keeps the knees out over the toes."),
  m("soleus", "Lower leg", HELP, scaled(DRIVE, 0.6), "Steadies the shins as they lean forward.", { stretch: scaled(LONG_AT_BOTTOM, 0.7) }),
  m("erector-spinae", "Trunk", HELP, scaled(BRACE, 0.95), "Keeps the back upright against the weight in front."),
  m("rectus-abdominis", "Trunk", HOLD, BRACE, "Braces the trunk from the front."),
  m("biceps-brachii", "Arms", HOLD, scaled(BRACE, 0.8), "Holds the dumbbell up against the chest."),
  m("brachialis", "Arms", HOLD, scaled(BRACE, 0.75), "Keeps the elbows bent under the load."),
  m("anterior-deltoid", "Arms", HOLD, scaled(BRACE, 0.6), "Keeps the elbows from dropping back."),
], { props: "overhead-dumbbell" });

const JUMP = t([0, 0.15], [0.15, 0.3], [0.28, 0.75], [0.38, 1], [0.44, 0.6], [0.5, 0.15], [0.62, 0.2], [0.7, 0.75], [0.8, 0.85], [0.92, 0.4], [1, 0.15]);
const TIP = t([0, 0.15], [0.28, 0.4], [0.38, 0.9], [0.43, 1], [0.48, 0.25], [0.62, 0.3], [0.69, 0.9], [0.78, 0.5], [1, 0.15]);
const DIP_LONG = t([0, 0.05], [0.28, 0.8], [0.42, 0.05], [0.68, 0.1], [0.8, 0.55], [1, 0.05]);
export const jumpSquat = lift("jump-squat", "Jump squat", "Cardio", 1900, { position: [2.9, 1.3, 2.2], target: [0, 0.95, 0] }, [
  { name: "dip", t0: 0, t1: 0.28 },
  { name: "take off", t0: 0.28, t1: 0.42 },
  { name: "in the air", t0: 0.42, t1: 0.68 },
  { name: "land", t0: 0.68, t1: 0.8 },
  { name: "stand", t0: 0.8, t1: 1 },
], [
  m("vastus-lateralis", "Knees", PRIME, JUMP, "Throws the body up, and takes the landing.", { stretch: DIP_LONG }),
  m("vastus-medialis", "Knees", PRIME, JUMP, "Straightens the knees with the other vasti.", { stretch: DIP_LONG }),
  m("vastus-intermedius", "Knees", PRIME, scaled(JUMP, 0.95), "The deep part of the quadriceps.", { stretch: DIP_LONG }),
  m("gluteus-maximus", "Hips", PRIME, scaled(JUMP, 0.95), "Drives the hips open into the jump.", { stretch: DIP_LONG }),
  m("adductor-magnus", "Hips", HELP, scaled(JUMP, 0.7), "Helps extend the hips."),
  m("biceps-femoris", "Hips", HELP, scaled(JUMP, 0.6), "Helps extend the hips."),
  m("soleus", "Calves", PRIME, TIP, "The last push off the toes, and the first catch on landing."),
  m("gastrocnemius-medial", "Calves", PRIME, TIP, "Points the feet with the soleus as the knees straighten."),
  m("gastrocnemius-lateral", "Calves", HELP, scaled(TIP, 0.95), "With the medial head."),
  m("tibialis-anterior", "Calves", HOLD, t([0, 0.2], [0.42, 0.15], [0.6, 0.45], [0.72, 0.3], [1, 0.2]), "Readies the feet for the landing."),
  m("erector-spinae", "Trunk", HELP, scaled(JUMP, 0.75), "Swings the trunk upright and holds it on landing."),
  m("rectus-abdominis", "Trunk", HOLD, t([0, 0.3], [0.42, 0.5], [0.55, 0.4], [0.72, 0.65], [1, 0.3]), "Braces the trunk for the landing."),
], ON_FLOOR);

const PULL_UP = t([0, 0.35], [0.25, 0.55], [0.46, 0.8], [0.58, 1], [0.8, 0.7], [1, 0.35]);
export const sumoDeadlift = lift("sumo-deadlift", "Sumo deadlift", "Weights", 3600, { position: [1.9, 1.3, 2.9], target: [0, 0.75, 0] }, [
  { name: "lower", t0: 0, t1: 0.46 },
  { name: "floor", t0: 0.46, t1: 0.52 },
  { name: "stand up", t0: 0.52, t1: 1 },
], [
  m("gluteus-maximus", "Hips", PRIME, PULL_UP, "Drives the hips forward to standing.", { stretch: LONG_AT_BOTTOM }),
  m("adductor-magnus", "Hips", PRIME, scaled(PULL_UP, 0.95), "A strong hip extensor, brought in more by the wide stance.", { stretch: scaled(LONG_AT_BOTTOM, 1.1) }),
  m("adductor-longus", "Hips", HELP, scaled(PULL_UP, 0.6), "Draws the thighs in as the hips rise.", { stretch: scaled(LONG_AT_BOTTOM, 0.9) }),
  m("gluteus-medius", "Hips", HELP, scaled(PULL_UP, 0.7), "Keeps the knees pushed out over the feet."),
  m("biceps-femoris", "Hips", HELP, scaled(PULL_UP, 0.65), "Extends the hips; bent knees leave it less stretched than in a narrow stance."),
  m("vastus-lateralis", "Knees", PRIME, scaled(PULL_UP, 0.95), "Straightens the knees off the floor, more than in a narrow stance.", { stretch: scaled(LONG_AT_BOTTOM, 0.7) }),
  m("vastus-medialis", "Knees", PRIME, scaled(PULL_UP, 0.95), "Straightens the knees with the other vasti.", { stretch: scaled(LONG_AT_BOTTOM, 0.7) }),
  m("erector-spinae", "Trunk", PRIME, scaled(PULL_UP, 0.85), "Holds the back straight; the upright trunk eases its load."),
  m("rectus-abdominis", "Trunk", HOLD, BRACE, "Braces the trunk from the front."),
  m("latissimus-dorsi", "Back", HOLD, scaled(PULL_UP, 0.6), "Keeps the bar close to the body."),
  m("upper-trapezius", "Back", HOLD, scaled(PULL_UP, 0.6), "Holds the shoulders up against the bar."),
  m("forearm-flexors", "Grip", HOLD, t([0, 0.7], [0.5, 0.85], [1, 0.7]), "Hold the bar."),
], { props: "barbell" });

const BOW = t([0, 0.3], [0.25, 0.6], [0.46, 0.95], [0.58, 1], [0.8, 0.6], [1, 0.3]);
export const goodMorning = lift("good-morning", "Good morning", "Weights", 3400, { position: [2.9, 1.4, 2.0], target: [0, 0.95, 0] }, [
  { name: "bow", t0: 0, t1: 0.46 },
  { name: "bottom", t0: 0.46, t1: 0.5 },
  { name: "stand up", t0: 0.5, t1: 1 },
], [
  m("biceps-femoris", "Back of the thigh", PRIME, BOW, "Holds the trunk's weight at the hip and pulls it back upright.", { stretch: scaled(LONG_AT_BOTTOM, 1.15) }),
  m("semitendinosus", "Back of the thigh", PRIME, BOW, "Extends the hip with the biceps femoris.", { stretch: scaled(LONG_AT_BOTTOM, 1.15) }),
  m("semimembranosus", "Back of the thigh", PRIME, scaled(BOW, 0.95), "Extends the hip from the inner side.", { stretch: scaled(LONG_AT_BOTTOM, 1.15) }),
  m("gluteus-maximus", "Hips", PRIME, scaled(BOW, 0.9), "Drives the hips forward to standing.", { stretch: scaled(LONG_AT_BOTTOM, 0.9) }),
  m("adductor-magnus", "Hips", HELP, scaled(BOW, 0.75), "Helps extend the hips.", { stretch: scaled(LONG_AT_BOTTOM, 0.8) }),
  m("erector-spinae", "Trunk", PRIME, BOW, "Holds the back straight under a bar that is far from the hips."),
  m("rectus-abdominis", "Trunk", HOLD, BRACE, "Braces the trunk from the front."),
  m("transversus-abdominis", "Trunk", HOLD, BRACE, "The deep corset of the brace."),
  m("upper-trapezius", "Upper back", HOLD, STEADY, "The shelf the bar rests on."),
  m("rhomboids", "Upper back", HOLD, STEADY, "Hold the shoulder blades together under the bar."),
  m("vastus-lateralis", "Legs", HOLD, scaled(STEADY, 0.7), "Keeps the knees at their soft bend."),
  m("soleus", "Legs", HOLD, STEADY, "Steadies the shins as the hips go back."),
], { props: "barbell" });

const SIT = t([0, 0.4], [0.12, 0.7], [0.25, 0.9], [0.5, 0.95], [0.78, 1], [0.89, 0.75], [1, 0.4]);
const SAT = t([0, 0.2], [0.25, 0.8], [0.78, 0.8], [1, 0.2]);
export const wallSit = lift("wall-sit", "Wall sit", "Legs and hips", 6000, { position: [2.6, 1.1, 2.2], target: [0, 0.7, 0.1] }, [
  { name: "slide down", t0: 0, t1: 0.25 },
  { name: "hold", t0: 0.25, t1: 0.78 },
  { name: "slide up", t0: 0.78, t1: 1 },
], [
  m("vastus-lateralis", "Front of the thigh", PRIME, SIT, "Holds the knee at a right angle under the body's weight.", { stretch: scaled(SAT, 0.7) }),
  m("vastus-medialis", "Front of the thigh", PRIME, SIT, "Holds the knee with the other vasti.", { stretch: scaled(SAT, 0.7) }),
  m("vastus-intermedius", "Front of the thigh", PRIME, scaled(SIT, 0.95), "The deep part of the quadriceps.", { stretch: scaled(SAT, 0.7) }),
  m("rectus-femoris", "Front of the thigh", HELP, scaled(SIT, 0.7), "Helps hold the knee."),
  m("gluteus-maximus", "Hips", HELP, scaled(SIT, 0.5), "Presses the back to the wall.", { stretch: scaled(SAT, 0.8) }),
  m("adductor-magnus", "Hips", HOLD, scaled(SIT, 0.4), "Keeps the thighs in line."),
  m("gluteus-medius", "Hips", HOLD, scaled(SIT, 0.4), "Keeps the knees from falling in."),
  m("soleus", "Lower leg", HOLD, scaled(SIT, 0.45), "Steadies the shins."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(SIT, 0.4), "Keeps the lower back against the wall."),
  m("transversus-abdominis", "Trunk", HOLD, scaled(SIT, 0.4), "Keeps the belly drawn in."),
], { props: undefined, scenery: { kind: "backwall", z: -0.131, height: 2.2 } });

const EXTEND = t([0, 0.35], [0.2, 0.5], [0.46, 0.85], [0.6, 1], [0.8, 0.8], [1, 0.35]);
export const skullCrusher = lift("skull-crusher", "Lying triceps extension", "Weights", 3000, { position: [2.3, 1.5, 1.7], target: [0, 0.75, -0.2] }, [
  { name: "lower", t0: 0, t1: 0.46 },
  { name: "bottom", t0: 0.46, t1: 0.5 },
  { name: "straighten", t0: 0.5, t1: 1 },
], [
  m("triceps-long-head", "Arm", PRIME, EXTEND, "Straightens the elbow; the raised arm keeps it long.", { stretch: scaled(LONG_AT_BOTTOM, 1.1) }),
  m("triceps-lateral-head", "Arm", PRIME, EXTEND, "Straightens the elbow.", { stretch: scaled(LONG_AT_BOTTOM, 0.8) }),
  m("triceps-medial-head", "Arm", PRIME, scaled(EXTEND, 0.95), "The deep head: straightens the elbow.", { stretch: scaled(LONG_AT_BOTTOM, 0.8) }),
  m("latissimus-dorsi", "Shoulder", HOLD, scaled(BRACE, 0.5), "Keeps the upper arms from drifting back."),
  m("pectoralis-major", "Shoulder", HOLD, scaled(BRACE, 0.6), "Holds the upper arms up over the chest."),
  m("anterior-deltoid", "Shoulder", HOLD, scaled(BRACE, 0.5), "Steadies the upper arms."),
  m("serratus-anterior", "Shoulder", HOLD, scaled(BRACE, 0.5), "Steadies the shoulder blades on the bench."),
  m("forearm-flexors", "Grip", HOLD, GRIP, "Grip the bar."),
  m("forearm-extensors", "Grip", HOLD, scaled(GRIP, 0.7), "Hold the wrists steady against the bar."),
], { props: "barbell", scenery: { kind: "bench", top: 0.405, length: 1.12, z: -0.14 } });

const PRESS = t([0, 0.75], [0.15, 1], [0.35, 0.85], [0.48, 0.5], [0.7, 0.55], [0.9, 0.7], [1, 0.75]);
const LOCK = t([0, 0.5], [0.2, 0.8], [0.42, 1], [0.5, 0.5], [0.75, 0.55], [1, 0.5]);
export const dumbbellShoulderPress = lift("dumbbell-shoulder-press", "Seated dumbbell shoulder press", "Weights", 3000, { position: [1.8, 1.4, 2.8], target: [0, 0.95, 0] }, [
  { name: "press", t0: 0, t1: 0.45 },
  { name: "top", t0: 0.45, t1: 0.52 },
  { name: "lower", t0: 0.52, t1: 1 },
], [
  m("anterior-deltoid", "Shoulder", PRIME, PRESS, "Raises the arms overhead.", { stretch: scaled(LONG_AT_START, 0.6) }),
  m("middle-deltoid", "Shoulder", PRIME, scaled(PRESS, 0.9), "Raises the arms with the front part; the elbows out to the sides bring it in."),
  m("supraspinatus", "Shoulder", HELP, scaled(PRESS, 0.6), "Helps raise the arms and holds the joint together."),
  m("triceps-long-head", "Arm", HELP, LOCK, "Straightens the elbows, most toward the top."),
  m("triceps-lateral-head", "Arm", PRIME, LOCK, "Straightens the elbows with the other heads."),
  m("triceps-medial-head", "Arm", HELP, LOCK, "The deep head: straightens the elbows."),
  m("upper-trapezius", "Shoulder blade", HELP, scaled(LOCK, 0.75), "Turns the shoulder blades up under the load."),
  m("lower-trapezius", "Shoulder blade", HELP, scaled(LOCK, 0.65), "Turns the shoulder blades up from below."),
  m("serratus-anterior", "Shoulder blade", HELP, scaled(LOCK, 0.8), "Turns the shoulder blades to follow the arms."),
  m("pectoralis-major", "Shoulder", HELP, scaled(PRESS, 0.4), "Its upper part helps at the bottom."),
  m("infraspinatus", "Shoulder", HOLD, STEADY, "Keeps the ball of the shoulder in the middle of its socket."),
  m("rectus-abdominis", "Trunk", HOLD, STEADY, "Keeps the back from arching off the pad."),
  ...gripping,
], { scenery: { kind: "bench", top: 0.405, length: 0.34, z: 0.055, back: { tilt: 80, length: 0.8 } } });

export const frontRaise = lift("front-raise", "Dumbbell front raise", "Weights", 2800, { position: [2.2, 1.5, 2.4], target: [0, 1.05, 0.1] }, UP, [
  m("anterior-deltoid", "Shoulder", PRIME, RAISE, "Raises the arms in front; the muscle the exercise is for.", { stretch: scaled(LONG_AT_START, 0.5) }),
  m("pectoralis-major", "Shoulder", HELP, scaled(RAISE, 0.55), "Its upper part helps raise the arms."),
  m("coracobrachialis", "Shoulder", HELP, scaled(RAISE, 0.6), "Helps bring the upper arm forward."),
  m("middle-deltoid", "Shoulder", HELP, scaled(RAISE, 0.55), "Helps hold the arms up toward the top."),
  m("serratus-anterior", "Shoulder blade", HELP, scaled(RAISE, 0.7), "Turns the shoulder blades up as the arms rise."),
  m("upper-trapezius", "Shoulder blade", HELP, scaled(RAISE, 0.55), "Helps turn the shoulder blades up."),
  m("lower-trapezius", "Shoulder blade", HELP, scaled(RAISE, 0.55), "Keeps the shoulders away from the ears."),
  m("biceps-brachii", "Arm", HOLD, scaled(RAISE, 0.4), "Holds the elbows softly bent, and helps a little at the shoulder."),
  ...gripping,
  m("erector-spinae", "Trunk", HOLD, scaled(RAISE, 0.6), "Keeps the trunk from tipping forward with the weight."),
  m("gluteus-maximus", "Trunk", HOLD, EASY, "Steadies the hips against the lean."),
]);

const DIP = t([0, 0.4], [0.25, 0.65], [0.46, 0.9], [0.58, 1], [0.8, 0.8], [1, 0.4]);
export const benchDip = lift("bench-dip", "Bench dip", "Push and pull", 2800, { position: [2.4, 1.2, 1.8], target: [0, 0.55, 0] }, [
  { name: "lower", t0: 0, t1: 0.46 },
  { name: "bottom", t0: 0.46, t1: 0.5 },
  { name: "press", t0: 0.5, t1: 1 },
], [
  m("triceps-lateral-head", "Arm", PRIME, DIP, "Straightens the elbows.", { stretch: scaled(LONG_AT_BOTTOM, 0.9) }),
  m("triceps-long-head", "Arm", PRIME, scaled(DIP, 0.9), "Straightens the elbows, and helps draw the upper arm down.", { stretch: scaled(LONG_AT_BOTTOM, 0.6) }),
  m("triceps-medial-head", "Arm", PRIME, DIP, "The deep head: straightens the elbows.", { stretch: scaled(LONG_AT_BOTTOM, 0.9) }),
  m("anterior-deltoid", "Shoulder", HELP, scaled(DIP, 0.7), "Brings the arms forward again from behind the body.", { stretch: LONG_AT_BOTTOM }),
  m("pectoralis-major", "Chest", HELP, scaled(DIP, 0.6), "Its lower part helps press the body up.", { stretch: scaled(LONG_AT_BOTTOM, 0.9) }),
  m("pectoralis-minor", "Chest", HOLD, scaled(DIP, 0.5), "Keeps the shoulders from riding up.", { stretch: scaled(LONG_AT_BOTTOM, 0.6) }),
  m("latissimus-dorsi", "Back", HOLD, scaled(DIP, 0.45), "Holds the shoulders down."),
  m("lower-trapezius", "Back", HOLD, scaled(DIP, 0.5), "Keeps the shoulder blades down on the ribs."),
  m("rhomboids", "Back", HOLD, scaled(DIP, 0.45), "Keep the shoulder blades together."),
  m("gluteus-maximus", "Legs", HOLD, scaled(DIP, 0.3), "Takes a little of the weight through the feet."),
], { props: undefined, scenery: { kind: "step", height: 0.42, back: -0.5, depth: 0.32, half: 0.45 } });

export const invertedRow = lift("inverted-row", "Inverted row", "Push and pull", 3000, { position: [2.7, 1.2, 1.7], target: [0, 0.55, 0.1] }, [{ name: "pull", t0: 0, t1: 0.42 }, ...UP.slice(1)], [
  m("latissimus-dorsi", "Back", PRIME, RAISE, "Draws the elbows down and back.", { stretch: scaled(LONG_AT_START, 0.9) }),
  m("middle-trapezius", "Back", PRIME, scaled(RAISE, 0.95), "Draws the shoulder blades together.", { stretch: LONG_AT_START }),
  m("rhomboids", "Back", PRIME, scaled(RAISE, 0.9), "Draw the shoulder blades together with the middle trapezius.", { stretch: LONG_AT_START }),
  m("lower-trapezius", "Back", HELP, scaled(RAISE, 0.65), "Keeps the shoulders away from the ears."),
  m("teres-major", "Back", HELP, scaled(RAISE, 0.7), "Pulls the upper arm back with the lat."),
  m("posterior-deltoid", "Shoulder", HELP, scaled(RAISE, 0.8), "Pulls the elbows back past the body.", { stretch: scaled(LONG_AT_START, 0.8) }),
  m("infraspinatus", "Shoulder", HOLD, scaled(RAISE, 0.5), "Steadies the joint from behind."),
  m("biceps-brachii", "Arm", HELP, scaled(RAISE, 0.65), "Bends the elbows."),
  m("brachialis", "Arm", HELP, scaled(RAISE, 0.75), "Bends the elbows under the biceps."),
  m("brachioradialis", "Arm", HELP, scaled(RAISE, 0.7), "Bends the elbows, more so with the palms turned away."),
  m("forearm-flexors", "Grip", HOLD, GRIP, "Hold the bar."),
  m("erector-spinae", "Body line", HOLD, STEADY, "Keeps the body in one line from the heels."),
  m("gluteus-maximus", "Body line", HOLD, STEADY, "Keeps the hips from sagging."),
  m("biceps-femoris", "Body line", HOLD, scaled(STEADY, 0.9), "Holds the hips up from the heels."),
], { anchor: "hands", barHeight: 0.85, props: undefined });

// The right knee is up at a quarter of the cycle, the left at three quarters.
const KNEE_UP = rightFirst(t([0, 0.3], [0.25, 0.9], [0.5, 0.8], [0.8, 0.35], [1, 0.3]));
const STANCE = leftFirst(t([0, 0.3], [0.12, 0.75], [0.5, 0.55], [0.85, 0.9], [1, 0.3]));
const st = (k: number) => ({ curve: scaled(STANCE.curve, k), right: scaled(STANCE.right, k) });
const FORE = leftFirst(t([0, 0.3], [0.3, 0.55], [0.6, 0.5], [1, 0.3]));
const BACK_SWING = rightFirst(t([0, 0.3], [0.3, 0.55], [0.6, 0.5], [1, 0.3]));
export const highKnees = lift("high-knees", "High knees", "Cardio", 800, { position: [2.4, 1.3, 2.3], target: [0, 0.95, 0] }, [
  { name: "right knee up", t0: 0, t1: 0.5 },
  { name: "left knee up", t0: 0.5, t1: 1 },
], [
  turns("rectus-femoris", "Lifted leg", PRIME, KNEE_UP, "Drives the knee up to the height of the hips."),
  turns("tensor-fasciae-latae", "Lifted leg", HELP, { curve: scaled(KNEE_UP.curve, 0.75), right: scaled(KNEE_UP.right, 0.75) }, "Lifts the knee with the rectus femoris."),
  turns("pectineus", "Lifted leg", HELP, { curve: scaled(KNEE_UP.curve, 0.65), right: scaled(KNEE_UP.right, 0.65) }, "Helps bend the hip."),
  turns("tibialis-anterior", "Lifted leg", HOLD, { curve: scaled(KNEE_UP.curve, 0.5), right: scaled(KNEE_UP.right, 0.5) }, "Draws the toes up as the knee rises."),
  turns("soleus", "Standing leg", PRIME, st(1.1), "Springs the body off the ball of the foot."),
  turns("gastrocnemius-medial", "Standing leg", PRIME, st(1.05), "Springs the body up with the soleus."),
  turns("vastus-lateralis", "Standing leg", HELP, st(0.85), "Keeps the standing knee from giving."),
  turns("gluteus-maximus", "Standing leg", HELP, st(0.75), "Holds the standing hip straight."),
  turns("gluteus-medius", "Standing leg", HELP, st(0.85), "Keeps the pelvis level on one leg."),
  m("rectus-abdominis", "Trunk", HOLD, t([0, 0.5], [0.25, 0.65], [0.5, 0.5], [0.75, 0.65], [1, 0.5]), "Keeps the trunk from tipping back as the knees rise."),
  m("external-obliques", "Trunk", HOLD, t([0, 0.45], [0.25, 0.55], [0.5, 0.45], [0.75, 0.55], [1, 0.45]), "Keep the trunk facing forward."),
  turns("anterior-deltoid", "Arms", HELP, FORE, "Swings the arm forward with the opposite knee."),
  turns("posterior-deltoid", "Arms", HELP, BACK_SWING, "Swings the arm back."),
], ON_FLOOR);
