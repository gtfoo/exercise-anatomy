import type { CurvePoint, Exercise } from "./types";
import { HELP, HOLD, PRIME, lift, m, scaled, t, type Muscle } from "./gym";
import { shifted } from "./types";

// Up a rope, along the bars, over a beam and up a Jacob's ladder (owner,
// 2026-12-26: "add rope climb, monkey bar, balancing beam, jacob ladder").
// Designed (tools/myo/designed_clip.py): one pull up the rope, or two steps
// or reaches, the figure kept in view as what it climbs goes by.
// Activation is qualitative.

type Curve = readonly CurvePoint[];
const steady = (v: number) => t([0, v], [1, v]);
/** The right side's curve, and the left's half a cycle later. */
const alternating = (id: string, group: string, role: Muscle["role"], right: Curve, note: string, long?: Curve): Muscle => ({
  ...m(id, group, role, shifted(right, 0.5), note, long ? { stretch: shifted(long, 0.5), stretchRight: long } : {}),
  right,
});
const sides = (id: string, group: string, role: Muscle["role"], left: Curve, right: Curve, note: string, extra: Partial<Muscle> = {}): Muscle => ({ ...m(id, group, role, left, note, extra), right });

// hang to 0.27, pull to 0.61, then the right hand reaches (to 0.78) and the left (0.80 to 0.96)
const PULL_R = t([0, 0.45], [0.27, 0.55], [0.36, 1], [0.52, 0.95], [0.61, 0.75], [0.66, 0.15], [0.76, 0.15], [0.8, 0.7], [0.94, 0.7], [1, 0.45]);
const PULL_L = t([0, 0.45], [0.27, 0.55], [0.36, 1], [0.52, 0.95], [0.61, 0.8], [0.78, 0.75], [0.83, 0.15], [0.93, 0.15], [0.98, 0.45], [1, 0.45]);
const HANGING = t([0, 0.8], [0.27, 0.75], [0.5, 0.15], [0.61, 0.05], [0.8, 0.3], [1, 0.8]);
const KNEES = t([0, 0.25], [0.08, 0.7], [0.22, 1], [0.3, 0.6], [0.42, 0.25], [0.7, 0.25], [1, 0.25]);
const STAND = t([0, 0.25], [0.22, 0.25], [0.31, 0.85], [0.42, 1], [0.55, 0.75], [0.64, 0.5], [0.9, 0.5], [1, 0.25]);
const CLAMP = t([0, 0.45], [0.05, 0.25], [0.2, 0.3], [0.3, 0.95], [0.55, 0.95], [0.8, 0.9], [0.95, 0.85], [1, 0.45]);
const CLING_R = t([0, 0.8], [0.3, 0.9], [0.5, 1], [0.61, 0.9], [0.66, 0.2], [0.75, 0.2], [0.8, 0.95], [1, 0.8]);
const CLING_L = t([0, 0.8], [0.3, 0.9], [0.5, 1], [0.78, 0.95], [0.83, 0.2], [0.93, 0.2], [0.98, 0.8], [1, 0.8]);
export const ropeClimb = lift("rope-climb", "Rope climb", "Push and pull", 3400, { position: [2.7, 1.8, 2.6], target: [0, 1.35, 0] }, [
  { name: "knees up", t0: 0, t1: 0.27 },
  { name: "clamp, stand and pull", t0: 0.27, t1: 0.61 },
  { name: "right hand reaches", t0: 0.61, t1: 0.79 },
  { name: "left hand reaches", t0: 0.79, t1: 1 },
], [
  sides("latissimus-dorsi", "Back", PRIME, PULL_L, PULL_R, "Draws the upper arms down, bringing the body up to the hands.", { stretch: HANGING }),
  sides("teres-major", "Back", HELP, scaled(PULL_L, 0.8), scaled(PULL_R, 0.8), "Draws the upper arms down with the latissimus dorsi.", { stretch: HANGING }),
  sides("lower-trapezius", "Back", HELP, scaled(PULL_L, 0.7), scaled(PULL_R, 0.7), "Draws the shoulder blades down."),
  sides("rhomboids", "Back", HELP, scaled(PULL_L, 0.65), scaled(PULL_R, 0.65), "Draw the shoulder blades back and down."),
  sides("posterior-deltoid", "Back", HELP, scaled(PULL_L, 0.55), scaled(PULL_R, 0.55), "Helps draw the upper arms back."),
  sides("biceps-brachii", "Arms", PRIME, scaled(PULL_L, 0.95), scaled(PULL_R, 0.95), "Bends the elbows.", { stretch: scaled(HANGING, 0.5) }),
  sides("brachialis", "Arms", PRIME, scaled(PULL_L, 0.95), scaled(PULL_R, 0.95), "Bends the elbows with the biceps.", { stretch: scaled(HANGING, 0.5) }),
  sides("brachioradialis", "Arms", PRIME, scaled(PULL_L, 0.95), scaled(PULL_R, 0.95), "Bends the elbows; strongest with the thumb up, as on a rope."),
  sides("forearm-flexors", "Arms", PRIME, CLING_L, CLING_R, "Close the hands on the rope."),
  sides("forearm-extensors", "Arms", HELP, scaled(CLING_L, 0.6), scaled(CLING_R, 0.6), "Hold the wrists steady against the grip."),
  m("adductor-magnus", "Legs", PRIME, CLAMP, "Presses the legs together on the rope."),
  m("adductor-longus", "Legs", PRIME, CLAMP, "Presses the legs together on the rope."),
  m("gracilis", "Legs", HELP, scaled(CLAMP, 0.8), "Presses the legs together with the adductors."),
  m("vastus-lateralis", "Legs", PRIME, STAND, "Straightens the knees to stand up on the clamped rope."),
  m("vastus-medialis", "Legs", PRIME, STAND, "Straightens the knees with the other vasti."),
  m("gluteus-maximus", "Legs", PRIME, scaled(STAND, 0.9), "Straightens the hips to stand up on the rope."),
  m("rectus-femoris", "Legs", PRIME, scaled(KNEES, 0.9), "Draws the knees up for the next hold."),
  m("pectineus", "Legs", HELP, scaled(KNEES, 0.7), "Helps draw the thighs up."),
  m("rectus-abdominis", "Trunk", PRIME, scaled(KNEES, 0.95), "Curls the pelvis up as the knees come up."),
  m("external-obliques", "Trunk", HELP, scaled(KNEES, 0.75), "Curl the pelvis, and keep the body from turning on the rope."),
  m("tibialis-anterior", "Legs", HELP, scaled(CLAMP, 0.6), "Holds the feet turned up against the rope."),
], { props: undefined, scenery: { kind: "track", gear: "rope", every: 0.42, travel: [[0, 0], [0.27, 0], [0.2983, 0.0103], [0.3267, 0.0303], [0.355, 0.0631], [0.3833, 0.11], [0.4117, 0.1658], [0.44, 0.2257], [0.4683, 0.2845], [0.4967, 0.3372], [0.525, 0.3788], [0.5533, 0.4043], [0.5817, 0.4151], [0.61, 0.42], [1, 0.42]] }, lets: { Right: [0.62, 0.78], Left: [0.8, 0.96] } });

