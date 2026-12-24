import type { CurvePoint, Exercise, MuscleActivation } from "./types";
import { climbingWall } from "./climbing-wall";

// Climbing movements (owner, 2026-12-24), designed (tools/myo/designed_clip.py's CLIMBS) because no free capture has
// one. Each is one move on a vertical wall with good holds and the same way back, so the loop is continuous, shown on
// one side: the left hand stays on and the right one reaches. The holds are src/lib/holds.json. Activation is
// qualitative.

const t = (...pts: [number, number][]): CurvePoint[] => pts;
const scale = (c: CurvePoint[], k: number): CurvePoint[] => c.map(([x, v]) => [x, v * k]);
const FLAT = (v: number) => t([0, v], [1, v]);

// The reach: set up to t 0.3, the right hand off from about 0.3, on the next hold 0.44-0.6, back by 0.74.
const STAYS = t([0, 0.4], [0.24, 0.55], [0.34, 0.9], [0.44, 0.85], [0.6, 0.85], [0.7, 0.9], [0.8, 0.55], [1, 0.4]);
const REACHES = t([0, 0.4], [0.22, 0.65], [0.3, 0.6], [0.34, 0.15], [0.44, 0.3], [0.5, 0.5], [0.6, 0.45], [0.7, 0.15], [0.76, 0.55], [1, 0.4]);
const GRIP_STAYS = t([0, 0.6], [0.3, 0.75], [0.36, 1], [0.7, 1], [0.8, 0.7], [1, 0.6]);
const GRIP_REACHES = t([0, 0.6], [0.26, 0.75], [0.32, 0.1], [0.42, 0.15], [0.46, 0.7], [0.59, 0.7], [0.63, 0.1], [0.72, 0.15], [0.76, 0.7], [1, 0.6]);
const LIFTS_ARM = t([0, 0.25], [0.28, 0.3], [0.37, 0.8], [0.45, 0.45], [0.59, 0.45], [0.67, 0.75], [0.76, 0.3], [1, 0.25]);
const LONG_ARM = t([0, 0.35], [0.3, 0.3], [0.44, 0.8], [0.6, 0.8], [0.74, 0.3], [1, 0.35]);
/** Low, up to `v` through the held position, and low again. */
const HELD = (v: number, rest = 0.2) => t([0, rest], [0.12, rest + (v - rest) * 0.3], [0.3, v * 0.95], [0.44, v], [0.6, v], [0.74, v * 0.9], [0.9, rest + (v - rest) * 0.3], [1, rest]);

const m = (id: string, name: string, group: string, role: MuscleActivation["role"], note: string, curve: CurvePoint[], right?: CurvePoint[], stretch?: CurvePoint[], stretchRight?: CurvePoint[]): MuscleActivation => ({
  id,
  name,
  group,
  role,
  note,
  curve,
  ...(right ? { right } : {}),
  ...(stretch ? { stretch } : {}),
  ...(stretchRight ? { stretchRight } : {}),
});

/** The arms of every reach: the left holds on while the right lets go. `pull` is how much of the weight is theirs. */
const arms = (pull = 1): MuscleActivation[] => [
  m("forearm-flexors", "Forearm flexors", "Arms", "prime-mover", "Close the fingers on the holds. Left: takes both hands' share while the right is off.", GRIP_STAYS, GRIP_REACHES),
  m("forearm-extensors", "Forearm extensors", "Arms", "stabiliser", "Steady the wrists behind the grip.", scale(GRIP_STAYS, 0.6), scale(GRIP_REACHES, 0.6)),
  m("latissimus-dorsi", "Latissimus dorsi", "Pull", "synergist", "Left: holds the body in to the wall. Right: long as that arm reaches up.", scale(STAYS, pull), scale(REACHES, pull), undefined, LONG_ARM),
  m("biceps-brachii", "Biceps brachii", "Arms", "synergist", "Left: keeps the elbow from opening as the body moves under it.", scale(STAYS, 0.8 * pull), scale(REACHES, 0.7 * pull)),
  m("brachialis", "Brachialis", "Arms", "synergist", "Elbow flexion under the biceps.", scale(STAYS, 0.8 * pull), scale(REACHES, 0.7 * pull)),
  m("lower-trapezius", "Lower trapezius", "Shoulders", "stabiliser", "Left: holds the shoulder blade down so the body does not hang on the joint. Right: turns it up for the reach.", scale(STAYS, 0.75), LIFTS_ARM),
  m("infraspinatus", "Infraspinatus", "Shoulders", "stabiliser", "Keeps the head of the arm bone centred on the holding side.", scale(STAYS, 0.7), scale(LIFTS_ARM, 0.6)),
  m("anterior-deltoid", "Anterior deltoid", "Shoulders", "synergist", "Right: lifts the arm to the next hold.", FLAT(0.15), LIFTS_ARM),
  m("serratus-anterior", "Serratus anterior", "Shoulders", "synergist", "Right: carries the shoulder blade round the ribs for the last of the reach.", FLAT(0.25), LIFTS_ARM),
];

