import { shifted, type Exercise } from "./types";
import { HELP, HOLD, PRIME, lift, m, scaled, t } from "./gym";
import { brace, flat, hands, line, sides, three, type Curve } from "./skills";
import type { Muscle } from "./gym";

// More on the bar and the rings (owner, 2026-12-28: "let's add more rings and
// bar exercises"), designed (tools/myo/designed_clip.py's SKILLS). Activation
// is qualitative.

const ON_BAR: Partial<Exercise> = { props: undefined, anchor: "hands", barHeight: 2.3 }; // designed_clip.py's HANG_BAR
const rings = (top: number): Partial<Exercise> => ({ props: undefined, scenery: { kind: "apparatus", gear: "rings", top } }); // its RINGS

// ---------- pulling ----------
// pulled up by 0.44, lowered from 0.52
const PULL = t([0, 0.3], [0.08, 0.75], [0.25, 0.95], [0.44, 1], [0.52, 0.95], [0.75, 0.65], [0.95, 0.35], [1, 0.3]);
const HANGS = t([0, 1], [0.12, 0.6], [0.3, 0.15], [0.44, 0], [0.55, 0], [0.78, 0.3], [0.94, 0.9], [1, 1]);
const GRIP = t([0, 0.7], [0.44, 0.85], [1, 0.7]);
const pull = (c: Curve, lat: string, on: string): Muscle[] => [
  m("latissimus-dorsi", "Back", PRIME, c, lat, { stretch: scaled(HANGS, 0.9) }),
  m("teres-major", "Back", PRIME, scaled(c, 0.85), "Draws the upper arms down with the latissimus dorsi.", { stretch: scaled(HANGS, 0.8) }),
  m("lower-trapezius", "Back", HELP, scaled(c, 0.75), "Draws the shoulder blades down."),
  m("rhomboids", "Back", HELP, scaled(c, 0.65), "Draw the shoulder blades back and down."),
  m("middle-trapezius", "Back", HELP, scaled(c, 0.6), "Draws the shoulder blades together near the top."),
  m("posterior-deltoid", "Shoulders", HELP, scaled(c, 0.6), "Draws the elbows back."),
  m("infraspinatus", "Shoulders", HOLD, scaled(c, 0.5), "Steadies the shoulder from behind."),
  ...hands(GRIP, on),
];
const bend = (c: Curve, biceps: number, forearm: number, why: string): Muscle[] => [
  m("biceps-brachii", "Arms", biceps > 0.8 ? PRIME : HELP, scaled(c, biceps), `Bends the elbows${why}.`),
  m("brachialis", "Arms", PRIME, scaled(c, 0.9), "Bends the elbows, whichever way the hands face."),
  m("brachioradialis", "Arms", HELP, scaled(c, forearm), "Helps bend the elbows."),
];
const still = (v: number): Muscle[] => [
  m("rectus-abdominis", "Trunk", HOLD, flat(v), "Keeps the body from swinging."),
  m("external-obliques", "Trunk", HOLD, flat(v * 0.8), "Brace the waist."),
];

export const wideGripPullUp = lift("wide-grip-pull-up", "Wide-grip pull-up", "Calisthenics", 3600, { position: [1.7, 2.0, -3.6], target: [0, 1.8, 0] }, [
  { name: "pull up", t0: 0, t1: 0.44 },
  { name: "chin over the bar", t0: 0.44, t1: 0.52 },
  { name: "lower", t0: 0.52, t1: 1 },
], [
  ...pull(PULL, "Draws the elbows down to the sides: with the hands wide it does more of the work, and the arms less.", "bar"),
  ...bend(PULL, 0.6, 0.7, ", less than with a narrower grip"),
  ...still(0.35),
], ON_BAR);

