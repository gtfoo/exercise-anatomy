import { MUSCLES } from "../muscles";
import type { CurvePoint, Exercise, MuscleActivation } from "./types";

// The water sports, designed (tools/myo/designed_clip.py's water sports section; owner, 2026-12-26: "change to water
// sports and add more", "how about back paddle?"). One movement each. The paddles, oars, handles and boards are drawn from
// the hands and feet (src/components/water-gear.ts), the hulls and still boards by WaterCraft.tsx. Activation is qualitative.

type Pts = [number, number][];
const t = (...pts: Pts): CurvePoint[] => pts;
const FLAT = (v: number) => t([0, v], [1, v]);
const names = new Map(MUSCLES.map((x) => [x.id, x.name]));
/** A muscle by its id: the left side's curve, and the right's if it differs. */
const w = (id: string, group: string, role: MuscleActivation["role"], note: string, curve: CurvePoint[] | number, right?: CurvePoint[] | number): MuscleActivation => {
  const c = (x: CurvePoint[] | number) => (typeof x === "number" ? FLAT(x) : x);
  return { id, name: names.get(id)!, group, role, note, curve: c(curve), ...(right !== undefined ? { right: c(right) } : {}) };
};
const scale = (c: CurvePoint[], k: number, floor = 0.1): CurvePoint[] => c.map(([x, v]) => [x, Math.max(floor, v * k)]);
const phases = (...p: [string, number][]): Exercise["phases"] => p.map(([name, t0], i) => ({ name, t0, t1: p[i + 1]?.[1] ?? 1 }));
const WATER = 0.5; // designed_clip.py's WATER and DECK
const DECK = 0.56;

const afloat = (slug: string, name: string, durationMs: number, camera: Exercise["camera"], disclaimer: string, steps: Exercise["phases"], muscles: MuscleActivation[], extra: Partial<Exercise>): Exercise => ({
  slug,
  category: "Water sports",
  name,
  durationMs,
  anchor: "free",
  native: { clip: `/models/clips/${slug}.glb` },
  environment: "water",
  waterLevel: WATER,
  camera,
  disclaimer,
  phases: steps,
  muscles,
  ...extra,
});

// A single blade on the right: in, drawn back, out by the feet (t 0.32), swung forward again.
const DRAW = t([0, 0.5], [0.08, 0.95], [0.2, 1], [0.32, 0.4], [0.45, 0.15], [0.85, 0.2], [1, 0.5]);
const singleBlade = (stance: MuscleActivation[]): MuscleActivation[] => [
  w("latissimus-dorsi", "Pulling arm", "prime-mover", "Right: draws the lower hand, and the blade, back. Left: presses the top hand down on the grip.", scale(DRAW, 0.6), DRAW),
  w("teres-major", "Pulling arm", "synergist", "Right: draws the arm back with the latissimus.", scale(DRAW, 0.45), scale(DRAW, 0.8)),
  w("posterior-deltoid", "Pulling arm", "synergist", "Right: carries the lower arm back to the exit.", 0.15, scale(DRAW, 0.7)),
  w("rhomboids", "Pulling arm", "synergist", "Right: draws the shoulder blade back as the stroke ends.", 0.2, scale(DRAW, 0.6)),
  w("biceps-brachii", "Pulling arm", "synergist", "Right: helps bend the elbow late in the stroke.", 0.15, scale(DRAW, 0.45)),
  w("triceps-long-head", "Top arm", "synergist", "Left: keeps the top arm long as it drives down and forward.", scale(DRAW, 0.65), 0.2),
  w("pectoralis-major", "Top arm", "synergist", "Left: presses the top hand down and across over the blade.", scale(DRAW, 0.7), 0.15),
  w("anterior-deltoid", "Top arm", "synergist", "Left: holds the top hand up, and lifts the paddle forward.", 0.45, 0.3),
  w("external-obliques", "Trunk", "prime-mover", "Left: turns the trunk back to the right, onto the paddle's side, through the stroke.", scale(DRAW, 0.9, 0.2), scale(DRAW, 0.55, 0.2)),
  w("internal-obliques", "Trunk", "prime-mover", "Right: turns the trunk with the left external oblique.", scale(DRAW, 0.5, 0.2), scale(DRAW, 0.9, 0.2)),
  w("rectus-abdominis", "Trunk", "synergist", "Brings the trunk's weight down onto the blade.", scale(DRAW, 0.6, 0.25)),
  w("erector-spinae", "Trunk", "stabiliser", "Holds the lean, and lifts the trunk again after each stroke.", t([0, 0.4], [0.2, 0.5], [0.42, 0.6], [0.7, 0.35], [1, 0.4])),
  w("forearm-flexors", "Grip", "stabiliser", "Hold the shaft and the grip.", 0.35, scale(DRAW, 0.55, 0.35)),
  ...stance,
];
const SINGLE_STEPS = phases(["catch", 0], ["pull", 0.07], ["exit", 0.3], ["swing forward", 0.44]);

