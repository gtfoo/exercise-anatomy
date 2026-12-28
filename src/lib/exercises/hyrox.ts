import type { CurvePoint, Exercise } from "./types";
import { GRIP, HELP, HOLD, PRIME, lift, m, scaled, t, type Muscle } from "./gym";
import { shifted } from "./types";

// The Hyrox stations that were still missing (owner, 2026-12-26: "also adding
// the rest of the hyrox exercises"); running, the rowing machine and the
// farmer's carry are in thirty.ts. Designed (tools/myo/designed_clip.py): one
// stroke, one rep or two steps. The load is not modelled. Activation is
// qualitative.

type Curve = readonly CurvePoint[];
const steady = (v: number) => t([0, v], [1, v]);
/** The right side's curve, and the left's half a cycle later. */
const alternating = (id: string, group: string, role: Muscle["role"], right: Curve, note: string, long?: Curve): Muscle => ({
  ...m(id, group, role, shifted(right, 0.5), note, long ? { stretch: shifted(long, 0.5), stretchRight: long } : {}),
  right,
});
const grip = (k: number, what: string) => [m("forearm-flexors", "Grip", HELP, scaled(GRIP, k), what), m("forearm-extensors", "Grip", HOLD, scaled(GRIP, 0.6 * k), "Hold the wrists steady against the grip.")];

const PULL = t([0, 0.35], [0.08, 0.85], [0.2, 1], [0.31, 0.85], [0.4, 0.35], [0.55, 0.15], [0.85, 0.15], [1, 0.35]);
const FOLD = t([0, 0.3], [0.1, 0.95], [0.25, 1], [0.38, 0.5], [0.55, 0.25], [0.85, 0.2], [1, 0.3]);
const RISE = t([0, 0.4], [0.1, 0.2], [0.35, 0.5], [0.45, 0.85], [0.6, 0.9], [0.75, 0.6], [1, 0.4]);
const UP_LONG = t([0, 0.8], [0.12, 0.5], [0.3, 0.05], [0.6, 0.05], [0.88, 0.6], [1, 0.8]);
const FOLDED = t([0, 0], [0.2, 0.4], [0.35, 0.75], [0.55, 0.35], [0.75, 0], [1, 0]);
export const skiErg = lift("ski-erg", "SkiErg", "Cardio", 1900, { position: [3.2, 1.4, 1.5], target: [0, 1.05, 0.15] }, [
  { name: "drive down", t0: 0, t1: 0.36 },
  { name: "stand and reach up", t0: 0.36, t1: 1 },
], [
  m("latissimus-dorsi", "Back and arms", PRIME, PULL, "Draws the arms down from overhead.", { stretch: UP_LONG }),
  m("teres-major", "Back and arms", PRIME, scaled(PULL, 0.85), "Draws the arms down with the latissimus dorsi.", { stretch: UP_LONG }),
  m("triceps-long-head", "Back and arms", PRIME, t([0, 0.3], [0.1, 0.55], [0.22, 0.95], [0.33, 1], [0.42, 0.3], [0.6, 0.1], [1, 0.3]), "Helps draw the arms down, then straightens the elbows past the thighs.", { stretch: scaled(UP_LONG, 0.7) }),
  m("triceps-lateral-head", "Back and arms", HELP, t([0, 0.15], [0.15, 0.4], [0.24, 0.9], [0.33, 0.95], [0.42, 0.25], [0.6, 0.1], [1, 0.15]), "Straightens the elbows at the end of the stroke."),
  m("posterior-deltoid", "Back and arms", HELP, scaled(PULL, 0.65), "Carries the arms past the hips."),
  m("pectoralis-major", "Back and arms", HELP, scaled(PULL, 0.5), "Its lower part helps bring the arms down from overhead."),
  m("rectus-abdominis", "Trunk", PRIME, FOLD, "Folds the trunk down onto the handles, putting the body's weight into the stroke.", { stretch: scaled(UP_LONG, 0.4) }),
  m("external-obliques", "Trunk", HELP, scaled(FOLD, 0.75), "Fold the trunk with the rectus."),
  m("internal-obliques", "Trunk", HELP, scaled(FOLD, 0.7), "Fold the trunk with the external obliques."),
  m("erector-spinae", "Trunk", HELP, scaled(RISE, 0.8), "Raises the trunk again."),
  m("gluteus-maximus", "Legs", PRIME, RISE, "Straightens the hips to stand tall for the next stroke.", { stretch: FOLDED }),
  m("biceps-femoris", "Legs", HELP, scaled(RISE, 0.75), "Straightens the hips with the glutes.", { stretch: scaled(FOLDED, 0.8) }),
  m("semitendinosus", "Legs", HELP, scaled(RISE, 0.75), "Straightens the hips with the biceps femoris.", { stretch: scaled(FOLDED, 0.8) }),
  m("vastus-lateralis", "Legs", HELP, scaled(RISE, 0.6), "Straightens the softly bent knees."),
  m("vastus-medialis", "Legs", HELP, scaled(RISE, 0.6), "Straightens the knees with the other vasti."),
  m("soleus", "Legs", HELP, t([0, 0.55], [0.1, 0.25], [0.4, 0.3], [0.8, 0.45], [0.92, 0.65], [1, 0.55]), "Lifts the heels at the top of the reach."),
  ...grip(0.7, "Hold the handles."),
], { props: undefined, scenery: { kind: "gym-machine", moves: "ski", hips: [0.852, 0], tilt: 90, at: [2.02, 0.5] } });