const LEVEL = t([0, 0.8], [0.44, 0.9], [1, 0.8]);
export const lSitPullUp = lift("l-sit-pull-up", "L-sit pull-up", "Calisthenics", 4000, { position: [3.3, 2.0, 2.0], target: [0, 1.75, 0.2] }, [
  { name: "pull up", t0: 0, t1: 0.44 },
  { name: "chin over the bar", t0: 0.44, t1: 0.52 },
  { name: "lower", t0: 0.52, t1: 1 },
], [
  ...pull(PULL, "Draws the elbows down, lifting the body with the legs out in front.", "bar"),
  ...bend(PULL, 0.75, 0.75, ""),
  m("rectus-femoris", "Hips and legs", PRIME, LEVEL, "Holds the straight legs level."),
  m("pectineus", "Hips and legs", HELP, scaled(LEVEL, 0.7), "Helps hold the thighs up."),
  m("adductor-longus", "Hips and legs", HELP, scaled(LEVEL, 0.55), "Helps hold the thighs up, and the legs together."),
  m("vastus-lateralis", "Hips and legs", HOLD, scaled(LEVEL, 0.7), "Keeps the knees straight."),
  m("rectus-abdominis", "Trunk", PRIME, scaled(LEVEL, 0.95), "Keeps the pelvis tucked under the weight of the legs."),
  ...brace(LEVEL),
  m("biceps-femoris", "Hips and legs", HOLD, flat(0.1), "Lengthened behind the straight legs.", { stretch: flat(0.6) }),
  m("semitendinosus", "Hips and legs", HOLD, flat(0.1), "Lengthened with the biceps femoris.", { stretch: flat(0.6) }),
], ON_BAR);

export const commandoPullUp = lift("commando-pull-up", "Commando pull-up", "Calisthenics", 6000, { position: [2.6, 2.0, 3.0], target: [0, 1.8, 0] }, [
  { name: "pull up to one side", t0: 0, t1: 0.22 },
  { name: "lower", t0: 0.22, t1: 0.5 },
  { name: "pull up to the other side", t0: 0.5, t1: 0.72 },
  { name: "lower", t0: 0.72, t1: 1 },
], (() => {
  const twice = t([0, 0.3], [0.05, 0.75], [0.13, 0.95], [0.24, 1], [0.38, 0.65], [0.5, 0.3], [0.55, 0.75], [0.63, 0.95], [0.74, 1], [0.88, 0.65], [1, 0.3]);
  const waist = t([0, 0.35], [0.24, 0.65], [0.5, 0.35], [0.74, 0.35], [1, 0.35]);
  return [
    ...pull(twice, "Draws the elbows down in front of the body.", "bar").map((x) => (x.id === "latissimus-dorsi" || x.id === "teres-major" ? { ...x, stretch: t([0, 0.8], [0.13, 0.2], [0.25, 0], [0.4, 0.3], [0.5, 0.8], [0.63, 0.2], [0.75, 0], [0.9, 0.3], [1, 0.8]) } : x)),
    ...bend(twice, 0.9, 0.9, ": with the palms facing each other the arms do a good share"),
    m("pectoralis-major", "Shoulders", HELP, scaled(twice, 0.55), "Helps draw the arms down in front."),
    sides("external-obliques", "Trunk", HELP, shifted(waist, 0.5), waist, "Keep the hips from twisting under the staggered hands."),
    m("rectus-abdominis", "Trunk", HOLD, flat(0.4), "Keeps the body from swinging."),
  ];
})(), { props: undefined, scenery: { kind: "apparatus", gear: "bar", height: 2.3 } });

// arch at 0.14, hollow at 0.3, over the bar 0.52 to 0.6, pushed away by 0.8
const KIP = t([0, 0.35], [0.12, 0.3], [0.2, 0.7], [0.3, 0.9], [0.4, 1], [0.52, 0.7], [0.62, 0.45], [0.8, 0.4], [1, 0.35]);
const HOLLOWS = t([0, 0.3], [0.12, 0.25], [0.2, 0.9], [0.3, 1], [0.42, 0.5], [0.6, 0.35], [0.76, 0.6], [0.88, 0.5], [1, 0.3]);
const ARCHED = t([0, 0.4], [0.12, 0.85], [0.2, 0.4], [0.3, 0.2], [0.38, 0.9], [0.5, 0.5], [0.7, 0.2], [0.9, 0.25], [1, 0.4]);
export const kippingPullUp = lift("kipping-pull-up", "Kipping pull-up", "Calisthenics", 2200, { position: [3.6, 2.0, 1.7], target: [0, 1.7, 0] }, [
  { name: "arch", t0: 0, t1: 0.17 },
  { name: "hollow", t0: 0.17, t1: 0.32 },
  { name: "drive the hips and pull", t0: 0.32, t1: 0.52 },
  { name: "chin over the bar", t0: 0.52, t1: 0.6 },
  { name: "push away and swing", t0: 0.6, t1: 1 },
], [
  ...pull(KIP, "Presses the arms down to start the body rising, then draws the elbows down.", "bar").map((x) => (x.stretch ? { ...x, stretch: t([0, 0.6], [0.14, 1], [0.3, 0.4], [0.5, 0], [0.7, 0.2], [1, 0.6]) } : x)),
  ...bend(t([0, 0.1], [0.28, 0.2], [0.4, 0.8], [0.5, 0.9], [0.6, 0.6], [0.72, 0.4], [0.86, 0.15], [1, 0.1]), 0.75, 0.75, " once the swing has lifted the body"),
  m("rectus-abdominis", "Trunk", PRIME, HOLLOWS, "Snaps the body from the arch into the hollow.", { stretch: t([0, 0.2], [0.14, 0.6], [0.24, 0.1], [0.8, 0], [1, 0.2]) }),
  ...brace(HOLLOWS),
  m("rectus-femoris", "Hips and legs", PRIME, scaled(HOLLOWS, 0.85), "Swings the legs ahead."),
  m("gluteus-maximus", "Hips and legs", PRIME, ARCHED, "Opens the hips hard out of the hollow: the drive that carries the body up."),
  m("biceps-femoris", "Hips and legs", HELP, scaled(ARCHED, 0.75), "Opens the hips with the gluteus maximus."),
  m("semitendinosus", "Hips and legs", HELP, scaled(ARCHED, 0.75), "Opens the hips with the biceps femoris."),
  m("erector-spinae", "Trunk", HELP, scaled(ARCHED, 0.85), "Arches the back at the end of the swing."),
], ON_BAR);