export const sup = afloat(
  "sup",
  "Stand-up paddling (SUP)",
  2200,
  { position: [-2.9, 2.0, 2.6], target: [-0.1, 1.2, 0.2] },
  "The forward stroke on a stand-up paddle board, on the right side: the trunk hinges and turns to put the blade in ahead, the top hand over the lower one, then the hips and trunk draw the board up to the blade, and it comes out by the feet and swings forward over the water.",
  SINGLE_STEPS,
  singleBlade([
    w("gluteus-maximus", "Legs", "synergist", "Holds the hinge at the hips and straightens it as the stroke ends.", scale(DRAW, 0.5, 0.25)),
    w("gluteus-medius", "Legs", "stabiliser", "Keeps the pelvis level on a board that rocks.", 0.4),
    w("vastus-lateralis", "Legs", "stabiliser", "Holds the soft knees.", 0.35),
    w("biceps-femoris", "Legs", "stabiliser", "Holds the hinge with the gluteals.", scale(DRAW, 0.4, 0.25)),
    w("soleus", "Legs", "stabiliser", "Keeps the balance at the ankle.", 0.4),
    w("tibialis-anterior", "Legs", "stabiliser", "Answers the calf as the board rocks.", 0.3),
  ]),
  { props: "sup-paddle", scenery: { kind: "craft", craft: "sup", deck: DECK } },
);

export const canoeing = afloat(
  "canoeing",
  "Canoeing",
  2000,
  { position: [-2.6, 1.7, 2.3], target: [-0.05, 0.85, 0.2] },
  "The forward stroke in an open canoe, kneeling against the seat with a single-bladed paddle on the right: the trunk turns to reach the blade ahead, unwinds to draw it back to the hip, and the blade comes out and swings forward low over the water.",
  SINGLE_STEPS,
  singleBlade([
    w("gluteus-maximus", "Legs", "stabiliser", "Presses the knees into the hull so the pull moves the boat.", scale(DRAW, 0.4, 0.2)),
    w("adductor-magnus", "Legs", "stabiliser", "Holds the wide kneeling base.", 0.25),
    w("rectus-femoris", "Legs", "stabiliser", "Steadies the hips over the knees.", 0.25),
  ]),
  { props: "canoe-paddle", scenery: { kind: "craft", craft: "canoe", deck: 0.4 } },
);