// ---------- the sleds ----------
const STEPS: Exercise["phases"] = [
  { name: "right leg drives", t0: 0, t1: 0.5 },
  { name: "left leg drives", t0: 0.5, t1: 1 },
];
// a leg's push from its own landing at 0; off the ground from 0.60
const SHOVE = t([0, 0.55], [0.12, 0.85], [0.35, 1], [0.52, 0.75], [0.62, 0.15], [0.85, 0.15], [1, 0.55]);
const TOE_OFF = t([0, 0.4], [0.2, 0.6], [0.45, 1], [0.56, 0.75], [0.64, 0.1], [0.9, 0.15], [1, 0.4]);
const KNEE_UP = t([0, 0.15], [0.5, 0.15], [0.62, 0.8], [0.78, 0.7], [0.92, 0.25], [1, 0.15]);
const BEHIND = t([0, 0], [0.35, 0.1], [0.58, 0.6], [0.72, 0.1], [1, 0]);
export const sledPush = lift("sled-push", "Sled push", "Weights", 1200, { position: [3.6, 1.4, 0.9], target: [0, 0.65, 0.35] }, STEPS, [
  alternating("vastus-lateralis", "Legs", PRIME, SHOVE, "Straightens the knee to drive the body and the sled ahead."),
  alternating("vastus-medialis", "Legs", PRIME, SHOVE, "Straightens the knee with the other vasti."),
  alternating("vastus-intermedius", "Legs", PRIME, scaled(SHOVE, 0.95), "The deep part of the quadriceps."),
  alternating("gluteus-maximus", "Legs", PRIME, SHOVE, "Straightens the hip behind the push."),
  alternating("biceps-femoris", "Legs", HELP, scaled(SHOVE, 0.6), "Helps straighten the hip."),
  alternating("semitendinosus", "Legs", HELP, scaled(SHOVE, 0.55), "Helps straighten the hip."),
  alternating("adductor-magnus", "Legs", HELP, scaled(SHOVE, 0.6), "Helps straighten the deeply bent hip."),
  alternating("soleus", "Calves", PRIME, TOE_OFF, "Pushes off the ball of the foot, all the way through the step."),
  alternating("gastrocnemius-medial", "Calves", PRIME, scaled(TOE_OFF, 0.95), "Pushes off with the soleus."),
  alternating("gastrocnemius-lateral", "Calves", HELP, scaled(TOE_OFF, 0.85), "Pushes off with the inner head."),
  alternating("rectus-femoris", "Legs", HELP, KNEE_UP, "Drives the knee up and ahead for the next step.", BEHIND),
  m("rectus-abdominis", "Trunk", HELP, steady(0.65), "Keeps the trunk stiff between the legs and the sled."),
  m("external-obliques", "Trunk", HELP, steady(0.65), "Keep the trunk from turning with each step."),
  m("erector-spinae", "Trunk", HELP, steady(0.6), "Keeps the back straight as the push passes through it."),
  m("anterior-deltoid", "Arms", HOLD, steady(0.6), "Holds the arms out against the poles."),
  m("triceps-lateral-head", "Arms", HOLD, steady(0.55), "Keeps the elbows from giving."),
  m("triceps-long-head", "Arms", HOLD, steady(0.5), "Keeps the elbows from giving."),
  m("pectoralis-major", "Arms", HOLD, steady(0.5), "Holds the arms against the poles."),
  m("serratus-anterior", "Arms", HOLD, steady(0.65), "Holds the shoulder blades to the ribs against the load."),
], { props: undefined, scenery: { kind: "gym-machine", moves: "sled-push", hips: [0.715, -0.055], tilt: 52, grip: [0.2, 0.98, 0.94], along: [0, 1, 0] }, lane: { every: 0.4833, travel: [[0, 0], [1, 0.9667]] } });