const ROW = t([0, 0.5], [0.1, 0.75], [0.25, 0.95], [0.44, 1], [0.6, 0.85], [0.85, 0.6], [1, 0.5]);
export const frontLeverRow = lift("front-lever-row", "Tuck front lever row", "Calisthenics", 3600, { position: [3.0, 2.1, 1.6], target: [0, 1.95, 0] }, [
  { name: "pull", t0: 0, t1: 0.42 },
  { name: "bar at the ribs", t0: 0.42, t1: 0.5 },
  { name: "lower", t0: 0.5, t1: 1 },
], [
  m("latissimus-dorsi", "Back", PRIME, ROW, "Presses the arms down to keep the body level, and draws the elbows back at the same time."),
  m("teres-major", "Back", PRIME, scaled(ROW, 0.9), "Works with the latissimus dorsi."),
  m("middle-trapezius", "Back", PRIME, scaled(ROW, 0.85), "Draws the shoulder blades together.", { stretch: scaled(HANGS, 0.5) }),
  m("rhomboids", "Back", PRIME, scaled(ROW, 0.85), "Draw the shoulder blades together with the middle trapezius.", { stretch: scaled(HANGS, 0.5) }),
  m("lower-trapezius", "Back", HELP, scaled(ROW, 0.75), "Keeps the shoulders away from the ears."),
  m("posterior-deltoid", "Shoulders", HELP, scaled(ROW, 0.8), "Draws the elbows back past the body."),
  m("infraspinatus", "Shoulders", HOLD, scaled(ROW, 0.55), "Steadies the shoulder from behind."),
  m("triceps-long-head", "Arms", HELP, t([0, 0.65], [0.44, 0.4], [1, 0.65]), "Helps press the straight arms down."),
  ...bend(PULL, 0.7, 0.75, ""),
  ...hands(GRIP, "bar"),
  m("rectus-abdominis", "Trunk", PRIME, flat(0.7), "Keeps the hips tucked and level."),
  ...brace(flat(0.7)),
  m("rectus-femoris", "Hips and legs", HELP, flat(0.45), "Keeps the knees drawn in."),
  m("erector-spinae", "Trunk", HOLD, flat(0.35), "Steadies the back."),
], ON_BAR);

export const ringPullUp = lift("ring-pull-up", "Ring pull-up", "Gymnastics", 3800, { position: [2.4, 2.1, 3.1], target: [0, 1.85, 0] }, [
  { name: "pull up", t0: 0, t1: 0.44 },
  { name: "rings at the shoulders", t0: 0.44, t1: 0.52 },
  { name: "lower", t0: 0.52, t1: 1 },
], [
  ...pull(PULL, "Draws the elbows down to the ribs.", "rings"),
  ...bend(PULL, 0.9, 0.8, ", stronger as the rings let the palms turn in"),
  m("subscapularis", "Shoulders", HOLD, scaled(PULL, 0.55), "Holds the head of the arm bone in its socket while the rings move."),
  ...still(0.4),
], rings(3.9));