// a hand from when it takes its rung (0): alone on it from 0.08 to 0.5, gone from 0.58
const SWING = t([0, 0.55], [0.1, 0.85], [0.28, 1], [0.45, 0.9], [0.55, 0.45], [0.62, 0.1], [0.85, 0.2], [1, 0.55]);
const HANGS = t([0, 0.6], [0.2, 0.85], [0.4, 0.8], [0.56, 0.5], [0.65, 0.1], [0.85, 0.3], [1, 0.6]);
const REACHING = t([0, 0.4], [0.1, 0.3], [0.5, 0.2], [0.62, 0.55], [0.8, 0.9], [0.95, 0.75], [1, 0.4]);
export const monkeyBars = lift("monkey-bars", "Monkey bars", "Push and pull", 1700, { position: [3.4, 1.7, 2.3], target: [0, 1.5, 0] }, [
  { name: "right hand holds", t0: 0, t1: 0.5 },
  { name: "left hand holds", t0: 0.5, t1: 1 },
], [
  alternating("forearm-flexors", "Arms", PRIME, SWING, "Close the hand on the rung; for a moment one hand holds the whole body."),
  alternating("forearm-extensors", "Arms", HELP, scaled(SWING, 0.6), "Hold the wrist steady against the grip."),
  alternating("latissimus-dorsi", "Back", PRIME, SWING, "Draws the body past the holding hand.", HANGS),
  alternating("teres-major", "Back", PRIME, scaled(SWING, 0.85), "Draws the body past the hand with the latissimus dorsi.", HANGS),
  alternating("lower-trapezius", "Back", HELP, scaled(SWING, 0.75), "Keeps the shoulder blade drawn down under the body's weight."),
  alternating("rhomboids", "Back", HELP, scaled(SWING, 0.6), "Hold the shoulder blade to the ribs."),
  alternating("infraspinatus", "Shoulder", HELP, scaled(SWING, 0.7), "Turns the body about the holding arm, and holds the shoulder in its socket."),
  alternating("subscapularis", "Shoulder", HELP, scaled(SWING, 0.65), "Holds the shoulder in its socket from the front."),
  alternating("biceps-brachii", "Arms", HELP, scaled(SWING, 0.65), "Keeps a little bend in the hanging elbow."),
  alternating("brachialis", "Arms", HELP, scaled(SWING, 0.65), "Keeps a little bend in the hanging elbow."),
  alternating("pectoralis-major", "Shoulder", HELP, scaled(SWING, 0.5), "Helps draw the arm down.", scaled(HANGS, 0.8)),
  alternating("anterior-deltoid", "Shoulder", HELP, scaled(REACHING, 0.8), "Swings the free arm up to the next rung."),
  alternating("serratus-anterior", "Shoulder", HELP, scaled(REACHING, 0.85), "Turns the shoulder blade up for the reach."),
  alternating("external-obliques", "Trunk", HELP, t([0, 0.4], [0.25, 0.6], [0.5, 0.4], [0.75, 0.75], [1, 0.4]), "Turn the trunk toward the next rung."),
  alternating("internal-obliques", "Trunk", HELP, t([0, 0.4], [0.25, 0.75], [0.5, 0.4], [0.75, 0.6], [1, 0.4]), "Turn the trunk with the external obliques opposite."),
  m("rectus-abdominis", "Trunk", HOLD, steady(0.5), "Keeps the legs from swinging the body about."),
], { props: undefined, scenery: { kind: "track", gear: "rungs", every: 0.32, travel: [[0, 0], [1, 0.64]] }, lets: { Right: [0.58, 1], Left: [0.08, 0.5] } });