const DRIVE_LEGS = t([0, 0.6], [0.06, 1], [0.2, 0.85], [0.34, 0.35], [0.5, 0.15], [0.9, 0.25], [1, 0.6]);
const DRIVE_BACK = t([0, 0.4], [0.12, 0.8], [0.26, 0.95], [0.38, 0.5], [0.5, 0.2], [0.9, 0.25], [1, 0.4]);
const DRIVE_ARMS = t([0, 0.25], [0.16, 0.45], [0.3, 1], [0.38, 0.8], [0.48, 0.2], [1, 0.25]);
const RETURN = t([0, 0.2], [0.36, 0.2], [0.5, 0.45], [0.75, 0.5], [0.94, 0.4], [1, 0.2]);
export const rowing = afloat(
  "rowing",
  "Rowing (sculling)",
  2600,
  { position: [2.9, 1.7, 2.4], target: [0, 0.8, 0.15] },
  "The sculling stroke, an oar in each hand, facing the stern on a sliding seat: the legs drive, the trunk swings back, the arms draw the handles to the ribs; then the hands go away, the trunk follows and the knees bend to slide up for the next one.",
  phases(["catch", 0], ["drive", 0.05], ["finish", 0.33], ["recovery", 0.44]),
  [
    w("vastus-lateralis", "Legs", "prime-mover", "Straightens the knees: most of the stroke's power.", DRIVE_LEGS),
    w("vastus-medialis", "Legs", "prime-mover", "Straightens the knees with the lateralis.", DRIVE_LEGS),
    w("vastus-intermedius", "Legs", "prime-mover", "Straightens the knees with the other vasti.", DRIVE_LEGS),
    w("rectus-femoris", "Legs", "synergist", "Helps straighten the knees, then helps draw the seat forward.", t([0, 0.4], [0.08, 0.6], [0.3, 0.3], [0.6, 0.45], [0.9, 0.35], [1, 0.4])),
    w("gluteus-maximus", "Legs", "prime-mover", "Opens the hips as the legs drive and the trunk swings back.", scale(DRIVE_BACK, 0.95)),
    w("biceps-femoris", "Legs", "synergist", "Opens the hips, and bends the knees on the way back.", scale(DRIVE_BACK, 0.65, 0.25)),
    w("soleus", "Legs", "synergist", "Presses the feet into the stretcher.", scale(DRIVE_LEGS, 0.6)),
    w("tibialis-anterior", "Legs", "synergist", "Pulls on the foot straps to start the slide forward.", RETURN),
    w("erector-spinae", "Trunk", "prime-mover", "Holds the back firm under the legs' drive and swings it back.", DRIVE_BACK),
    w("rectus-abdominis", "Trunk", "synergist", "Stops the trunk at the finish and brings it forward again.", t([0, 0.15], [0.28, 0.25], [0.4, 0.7], [0.55, 0.45], [0.75, 0.25], [1, 0.15])),
    w("latissimus-dorsi", "Back and arms", "prime-mover", "Draws the handles in.", scale(DRIVE_ARMS, 0.95)),
    w("rhomboids", "Back and arms", "synergist", "Draw the shoulder blades back at the finish.", scale(DRIVE_ARMS, 0.8)),
    w("middle-trapezius", "Back and arms", "synergist", "Draws the shoulder blades back with the rhomboids.", scale(DRIVE_ARMS, 0.8)),
    w("posterior-deltoid", "Back and arms", "synergist", "Takes the elbows back past the ribs.", scale(DRIVE_ARMS, 0.75)),
    w("biceps-brachii", "Back and arms", "synergist", "Bends the elbows late in the drive.", scale(DRIVE_ARMS, 0.7)),
    w("brachialis", "Back and arms", "synergist", "Bends the elbows with the biceps.", scale(DRIVE_ARMS, 0.7)),
    w("triceps-lateral-head", "Back and arms", "synergist", "Sends the hands away after the finish.", scale(RETURN, 0.7)),
    w("forearm-flexors", "Back and arms", "stabiliser", "Hook the handles through the drive.", scale(DRIVE_BACK, 0.65, 0.25)),
  ],
  { waterLevel: 0.42, props: "oars", scenery: { kind: "craft", craft: "scull", deck: 0.4, lock: [0.93, 0.76, 0.36] } }, // designed_clip.py's ROW_WATER and OAR_LOCK
);