const climb = (slug: Parameters<typeof climbingWall>[0], name: string, durationMs: number, camera: Exercise["camera"], disclaimer: string, phases: Exercise["phases"], muscles: MuscleActivation[]): Exercise => ({
  slug,
  category: "Climbing",
  name,
  durationMs,
  anchor: "free",
  native: { clip: `/models/clips/${slug}.glb` },
  scenery: climbingWall(slug),
  camera,
  disclaimer,
  phases,
  muscles,
});

const phases = (setup: string, back: string) => [
  { name: setup, t0: 0, t1: 0.3 },
  { name: "reach", t0: 0.3, t1: 0.44 },
  { name: "hold", t0: 0.44, t1: 0.6 },
  { name: back, t0: 0.6, t1: 1 },
];
const BEHIND_LEFT: Exercise["camera"] = { position: [2.2, 1.7, -2.7], target: [0, 1.25, 0.2] };
const BEHIND_RIGHT: Exercise["camera"] = { position: [-2.2, 1.7, -2.7], target: [0, 1.25, 0.2] };

export const flagging = climb(
  "flagging",
  "Flagging",
  5000,
  BEHIND_LEFT,
  "One foot on a hold, the other leg held out against the wall as a counterweight, so the body does not swing open as the hand reaches. The side (outside) flag is shown; in an inside or a back flag the free leg passes in front of or behind the standing one.",
  phases("flag", "return"),
  [
    m("gluteus-medius", "Gluteus medius", "Hips", "prime-mover", "Left: lifts the free leg out to the side and holds it there. Right: keeps the pelvis level over the one foot.", HELD(0.9), HELD(0.8, 0.3)),
    m("gluteus-minimus", "Gluteus minimus", "Hips", "synergist", "Lifts the free leg and steadies the standing hip with gluteus medius.", HELD(0.7), HELD(0.65, 0.3)),
    m("gluteus-maximus", "Gluteus maximus", "Hips", "synergist", "Right: straightens the hip as the body rises over the foot.", HELD(0.3, 0.3), HELD(0.7, 0.35)),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "prime-mover", "Right: holds the standing knee under the whole body. Left: keeps the flagged leg straight.", HELD(0.4, 0.4), HELD(0.85, 0.4)),
    m("vastus-medialis", "Vastus medialis", "Legs", "synergist", "Right: the standing knee, with the other vasti.", HELD(0.35, 0.4), HELD(0.8, 0.4)),
    m("soleus", "Soleus", "Legs", "synergist", "Right: holds the heel level with the weight on the ball of the foot.", HELD(0.15, 0.4), HELD(0.85, 0.4)),
    m("gastrocnemius-medial", "Gastrocnemius (medial)", "Legs", "synergist", "Right: the calf with soleus.", HELD(0.15, 0.3), HELD(0.7, 0.3)),
    m("external-obliques", "External obliques", "Trunk", "synergist", "Ties the flagged leg to the reaching arm across the trunk.", HELD(0.7, 0.3), HELD(0.55, 0.3)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Keeps the hips in to the wall.", HELD(0.5, 0.3)),
    ...arms(),
  ],
);