const HAULS = t([0, 0.45], [0.1, 0.7], [0.25, 0.95], [0.44, 1], [0.6, 0.8], [0.85, 0.5], [1, 0.45]);
export const ringRow = lift("ring-row", "Ring row", "Gymnastics", 3200, { position: [2.9, 1.3, 1.9], target: [0, 0.75, 0.2] }, [
  { name: "pull", t0: 0, t1: 0.42 },
  { name: "rings at the ribs", t0: 0.42, t1: 0.52 },
  { name: "lower", t0: 0.52, t1: 1 },
], [
  m("latissimus-dorsi", "Back", PRIME, HAULS, "Draws the elbows down and back.", { stretch: scaled(HANGS, 0.6) }),
  m("middle-trapezius", "Back", PRIME, scaled(HAULS, 0.95), "Draws the shoulder blades together.", { stretch: scaled(HANGS, 0.7) }),
  m("rhomboids", "Back", PRIME, scaled(HAULS, 0.9), "Draw the shoulder blades together with the middle trapezius.", { stretch: scaled(HANGS, 0.7) }),
  m("lower-trapezius", "Back", HELP, scaled(HAULS, 0.65), "Keeps the shoulders away from the ears."),
  m("teres-major", "Back", HELP, scaled(HAULS, 0.7), "Draws the upper arms back with the latissimus dorsi."),
  m("posterior-deltoid", "Shoulders", HELP, scaled(HAULS, 0.8), "Draws the elbows back past the body."),
  m("infraspinatus", "Shoulders", HOLD, scaled(HAULS, 0.55), "Turns the rings out, and steadies the shoulder."),
  ...bend(HAULS, 0.75, 0.7, ""),
  ...hands(flat(0.6), "rings"),
  m("erector-spinae", "Trunk", HOLD, flat(0.4), "Keeps the body in one line from the heels."),
  ...line(flat(0.4)),
  m("rectus-abdominis", "Trunk", HOLD, flat(0.35), "Keeps the ribs down as the chest comes up."),
], rings(2.6));

// ---------- over the bar and the rings ----------
// pulled by 0.22, turned over by 0.36, pressed out by 0.48, held to 0.6, and back
const TO_CHEST = t([0, 0.35], [0.06, 0.75], [0.2, 1], [0.28, 0.85], [0.36, 0.4], [0.5, 0.25], [0.6, 0.25], [0.7, 0.4], [0.78, 0.8], [0.9, 0.7], [1, 0.35]);
const PRESS_OUT = t([0, 0.05], [0.2, 0.15], [0.27, 0.6], [0.36, 1], [0.48, 0.55], [0.6, 0.5], [0.7, 0.9], [0.78, 0.6], [0.88, 0.15], [1, 0.05]);
const ALL_THROUGH = t([0, 0.6], [0.2, 0.85], [0.3, 1], [0.45, 0.8], [0.6, 0.8], [0.74, 0.95], [1, 0.6]);
export const ringMuscleUp = lift("ring-muscle-up", "Ring muscle-up", "Gymnastics", 5400, { position: [3.2, 2.5, 2.7], target: [0, 2.2, 0] }, [
  { name: "pull", t0: 0, t1: 0.22 },
  { name: "turn over between the rings", t0: 0.22, t1: 0.36 },
  { name: "press out", t0: 0.36, t1: 0.48 },
  { name: "support", t0: 0.48, t1: 0.6 },
  { name: "lower the same way", t0: 0.6, t1: 1 },
], [
  m("latissimus-dorsi", "Back", PRIME, TO_CHEST, "Pulls the body up until the rings are at the chest.", { stretch: t([0, 0.8], [0.1, 0.4], [0.2, 0], [0.8, 0], [0.92, 0.4], [1, 0.8]) }),
  m("teres-major", "Back", HELP, scaled(TO_CHEST, 0.85), "Draws the arms down with the latissimus dorsi."),
  m("lower-trapezius", "Back", HELP, scaled(ALL_THROUGH, 0.75), "Draws the shoulder blades down, and keeps them there in the support."),
  m("rhomboids", "Back", HELP, scaled(TO_CHEST, 0.7), "Draw the shoulder blades back."),
  m("biceps-brachii", "Arms", PRIME, scaled(TO_CHEST, 0.9), "Bends the elbows, and keeps the hands close through the turn."),
  m("brachialis", "Arms", PRIME, scaled(TO_CHEST, 0.9), "Bends the elbows under the biceps."),
  m("brachioradialis", "Arms", HELP, scaled(TO_CHEST, 0.7), "Helps bend the elbows."),
  m("pectoralis-major", "Shoulders and chest", PRIME, PRESS_OUT, "Presses out of the deep dip, and keeps the rings against the body.", { stretch: t([0, 0], [0.24, 0.1], [0.33, 0.8], [0.46, 0.1], [0.62, 0.1], [0.72, 0.8], [0.8, 0.1], [1, 0]) }),
  m("anterior-deltoid", "Shoulders and chest", PRIME, scaled(PRESS_OUT, 0.9), "Swings the upper arms forward from far behind the body."),
  ...three("Arms", PRIME, PRESS_OUT, "Straightens the elbows out of the dip."),
  m("subscapularis", "Shoulders and chest", HOLD, scaled(ALL_THROUGH, 0.7), "Holds the head of the arm bone in its socket while the rings wobble."),
  m("infraspinatus", "Shoulders and chest", HOLD, scaled(ALL_THROUGH, 0.6), "Steadies the shoulder from behind."),
  m("serratus-anterior", "Shoulders and chest", HELP, scaled(PRESS_OUT, 0.65), "Holds the shoulder blades against the ribs."),
  ...hands(ALL_THROUGH, "rings"),
  m("rectus-abdominis", "Trunk", HELP, scaled(ALL_THROUGH, 0.7), "Brings the chest forward over the hands."),
  m("external-obliques", "Trunk", HOLD, scaled(ALL_THROUGH, 0.5), "Brace the waist."),
], rings(3.9));