const RISE = t([0, 0.3], [0.1, 0.55], [0.24, 1], [0.36, 0.9], [0.48, 0.6], [0.56, 0.7], [0.68, 0.55], [0.8, 0.45], [1, 0.3]);
const HELD = t([0, 0.45], [0.12, 0.7], [0.26, 0.95], [0.5, 0.75], [0.7, 0.7], [0.85, 0.5], [1, 0.45]);
export const waterSkiing = afloat(
  "water-skiing",
  "Water-ski start",
  5000,
  { position: [2.8, 1.8, 2.4], target: [0, 0.95, 0] },
  "A deep-water start on two skis: crouched in the water with the knees to the chest, the ski tips up and the arms long, letting the boat draw the body up onto the skis, then standing on soft knees with the hips under a trunk that leans back against the rope; and down again.",
  phases(["crouch", 0], ["pulled up", 0.09], ["riding", 0.42], ["sink back", 0.68]),
  [
    w("vastus-lateralis", "Legs", "prime-mover", "Holds the knees against the water's push and straightens them.", RISE),
    w("vastus-medialis", "Legs", "prime-mover", "Works with the lateralis.", RISE),
    w("rectus-femoris", "Legs", "synergist", "Keeps the knees up in the crouch, then helps straighten them.", scale(RISE, 0.75, 0.35)),
    w("gluteus-maximus", "Legs", "prime-mover", "Opens the hips to stand.", scale(RISE, 0.9)),
    w("biceps-femoris", "Legs", "synergist", "Opens the hips with the gluteals.", scale(RISE, 0.6)),
    w("adductor-magnus", "Legs", "stabiliser", "Keeps the skis together against the water.", 0.4),
    w("tibialis-anterior", "Legs", "synergist", "Holds the ski tips up.", t([0, 0.7], [0.25, 0.7], [0.45, 0.35], [0.7, 0.35], [1, 0.7])),
    w("soleus", "Legs", "stabiliser", "Steadies the ankles over the skis.", scale(RISE, 0.5, 0.2)),
    w("erector-spinae", "Trunk", "prime-mover", "Holds the back upright against the rope.", HELD),
    w("rectus-abdominis", "Trunk", "stabiliser", "Holds the tuck, then braces the trunk.", t([0, 0.55], [0.3, 0.45], [0.5, 0.3], [0.7, 0.3], [1, 0.55])),
    w("latissimus-dorsi", "Back and arms", "synergist", "Holds the handle in as the rope pulls it away.", HELD),
    w("rhomboids", "Back and arms", "stabiliser", "Keep the shoulder blades from being drawn forward.", scale(HELD, 0.8)),
    w("middle-trapezius", "Back and arms", "stabiliser", "Holds the shoulder blades with the rhomboids.", scale(HELD, 0.8)),
    w("biceps-brachii", "Back and arms", "stabiliser", "Takes some of the pull; the arms stay long.", scale(HELD, 0.4)),
    w("forearm-flexors", "Back and arms", "prime-mover", "Hold the handle against the boat's whole pull.", HELD),
  ],
  { props: "water-skis" },
);

const EDGE = t([0, 0.35], [0.2, 0.75], [0.36, 1], [0.5, 1], [0.62, 0.7], [0.75, 0.35], [1, 0.35]);
export const wakeboarding = afloat(
  "wakeboarding",
  "Wakeboarding",
  3600,
  { position: [1.6, 1.8, 3.2], target: [0, 1.05, 0] },
  "Riding with the left foot forward, the handle low by the front hip: from flat, the rider sinks onto the heel edge and leans away against the rope to load it, then stands tall off the edge, as before a jump, and lets the board flatten.",
  phases(["flat", 0], ["set the edge", 0.1], ["hold against the rope", 0.36], ["stand tall", 0.52], ["flatten", 0.72]),
  [
    w("vastus-lateralis", "Legs", "prime-mover", "Holds the bent knees against the edge, then stands up off it.", EDGE),
    w("vastus-medialis", "Legs", "prime-mover", "Works with the lateralis.", EDGE),
    w("rectus-femoris", "Legs", "synergist", "Helps hold the knees.", scale(EDGE, 0.75, 0.25)),
    w("gluteus-maximus", "Legs", "prime-mover", "Keeps the hips forward over the board, and stands up off the edge.", scale(EDGE, 0.9, 0.3)),
    w("gluteus-medius", "Legs", "stabiliser", "Steadies the pelvis over the wide stance.", 0.45),
    w("biceps-femoris", "Legs", "synergist", "Holds the hips open with the gluteals.", scale(EDGE, 0.55, 0.2)),
    w("tibialis-anterior", "Legs", "prime-mover", "Lifts the toes to hold the board on its heel edge.", scale(EDGE, 0.95, 0.25)),
    w("soleus", "Legs", "stabiliser", "Steadies the ankles as the board flattens.", 0.35),
    w("erector-spinae", "Trunk", "prime-mover", "Keeps the trunk tall as the rope pulls it forward.", scale(EDGE, 0.8, 0.35)),
    w("external-obliques", "Trunk", "stabiliser", "Hold the trunk turned toward the boat against the rope.", scale(EDGE, 0.65, 0.3)),
    w("latissimus-dorsi", "Back and arms", "prime-mover", "Keeps the handle in by the hip.", scale(EDGE, 0.95, 0.35)),
    w("rhomboids", "Back and arms", "stabiliser", "Hold the shoulder blades back.", scale(EDGE, 0.7, 0.3)),
    w("posterior-deltoid", "Back and arms", "synergist", "Holds the arms in against the pull.", scale(EDGE, 0.6, 0.25)),
    w("biceps-brachii", "Back and arms", "stabiliser", "Takes some of the pull at the elbow.", scale(EDGE, 0.5, 0.2)),
    w("forearm-flexors", "Back and arms", "prime-mover", "Hold the handle.", scale(EDGE, 0.95, 0.45)),
  ],
  { props: "wakeboard" },
);