// an arm's pull from the reach at 0 to the hip at a half, and back over the rope
const HAUL = t([0, 0.55], [0.12, 0.95], [0.3, 1], [0.46, 0.7], [0.54, 0.2], [0.8, 0.12], [0.93, 0.25], [1, 0.55]);
const REACHED = t([0, 0.6], [0.2, 0.3], [0.45, 0.05], [0.75, 0.2], [1, 0.6]);
export const sledPull = lift("sled-pull", "Sled pull", "Weights", 1500, { position: [3.4, 1.5, 1.5], target: [0, 0.75, 0.4] }, [
  { name: "right hand pulls", t0: 0, t1: 0.5 },
  { name: "left hand pulls", t0: 0.5, t1: 1 },
], [
  alternating("latissimus-dorsi", "Back", PRIME, HAUL, "Draws the arm back to the hip.", REACHED),
  alternating("teres-major", "Back", HELP, scaled(HAUL, 0.8), "Draws the arm back with the latissimus dorsi.", REACHED),
  alternating("rhomboids", "Back", PRIME, scaled(HAUL, 0.85), "Draw the shoulder blade back.", scaled(REACHED, 0.8)),
  alternating("middle-trapezius", "Back", PRIME, scaled(HAUL, 0.85), "Draws the shoulder blade back.", scaled(REACHED, 0.8)),
  alternating("posterior-deltoid", "Back", HELP, scaled(HAUL, 0.8), "Draws the upper arm back."),
  alternating("biceps-brachii", "Arms", HELP, scaled(HAUL, 0.8), "Bends the elbow."),
  alternating("brachialis", "Arms", HELP, scaled(HAUL, 0.8), "Bends the elbow with the biceps."),
  alternating("brachioradialis", "Arms", HELP, scaled(HAUL, 0.7), "Bends the elbow from the forearm."),
  alternating("forearm-flexors", "Arms", PRIME, scaled(HAUL, 0.9), "Close the hand on the rope."),
  m("erector-spinae", "Trunk", PRIME, steady(0.7), "Holds the back straight against the pull."),
  alternating("external-obliques", "Trunk", HELP, t([0, 0.5], [0.5, 0.5], [0.75, 0.65], [1, 0.5]), "Turn the chest with each pull: the left one as the right hand pulls, the right one as the left does."),
  alternating("internal-obliques", "Trunk", HELP, t([0, 0.55], [0.25, 0.7], [0.5, 0.5], [1, 0.55]), "Turn the chest with the external obliques opposite."),
  m("gluteus-maximus", "Legs", HELP, steady(0.65), "Holds the bent hips against the sled's weight."),
  m("vastus-lateralis", "Legs", HELP, steady(0.65), "Holds the bent knees."),
  m("vastus-medialis", "Legs", HELP, steady(0.65), "Holds the knees with the other vasti."),
  m("biceps-femoris", "Legs", HOLD, steady(0.5), "Steadies the hips and knees."),
  m("soleus", "Legs", HOLD, steady(0.45), "Presses the feet into the floor."),
], { props: undefined, scenery: { kind: "gym-machine", moves: "sled-pull", hips: [0.7, -0.13], tilt: 90, at: [0.3, 1.75] }, lets: { Right: [0.52, 0.96], Left: [0.02, 0.46] } });