const DIP = t([0, 0.4], [0.2, 0.6], [0.42, 0.9], [0.56, 1], [0.75, 0.75], [0.9, 0.45], [1, 0.4]);
export const straightBarDip = lift("straight-bar-dip", "Straight-bar dip", "Calisthenics", 3400, { position: [3.1, 2.6, 2.0], target: [0, 2.3, 0] }, [
  { name: "lower to the bar", t0: 0, t1: 0.42 },
  { name: "bottom", t0: 0.42, t1: 0.5 },
  { name: "press up", t0: 0.5, t1: 1 },
], [
  m("pectoralis-major", "Shoulders and chest", PRIME, DIP, "Presses the body up from the bar, its lower part most of all."),
  ...three("Arms", PRIME, DIP, "Straightens the elbows."),
  m("anterior-deltoid", "Shoulders and chest", PRIME, scaled(DIP, 0.9), "Swings the upper arms forward as the body rises."),
  m("pectoralis-minor", "Shoulders and chest", HELP, scaled(DIP, 0.7), "Holds the shoulders down."),
  m("latissimus-dorsi", "Back", HELP, scaled(DIP, 0.55), "Holds the body over the bar, the arms pressed back against it."),
  m("lower-trapezius", "Back", HELP, scaled(DIP, 0.6), "Keeps the shoulders from rising to the ears."),
  m("serratus-anterior", "Shoulders and chest", HELP, scaled(DIP, 0.6), "Holds the shoulder blades against the ribs."),
  ...hands(flat(0.5), "bar"),
  m("rectus-abdominis", "Trunk", HELP, scaled(DIP, 0.6), "Keeps the legs ahead to balance the chest leant over the bar."),
  m("external-obliques", "Trunk", HOLD, scaled(DIP, 0.45), "Brace the waist."),
  m("gluteus-maximus", "Hips and legs", HOLD, flat(0.3), "Keeps the legs still."),
], ON_BAR);