const PUMP = t([0, 0.35], [0.14, 0.9], [0.32, 1], [0.44, 0.8], [0.7, 0.4], [1, 0.35]);
export const windsurfing = afloat(
  "windsurfing",
  "Windsurfing (pumping)",
  2600,
  { position: [-3.0, 2.2, -2.6], target: [0, 1.4, -0.1] },
  "Pumping the sail: hung back against the boom on long arms with the hips up, the rider draws the boom in with the back and arms to fan the sail, then lets it out again under control.",
  phases(["hang back", 0], ["draw in", 0.08], ["let out", 0.44]),
  [
    w("latissimus-dorsi", "Back and arms", "prime-mover", "Draws the boom in.", PUMP),
    w("rhomboids", "Back and arms", "prime-mover", "Draw the shoulder blades back.", scale(PUMP, 0.9)),
    w("middle-trapezius", "Back and arms", "synergist", "Draws the shoulder blades back with the rhomboids.", scale(PUMP, 0.85)),
    w("posterior-deltoid", "Back and arms", "synergist", "Takes the elbows back.", scale(PUMP, 0.8)),
    w("biceps-brachii", "Back and arms", "synergist", "Bends the elbows, and lets them out slowly.", scale(PUMP, 0.7)),
    w("brachialis", "Back and arms", "synergist", "Bends the elbows with the biceps.", scale(PUMP, 0.75)),
    w("forearm-flexors", "Back and arms", "prime-mover", "Hang the body's weight from the boom.", scale(PUMP, 0.85, 0.6)),
    w("erector-spinae", "Trunk", "synergist", "Leans the trunk back into the pull.", scale(PUMP, 0.75, 0.4)),
    w("rectus-abdominis", "Trunk", "stabiliser", "Keeps the hips and ribs in one line.", 0.35),
    w("external-obliques", "Trunk", "stabiliser", "Resist the sail's turning pull.", 0.35),
    w("gluteus-maximus", "Legs", "stabiliser", "Holds the hips up, the body long.", scale(PUMP, 0.55, 0.4)),
    w("biceps-femoris", "Legs", "stabiliser", "Holds the hips up with the gluteals.", scale(PUMP, 0.4, 0.3)),
    w("vastus-lateralis", "Legs", "stabiliser", "Pushes the board away under the feet.", scale(PUMP, 0.55, 0.35)),
    w("tibialis-anterior", "Legs", "stabiliser", "Keeps the toes up as the weight hangs back over the heels.", 0.45),
  ],
  { props: "sail", scenery: { kind: "craft", craft: "windsurfer", deck: DECK } },
);