// ---------- the rest ----------
const DROP = t([0, 0.3], [0.1, 0.7], [0.3, 0.75], [0.5, 0.2], [0.52, 0.75], [0.6, 0.9], [0.67, 1], [0.76, 0.55], [0.84, 0.8], [1, 0.3]);
const ARMS_DOWN = t([0, 0.1], [0.11, 0.5], [0.2, 0.7], [0.3, 0.75], [0.36, 1], [0.42, 0.7], [0.52, 0.4], [0.6, 0.15], [1, 0.1]);
const JUMP = t([0, 0.15], [0.1, 0.35], [0.5, 0.3], [0.58, 0.7], [0.64, 1], [0.68, 0.9], [0.73, 0.2], [0.78, 0.9], [0.84, 0.95], [0.93, 0.6], [1, 0.15]);
const DEEP = t([0, 0], [0.11, 0.6], [0.2, 0.05], [0.42, 0.05], [0.51, 0.65], [0.6, 0.6], [0.67, 0], [0.76, 0.2], [0.84, 0.65], [1, 0]);
const PLANKED = t([0, 0.25], [0.12, 0.5], [0.2, 0.85], [0.3, 0.6], [0.42, 0.85], [0.5, 0.7], [0.62, 0.45], [0.74, 0.7], [0.85, 0.5], [1, 0.25]);
export const burpeeBroadJump = lift("burpee-broad-jump", "Burpee broad jump", "Cardio", 4200, { position: [3.6, 1.5, 1.5], target: [0, 0.7, 0] }, [
  { name: "hands down, feet back", t0: 0, t1: 0.2 },
  { name: "chest to the floor", t0: 0.2, t1: 0.3 },
  { name: "push up, feet in", t0: 0.3, t1: 0.51 },
  { name: "load", t0: 0.51, t1: 0.62 },
  { name: "jump", t0: 0.62, t1: 0.775 },
  { name: "land and stand", t0: 0.775, t1: 1 },
], [
  m("vastus-lateralis", "Legs", PRIME, JUMP, "Straightens the knees for the jump, then softens the landing.", { stretch: DEEP }),
  m("vastus-medialis", "Legs", PRIME, JUMP, "Straightens the knees with the other vasti.", { stretch: DEEP }),
  m("vastus-intermedius", "Legs", PRIME, scaled(JUMP, 0.95), "The deep part of the quadriceps.", { stretch: DEEP }),
  m("gluteus-maximus", "Legs", PRIME, DROP, "Throws the hips forward into the jump.", { stretch: DEEP }),
  m("biceps-femoris", "Legs", HELP, scaled(DROP, 0.7), "Helps straighten the hips.", { stretch: scaled(DEEP, 0.7) }),
  m("semitendinosus", "Legs", HELP, scaled(DROP, 0.65), "Helps straighten the hips.", { stretch: scaled(DEEP, 0.7) }),
  m("adductor-magnus", "Legs", HELP, scaled(DROP, 0.6), "Helps straighten the hips from the bottom."),
  m("rectus-femoris", "Legs", HELP, t([0, 0.15], [0.1, 0.3], [0.46, 0.75], [0.52, 0.4], [0.65, 0.5], [0.73, 0.85], [0.8, 0.5], [1, 0.15]), "Draws the knees up: under the body, and again in the air."),
  m("soleus", "Calves", PRIME, scaled(JUMP, 0.95), "Finishes the push off the floor."),
  m("gastrocnemius-medial", "Calves", PRIME, scaled(JUMP, 0.9), "Finishes the push with the soleus."),
  m("gastrocnemius-lateral", "Calves", HELP, scaled(JUMP, 0.85), "Finishes the push with the inner head."),
  m("pectoralis-major", "Arms and chest", PRIME, ARMS_DOWN, "Lowers the chest to the floor and presses it up.", { stretch: t([0, 0], [0.2, 0.05], [0.3, 0.6], [0.42, 0.05], [1, 0]) }),
  m("anterior-deltoid", "Arms and chest", PRIME, t([0, 0.1], [0.11, 0.5], [0.3, 0.7], [0.36, 0.95], [0.45, 0.6], [0.6, 0.2], [0.66, 0.75], [0.74, 0.4], [1, 0.1]), "Presses with the chest, and swings the arms up into the jump."),
  m("triceps-lateral-head", "Arms and chest", PRIME, scaled(ARMS_DOWN, 0.95), "Straightens the elbows."),
  m("triceps-long-head", "Arms and chest", HELP, scaled(ARMS_DOWN, 0.85), "Straightens the elbows with the other heads."),
  m("serratus-anterior", "Arms and chest", HELP, scaled(ARMS_DOWN, 0.75), "Holds the shoulder blades to the ribs over the hands."),
  m("rectus-abdominis", "Trunk", HELP, PLANKED, "Keeps the hips from sagging, and draws the feet in."),
  m("external-obliques", "Trunk", HOLD, scaled(PLANKED, 0.8), "Brace the trunk with the rectus."),
  m("erector-spinae", "Trunk", HELP, scaled(DROP, 0.8), "Keeps the back straight as the hips fold and open."),
], { props: undefined, lane: { every: 0.6, travel: [[0, 0], [0.665, 0], [0.775, 1.2], [1, 1.2]] } });