// legs behind at 0.22, back at the bar 0.36, round it 0.44 to 0.84
const AROUND = t([0, 0.4], [0.1, 0.5], [0.22, 0.3], [0.34, 0.6], [0.45, 0.95], [0.6, 1], [0.75, 0.85], [0.88, 0.5], [1, 0.4]);
const SWUNG = t([0, 0.3], [0.08, 0.35], [0.18, 1], [0.28, 0.7], [0.36, 0.3], [0.7, 0.3], [0.86, 0.6], [1, 0.3]);
const PROPS = t([0, 0.65], [0.1, 0.75], [0.22, 0.85], [0.36, 0.65], [0.5, 0.45], [0.7, 0.5], [0.86, 0.8], [1, 0.65]);
export const backHipCircle = lift("back-hip-circle", "Back hip circle", "Gymnastics", 3600, { position: [4.3, 2.5, 1.7], target: [0, 2.3, 0] }, [
  { name: "swing the legs back", t0: 0, t1: 0.24 },
  { name: "hips to the bar", t0: 0.24, t1: 0.42 },
  { name: "round the bar", t0: 0.42, t1: 0.8 },
  { name: "support", t0: 0.8, t1: 1 },
], [
  m("latissimus-dorsi", "Back", PRIME, AROUND, "Presses the straight arms toward the hips, which keeps the bar against them all the way round."),
  m("teres-major", "Back", HELP, scaled(AROUND, 0.8), "Presses the arms down with the latissimus dorsi."),
  m("posterior-deltoid", "Shoulders and chest", HELP, scaled(AROUND, 0.65), "Helps hold the arms back against the body."),
  m("triceps-long-head", "Arms", HELP, PROPS, "Keeps the elbows straight and helps press the arms back."),
  m("triceps-lateral-head", "Arms", HELP, scaled(PROPS, 0.9), "Keeps the elbows straight in the support."),
  m("pectoralis-major", "Shoulders and chest", HELP, scaled(PROPS, 0.7), "Holds the body up over the bar."),
  m("anterior-deltoid", "Shoulders and chest", HELP, scaled(PROPS, 0.7), "Holds the shoulders ahead of the bar while the legs are behind."),
  m("lower-trapezius", "Back", HELP, scaled(PROPS, 0.75), "Keeps the shoulders pressed down."),
  m("serratus-anterior", "Shoulders and chest", HOLD, scaled(PROPS, 0.65), "Holds the shoulder blades against the ribs."),
  ...hands(AROUND, "bar"),
  m("rectus-abdominis", "Trunk", PRIME, scaled(AROUND, 0.9), "Keeps the body hollow round the bar."),
  ...brace(scaled(AROUND, 0.85)),
  m("rectus-femoris", "Hips and legs", HELP, scaled(AROUND, 0.75), "Keeps the legs a little ahead, wrapped round the bar."),
  m("gluteus-maximus", "Hips and legs", PRIME, SWUNG, "Throws the legs back and up behind."),
  m("biceps-femoris", "Hips and legs", HELP, scaled(SWUNG, 0.8), "Swings the legs back with the gluteus maximus."),
  m("erector-spinae", "Trunk", HELP, scaled(SWUNG, 0.75), "Holds the back firm as the legs swing."),
], ON_BAR);

// ---------- the trunk, hanging and in support ----------
const KNEES = t([0, 0.15], [0.12, 0.6], [0.28, 0.9], [0.42, 1], [0.52, 0.95], [0.7, 0.6], [0.88, 0.35], [1, 0.15]);
const CURLED = t([0, 0.25], [0.2, 0.5], [0.36, 0.9], [0.42, 1], [0.52, 0.95], [0.66, 0.6], [0.85, 0.35], [1, 0.25]);
export const hangingKneeRaise = lift("hanging-knee-raise", "Hanging knee raise", "Calisthenics", 3000, { position: [3.4, 1.9, 1.8], target: [0, 1.6, 0.1] }, [
  { name: "lift the knees", t0: 0, t1: 0.42 },
  { name: "curl", t0: 0.42, t1: 0.52 },
  { name: "lower", t0: 0.52, t1: 1 },
], [
  m("rectus-abdominis", "Trunk", PRIME, CURLED, "Curls the pelvis up toward the ribs at the top."),
  ...brace(CURLED),
  m("rectus-femoris", "Hips and legs", HELP, scaled(KNEES, 0.75), "Lifts the thighs; bending the knees leaves it less to do than with straight legs."),
  m("pectineus", "Hips and legs", HELP, scaled(KNEES, 0.7), "Helps lift the thighs."),
  m("adductor-longus", "Hips and legs", HELP, scaled(KNEES, 0.55), "Helps lift the thighs, and keeps the knees together."),
  m("latissimus-dorsi", "Back", HELP, t([0, 0.35], [0.42, 0.6], [1, 0.35]), "Steadies the body against swinging.", { stretch: t([0, 0.8], [0.42, 0.5], [1, 0.8]) }),
  m("teres-major", "Back", HOLD, t([0, 0.3], [0.42, 0.45], [1, 0.3]), "Steadies the arms with the latissimus dorsi."),
  m("lower-trapezius", "Back", HOLD, flat(0.45), "Keeps the shoulder blades drawn down under the body's weight."),
  ...hands(flat(0.75), "bar"),
], ON_BAR);