const LOW = t([0, 0.4], [0.14, 0.75], [0.24, 1], [0.34, 1], [0.46, 0.7], [0.54, 0.4], [1, 0.4]);
const ROUND = t([0, 0.35], [0.54, 0.35], [0.66, 0.7], [0.76, 0.95], [0.84, 0.9], [0.94, 0.5], [1, 0.35]);
const BOTH_TURNS = t([0, 0.4], [0.24, 1], [0.34, 1], [0.54, 0.45], [0.76, 0.85], [0.84, 0.85], [1, 0.4]);
export const surfTurns = afloat(
  "surf-turns",
  "Surfing turns",
  3400,
  { position: [0.8, 1.9, 3.3], target: [0, 0.95, 0] },
  "Two turns on a wave with the left foot forward: low onto the toe edge for the bottom turn, the back hand near the water, then up through the legs and round onto the heel edge for the top turn, the head and shoulders leading each one. The wave itself is not drawn.",
  phases(["glide", 0], ["bottom turn", 0.1], ["drive up", 0.36], ["top turn", 0.6], ["glide", 0.9]),
  [
    w("vastus-lateralis", "Legs", "prime-mover", "Holds the low crouch, then drives up out of it.", BOTH_TURNS),
    w("vastus-medialis", "Legs", "prime-mover", "Works with the lateralis.", BOTH_TURNS),
    w("rectus-femoris", "Legs", "synergist", "Helps hold the knees and hips bent.", scale(BOTH_TURNS, 0.7, 0.3)),
    w("gluteus-maximus", "Legs", "prime-mover", "Drives the hips up out of the bottom turn.", scale(BOTH_TURNS, 0.9, 0.3)),
    w("gluteus-medius", "Legs", "stabiliser", "Steadies the pelvis over the board.", 0.45),
    w("adductor-magnus", "Legs", "stabiliser", "Holds the stance's width with the feet free on the deck.", scale(BOTH_TURNS, 0.5, 0.25)),
    w("gastrocnemius-medial", "Legs", "synergist", "Presses the toes down for the toe edge.", scale(LOW, 0.85, 0.2)),
    w("soleus", "Legs", "prime-mover", "Holds the toe edge.", scale(LOW, 0.95, 0.25)),
    w("tibialis-anterior", "Legs", "prime-mover", "Lifts the toes for the heel edge.", scale(ROUND, 0.95, 0.2)),
    w("external-obliques", "Trunk", "prime-mover", "Turn the shoulders ahead of the hips into each turn.", scale(ROUND, 0.9, 0.35), scale(LOW, 0.9, 0.35)),
    w("internal-obliques", "Trunk", "prime-mover", "Turn the trunk with the other side's external oblique.", scale(LOW, 0.9, 0.35), scale(ROUND, 0.9, 0.35)),
    w("erector-spinae", "Trunk", "stabiliser", "Holds the trunk up over the bent hips.", scale(BOTH_TURNS, 0.6, 0.35)),
    w("rectus-abdominis", "Trunk", "stabiliser", "Braces the crouch.", 0.35),
    w("middle-deltoid", "Arms", "stabiliser", "Holds the arms out for balance.", 0.4),
  ],
  { props: "surfboard" },
);

// The left arm's pull runs t 0-0.5; the right's is half a cycle later.
const ARM_L = t([0, 0.4], [0.1, 0.85], [0.28, 1], [0.42, 0.7], [0.5, 0.35], [0.6, 0.15], [0.9, 0.15], [1, 0.4]);
const ARM_R = t([0, 0.35], [0.1, 0.15], [0.4, 0.15], [0.5, 0.4], [0.6, 0.85], [0.78, 1], [0.92, 0.7], [1, 0.35]);
const OVER_L = t([0, 0.4], [0.1, 0.2], [0.45, 0.2], [0.55, 0.7], [0.75, 0.75], [0.9, 0.55], [1, 0.4]);
const OVER_R = t([0, 0.5], [0.05, 0.7], [0.25, 0.75], [0.4, 0.55], [0.5, 0.4], [0.6, 0.2], [0.95, 0.2], [1, 0.5]);
export const surfPaddling = afloat(
  "surf-paddling",
  "Surf paddling",
  1900,
  { position: [2.4, 1.6, 2.4], target: [0, 0.6, 0.2] },
  "Paddling out, lying on the board with the chest and head up: each arm goes in ahead, draws down and back past the side of the board to the hip, and comes over as the other one pulls.",
  phases(["left arm pulls", 0], ["right arm pulls", 0.5]),
  [
    w("latissimus-dorsi", "Pulling arm", "prime-mover", "Draws the arm down and back past the board.", ARM_L, ARM_R),
    w("pectoralis-major", "Pulling arm", "prime-mover", "Presses the arm down at the start of each pull.", scale(ARM_L, 0.8), scale(ARM_R, 0.8)),
    w("teres-major", "Pulling arm", "synergist", "Pulls with the latissimus.", scale(ARM_L, 0.8), scale(ARM_R, 0.8)),
    w("triceps-long-head", "Pulling arm", "synergist", "Pushes the hand back to the hip.", scale(ARM_L, 0.7), scale(ARM_R, 0.7)),
    w("forearm-flexors", "Pulling arm", "synergist", "Hold the hand firm against the water.", scale(ARM_L, 0.45), scale(ARM_R, 0.45)),
    w("middle-deltoid", "Arm coming over", "synergist", "Lifts the arm over the water.", OVER_L, OVER_R),
    w("supraspinatus", "Arm coming over", "synergist", "Starts the lift and steadies the shoulder.", scale(OVER_L, 0.85), scale(OVER_R, 0.85)),
    w("infraspinatus", "Arm coming over", "synergist", "Turns the arm out as it comes over.", scale(OVER_L, 0.8), scale(OVER_R, 0.8)),
    w("lower-trapezius", "Arm coming over", "synergist", "Turns the shoulder blade up under the arm.", scale(OVER_L, 0.75), scale(OVER_R, 0.75)),
    w("serratus-anterior", "Arm coming over", "synergist", "Carries the shoulder blade round for the reach.", scale(OVER_L, 0.75), scale(OVER_R, 0.75)),
    w("erector-spinae", "Trunk", "prime-mover", "Holds the chest up off the board all the way.", 0.7),
    w("gluteus-maximus", "Trunk", "stabiliser", "Keeps the hips pressed to the board and the legs together.", 0.35),
    w("biceps-femoris", "Trunk", "stabiliser", "Holds the legs long.", 0.25),
  ],
  { scenery: { kind: "craft", craft: "surfboard", deck: DECK } },
);