// a leg from when it is swung ahead (0): landed at 0.17, lowered to the bottom at 0.25, up over it by 0.5; behind for the next, off the floor at 0.81
const FRONT = t([0, 0.15], [0.14, 0.2], [0.19, 0.75], [0.25, 0.95], [0.32, 1], [0.42, 0.6], [0.5, 0.3], [0.6, 0.3], [0.74, 0.5], [0.8, 0.3], [0.9, 0.1], [1, 0.15]);
const FRONT_LONG = t([0, 0.05], [0.14, 0.25], [0.25, 0.75], [0.36, 0.35], [0.5, 0], [1, 0.05]);
const BACK = t([0, 0.2], [0.17, 0.1], [0.4, 0.2], [0.55, 0.3], [0.68, 0.75], [0.78, 0.9], [0.86, 0.3], [1, 0.2]);
const BACK_LONG = t([0, 0], [0.5, 0], [0.65, 0.4], [0.75, 0.85], [0.84, 0.3], [1, 0]);
const ONE_LEG = t([0, 0.15], [0.17, 0.4], [0.32, 0.6], [0.44, 0.9], [0.55, 0.85], [0.66, 0.4], [0.8, 0.2], [1, 0.15]);
const CARRY = t([0, 0.55], [0.25, 0.8], [0.5, 0.55], [0.75, 0.8], [1, 0.55]);
export const sandbagLunge = lift("sandbag-lunge", "Sandbag lunge", "Weights", 3600, { position: [3.4, 1.4, 1.6], target: [0, 0.8, 0] }, [
  { name: "right leg steps", t0: 0, t1: 0.17 },
  { name: "lower", t0: 0.17, t1: 0.25 },
  { name: "rise over the right foot", t0: 0.25, t1: 0.5 },
  { name: "left leg steps", t0: 0.5, t1: 0.67 },
  { name: "lower", t0: 0.67, t1: 0.75 },
  { name: "rise over the left foot", t0: 0.75, t1: 1 },
], [
  alternating("vastus-lateralis", "Legs", PRIME, FRONT, "Lowers the body over the front foot and raises it.", FRONT_LONG),
  alternating("vastus-medialis", "Legs", PRIME, FRONT, "Works with the other vasti; keeps the kneecap in its groove.", FRONT_LONG),
  alternating("vastus-intermedius", "Legs", PRIME, scaled(FRONT, 0.95), "The deep part of the quadriceps.", FRONT_LONG),
  alternating("gluteus-maximus", "Legs", PRIME, scaled(FRONT, 0.95), "Straightens the front hip to bring the body up and over.", FRONT_LONG),
  alternating("adductor-magnus", "Legs", HELP, scaled(FRONT, 0.7), "Helps straighten the front hip.", scaled(FRONT_LONG, 0.8)),
  alternating("biceps-femoris", "Legs", HELP, scaled(FRONT, 0.6), "Helps straighten the front hip."),
  alternating("semitendinosus", "Legs", HELP, scaled(FRONT, 0.55), "Helps straighten the front hip."),
  alternating("gluteus-medius", "Hips", PRIME, ONE_LEG, "Keeps the pelvis level as the body passes over one leg."),
  alternating("gluteus-minimus", "Hips", HELP, scaled(ONE_LEG, 0.85), "Keeps the pelvis level with the gluteus medius."),
  alternating("rectus-femoris", "Legs", HELP, scaled(BACK, 0.8), "Lengthened behind the body; it helps bring the leg through.", BACK_LONG),
  alternating("soleus", "Calves", HELP, scaled(BACK, 0.9), "Holds the back heel up and pushes off."),
  alternating("gastrocnemius-medial", "Calves", HELP, scaled(BACK, 0.75), "Pushes off with the soleus."),
  m("erector-spinae", "Trunk", HELP, CARRY, "Keeps the back tall under the bag."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(CARRY, 0.75), "Braces the trunk under the bag."),
  m("external-obliques", "Trunk", HOLD, scaled(CARRY, 0.8), "Keep the trunk from tipping to the side."),
  m("upper-trapezius", "Shoulders", HELP, scaled(CARRY, 0.8), "Bears the bag and holds the shoulders up."),
  m("middle-trapezius", "Shoulders", HOLD, scaled(CARRY, 0.6), "Holds the shoulder blades back."),
  m("biceps-brachii", "Shoulders", HOLD, scaled(CARRY, 0.4), "Holds the elbows bent."),
  ...grip(0.6, "Hold the bag in place."),
], { props: "sandbag", lane: { every: 0.74, travel: [[0, 0], [0.0312, 0.0346], [0.0625, 0.111], [0.0938, 0.1879], [0.125, 0.2447], [0.1562, 0.2981], [0.1875, 0.3381], [0.2188, 0.3605], [0.25, 0.3781], [0.2812, 0.4002], [0.3125, 0.426], [0.3438, 0.4624], [0.375, 0.5187], [0.4062, 0.5815], [0.4375, 0.6416], [0.4688, 0.7078], [0.5, 0.74], [0.5312, 0.7746], [0.5625, 0.851], [0.5938, 0.9279], [0.625, 0.9847], [0.6562, 1.0381], [0.6875, 1.0781], [0.7188, 1.1005], [0.75, 1.1181], [0.7812, 1.1402], [0.8125, 1.166], [0.8438, 1.2024], [0.875, 1.2587], [0.9062, 1.3215], [0.9375, 1.3816], [0.9688, 1.4478], [1, 1.48]] } });