// a leg from its heel's landing (0): alone on the beam from 0.16 to 0.5, off it from 0.66
const ALONE = t([0, 0.4], [0.1, 0.7], [0.3, 1], [0.48, 0.8], [0.6, 0.3], [0.7, 0.1], [0.9, 0.15], [1, 0.4]);
const SHIN = t([0, 0.7], [0.08, 0.6], [0.2, 0.5], [0.45, 0.5], [0.6, 0.3], [0.7, 0.55], [0.9, 0.7], [1, 0.7]);
const TOEING = t([0, 0.15], [0.15, 0.45], [0.35, 0.7], [0.55, 0.85], [0.64, 0.5], [0.72, 0.1], [1, 0.15]);
const THROUGH = t([0, 0.2], [0.2, 0.1], [0.55, 0.3], [0.68, 0.75], [0.8, 0.6], [0.92, 0.25], [1, 0.2]);
export const balanceBeam = lift("balance-beam", "Balance beam walk", "Legs and hips", 2600, { position: [2.8, 1.8, 2.8], target: [0, 1.1, 0] }, [
  { name: "right foot lands", t0: 0, t1: 0.16 },
  { name: "on the right foot", t0: 0.16, t1: 0.5 },
  { name: "left foot lands", t0: 0.5, t1: 0.66 },
  { name: "on the left foot", t0: 0.66, t1: 1 },
], [
  alternating("gluteus-medius", "Hips", PRIME, ALONE, "Keeps the pelvis level and the body over the one foot."),
  alternating("gluteus-minimus", "Hips", PRIME, scaled(ALONE, 0.9), "Keeps the pelvis level with the gluteus medius."),
  alternating("tensor-fasciae-latae", "Hips", HELP, scaled(ALONE, 0.6), "Steadies the hip from the side."),
  alternating("adductor-magnus", "Hips", HELP, scaled(ALONE, 0.55), "Draws the standing leg in under the body."),
  alternating("rectus-femoris", "Hips", HELP, scaled(THROUGH, 0.65), "Brings the leg round and ahead."),
  alternating("adductor-longus", "Hips", HELP, scaled(THROUGH, 0.75), "Brings the foot in to the line of the beam."),
  alternating("fibularis", "Lower leg", PRIME, ALONE, "Tip the foot out to catch each sway."),
  alternating("tibialis-anterior", "Lower leg", HELP, SHIN, "Lowers the foot onto the beam, lifts the toes over it, and steadies the ankle."),
  alternating("soleus", "Lower leg", PRIME, TOEING, "Controls the body as it passes over the foot, then lifts the heel."),
  alternating("gastrocnemius-medial", "Lower leg", HELP, scaled(TOEING, 0.75), "Lifts the heel with the soleus."),
  alternating("gluteus-maximus", "Hips", HELP, scaled(ALONE, 0.45), "Carries the body over the standing foot."),
  alternating("vastus-lateralis", "Knees", HELP, scaled(ALONE, 0.5), "Keeps the standing knee from giving."),
  alternating("vastus-medialis", "Knees", HELP, scaled(ALONE, 0.5), "Keeps the standing knee from giving."),
  m("middle-deltoid", "Arms", HELP, steady(0.6), "Holds the arms out to the sides, where a small movement balances the body."),
  m("supraspinatus", "Arms", HELP, steady(0.5), "Holds the arms out with the deltoid."),
  m("upper-trapezius", "Arms", HOLD, steady(0.35), "Holds the shoulder blades up under the arms."),
  alternating("external-obliques", "Trunk", HELP, t([0, 0.45], [0.3, 0.65], [0.5, 0.45], [0.8, 0.5], [1, 0.45]), "Tip the trunk to one side and the other to keep it over the beam."),
  m("erector-spinae", "Trunk", HELP, t([0, 0.5], [0.25, 0.4], [0.5, 0.5], [0.75, 0.4], [1, 0.5]), "Keeps the trunk tall."),
  m("transversus-abdominis", "Trunk", HOLD, steady(0.45), "Steadies the trunk."),
], { props: undefined, scenery: { kind: "track", gear: "beam", every: 0.58, travel: [[0, 0], [1, 0.58]] } });