export const backstep = climb(
  "backstep",
  "Backstep",
  5000,
  BEHIND_LEFT,
  "The hip turned into the wall: the right foot pivots onto its outside edge and the right hip comes in beside it, which brings the right shoulder close and lets that hand reach further with the holding arm long. Turning the hips from side to side like this is also taught as hip twisting.",
  phases("turn in", "turn out"),
  [
    m("vastus-lateralis", "Vastus lateralis", "Legs", "prime-mover", "Right: stands the body up over the turned foot.", HELD(0.55, 0.4), HELD(0.85, 0.4)),
    m("vastus-medialis", "Vastus medialis", "Legs", "synergist", "The knees, with the other vasti.", HELD(0.5, 0.4), HELD(0.8, 0.4)),
    m("gluteus-maximus", "Gluteus maximus", "Hips", "prime-mover", "Right: opens the hip as the body rises, keeping it on the wall.", HELD(0.4, 0.3), HELD(0.8, 0.3)),
    m("gluteus-medius", "Gluteus medius", "Hips", "synergist", "Right: its front fibres turn the thigh in, and it holds the hip to the wall.", HELD(0.4, 0.3), HELD(0.75, 0.3)),
    m("gluteus-minimus", "Gluteus minimus", "Hips", "synergist", "Right: turns the thigh in with gluteus medius.", HELD(0.3, 0.2), HELD(0.65, 0.2)),
    m("adductor-longus", "Adductor longus", "Hips", "synergist", "Left: draws the far leg toward the other, squeezing the body between the two feet.", HELD(0.6, 0.25), HELD(0.4, 0.25)),
    m("fibularis", "Fibularis longus and brevis", "Legs", "synergist", "Right: keeps the outside edge of the foot from rolling off the hold.", HELD(0.3, 0.3), HELD(0.75, 0.3)),
    m("soleus", "Soleus", "Legs", "synergist", "Holds the heels up under the weight.", HELD(0.5, 0.4), HELD(0.8, 0.4)),
    m("external-obliques", "External obliques", "Trunk", "synergist", "Turn the trunk with the hips; the left side works most, turning the chest to the right as the shoulder follows.", HELD(0.65, 0.3), HELD(0.45, 0.3)),
    m("internal-obliques", "Internal obliques", "Trunk", "synergist", "Turn the trunk with the external oblique of the other side.", HELD(0.45, 0.3), HELD(0.6, 0.3)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Keeps the hips from sagging off the wall.", HELD(0.5, 0.3)),
    ...arms(0.85),
  ],
);

export const dropKnee = climb(
  "drop-knee",
  "Drop knee",
  5000,
  BEHIND_LEFT,
  "Also called the Egyptian. Both feet stay on, pushing apart, while the right knee turns in and down until that hip is against the wall. It loads the inner side of a deeply bent, twisted knee; here it is shown shallow, on a vertical wall.",
  phases("drop", "return"),
  [
    m("gluteus-minimus", "Gluteus minimus", "Hips", "prime-mover", "Right: turns the thigh in, which is what drops the knee.", HELD(0.3, 0.2), HELD(0.8, 0.2)),
    m("gluteus-medius", "Gluteus medius", "Hips", "prime-mover", "Right: its front fibres turn the thigh in and press the foot outward.", HELD(0.45, 0.3), HELD(0.85, 0.3)),
    m("adductor-magnus", "Adductor magnus", "Hips", "synergist", "Keeps both feet pressing on their holds as the hips turn between them.", HELD(0.55, 0.25), HELD(0.6, 0.25)),
    m("adductor-longus", "Adductor longus", "Hips", "synergist", "Left: draws the outer leg in against the push of the other.", HELD(0.55, 0.25), HELD(0.4, 0.25)),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "prime-mover", "Pushes the feet apart from the bent knees; lengthened in the dropped one.", HELD(0.65, 0.4), HELD(0.8, 0.4), undefined, HELD(0.55, 0.2)),
    m("vastus-medialis", "Vastus medialis", "Legs", "synergist", "Right: steadies the dropped knee's inner side.", HELD(0.55, 0.4), HELD(0.8, 0.4), undefined, HELD(0.55, 0.2)),
    m("biceps-femoris", "Biceps femoris", "Legs", "synergist", "Right: holds the bent knee and draws the hips in toward the foot.", HELD(0.3, 0.25), HELD(0.6, 0.25)),
    m("soleus", "Soleus", "Legs", "synergist", "Holds the heels up under the weight.", HELD(0.55, 0.4), HELD(0.7, 0.4)),
    m("fibularis", "Fibularis longus and brevis", "Legs", "stabiliser", "Right: keeps the foot on its outside edge.", HELD(0.3, 0.3), HELD(0.65, 0.3)),
    m("external-obliques", "External obliques", "Trunk", "synergist", "Turn the trunk against the hips as the hand reaches.", HELD(0.7, 0.3), HELD(0.5, 0.3)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Keeps the body close under the hands.", HELD(0.5, 0.3)),
    ...arms(0.8),
  ],
);

const STAND_UP = t([0, 0.3], [0.14, 0.2], [0.2, 0.45], [0.28, 0.85], [0.36, 1], [0.44, 0.65], [0.58, 0.6], [0.66, 0.95], [0.74, 0.8], [0.82, 0.4], [0.88, 0.2], [1, 0.3]);
const PUSH_OFF = t([0, 0.4], [0.14, 0.8], [0.24, 0.7], [0.31, 0.6], [0.36, 0.1], [0.64, 0.1], [0.7, 0.4], [0.86, 0.8], [1, 0.4]);
const STEP_UP = t([0, 0.2], [0.05, 0.4], [0.13, 0.95], [0.2, 0.4], [0.3, 0.2], [0.7, 0.2], [0.8, 0.4], [0.87, 0.85], [0.95, 0.4], [1, 0.2]);
const HIGH_HIP = t([0, 0.15], [0.12, 0.6], [0.2, 0.85], [0.3, 0.75], [0.42, 0.15], [0.58, 0.15], [0.7, 0.75], [0.8, 0.85], [0.9, 0.5], [1, 0.15]);

export const rockOver = climb(
  "rock-over",
  "Rock-over",
  5600,
  BEHIND_LEFT,
  "The right foot goes up high, the hips move across until they are over it, and that leg stands the body up. The arms only steer: pulling before the weight is over the foot is what makes it hard.",
  [
    { name: "step up", t0: 0, t1: 0.18 },
    { name: "rock over", t0: 0.18, t1: 0.32 },
    { name: "stand", t0: 0.32, t1: 0.46 },
    { name: "hold", t0: 0.46, t1: 0.58 },
    { name: "lower", t0: 0.58, t1: 1 },
  ],
  [
    m("gluteus-maximus", "Gluteus maximus", "Hips", "prime-mover", "Right: opens the deeply bent hip to stand up; long while the foot is high.", PUSH_OFF, STAND_UP, undefined, HIGH_HIP),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "prime-mover", "Right: straightens the high knee under the whole body.", scale(PUSH_OFF, 0.8), STAND_UP, undefined, scale(HIGH_HIP, 0.7)),
    m("vastus-medialis", "Vastus medialis", "Legs", "prime-mover", "Right: the high knee, with the other vasti.", scale(PUSH_OFF, 0.75), scale(STAND_UP, 0.95), undefined, scale(HIGH_HIP, 0.7)),
    m("rectus-femoris", "Rectus femoris", "Legs", "synergist", "Right: lifts the knee to the high hold, then helps straighten it.", scale(PUSH_OFF, 0.5), STEP_UP),
    m("adductor-magnus", "Adductor magnus", "Hips", "synergist", "Right: helps open the hip from its deepest bend.", scale(PUSH_OFF, 0.5), scale(STAND_UP, 0.8), undefined, scale(HIGH_HIP, 0.7)),
    m("gluteus-medius", "Gluteus medius", "Hips", "synergist", "Right: carries the pelvis across and holds it level over the foot.", scale(PUSH_OFF, 0.5), scale(STAND_UP, 0.85)),
    m("biceps-femoris", "Biceps femoris", "Legs", "synergist", "Right: pulls the hips in over the foot and opens the hip.", scale(PUSH_OFF, 0.4), scale(STAND_UP, 0.65)),
    m("soleus", "Soleus", "Legs", "synergist", "Left: pushes off to start the shift. Right: holds the heel under the weight.", PUSH_OFF, scale(STAND_UP, 0.8)),
    m("gastrocnemius-medial", "Gastrocnemius (medial)", "Legs", "synergist", "Left: the push off the lower foot.", PUSH_OFF, scale(STAND_UP, 0.6)),
    m("erector-spinae", "Erector spinae", "Trunk", "stabiliser", "Keeps the back long as the body moves over the foot.", HELD(0.5, 0.35)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Lifts the pelvis for the high step and keeps it close to the wall.", STEP_UP),
    ...arms(0.7),
  ],
);

const HOOK = t([0, 0.15], [0.12, 0.3], [0.2, 0.65], [0.3, 1], [0.44, 0.95], [0.58, 0.95], [0.72, 0.9], [0.8, 0.6], [0.88, 0.3], [1, 0.15]);
const HOOK_LIFT = t([0, 0.2], [0.06, 0.4], [0.14, 0.95], [0.2, 0.6], [0.3, 0.35], [0.7, 0.35], [0.8, 0.6], [0.87, 0.9], [0.95, 0.4], [1, 0.2]);

export const heelHook = climb(
  "heel-hook",
  "Heel hook",
  5600,
  BEHIND_RIGHT,
  "The back of the right heel set on a hold at hip height and pulled on like a third hand, which draws the hips up toward it and takes weight off the arms while the hand reaches.",
  [
    { name: "set the heel", t0: 0, t1: 0.2 },
    { name: "pull", t0: 0.2, t1: 0.33 },
    { name: "reach", t0: 0.33, t1: 0.46 },
    { name: "hold", t0: 0.46, t1: 0.58 },
    { name: "return", t0: 0.58, t1: 1 },
  ],
  [
    m("biceps-femoris", "Biceps femoris", "Hamstrings", "prime-mover", "Right: bends the knee against the hold, pulling the hips to the heel. The leg is turned out, so this outer hamstring takes the most.", FLAT(0.2), HOOK),
    m("semitendinosus", "Semitendinosus", "Hamstrings", "prime-mover", "Right: pulls on the heel with biceps femoris.", FLAT(0.2), scale(HOOK, 0.85)),
    m("semimembranosus", "Semimembranosus", "Hamstrings", "synergist", "Right: pulls on the heel with the other hamstrings.", FLAT(0.2), scale(HOOK, 0.8)),
    m("gluteus-maximus", "Gluteus maximus", "Hips", "synergist", "Right: presses the heel down into the hold. Left: straightens the standing hip.", HELD(0.5, 0.3), scale(HOOK, 0.8)),
    m("gluteus-medius", "Gluteus medius", "Hips", "synergist", "Right: holds the raised leg out to the side.", HELD(0.4, 0.3), HOOK_LIFT),
    m("rectus-femoris", "Rectus femoris", "Legs", "synergist", "Right: lifts the leg to the hold.", HELD(0.4, 0.3), HOOK_LIFT),
    m("gastrocnemius-lateral", "Gastrocnemius (lateral)", "Legs", "synergist", "Right: helps the hamstrings bend the knee.", HELD(0.5, 0.4), scale(HOOK, 0.6)),
    m("tibialis-anterior", "Tibialis anterior", "Legs", "synergist", "Right: draws the toes up, which sets the heel.", FLAT(0.15), scale(HOOK, 0.8)),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "synergist", "Left: straightens the standing knee as the hips rise.", HELD(0.7, 0.4), FLAT(0.15)),
    m("soleus", "Soleus", "Legs", "synergist", "Left: holds the heel level under the weight.", HELD(0.75, 0.4), FLAT(0.1)),
    m("external-obliques", "External obliques", "Trunk", "synergist", "Right: draws the ribs and the raised hip together.", HELD(0.4, 0.3), HELD(0.65, 0.3)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "synergist", "Lifts the pelvis so the heel can come up, then holds it.", HELD(0.6, 0.3)),
    ...arms(0.65),
  ],
);