// down to the right at 0.25, up at 0.5, down to the left at 0.75
const RIGHT_SIDE = t([0, 0.5], [0.12, 0.6], [0.25, 0.75], [0.34, 0.75], [0.5, 0.5], [0.62, 0.65], [0.75, 0.95], [0.86, 1], [1, 0.5]);
const STEADY = t([0, 0.8], [0.25, 0.95], [0.5, 0.8], [0.75, 0.95], [1, 0.8]);
export const hangingWindshieldWipers = lift("hanging-windshield-wipers", "Hanging windshield wipers", "Calisthenics", 5000, { position: [1.3, 2.3, 3.9], target: [0, 2.0, 0] }, [
  { name: "legs down to the right", t0: 0, t1: 0.25 },
  { name: "back up", t0: 0.25, t1: 0.5 },
  { name: "legs down to the left", t0: 0.5, t1: 0.75 },
  { name: "back up", t0: 0.75, t1: 1 },
], [
  sides("external-obliques", "Trunk", PRIME, shifted(RIGHT_SIDE, 0.5), RIGHT_SIDE, "Slow the legs as they fall to one side, and pull them back over the middle."),
  sides("internal-obliques", "Trunk", PRIME, RIGHT_SIDE, shifted(RIGHT_SIDE, 0.5), "Turn the pelvis together with the external oblique of the other side."),
  m("rectus-abdominis", "Trunk", PRIME, scaled(STEADY, 0.95), "Keeps the pelvis curled up under the legs."),
  m("transversus-abdominis", "Trunk", HOLD, scaled(STEADY, 0.7), "Draws the waist in and holds it firm."),
  m("latissimus-dorsi", "Back", PRIME, STEADY, "Holds the body up level under the bar with straight arms."),
  m("teres-major", "Back", HELP, scaled(STEADY, 0.8), "Helps hold the arms down."),
  m("lower-trapezius", "Back", HELP, scaled(STEADY, 0.7), "Keeps the shoulder blades drawn down."),
  m("posterior-deltoid", "Shoulders", HELP, scaled(STEADY, 0.6), "Helps press the arms down."),
  m("triceps-long-head", "Arms", HELP, scaled(STEADY, 0.55), "Helps press the arms down, and keeps the elbows straight."),
  ...hands(scaled(STEADY, 0.95), "bar"),
  m("rectus-femoris", "Hips and legs", HELP, scaled(STEADY, 0.7), "Holds the straight legs up."),
  m("adductor-longus", "Hips and legs", HOLD, scaled(STEADY, 0.55), "Keeps the legs together."),
  m("biceps-femoris", "Hips and legs", HOLD, flat(0.1), "Long behind the straight legs.", { stretch: flat(0.75) }),
  m("semitendinosus", "Hips and legs", HOLD, flat(0.1), "Lengthened with the biceps femoris.", { stretch: flat(0.75) }),
], ON_BAR);

const SITS = t([0, 0.1], [0.08, 0.3], [0.24, 0.8], [0.4, 1], [0.66, 1], [0.8, 0.7], [0.94, 0.25], [1, 0.1]);
const SUPPORT = t([0, 0.65], [0.4, 0.9], [0.66, 0.9], [1, 0.65]);
export const ringLSit = lift("ring-l-sit", "Ring L-sit", "Gymnastics", 6000, { position: [2.9, 1.9, 2.4], target: [0, 1.55, 0.2] }, [
  { name: "lift the legs", t0: 0, t1: 0.4 },
  { name: "hold", t0: 0.4, t1: 0.66 },
  { name: "lower", t0: 0.66, t1: 1 },
], [
  m("rectus-femoris", "Hips and legs", PRIME, SITS, "Holds the straight legs level."),
  m("pectineus", "Hips and legs", HELP, scaled(SITS, 0.7), "Helps hold the thighs up."),
  m("adductor-longus", "Hips and legs", HELP, scaled(SITS, 0.6), "Helps hold the thighs up, and the legs together."),
  m("vastus-lateralis", "Hips and legs", HOLD, scaled(SITS, 0.75), "Keeps the knees straight."),
  m("vastus-medialis", "Hips and legs", HOLD, scaled(SITS, 0.75), "Keeps the knees straight."),
  m("rectus-abdominis", "Trunk", PRIME, scaled(SITS, 0.95), "Keeps the pelvis from tipping forward under the legs."),
  ...brace(SITS),
  ...three("Arms", PRIME, scaled(SUPPORT, 0.85), "Keeps the elbows locked."),
  m("lower-trapezius", "Back", PRIME, SUPPORT, "Presses the shoulders down, which lifts the hips clear."),
  m("latissimus-dorsi", "Back", HELP, scaled(SUPPORT, 0.75), "Presses the arms down against the sides, and the rings with them."),
  m("pectoralis-major", "Shoulders and chest", HELP, scaled(SUPPORT, 0.75), "Keeps the rings from drifting apart."),
  m("pectoralis-minor", "Shoulders and chest", HELP, scaled(SUPPORT, 0.7), "Holds the shoulders down."),
  m("infraspinatus", "Shoulders and chest", HOLD, scaled(SUPPORT, 0.6), "Turns the rings out, and steadies the shoulder."),
  m("subscapularis", "Shoulders and chest", HOLD, scaled(SUPPORT, 0.6), "Holds the head of the arm bone in its socket."),
  ...hands(SUPPORT, "rings"),
  m("biceps-femoris", "Hips and legs", HOLD, flat(0.1), "Lengthened behind the straight legs.", { stretch: scaled(SITS, 0.6) }),
  m("semitendinosus", "Hips and legs", HOLD, flat(0.1), "Lengthened with the biceps femoris.", { stretch: scaled(SITS, 0.6) }),
], rings(3.6));