const PRESS = t([0, 0.2], [0.05, 0.6], [0.12, 1], [0.22, 0.85], [0.32, 0.25], [0.47, 0.15], [0.64, 0.15], [0.76, 0.35], [0.86, 0.7], [0.95, 0.5], [1, 0.2]);
const TUCK_UP = t([0, 0.2], [0.12, 0.5], [0.22, 1], [0.32, 0.7], [0.47, 0.35], [0.64, 0.35], [0.8, 0.7], [0.9, 0.5], [1, 0.2]);
const STAND = t([0, 0.1], [0.2, 0.3], [0.32, 0.95], [0.42, 0.85], [0.5, 0.5], [0.62, 0.5], [0.74, 0.75], [0.84, 0.3], [1, 0.1]);
export const surfPopUp = afloat(
  "surf-pop-up",
  "Surf pop-up",
  4200,
  { position: [-2.7, 1.8, 2.5], target: [0, 0.95, 0] },
  "From lying on the board to standing on it: the hands beside the chest press the body up, the hips lift and the feet come under together, the left one landing ahead, and the rider stays low as the hands leave the board; then back down the same way to start again.",
  phases(["lie", 0], ["press up", 0.04], ["feet under", 0.14], ["land low", 0.3], ["stand", 0.42], ["back down", 0.63]),
  [
    w("pectoralis-major", "Arms", "prime-mover", "Presses the chest up off the board.", PRESS),
    w("triceps-lateral-head", "Arms", "prime-mover", "Straightens the elbows.", PRESS),
    w("triceps-long-head", "Arms", "synergist", "Straightens the elbows with the lateral head.", scale(PRESS, 0.8)),
    w("anterior-deltoid", "Arms", "synergist", "Presses with the chest and carries the weight as the feet leave.", scale(PRESS, 0.9)),
    w("serratus-anterior", "Arms", "stabiliser", "Holds the shoulder blades on the ribs.", scale(PRESS, 0.8)),
    w("rectus-abdominis", "Trunk", "prime-mover", "Folds the body to bring the feet under.", TUCK_UP),
    w("external-obliques", "Trunk", "synergist", "Fold the trunk and turn the hips across the board.", scale(TUCK_UP, 0.85)),
    w("erector-spinae", "Trunk", "stabiliser", "Holds the chest up, first lying and then standing.", t([0, 0.55], [0.2, 0.3], [0.34, 0.55], [0.5, 0.4], [0.64, 0.4], [0.85, 0.3], [1, 0.55])),
    w("rectus-femoris", "Legs", "prime-mover", "Swings the thighs up under the body.", scale(TUCK_UP, 0.9)),
    w("vastus-lateralis", "Legs", "prime-mover", "Takes the landing on bent knees and stands up.", STAND),
    w("vastus-medialis", "Legs", "prime-mover", "Works with the lateralis.", STAND),
    w("gluteus-maximus", "Legs", "prime-mover", "Opens the hips to stand.", scale(STAND, 0.9)),
    w("gluteus-medius", "Legs", "stabiliser", "Steadies the pelvis over the board.", scale(STAND, 0.6)),
    w("soleus", "Legs", "stabiliser", "Keeps the balance on the board.", scale(STAND, 0.6)),
  ],
  { scenery: { kind: "craft", craft: "surfboard", deck: DECK } },
);