// Foot swap: the left foot bears the weight to t 0.26, both to 0.42, the right to 0.76, both to 0.92.
const LEFT_BEARS = t([0, 0.9], [0.2, 0.95], [0.3, 0.65], [0.42, 0.2], [0.5, 0.1], [0.68, 0.1], [0.77, 0.25], [0.86, 0.6], [0.93, 0.85], [1, 0.9]);
const RIGHT_BEARS = t([0, 0.1], [0.18, 0.1], [0.27, 0.25], [0.36, 0.6], [0.43, 0.85], [0.6, 0.95], [0.76, 0.85], [0.86, 0.5], [0.92, 0.2], [1, 0.1]);
const LEFT_LIFTS = t([0, 0.15], [0.4, 0.2], [0.48, 0.8], [0.58, 0.35], [0.68, 0.75], [0.77, 0.2], [1, 0.15]);
const RIGHT_LIFTS = t([0, 0.4], [0.08, 0.35], [0.18, 0.8], [0.27, 0.2], [0.88, 0.15], [0.93, 0.45], [0.97, 0.7], [1, 0.4]);

export const footSwap = climb(
  "foot-swap",
  "Foot swap",
  5600,
  BEHIND_LEFT,
  "One foothold passed from one foot to the other: the free foot is set beside the standing one, the weight moves across, and only then does the first foot leave. Both feet sharing the hold is a foot match.",
  [
    { name: "left foot on", t0: 0, t1: 0.26 },
    { name: "match", t0: 0.26, t1: 0.42 },
    { name: "right foot on", t0: 0.42, t1: 0.76 },
    { name: "match", t0: 0.76, t1: 0.92 },
    { name: "left foot on", t0: 0.92, t1: 1 },
  ],
  [
    m("soleus", "Soleus", "Calves", "prime-mover", "Holds the heel still under the weight, on whichever foot is standing; a steady heel is what keeps the swap quiet.", LEFT_BEARS, RIGHT_BEARS),
    m("gastrocnemius-medial", "Gastrocnemius (medial)", "Calves", "synergist", "The standing calf, with soleus.", scale(LEFT_BEARS, 0.8), scale(RIGHT_BEARS, 0.8)),
    m("gastrocnemius-lateral", "Gastrocnemius (lateral)", "Calves", "synergist", "The standing calf, with soleus.", scale(LEFT_BEARS, 0.75), scale(RIGHT_BEARS, 0.75)),
    m("fibularis", "Fibularis longus and brevis", "Calves", "stabiliser", "Steadies the standing ankle from the outside.", scale(LEFT_BEARS, 0.6), scale(RIGHT_BEARS, 0.6)),
    m("tibialis-anterior", "Tibialis anterior", "Calves", "synergist", "Lifts the free foot's toes clear so it comes down on the hold, not onto it.", LEFT_LIFTS, RIGHT_LIFTS),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "prime-mover", "Holds the standing knee, bent, under the body.", scale(LEFT_BEARS, 0.85), scale(RIGHT_BEARS, 0.85)),
    m("vastus-medialis", "Vastus medialis", "Legs", "synergist", "The standing knee, with the other vasti.", scale(LEFT_BEARS, 0.8), scale(RIGHT_BEARS, 0.8)),
    m("rectus-femoris", "Rectus femoris", "Legs", "synergist", "Lifts the free foot to the hold.", LEFT_LIFTS, RIGHT_LIFTS),
    m("gluteus-medius", "Gluteus medius", "Hips", "synergist", "Keeps the pelvis level as the weight moves from foot to foot.", scale(LEFT_BEARS, 0.75), scale(RIGHT_BEARS, 0.75)),
    m("gluteus-maximus", "Gluteus maximus", "Hips", "synergist", "Holds the standing hip.", scale(LEFT_BEARS, 0.6), scale(RIGHT_BEARS, 0.6)),
    m("adductor-longus", "Adductor longus", "Hips", "synergist", "Draws the free leg in to the shared hold.", LEFT_LIFTS, RIGHT_LIFTS),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Keeps the hips from swinging as the feet change.", FLAT(0.45)),
    m("forearm-flexors", "Forearm flexors", "Arms", "synergist", "Hold on with both hands, a little harder while the feet share the hold.", t([0, 0.55], [0.3, 0.7], [0.45, 0.6], [0.6, 0.55], [0.84, 0.7], [1, 0.55])),
    m("forearm-extensors", "Forearm extensors", "Arms", "stabiliser", "Steady the wrists behind the grip.", FLAT(0.35)),
    m("latissimus-dorsi", "Latissimus dorsi", "Arms", "stabiliser", "Holds the body in to the wall, the arms long.", FLAT(0.4)),
    m("biceps-brachii", "Biceps brachii", "Arms", "stabiliser", "Takes a little weight while the feet change.", t([0, 0.3], [0.3, 0.45], [0.5, 0.35], [0.84, 0.45], [1, 0.3])),
    m("lower-trapezius", "Lower trapezius", "Arms", "stabiliser", "Holds the shoulder blades down under the hanging arms.", FLAT(0.4)),
  ],
);