// a leg from when its foot takes a rung (0): it bears weight to 0.58; an arm the same
const TREAD = t([0, 0.55], [0.1, 0.95], [0.28, 1], [0.46, 0.75], [0.58, 0.3], [0.68, 0.12], [0.88, 0.2], [1, 0.55]);
const DRAWN = t([0, 0.15], [0.45, 0.15], [0.58, 0.55], [0.7, 1], [0.86, 0.75], [0.96, 0.3], [1, 0.15]);
const DRAW = t([0, 0.4], [0.12, 0.75], [0.35, 0.8], [0.55, 0.45], [0.66, 0.15], [0.85, 0.15], [1, 0.4]);
const other = (c: Curve) => shifted(c, 0.5);
export const jacobsLadder = lift("jacobs-ladder", "Jacob\u2019s ladder", "Cardio", 1300, { position: [3.4, 1.7, 0.4], target: [0, 0.85, 0.35] }, [
  { name: "right foot, left hand", t0: 0, t1: 0.5 },
  { name: "left foot, right hand", t0: 0.5, t1: 1 },
], [
  alternating("gluteus-maximus", "Legs", PRIME, TREAD, "Straightens the hip to push the body up the ladder."),
  alternating("vastus-lateralis", "Legs", PRIME, TREAD, "Straightens the knee to push down the rung."),
  alternating("vastus-medialis", "Legs", PRIME, TREAD, "Straightens the knee with the other vasti."),
  alternating("vastus-intermedius", "Legs", PRIME, scaled(TREAD, 0.95), "The deep part of the quadriceps."),
  alternating("biceps-femoris", "Legs", HELP, scaled(TREAD, 0.6), "Helps straighten the hip."),
  alternating("semitendinosus", "Legs", HELP, scaled(TREAD, 0.55), "Helps straighten the hip."),
  alternating("soleus", "Legs", PRIME, scaled(TREAD, 0.9), "Holds the heel up on the rung and pushes off it."),
  alternating("gastrocnemius-medial", "Legs", HELP, scaled(TREAD, 0.75), "Pushes off the rung with the soleus."),
  alternating("rectus-femoris", "Legs", PRIME, scaled(DRAWN, 0.9), "Draws the knee up for the next rung."),
  alternating("pectineus", "Legs", HELP, scaled(DRAWN, 0.7), "Helps draw the thigh up."),
  alternating("tibialis-anterior", "Legs", HELP, scaled(DRAWN, 0.65), "Lifts the toes over the rung."),
  alternating("latissimus-dorsi", "Back and arms", HELP, other(DRAW), "Draws the rung down past the chest."),
  alternating("teres-major", "Back and arms", HELP, other(scaled(DRAW, 0.8)), "Draws the rung down with the latissimus dorsi."),
  alternating("posterior-deltoid", "Back and arms", HELP, other(scaled(DRAW, 0.75)), "Draws the upper arm back."),
  alternating("biceps-brachii", "Back and arms", HELP, other(scaled(DRAW, 0.7)), "Bends the elbow."),
  alternating("brachialis", "Back and arms", HELP, other(scaled(DRAW, 0.7)), "Bends the elbow with the biceps."),
  alternating("forearm-flexors", "Back and arms", HELP, other(scaled(DRAW, 0.85)), "Close the hand on the rung."),
  alternating("anterior-deltoid", "Back and arms", HELP, other(scaled(DRAWN, 0.7)), "Reaches the arm up to the next rung."),
  m("erector-spinae", "Trunk", HELP, steady(0.55), "Holds the back straight as the body leans to the ladder."),
  m("rectus-abdominis", "Trunk", HELP, steady(0.5), "Braces the trunk as the knees come up."),
  alternating("external-obliques", "Trunk", HELP, t([0, 0.45], [0.25, 0.6], [0.5, 0.45], [0.75, 0.6], [1, 0.45]), "Pass the push of one leg to the opposite arm."),
], { props: undefined, scenery: { kind: "track", gear: "ladder", every: 0.28, travel: [[0, 0], [1, 0.56]] }, lets: { Left: [0.58, 1], Right: [0.08, 0.5] } });