const SQUATTED = t([0, 0.3], [0.1, 0.45], [0.24, 0.8], [0.36, 0.85], [0.46, 1], [0.56, 0.9], [0.64, 0.5], [0.7, 0.25], [0.85, 0.2], [1, 0.3]);
const LOW = t([0, 0], [0.12, 0.2], [0.33, 0.9], [0.42, 0.85], [0.55, 0.1], [0.65, 0], [1, 0]);
const THROW = t([0, 0.6], [0.08, 0.5], [0.2, 0.35], [0.45, 0.4], [0.55, 0.85], [0.62, 1], [0.68, 0.6], [0.78, 0.35], [0.9, 0.35], [1, 0.6]);
const BRACED = t([0, 0.45], [0.33, 0.75], [0.5, 0.8], [0.64, 0.6], [0.8, 0.35], [1, 0.45]);
export const wallBall = lift("wall-ball", "Wall ball", "Weights", 2700, { position: [5, 1.9, -3.1], target: [0, 1.52, 0.2] }, [
  { name: "catch and squat", t0: 0, t1: 0.33 },
  { name: "bottom", t0: 0.33, t1: 0.4 },
  { name: "drive and throw", t0: 0.4, t1: 0.64 },
  { name: "ball in the air", t0: 0.64, t1: 1 },
], [
  m("vastus-lateralis", "Knees", PRIME, SQUATTED, "Straightens the knees out of the squat; that drive is most of the throw.", { stretch: LOW }),
  m("vastus-medialis", "Knees", PRIME, SQUATTED, "Straightens the knees with the other vasti.", { stretch: LOW }),
  m("vastus-intermedius", "Knees", PRIME, scaled(SQUATTED, 0.95), "The deep part of the quadriceps.", { stretch: LOW }),
  m("rectus-femoris", "Knees", HELP, scaled(SQUATTED, 0.6), "Helps straighten the knees."),
  m("gluteus-maximus", "Hips", PRIME, scaled(SQUATTED, 0.95), "Drives the hips up.", { stretch: LOW }),
  m("adductor-magnus", "Hips", HELP, scaled(SQUATTED, 0.75), "Helps straighten the hips from the bottom.", { stretch: scaled(LOW, 0.8) }),
  m("gluteus-medius", "Hips", HOLD, scaled(SQUATTED, 0.5), "Keeps the knees out over the toes."),
  m("soleus", "Calves", HELP, t([0, 0.25], [0.35, 0.4], [0.54, 0.7], [0.62, 0.95], [0.69, 0.3], [1, 0.25]), "Finishes the drive, up onto the toes."),
  m("gastrocnemius-medial", "Calves", HELP, t([0, 0.2], [0.35, 0.3], [0.54, 0.65], [0.62, 0.9], [0.69, 0.25], [1, 0.2]), "Finishes the drive with the soleus."),
  m("anterior-deltoid", "Shoulders and arms", PRIME, THROW, "Throws the ball up and holds the arms ready for the catch."),
  m("middle-deltoid", "Shoulders and arms", HELP, scaled(THROW, 0.7), "Raises the arms with the front part."),
  m("triceps-lateral-head", "Shoulders and arms", PRIME, t([0, 0.3], [0.2, 0.2], [0.5, 0.35], [0.58, 0.9], [0.63, 1], [0.7, 0.35], [1, 0.3]), "Straightens the elbows as the ball leaves the hands."),
  m("triceps-long-head", "Shoulders and arms", HELP, t([0, 0.3], [0.2, 0.2], [0.5, 0.3], [0.58, 0.8], [0.63, 0.9], [0.7, 0.3], [1, 0.3]), "Straightens the elbows with the other heads."),
  m("pectoralis-major", "Shoulders and arms", HOLD, t([0, 0.45], [0.3, 0.5], [0.5, 0.55], [0.63, 0.5], [0.7, 0.15], [0.95, 0.2], [1, 0.45]), "Presses the hands onto the ball."),
  m("serratus-anterior", "Shoulders and arms", HELP, scaled(THROW, 0.8), "Turns the shoulder blades under the raised arms."),
  m("upper-trapezius", "Shoulders and arms", HELP, scaled(THROW, 0.65), "Lifts and turns the shoulder blades."),
  m("erector-spinae", "Trunk", HELP, BRACED, "Keeps the back straight through the squat."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(BRACED, 0.85), "Passes the legs' drive on to the arms."),
], { props: "wall-ball", scenery: { kind: "wall", height: 3.3, front: 0.8 }, flight: { from: 0.64, to: 1, top: 2.95 } });