// The forward stroke's clip run back: the right blade goes in behind the hip at t 0.73 and is pushed to the feet by 1; the
// left at 0.23 to 0.5.
const PUSH_R = t([0, 0.55], [0.06, 0.2], [0.66, 0.15], [0.74, 0.55], [0.84, 1], [0.94, 0.95], [1, 0.55]);
const PUSH_L = t([0, 0.15], [0.16, 0.15], [0.24, 0.55], [0.34, 1], [0.44, 0.95], [0.5, 0.55], [0.56, 0.2], [1, 0.15]);
export const kayakBackPaddle = afloat(
  "kayak-back-paddle",
  "Kayak back paddle",
  2200,
  { position: [2.2, 1.8, 2.6], target: [0, 0.8, 0.2] },
  "The reverse stroke, to stop or go backward: the trunk turns to put the back of the blade in beside the hip, then unwinds to push it forward to the feet, and the shaft rolls over for the other side. A stroke on the left, then one on the right.",
  phases(["roll over", 0], ["push, left", 0.23], ["roll over", 0.5], ["push, right", 0.73]),
  [
    w("anterior-deltoid", "Pushing arm", "prime-mover", "Carries the lower arm, and the blade, forward from the hip to the feet.", PUSH_L, PUSH_R),
    w("pectoralis-major", "Pushing arm", "prime-mover", "Pushes the lower arm forward with the deltoid.", scale(PUSH_L, 0.85), scale(PUSH_R, 0.85)),
    w("triceps-long-head", "Pushing arm", "prime-mover", "Straightens the elbow as the blade goes forward.", scale(PUSH_L, 0.85), scale(PUSH_R, 0.85)),
    w("triceps-lateral-head", "Pushing arm", "prime-mover", "Straightens the elbow with the long head.", scale(PUSH_L, 0.85), scale(PUSH_R, 0.85)),
    w("serratus-anterior", "Pushing arm", "synergist", "Carries the shoulder blade forward with the push.", scale(PUSH_L, 0.75), scale(PUSH_R, 0.75)),
    w("latissimus-dorsi", "Top arm", "synergist", "Draws the top hand back as the lower one pushes, the shaft turning between them.", scale(PUSH_R, 0.6), scale(PUSH_L, 0.6)),
    w("posterior-deltoid", "Top arm", "synergist", "Draws the top arm back.", scale(PUSH_R, 0.65), scale(PUSH_L, 0.65)),
    w("biceps-brachii", "Top arm", "synergist", "Bends the top elbow toward the shoulder.", scale(PUSH_R, 0.5), scale(PUSH_L, 0.5)),
    w("external-obliques", "Trunk", "prime-mover", "Turn the trunk with the push: the left stroke carries the left side forward, by the left one; the right stroke by the right.", PUSH_L, PUSH_R),
    w("internal-obliques", "Trunk", "prime-mover", "Turn the trunk with the other side's external oblique.", PUSH_R, PUSH_L),
    w("rectus-abdominis", "Trunk", "synergist", "Braces the trunk as the push drives it back.", t([0, 0.45], [0.12, 0.3], [0.36, 0.65], [0.5, 0.45], [0.62, 0.3], [0.86, 0.65], [1, 0.45])),
    w("erector-spinae", "Trunk", "stabiliser", "Keeps the back tall in the seat.", 0.4),
    w("forearm-flexors", "Grip", "stabiliser", "Hold the shaft.", scale(PUSH_L, 0.5, 0.35), scale(PUSH_R, 0.5, 0.35)),
    w("forearm-extensors", "Grip", "stabiliser", "Keep the wrists straight against the push.", scale(PUSH_L, 0.55, 0.3), scale(PUSH_R, 0.55, 0.3)),
    w("rectus-femoris", "Legs", "stabiliser", "Holds the legs up against the foot pegs.", 0.3),
    w("biceps-femoris", "Legs", "stabiliser", "Holds the hips back in the seat.", 0.2),
  ],
  { environment: undefined, waterLevel: undefined, props: "kayak-paddle", scenery: { kind: "kayak", seat: 0.35, water: WATER } },
);