// ---------- pushing on low rings ----------
const PUSH = t([0, 0.45], [0.25, 0.65], [0.46, 0.95], [0.56, 1], [0.78, 0.75], [1, 0.45]);
const WOBBLE = t([0, 0.6], [0.46, 0.85], [0.6, 0.85], [1, 0.6]);
const plank: Muscle[] = [
  m("rectus-abdominis", "Trunk", HOLD, scaled(WOBBLE, 0.75), "Keeps the hips from sagging."),
  ...brace(scaled(WOBBLE, 0.75)),
  m("gluteus-maximus", "Hips and legs", HOLD, flat(0.35), "Keeps the hips straight."),
  m("vastus-lateralis", "Hips and legs", HOLD, flat(0.3), "Keeps the knees straight."),
];
const kept: Muscle[] = [
  m("subscapularis", "Shoulders", HOLD, scaled(WOBBLE, 0.75), "Holds the head of the arm bone in its socket while the rings wobble."),
  m("infraspinatus", "Shoulders", HOLD, scaled(WOBBLE, 0.65), "Steadies the shoulder from behind."),
  ...hands(scaled(WOBBLE, 0.8), "rings"),
];
export const ringPushUp = lift("ring-push-up", "Ring push-up", "Gymnastics", 3400, { position: [2.9, 1.3, 1.9], target: [0, 0.5, -0.2] }, [
  { name: "lower", t0: 0, t1: 0.46 },
  { name: "press up", t0: 0.46, t1: 1 },
], [
  m("pectoralis-major", "Chest", PRIME, PUSH, "Presses the body up, and draws the rings in: they would slide apart without it.", { stretch: t([0, 0], [0.3, 0.3], [0.48, 0.6], [0.7, 0.2], [1, 0]) }),
  ...three("Arms", PRIME, PUSH, "Straightens the elbows."),
  m("anterior-deltoid", "Shoulders", PRIME, scaled(PUSH, 0.85), "Presses with the chest."),
  m("serratus-anterior", "Shoulders", HELP, scaled(WOBBLE, 0.85), "Pushes the shoulder blades apart at the top."),
  m("biceps-brachii", "Arms", HOLD, scaled(WOBBLE, 0.5), "Steadies the elbow against the triceps."),
  ...kept,
  ...plank,
], rings(2.6));

export const ringFly = lift("ring-fly", "Ring fly", "Gymnastics", 4000, { position: [1.7, 1.4, 3.1], target: [0, 0.5, -0.1] }, [
  { name: "open the arms", t0: 0, t1: 0.46 },
  { name: "draw them together", t0: 0.46, t1: 1 },
], [
  m("pectoralis-major", "Chest", PRIME, t([0, 0.45], [0.25, 0.75], [0.46, 1], [0.58, 1], [0.78, 0.8], [1, 0.45]), "Slows the arms as they open, and draws them back together: nearly all the work.", { stretch: t([0, 0], [0.25, 0.4], [0.48, 0.9], [0.72, 0.4], [1, 0]) }),
  m("anterior-deltoid", "Shoulders", PRIME, scaled(PUSH, 0.85), "Draws the arms together with the chest."),
  m("coracobrachialis", "Arms", HELP, scaled(PUSH, 0.7), "Draws the upper arms in."),
  m("biceps-brachii", "Arms", HELP, scaled(PUSH, 0.7), "Guards the nearly straight elbows.", { stretch: t([0, 0], [0.48, 0.4], [1, 0]) }),
  m("triceps-lateral-head", "Arms", HOLD, t([0, 0.4], [0.46, 0.55], [1, 0.4]), "Keeps the elbows from folding."),
  m("serratus-anterior", "Shoulders", HELP, scaled(WOBBLE, 0.8), "Pushes the shoulder blades apart at the top."),
  ...kept,
  ...plank,
], rings(2.6));
