import type { CurvePoint, Exercise, MuscleActivation } from "./types";
import { climbingWall } from "./climbing-wall";

// Climbing movements (owner, 2026-12-24), designed (tools/myo/designed_clip.py's CLIMBS) because no free capture has
// one. Each is one move on a vertical wall and the way back, so the loop is continuous; where one hand reaches, it is the
// right. The holds are src/lib/holds.json. Activation is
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

const climb = (slug: Parameters<typeof climbingWall>[0], name: string, durationMs: number, camera: Exercise["camera"], disclaimer: string, phases: Exercise["phases"], muscles: MuscleActivation[], height?: number): Exercise => ({
  slug,
  category: "Climbing",
  name,
  durationMs,
  anchor: "free",
  native: { clip: `/models/clips/${slug}.glb` },
  scenery: climbingWall(slug, height),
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
  "Also called the Egyptian. Both feet stay on, pushing apart, while the right knee turns in past the front of the body and drops until that hip is against the wall. It loads the inner side of a deeply bent, twisted knee; here it is shown shallow, on a vertical wall.",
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

/** Both hands staying on all the way through; `pull` is how much of the weight is theirs. */
const hanging = (pull = 1, curve: CurvePoint[] = FLAT(0.5)): MuscleActivation[] => [
  m("forearm-flexors", "Forearm flexors", "Arms", "synergist", "Keep the fingers closed on the holds.", scale(curve, 1.2 * pull)),
  m("forearm-extensors", "Forearm extensors", "Arms", "stabiliser", "Steady the wrists behind the grip.", scale(curve, 0.7 * pull)),
  m("latissimus-dorsi", "Latissimus dorsi", "Arms", "stabiliser", "Holds the body in to the wall.", scale(curve, 0.9 * pull)),
  m("biceps-brachii", "Biceps brachii", "Arms", "stabiliser", "Keeps the elbows from opening as the feet move.", scale(curve, 0.7 * pull)),
  m("lower-trapezius", "Lower trapezius", "Arms", "stabiliser", "Holds the shoulder blades down under the raised arms.", scale(curve, 0.8 * pull)),
];

// Two steps up and two down: the right foot steps at t 0.05-0.18, that leg pushes to 0.31, the left follows to 0.38 and
// both stand up to 0.46; held to 0.6, then the same way back.
const STEP_PHASES = [
  { name: "right foot up", t0: 0, t1: 0.18 },
  { name: "left foot up", t0: 0.18, t1: 0.38 },
  { name: "stand", t0: 0.38, t1: 0.6 },
  { name: "step down", t0: 0.6, t1: 1 },
];
const LEFT_STANDS = t([0, 0.55], [0.06, 0.9], [0.18, 0.7], [0.25, 0.35], [0.32, 0.1], [0.4, 0.75], [0.46, 0.6], [0.6, 0.6], [0.67, 0.75], [0.73, 0.1], [0.78, 0.35], [0.84, 0.7], [0.95, 0.9], [1, 0.55]);
const RIGHT_STANDS = t([0, 0.55], [0.07, 0.1], [0.17, 0.2], [0.25, 0.8], [0.32, 1], [0.4, 0.75], [0.46, 0.6], [0.6, 0.6], [0.67, 0.75], [0.73, 1], [0.78, 0.8], [0.85, 0.2], [0.94, 0.1], [1, 0.55]);
const LEFT_STEPS = t([0, 0.15], [0.25, 0.2], [0.31, 0.8], [0.38, 0.25], [0.67, 0.25], [0.73, 0.7], [0.78, 0.2], [1, 0.15]);
const RIGHT_STEPS = t([0, 0.15], [0.05, 0.3], [0.12, 0.8], [0.18, 0.25], [0.84, 0.25], [0.89, 0.7], [0.95, 0.3], [1, 0.15]);

export const edging = climb(
  "edging",
  "Edging",
  6000,
  BEHIND_LEFT,
  "The foot turned out and its inside edge, under the big toe, set on a hold only a finger wide; the heel stays level and still while the leg stands up on it. On the outside edge the hip turns in instead, as in the backstep.",
  STEP_PHASES,
  [
    m("soleus", "Soleus", "Calves", "prime-mover", "Holds the heel level against the whole weight on the front of the foot. When it tires the heel starts to shake.", LEFT_STANDS, RIGHT_STANDS),
    m("gastrocnemius-medial", "Gastrocnemius (medial)", "Calves", "synergist", "The calf with soleus, more so as the knee straightens.", scale(LEFT_STANDS, 0.85), scale(RIGHT_STANDS, 0.85)),
    m("gastrocnemius-lateral", "Gastrocnemius (lateral)", "Calves", "synergist", "The calf with soleus.", scale(LEFT_STANDS, 0.75), scale(RIGHT_STANDS, 0.75)),
    m("fibularis", "Fibularis longus and brevis", "Calves", "synergist", "Presses the big-toe side of the foot down onto the edge.", scale(LEFT_STANDS, 0.8), scale(RIGHT_STANDS, 0.8)),
    m("tibialis-anterior", "Tibialis anterior", "Calves", "synergist", "Lifts the toes clear as the foot steps up, and steadies the arch on the edge.", LEFT_STEPS, RIGHT_STEPS),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "prime-mover", "Straightens the knee to stand up on the edge.", scale(LEFT_STANDS, 0.9), scale(RIGHT_STANDS, 0.9)),
    m("vastus-medialis", "Vastus medialis", "Legs", "synergist", "The knee, with the other vasti.", scale(LEFT_STANDS, 0.85), scale(RIGHT_STANDS, 0.85)),
    m("gluteus-maximus", "Gluteus maximus", "Hips", "synergist", "Opens the hip and keeps the leg turned out.", scale(LEFT_STANDS, 0.75), scale(RIGHT_STANDS, 0.75)),
    m("gluteus-medius", "Gluteus medius", "Hips", "synergist", "Carries the pelvis over the standing foot; its back fibres hold the leg turned out.", scale(LEFT_STANDS, 0.75), scale(RIGHT_STANDS, 0.75)),
    m("rectus-femoris", "Rectus femoris", "Legs", "synergist", "Lifts the foot to the next edge.", LEFT_STEPS, RIGHT_STEPS),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Keeps the hips close to the wall, over the feet.", FLAT(0.45)),
    ...hanging(0.8),
  ],
);

export const smearing = climb(
  "smearing",
  "Smearing",
  6000,
  { position: [2.7, 1.6, -1.9], target: [0, 1.15, 0.15] },
  "No footholds: the sole pressed flat on the wall, the heel low and the hips held away from it so the push goes into the wall and the rubber grips. Shown on a vertical wall with good handholds; on a slab the feet can hold with hardly any pull from the hands.",
  STEP_PHASES,
  [
    m("vastus-lateralis", "Vastus lateralis", "Legs", "prime-mover", "Presses the foot into the wall as it straightens the knee.", LEFT_STANDS, RIGHT_STANDS),
    m("vastus-medialis", "Vastus medialis", "Legs", "prime-mover", "Presses the foot into the wall, with the other vasti.", scale(LEFT_STANDS, 0.95), scale(RIGHT_STANDS, 0.95)),
    m("gluteus-maximus", "Gluteus maximus", "Hips", "prime-mover", "Pushes the leg into the wall from the hip.", scale(LEFT_STANDS, 0.9), scale(RIGHT_STANDS, 0.9)),
    m("soleus", "Soleus", "Calves", "synergist", "Presses the ball of the foot on; lengthened, with the heel dropped low.", scale(LEFT_STANDS, 0.8), scale(RIGHT_STANDS, 0.8), scale(LEFT_STANDS, 0.7), scale(RIGHT_STANDS, 0.7)),
    m("gastrocnemius-medial", "Gastrocnemius (medial)", "Calves", "synergist", "The calf with soleus, lengthened by the low heel.", scale(LEFT_STANDS, 0.65), scale(RIGHT_STANDS, 0.65), scale(LEFT_STANDS, 0.5), scale(RIGHT_STANDS, 0.5)),
    m("tibialis-anterior", "Tibialis anterior", "Calves", "synergist", "Draws the toes up so the whole sole meets the wall.", LEFT_STEPS, RIGHT_STEPS),
    m("rectus-femoris", "Rectus femoris", "Legs", "synergist", "Lifts the foot up the wall.", LEFT_STEPS, RIGHT_STEPS),
    m("biceps-femoris", "Biceps femoris", "Legs", "synergist", "Helps the hip push the foot in.", scale(LEFT_STANDS, 0.5), scale(RIGHT_STANDS, 0.5)),
    m("erector-spinae", "Erector spinae", "Trunk", "stabiliser", "Holds the back straight with the hips out from the wall.", FLAT(0.55)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Braces the trunk between the pull of the hands and the push of the feet.", FLAT(0.4)),
    ...hanging(1.4),
  ],
);

export const toeHook = climb(
  "toe-hook",
  "Toe hook",
  5600,
  BEHIND_RIGHT,
  "The top of the right forefoot hooked round the far side of a hold with the toes drawn up, so that the leg can pull. It is used most on overhangs and corners, to stop the feet cutting loose; it is shown on a vertical wall so the hook can be seen.",
  [
    { name: "set the toe", t0: 0, t1: 0.22 },
    { name: "pull", t0: 0.22, t1: 0.33 },
    { name: "reach", t0: 0.33, t1: 0.46 },
    { name: "hold", t0: 0.46, t1: 0.58 },
    { name: "return", t0: 0.58, t1: 1 },
  ],
  [
    m("tibialis-anterior", "Tibialis anterior", "Legs", "prime-mover", "Right: draws the toes up toward the shin and holds them there. The hook lasts only as long as this muscle does.", FLAT(0.15), HOOK),
    m("adductor-longus", "Adductor longus", "Hips", "prime-mover", "Right: pulls the leg back toward the body, and so the body toward the hold.", FLAT(0.2), scale(HOOK, 0.85)),
    m("adductor-magnus", "Adductor magnus", "Hips", "synergist", "Right: draws the leg in with the other adductors.", FLAT(0.2), scale(HOOK, 0.8)),
    m("gracilis", "Gracilis", "Hips", "synergist", "Right: draws the whole leg in, from the pelvis to below the knee.", FLAT(0.15), scale(HOOK, 0.75)),
    m("rectus-femoris", "Rectus femoris", "Legs", "synergist", "Right: lifts the leg to the hold and keeps the knee firm for the hook.", HELD(0.4, 0.3), HOOK_LIFT),
    m("pectineus", "Pectineus", "Hips", "synergist", "Right: lifts the thigh and draws it in.", FLAT(0.15), scale(HOOK, 0.7)),
    m("gluteus-medius", "Gluteus medius", "Hips", "synergist", "Right: swings the leg out to the hold. Left: steadies the pelvis over the standing foot.", HELD(0.55, 0.35), t([0, 0.25], [0.12, 0.85], [0.22, 0.4], [0.3, 0.2], [0.72, 0.2], [0.8, 0.4], [0.9, 0.75], [1, 0.25])),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "synergist", "Left: straightens the standing knee as the hips move across.", HELD(0.7, 0.4), FLAT(0.3)),
    m("soleus", "Soleus", "Legs", "synergist", "Left: holds the heel level under the weight.", HELD(0.75, 0.4), FLAT(0.1)),
    m("external-obliques", "External obliques", "Trunk", "synergist", "Right: draws the ribs and the hooked leg together.", HELD(0.4, 0.3), HELD(0.7, 0.3)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "synergist", "Keeps the hips from swinging away from the wall.", HELD(0.65, 0.3)),
    ...arms(0.8),
  ],
);

// Deadpoint: sink 0.09-0.24, drive to 0.34, the hand off at 0.30 and on at 0.38, held to 0.6, lowered to 0.85.
const DRIVE = t([0, 0.4], [0.1, 0.35], [0.2, 0.6], [0.25, 0.75], [0.3, 1], [0.35, 0.8], [0.39, 0.35], [0.46, 0.5], [0.6, 0.5], [0.72, 0.6], [0.86, 0.5], [1, 0.4]);
const SNATCH_LEFT = t([0, 0.4], [0.2, 0.55], [0.26, 0.85], [0.33, 1], [0.38, 0.75], [0.46, 0.7], [0.6, 0.6], [0.67, 0.75], [0.84, 0.75], [0.9, 0.5], [1, 0.4]);
const SNATCH_RIGHT = t([0, 0.4], [0.2, 0.55], [0.25, 0.85], [0.29, 0.8], [0.32, 0.2], [0.37, 0.4], [0.41, 0.9], [0.5, 0.65], [0.6, 0.6], [0.67, 0.45], [0.7, 0.15], [0.83, 0.2], [0.87, 0.5], [1, 0.4]);
const CATCH = t([0, 0.6], [0.24, 0.75], [0.29, 0.7], [0.31, 0.1], [0.36, 0.15], [0.39, 1], [0.48, 0.8], [0.64, 0.7], [0.69, 0.1], [0.83, 0.15], [0.86, 0.65], [1, 0.6]);
const LONG_SINK = t([0, 0.4], [0.1, 0.35], [0.2, 0.75], [0.25, 0.75], [0.31, 0.2], [1, 0.4]);

export const deadpoint = climb(
  "deadpoint",
  "Deadpoint",
  4600,
  BEHIND_LEFT,
  "A small, controlled throw with both feet staying on. The body sinks on long arms, the legs drive it up and in, and the hand takes the next hold at the very top of the movement, when for an instant the body neither rises nor falls.",
  [
    { name: "sink", t0: 0, t1: 0.24 },
    { name: "drive", t0: 0.24, t1: 0.34 },
    { name: "catch", t0: 0.34, t1: 0.42 },
    { name: "hold", t0: 0.42, t1: 0.6 },
    { name: "lower", t0: 0.6, t1: 1 },
  ],
  [
    m("vastus-lateralis", "Vastus lateralis", "Legs", "prime-mover", "Drives the body up from the sink by straightening the knees.", DRIVE),
    m("vastus-medialis", "Vastus medialis", "Legs", "prime-mover", "The knees, with the other vasti.", scale(DRIVE, 0.95)),
    m("gluteus-maximus", "Gluteus maximus", "Hips", "prime-mover", "Opens the hips and sends them up and in to the wall.", scale(DRIVE, 0.95)),
    m("soleus", "Soleus", "Legs", "synergist", "Finishes the push off the toes.", scale(DRIVE, 0.85)),
    m("gastrocnemius-medial", "Gastrocnemius (medial)", "Legs", "synergist", "Finishes the push with soleus.", scale(DRIVE, 0.8)),
    m("latissimus-dorsi", "Latissimus dorsi", "Pull", "prime-mover", "Both pull as the legs drive; the left keeps the body in while the right hand is off. Long in the sink.", SNATCH_LEFT, SNATCH_RIGHT, LONG_SINK, LONG_SINK),
    m("teres-major", "Teres major", "Pull", "synergist", "Pulls with the lat.", scale(SNATCH_LEFT, 0.8), scale(SNATCH_RIGHT, 0.8)),
    m("biceps-brachii", "Biceps brachii", "Arms", "synergist", "Left: draws the chest in as the right hand flies.", scale(SNATCH_LEFT, 0.85), scale(SNATCH_RIGHT, 0.75)),
    m("brachialis", "Brachialis", "Arms", "synergist", "Elbow flexion under the biceps.", scale(SNATCH_LEFT, 0.85), scale(SNATCH_RIGHT, 0.75)),
    m("forearm-flexors", "Forearm flexors", "Arms", "prime-mover", "Right: close on the hold in the instant it is still. Left: hold both hands' share until then.", scale(SNATCH_LEFT, 1), CATCH),
    m("forearm-extensors", "Forearm extensors", "Arms", "stabiliser", "Steady the wrists behind the grip.", scale(SNATCH_LEFT, 0.6), scale(CATCH, 0.6)),
    m("anterior-deltoid", "Anterior deltoid", "Shoulders", "synergist", "Right: throws the arm up to the hold.", FLAT(0.15), t([0, 0.2], [0.28, 0.25], [0.34, 0.9], [0.4, 0.45], [0.62, 0.35], [0.76, 0.5], [0.86, 0.2], [1, 0.2])),
    m("infraspinatus", "Infraspinatus", "Shoulders", "stabiliser", "Keeps the shoulder joint centred as the hand takes the load.", scale(SNATCH_LEFT, 0.7), scale(CATCH, 0.7)),
    m("lower-trapezius", "Lower trapezius", "Shoulders", "stabiliser", "Sets the shoulder blades down before the pull and at the catch.", scale(SNATCH_LEFT, 0.75), scale(SNATCH_RIGHT, 0.75)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "synergist", "Keeps the hips in and the feet on as the body stops.", t([0, 0.3], [0.2, 0.35], [0.3, 0.6], [0.39, 0.9], [0.48, 0.55], [0.7, 0.5], [1, 0.3])),
  ],
);

// Dyno: sink to 0.16, drive to 0.235, off the wall to 0.30, the swing to 0.52, feet on by 0.62, then down to 1.
const JUMP = t([0, 0.4], [0.08, 0.35], [0.14, 0.65], [0.17, 0.85], [0.21, 1], [0.24, 0.5], [0.27, 0.1], [0.5, 0.1], [0.58, 0.25], [0.66, 0.5], [0.8, 0.55], [0.9, 0.6], [1, 0.4]);
const LAUNCH = [[0, 0.4], [0.12, 0.55], [0.17, 0.8], [0.21, 1], [0.24, 0.35], [0.28, 0.25], [0.31, 0.95], [0.38, 1], [0.46, 0.85], [0.55, 0.8]] as [number, number][];
const DYNO_LEFT = t(...LAUNCH, [0.62, 0.6], [0.64, 0.2], [0.71, 0.2], [0.75, 0.7], [0.83, 0.7], [0.9, 0.45], [1, 0.4]);
const DYNO_RIGHT = t(...LAUNCH, [0.63, 0.8], [0.72, 0.85], [0.75, 0.25], [0.81, 0.2], [0.85, 0.5], [1, 0.4]);
const GRAB = [[0, 0.65], [0.19, 0.8], [0.215, 0.1], [0.28, 0.15], [0.305, 1], [0.4, 1], [0.55, 0.8]] as [number, number][];
const GRAB_LEFT = t(...GRAB, [0.61, 0.7], [0.63, 0.1], [0.71, 0.15], [0.74, 0.85], [0.85, 0.7], [1, 0.65]);
const GRAB_RIGHT = t(...GRAB, [0.72, 0.9], [0.74, 0.1], [0.81, 0.15], [0.84, 0.7], [1, 0.65]);
const SWING = t([0, 0.3], [0.2, 0.45], [0.26, 0.6], [0.31, 0.85], [0.37, 1], [0.46, 0.85], [0.56, 0.75], [0.64, 0.45], [1, 0.3]);

export const dyno = climb(
  "dyno",
  "Dyno",
  7000,
  { position: [2.9, 1.9, -2.5], target: [0, 1.55, 0.2] },
  "A jump between holds: for a moment nothing touches the wall. The legs do most of the throwing and the arms steer it; the grip and the trunk then have to stop the swing. Both hands land together here, and the climber steps back down to begin again.",
  [
    { name: "sink", t0: 0, t1: 0.16 },
    { name: "drive", t0: 0.16, t1: 0.235 },
    { name: "in the air", t0: 0.235, t1: 0.3 },
    { name: "catch and swing", t0: 0.3, t1: 0.52 },
    { name: "feet on", t0: 0.52, t1: 0.62 },
    { name: "climb down", t0: 0.62, t1: 1 },
  ],
  [
    m("vastus-lateralis", "Vastus lateralis", "Legs", "prime-mover", "Throws the body upward by straightening the knees.", JUMP),
    m("vastus-medialis", "Vastus medialis", "Legs", "prime-mover", "The knees, with the other vasti.", scale(JUMP, 0.95)),
    m("gluteus-maximus", "Gluteus maximus", "Hips", "prime-mover", "Opens the hips hard; the largest push of the jump.", JUMP),
    m("soleus", "Soleus", "Legs", "synergist", "The last push off the toes.", scale(JUMP, 0.9)),
    m("gastrocnemius-medial", "Gastrocnemius (medial)", "Legs", "synergist", "The last push off the toes, with soleus.", scale(JUMP, 0.9)),
    m("latissimus-dorsi", "Latissimus dorsi", "Pull", "prime-mover", "Pulls through the launch, then takes the weight at the catch.", DYNO_LEFT, DYNO_RIGHT),
    m("teres-major", "Teres major", "Pull", "synergist", "Pulls and catches with the lat.", scale(DYNO_LEFT, 0.85), scale(DYNO_RIGHT, 0.85)),
    m("biceps-brachii", "Biceps brachii", "Arms", "synergist", "Pulls in the launch; at the catch it keeps the elbows from being jerked straight.", scale(DYNO_LEFT, 0.85), scale(DYNO_RIGHT, 0.85)),
    m("brachialis", "Brachialis", "Arms", "synergist", "Elbow flexion under the biceps.", scale(DYNO_LEFT, 0.85), scale(DYNO_RIGHT, 0.85)),
    m("forearm-flexors", "Forearm flexors", "Arms", "prime-mover", "Close on the high holds and hold against the whole falling, swinging body.", GRAB_LEFT, GRAB_RIGHT),
    m("forearm-extensors", "Forearm extensors", "Arms", "stabiliser", "Steady the wrists behind the grip.", scale(GRAB_LEFT, 0.6), scale(GRAB_RIGHT, 0.6)),
    m("lower-trapezius", "Lower trapezius", "Shoulders", "stabiliser", "Holds the shoulder blades down as the arms take the catch.", scale(DYNO_LEFT, 0.8), scale(DYNO_RIGHT, 0.8)),
    m("infraspinatus", "Infraspinatus", "Shoulders", "stabiliser", "Keeps the shoulder joints centred under the catch.", scale(GRAB_LEFT, 0.7), scale(GRAB_RIGHT, 0.7)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "prime-mover", "Stops the swing and brings the feet back to the wall.", SWING),
    m("external-obliques", "External obliques", "Trunk", "synergist", "Keep the body from turning as it swings.", scale(SWING, 0.8)),
    m("rectus-femoris", "Rectus femoris", "Legs", "synergist", "Helps the drive, then lifts the feet back onto the wall.", t([0, 0.3], [0.21, 0.7], [0.27, 0.2], [0.44, 0.5], [0.54, 0.75], [0.62, 0.35], [1, 0.3])),
  ],
);

// Campus: pull from 0.05, right hand 0.15-0.24, left 0.32-0.42, hang to 0.58, left down 0.66-0.76, right 0.82-0.92.
const CAMPUS_LEFT = t([0, 0.45], [0.05, 0.6], [0.13, 0.95], [0.2, 1], [0.27, 0.9], [0.32, 0.8], [0.35, 0.15], [0.4, 0.3], [0.45, 0.7], [0.52, 0.5], [0.58, 0.5], [0.64, 0.8], [0.68, 0.15], [0.74, 0.25], [0.79, 0.85], [0.9, 0.9], [0.96, 0.6], [1, 0.45]);
const CAMPUS_RIGHT = t([0, 0.45], [0.05, 0.6], [0.13, 0.9], [0.17, 0.15], [0.22, 0.3], [0.28, 0.85], [0.37, 1], [0.44, 0.7], [0.52, 0.5], [0.58, 0.5], [0.66, 0.95], [0.75, 0.9], [0.81, 0.75], [0.84, 0.15], [0.9, 0.25], [0.95, 0.6], [1, 0.45]);
const CAMPUS_BRACE = t([0, 0.4], [0.15, 0.7], [0.37, 0.75], [0.5, 0.5], [0.58, 0.5], [0.71, 0.75], [0.87, 0.75], [1, 0.4]);

export const campus = climb(
  "campus",
  "Campus",
  6000,
  { position: [2.4, 1.8, -2.6], target: [0, 1.5, 0.2] },
  "Moving on the hands alone, the legs hanging free: up one pair of holds, one hand at a time, and down again. While a hand is off, the other arm holds the whole body. It is hard on the fingers and elbows, and is usually left until a climber has some years of training.",
  [
    { name: "pull", t0: 0, t1: 0.15 },
    { name: "right hand up", t0: 0.15, t1: 0.25 },
    { name: "left hand up", t0: 0.25, t1: 0.43 },
    { name: "hang", t0: 0.43, t1: 0.58 },
    { name: "left hand down", t0: 0.58, t1: 0.77 },
    { name: "right hand down", t0: 0.77, t1: 1 },
  ],
  [
    m("latissimus-dorsi", "Latissimus dorsi", "Pull", "prime-mover", "Pulls the body up, then holds it on one arm while the other hand moves.", CAMPUS_LEFT, CAMPUS_RIGHT),
    m("teres-major", "Teres major", "Pull", "synergist", "Pulls with the lat.", scale(CAMPUS_LEFT, 0.85), scale(CAMPUS_RIGHT, 0.85)),
    m("posterior-deltoid", "Posterior deltoid", "Shoulders", "synergist", "Draws the upper arm down and back.", scale(CAMPUS_LEFT, 0.65), scale(CAMPUS_RIGHT, 0.65)),
    m("biceps-brachii", "Biceps brachii", "Arms", "prime-mover", "Bends the elbow and keeps it bent, locked off, for the reach.", scale(CAMPUS_LEFT, 0.95), scale(CAMPUS_RIGHT, 0.95)),
    m("brachialis", "Brachialis", "Arms", "prime-mover", "Bends the elbow under the biceps.", scale(CAMPUS_LEFT, 0.95), scale(CAMPUS_RIGHT, 0.95)),
    m("brachioradialis", "Brachioradialis", "Arms", "synergist", "Elbow flexion with the palm turned to the wall.", scale(CAMPUS_LEFT, 0.85), scale(CAMPUS_RIGHT, 0.85)),
    m("forearm-flexors", "Forearm flexors", "Arms", "prime-mover", "Hold the whole body by the fingers.", t([0, 0.75], [0.14, 0.95], [0.3, 1], [0.33, 0.1], [0.4, 0.2], [0.43, 0.9], [0.58, 0.8], [0.65, 0.9], [0.67, 0.1], [0.74, 0.2], [0.77, 1], [0.92, 1], [1, 0.75]), t([0, 0.75], [0.14, 0.9], [0.16, 0.1], [0.22, 0.2], [0.25, 1], [0.42, 1], [0.58, 0.8], [0.75, 1], [0.81, 0.95], [0.83, 0.1], [0.9, 0.2], [0.93, 0.85], [1, 0.75])),
    m("forearm-extensors", "Forearm extensors", "Arms", "stabiliser", "Steady the wrists behind the grip.", scale(CAMPUS_LEFT, 0.6), scale(CAMPUS_RIGHT, 0.6)),
    m("lower-trapezius", "Lower trapezius", "Shoulders", "synergist", "Draws the shoulder blade down before the elbow bends.", scale(CAMPUS_LEFT, 0.85), scale(CAMPUS_RIGHT, 0.85)),
    m("rhomboids", "Rhomboids", "Shoulders", "synergist", "Hold the shoulder blade to the back in the lock-off.", scale(CAMPUS_LEFT, 0.7), scale(CAMPUS_RIGHT, 0.7)),
    m("infraspinatus", "Infraspinatus", "Shoulders", "stabiliser", "Keeps the shoulder joint centred on the arm that holds.", scale(CAMPUS_LEFT, 0.75), scale(CAMPUS_RIGHT, 0.75)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Keeps the hanging legs from swinging.", CAMPUS_BRACE),
    m("external-obliques", "External obliques", "Trunk", "stabiliser", "Stop the body from turning away on one arm.", CAMPUS_BRACE),
    m("rectus-femoris", "Rectus femoris", "Trunk", "stabiliser", "Holds the legs a little forward.", FLAT(0.25)),
  ],
);

// Mantling: dip to 0.08, legs and arms push to 0.24, the arms alone to 0.44, held to 0.6, and back.
const PRESS = t([0, 0.25], [0.08, 0.3], [0.18, 0.6], [0.25, 0.95], [0.34, 1], [0.44, 0.7], [0.6, 0.65], [0.69, 0.95], [0.78, 0.95], [0.84, 0.6], [0.93, 0.3], [1, 0.25]);
const PULL_IN = t([0, 0.45], [0.08, 0.5], [0.16, 0.85], [0.23, 0.6], [0.3, 0.3], [0.44, 0.25], [0.6, 0.25], [0.73, 0.3], [0.8, 0.6], [0.86, 0.8], [0.93, 0.5], [1, 0.45]);
const LEG_PUSH = t([0, 0.4], [0.08, 0.6], [0.16, 0.95], [0.2, 0.7], [0.24, 0.15], [0.44, 0.1], [0.6, 0.1], [0.78, 0.15], [0.83, 0.65], [0.9, 0.7], [1, 0.4]);

export const mantling = climb(
  "mantling",
  "Mantling",
  6000,
  { position: [2.6, 1.9, -1.7], target: [0, 1.4, 0.3] },
  "Getting up onto a flat top: the legs start it, then the hands turn from pulling to pressing and the arms straighten until the body stands over them. A climber would then swing a foot up beside the hands; here it lowers back instead.",
  [
    { name: "push off", t0: 0, t1: 0.2 },
    { name: "press", t0: 0.2, t1: 0.44 },
    { name: "hold", t0: 0.44, t1: 0.6 },
    { name: "lower", t0: 0.6, t1: 1 },
  ],
  [
    m("triceps-lateral-head", "Triceps, lateral head", "Arms", "prime-mover", "Straightens the elbows against the whole weight of the body.", PRESS),
    m("triceps-medial-head", "Triceps, medial head", "Arms", "prime-mover", "Straightens the elbows, and holds them at the top.", PRESS),
    m("triceps-long-head", "Triceps, long head", "Arms", "prime-mover", "Straightens the elbows and draws the upper arms down beside the body.", scale(PRESS, 0.9)),
    m("pectoralis-major", "Pectoralis major", "Chest", "prime-mover", "Presses the arms down in front as the body rises between them.", scale(PRESS, 0.9)),
    m("anterior-deltoid", "Anterior deltoid", "Shoulders", "synergist", "Carries the upper arms forward under the pressing shoulders; long at the bottom of the press.", scale(PRESS, 0.85), undefined, t([0, 0.1], [0.15, 0.3], [0.26, 0.55], [0.36, 0.2], [0.6, 0.05], [0.68, 0.2], [0.77, 0.55], [0.87, 0.3], [1, 0.1])),
    m("latissimus-dorsi", "Latissimus dorsi", "Back", "synergist", "Starts the move by pulling the chest up to the edge.", PULL_IN),
    m("biceps-brachii", "Biceps brachii", "Arms", "synergist", "Helps the first pull, before the hands turn to pressing.", scale(PULL_IN, 0.8)),
    m("lower-trapezius", "Lower trapezius", "Shoulders", "synergist", "Keeps the shoulder blades down, so the body is held up between the arms and does not sag.", scale(PRESS, 0.85)),
    m("pectoralis-minor", "Pectoralis minor", "Chest", "synergist", "Holds the shoulders down with the lower trapezius.", scale(PRESS, 0.75)),
    m("serratus-anterior", "Serratus anterior", "Shoulders", "stabiliser", "Pins the shoulder blades to the ribs under the press.", scale(PRESS, 0.75)),
    m("forearm-extensors", "Forearm extensors", "Arms", "stabiliser", "Steady the wrists, bent back under the press.", scale(PRESS, 0.6)),
    m("forearm-flexors", "Forearm flexors", "Arms", "synergist", "Press the palms and fingers down on the edge.", FLAT(0.5)),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "synergist", "Pushes off the footholds to start the body upward.", LEG_PUSH),
    m("gluteus-maximus", "Gluteus maximus", "Legs", "synergist", "Opens the hips in the push off.", scale(LEG_PUSH, 0.85)),
    m("soleus", "Soleus", "Legs", "synergist", "The last push off the toes.", scale(LEG_PUSH, 0.8)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Keeps the body straight over the hands.", scale(PRESS, 0.6)),
  ],
  1.5,
);

// Hand match: the right hand comes across 0.08-0.22, both to 0.30, the left goes on 0.30-0.46, held to 0.6, and back.
const MATCH_LEFT = t([0, 0.45], [0.08, 0.6], [0.15, 0.9], [0.22, 0.7], [0.29, 0.6], [0.33, 0.15], [0.45, 0.3], [0.5, 0.5], [0.6, 0.45], [0.73, 0.15], [0.77, 0.6], [0.84, 0.75], [0.89, 0.9], [0.95, 0.6], [1, 0.45]);
const MATCH_RIGHT = t([0, 0.45], [0.07, 0.6], [0.11, 0.15], [0.21, 0.2], [0.25, 0.6], [0.33, 0.9], [0.45, 0.85], [0.6, 0.85], [0.72, 0.9], [0.79, 0.6], [0.83, 0.2], [0.91, 0.15], [0.95, 0.5], [1, 0.45]);
const MATCH_LIFT_LEFT = t([0, 0.2], [0.3, 0.2], [0.38, 0.8], [0.47, 0.45], [0.6, 0.45], [0.67, 0.75], [0.74, 0.2], [1, 0.2]);
const MATCH_LIFT_RIGHT = t([0, 0.2], [0.08, 0.2], [0.15, 0.7], [0.23, 0.2], [0.8, 0.2], [0.87, 0.65], [0.94, 0.2], [1, 0.2]);

export const handMatch = climb(
  "hand-match",
  "Hand match",
  6000,
  BEHIND_RIGHT,
  "Both hands brought together on one hold, which frees the first one to go on. The body moves under the hold before each hand lets go, so that the other can take the weight without swinging.",
  [
    { name: "right hand in", t0: 0, t1: 0.22 },
    { name: "match", t0: 0.22, t1: 0.3 },
    { name: "left hand on", t0: 0.3, t1: 0.46 },
    { name: "hold", t0: 0.46, t1: 0.6 },
    { name: "return", t0: 0.6, t1: 1 },
  ],
  [
    m("forearm-flexors", "Forearm flexors", "Arms", "prime-mover", "The hand that stays holds both hands' share while the other moves.", MATCH_LEFT, MATCH_RIGHT),
    m("forearm-extensors", "Forearm extensors", "Arms", "stabiliser", "Steady the wrists behind the grip.", scale(MATCH_LEFT, 0.6), scale(MATCH_RIGHT, 0.6)),
    m("latissimus-dorsi", "Latissimus dorsi", "Pull", "prime-mover", "Holds the body to the wall on the arm that stays.", scale(MATCH_LEFT, 0.95), scale(MATCH_RIGHT, 0.95)),
    m("biceps-brachii", "Biceps brachii", "Arms", "synergist", "Keeps the holding elbow from opening.", scale(MATCH_LEFT, 0.8), scale(MATCH_RIGHT, 0.8)),
    m("brachialis", "Brachialis", "Arms", "synergist", "Elbow flexion under the biceps.", scale(MATCH_LEFT, 0.8), scale(MATCH_RIGHT, 0.8)),
    m("infraspinatus", "Infraspinatus", "Shoulders", "stabiliser", "Keeps the holding shoulder centred.", scale(MATCH_LEFT, 0.7), scale(MATCH_RIGHT, 0.7)),
    m("lower-trapezius", "Lower trapezius", "Shoulders", "stabiliser", "Holds the shoulder blade down on the arm that stays.", scale(MATCH_LEFT, 0.8), scale(MATCH_RIGHT, 0.8)),
    m("anterior-deltoid", "Anterior deltoid", "Shoulders", "synergist", "Carries the free arm to the hold.", MATCH_LIFT_LEFT, MATCH_LIFT_RIGHT),
    m("serratus-anterior", "Serratus anterior", "Shoulders", "synergist", "Turns the shoulder blade up under the reaching arm.", MATCH_LIFT_LEFT, MATCH_LIFT_RIGHT),
    m("external-obliques", "External obliques", "Trunk", "synergist", "Tie the holding arm to the opposite foot, so the body does not swing.", HELD(0.5, 0.35), HELD(0.6, 0.35)),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Keeps the hips in to the wall.", HELD(0.5, 0.35)),
    m("gluteus-medius", "Gluteus medius", "Legs", "synergist", "Moves the hips across, under the hold.", HELD(0.65, 0.35), HELD(0.45, 0.35)),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "synergist", "Holds the knees and carries as much of the weight as it can.", HELD(0.65, 0.45), HELD(0.5, 0.45)),
    m("soleus", "Soleus", "Legs", "synergist", "Holds the heels level on the footholds.", HELD(0.65, 0.45), HELD(0.5, 0.45)),
  ],
);

// The grips: the right hand off its jug at 0.08, on the hold 0.24-0.73 with the weight on it from 0.36 to 0.62, and back.
const TAKE_PHASES = [
  { name: "reach", t0: 0, t1: 0.24 },
  { name: "load", t0: 0.24, t1: 0.36 },
  { name: "hold", t0: 0.36, t1: 0.62 },
  { name: "return", t0: 0.62, t1: 1 },
];
/** The right side: working at `v` once the weight is on the hold. */
const LOADED = (v: number, rest = 0.4) => t([0, rest], [0.06, rest], [0.1, 0.12], [0.21, 0.15], [0.26, v * 0.75], [0.36, v], [0.62, v], [0.72, v * 0.75], [0.77, 0.12], [0.88, 0.15], [0.93, rest], [1, rest]);
/** The left: more while the right hand is off, less once that takes its share. */
const SHARES = (v: number) => t([0, v * 0.65], [0.08, v * 0.9], [0.18, v], [0.26, v * 0.8], [0.36, v * 0.55], [0.62, v * 0.55], [0.72, v * 0.8], [0.8, v], [0.9, v * 0.9], [1, v * 0.65]);
/** Rising to `v` with the load, without letting go in between. */
const WITH_LOAD = (v: number, rest = 0.2) => t([0, rest], [0.24, rest + (v - rest) * 0.3], [0.36, v], [0.62, v], [0.73, rest + (v - rest) * 0.3], [1, rest]);

/** What every grip asks of the arm: `fingers` how hard the hold is to keep, `elbow` and `back` how much they pull. */
const gripping = (fingers: number, fingersNote: string, wrist: number, wristNote: string, elbow = 0.5, back = 0.65): MuscleActivation[] => [
  m("forearm-flexors", "Forearm flexors", "Forearm", "prime-mover", fingersNote, SHARES(0.75), LOADED(fingers, 0.5)),
  m("forearm-extensors", "Forearm extensors", "Forearm", "synergist", wristNote, SHARES(0.45), LOADED(wrist, 0.3)),
  m("latissimus-dorsi", "Latissimus dorsi", "Pull", "synergist", "Carries the body from the arm that holds.", SHARES(0.7), LOADED(back)),
  m("biceps-brachii", "Biceps brachii", "Arms", "synergist", "Keeps the elbow from opening under the load.", SHARES(0.55), LOADED(elbow, 0.3)),
  m("brachialis", "Brachialis", "Arms", "synergist", "Elbow flexion under the biceps.", SHARES(0.55), LOADED(elbow, 0.3)),
  m("lower-trapezius", "Lower trapezius", "Shoulders", "stabiliser", "Holds the shoulder blade down, so the body does not hang on the joint.", SHARES(0.55), LOADED(0.55, 0.3)),
];
const steady = (centred = 0.45): MuscleActivation[] => [
  m("infraspinatus", "Infraspinatus", "Shoulders", "stabiliser", "Keeps the head of the arm bone centred.", SHARES(0.45), LOADED(centred, 0.3)),
  m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", "Keeps the hips in, so the feet carry their share.", FLAT(0.35)),
  m("vastus-lateralis", "Vastus lateralis", "Legs", "synergist", "Holds the knees; the more the legs carry, the less the fingers must.", FLAT(0.4)),
  m("soleus", "Soleus", "Legs", "synergist", "Holds the heels level on the footholds.", FLAT(0.4)),
];
/** Close behind the right hand, over the shoulder. */
const AT_HAND = (x: number, y: number): Exercise["camera"] => ({ position: [x - 0.95, y + 0.25, -0.85], target: [x + 0.08, y - 0.14, 0.38] });

export const openHand = climb(
  "open-hand",
  "Open hand grip",
  6000,
  AT_HAND(-0.33, 2.06),
  "The fingers draped over an edge with the middle joints only a little bent, so that the hand hangs from the end pads and the thumb does nothing. It feels weaker than a crimp at first, and is the gentler of the two on the finger joints and pulleys.",
  TAKE_PHASES,
  [
    ...gripping(0.85, "Right: the deep finger flexor, whose tendons run to the fingertips, does most of the holding with the fingers this open.", 0.5, "Steady the wrist against the pull of the finger flexors."),
    ...steady(),
  ],
);

export const halfCrimp = climb(
  "half-crimp",
  "Half crimp",
  6000,
  AT_HAND(-0.33, 2.06),
  "On a small edge, the middle joints of the fingers bent to about a right angle and the end pads flat on the hold; the thumb stays off. The usual grip for small holds, and a common one for finger strength training.",
  TAKE_PHASES,
  [
    ...gripping(0.95, "Right: hold the middle joints at a right angle against the load. The superficial flexor, which ends at the middle bones, shares the work with the deep one.", 0.65, "Bend the wrist back a little, which gives the finger flexors a better length to pull from.", 0.55),
    ...steady(),
  ],
);

export const fullCrimp = climb(
  "full-crimp",
  "Full crimp",
  6000,
  AT_HAND(-0.33, 2.06),
  "The middle joints sharply bent, the end joints pressed back past straight, and the thumb brought over the index finger to lock it. It holds the smallest edges, and it loads the pulleys that keep the tendons against the finger bones more than any other grip: the classic pulley injury comes from it.",
  TAKE_PHASES,
  [
    ...gripping(1, "Right: hold the sharply bent fingers against the load, and the thumb down over the index. The tendons turn hard round the bent middle joints, which is what strains the pulleys.", 0.75, "Hold the wrist bent back behind the crimp.", 0.6),
    ...steady(),
  ],
);

export const pinch = climb(
  "pinch",
  "Pinch grip",
  6000,
  AT_HAND(-0.4, 2.0),
  "The hold squeezed between the thumb on one side and the fingers on the other. It is the one grip that depends on the thumb. The small thumb muscles in the palm, which do much of that work, are not coloured on this figure.",
  TAKE_PHASES,
  [
    ...gripping(0.9, "Right: press the fingers toward the thumb; the long thumb flexor, also in the forearm, presses back.", 0.7, "Stop the wrist from bending as the fingers and thumb squeeze."),
    m("brachioradialis", "Brachioradialis", "Forearm", "synergist", "Right: holds the forearm half turned, thumb side up, as it helps bend the elbow.", SHARES(0.35), LOADED(0.55, 0.25)),
    ...steady(),
  ],
);

export const sloper = climb(
  "sloper",
  "Sloper",
  6000,
  AT_HAND(-0.24, 1.96),
  "A rounded hold with no edge to pull on: the open palm and all the fingers laid over it, held by friction alone. The body hangs low and straight below it, because friction needs the pull to press the hand onto the hold.",
  TAKE_PHASES,
  [
    ...gripping(0.8, "Right: press the whole hand onto the hold and keep the wrist from peeling open.", 0.6, "Stiffen the wrist from behind, so that the palm stays on the hold.", 0.35, 0.75),
    m("subscapularis", "Subscapularis", "Shoulders", "synergist", "Right: turns the arm in, which keeps the palm pressed down on the hold.", SHARES(0.3), LOADED(0.5, 0.2)),
    ...steady(0.5),
  ],
);

export const gaston = climb(
  "gaston",
  "Gaston",
  6000,
  { position: [-1.5, 2.0, -1.9], target: [-0.1, 1.5, 0.25] },
  "An upright edge in front of the body, taken with the thumb down and the elbow out and pushed away to the side, as if opening a sliding door. The shoulder is turned in and lifted out to the side, a weak position that many shoulders do not like.",
  TAKE_PHASES,
  [
    m("posterior-deltoid", "Posterior deltoid", "Shoulders", "prime-mover", "Right: pushes the elbow out and back, which presses the fingers against the edge.", FLAT(0.2), WITH_LOAD(0.95)),
    m("middle-deltoid", "Middle deltoid", "Shoulders", "prime-mover", "Right: holds the elbow up and out to the side.", FLAT(0.2), WITH_LOAD(0.8, 0.25)),
    m("infraspinatus", "Infraspinatus", "Shoulders", "prime-mover", "Right: turns the arm outward against the hold and keeps the joint centred while it is turned in.", SHARES(0.45), WITH_LOAD(0.9, 0.3)),
    m("teres-minor", "Teres minor", "Shoulders", "synergist", "Right: turns the arm outward with infraspinatus.", FLAT(0.25), WITH_LOAD(0.8, 0.25)),
    m("rhomboids", "Rhomboids", "Shoulders", "synergist", "Right: draw the shoulder blade back to give the arm something to push from.", FLAT(0.3), WITH_LOAD(0.75)),
    m("middle-trapezius", "Middle trapezius", "Shoulders", "synergist", "Right: draws the shoulder blade back with the rhomboids.", FLAT(0.3), WITH_LOAD(0.75)),
    m("triceps-long-head", "Triceps, long head", "Arms", "synergist", "Right: opens the elbow as the hand presses outward.", FLAT(0.15), WITH_LOAD(0.5, 0.15)),
    m("forearm-flexors", "Forearm flexors", "Forearm", "synergist", "Keep the fingers hooked on the edge.", SHARES(0.8), LOADED(0.75, 0.5)),
    m("forearm-extensors", "Forearm extensors", "Forearm", "synergist", "Hold the wrist against the sideways push.", SHARES(0.5), LOADED(0.65, 0.3)),
    m("latissimus-dorsi", "Latissimus dorsi", "Pull", "synergist", "Left: carries the weight that the gaston cannot.", SHARES(0.85), FLAT(0.25)),
    m("external-obliques", "External obliques", "Trunk", "stabiliser", "Stop the body from turning away from the push.", WITH_LOAD(0.55, 0.3)),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "synergist", "Holds the knees; the legs carry most of the weight here.", FLAT(0.5)),
    m("soleus", "Soleus", "Legs", "synergist", "Holds the heels level on the footholds.", FLAT(0.45)),
  ],
);

// The hand turns over from palm down to palm up on the way, which takes it longer: off at 0.05, on 0.32-0.71, loaded from 0.42.
const SLOW_PHASES = [
  { name: "reach", t0: 0, t1: 0.32 },
  { name: "load", t0: 0.32, t1: 0.42 },
  { name: "hold", t0: 0.42, t1: 0.62 },
  { name: "return", t0: 0.62, t1: 1 },
];
const SLOWER: [number, number][] = [[0, 0], [0.08, 0.05], [0.24, 0.32], [0.36, 0.42], [0.62, 0.62], [0.73, 0.71], [0.91, 0.95], [1, 1]];
const later = (muscles: MuscleActivation[]): MuscleActivation[] => {
  const at = (x: number) => {
    const i = Math.max(1, SLOWER.findIndex(([a]) => a >= x));
    const [[a, p], [b, q]] = [SLOWER[i - 1], SLOWER[i]];
    return p + ((q - p) * (x - a)) / (b - a);
  };
  const move = (c: readonly CurvePoint[]): CurvePoint[] => c.map(([x, v]) => [at(x), v]);
  return muscles.map((x) => ({ ...x, curve: move(x.curve), ...(x.right ? { right: move(x.right) } : {}) }));
};

export const undercling = climb(
  "undercling",
  "Undercling",
  6600,
  { position: [-1.7, 1.7, -1.7], target: [-0.1, 1.3, 0.2] },
  "A hold that faces down, taken from below with the palm up, near the waist. The hand pulls up and out while the feet push in and down, and the two together keep the body on the wall. It gets stronger as the feet come up and the hold comes closer to the hips.",
  SLOW_PHASES,
  later([
    m("biceps-brachii", "Biceps brachii", "Arms", "prime-mover", "Right: pulls up with the palm turned up, the position in which it is strongest.", SHARES(0.55), LOADED(0.95, 0.3)),
    m("brachialis", "Brachialis", "Arms", "prime-mover", "Right: bends the elbow with the biceps.", SHARES(0.55), LOADED(0.9, 0.3)),
    m("forearm-flexors", "Forearm flexors", "Forearm", "synergist", "Right: curl the fingers up under the edge and hold the wrist level.", SHARES(0.8), LOADED(0.75, 0.5)),
    m("forearm-extensors", "Forearm extensors", "Forearm", "stabiliser", "Steady the wrist.", SHARES(0.45), LOADED(0.4, 0.3)),
    m("anterior-deltoid", "Anterior deltoid", "Shoulders", "synergist", "Right: lifts the upper arm forward, pulling up on the hold.", FLAT(0.2), WITH_LOAD(0.65)),
    m("latissimus-dorsi", "Latissimus dorsi", "Pull", "synergist", "Left: carries the body from the high hand.", SHARES(0.75), LOADED(0.4, 0.4)),
    m("rhomboids", "Rhomboids", "Shoulders", "synergist", "Right: hold the shoulder blade back against the pull.", FLAT(0.3), WITH_LOAD(0.65)),
    m("middle-trapezius", "Middle trapezius", "Shoulders", "synergist", "Right: holds the shoulder blade back with the rhomboids.", FLAT(0.3), WITH_LOAD(0.6)),
    m("erector-spinae", "Erector spinae", "Trunk", "stabiliser", "Holds the back straight between the lifting hand and the pushing feet.", WITH_LOAD(0.6, 0.3)),
    m("gluteus-maximus", "Gluteus maximus", "Legs", "synergist", "Pushes the feet into the wall.", WITH_LOAD(0.65, 0.35)),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "synergist", "Straightens the knees to press the feet on.", WITH_LOAD(0.7, 0.4)),
    m("soleus", "Soleus", "Legs", "synergist", "Holds the heels level under the push.", WITH_LOAD(0.6, 0.4)),
  ]),
);

export const sidepull = climb(
  "sidepull",
  "Sidepull",
  6000,
  { position: [-1.7, 2.0, -2.0], target: [-0.15, 1.5, 0.25] },
  "An edge out to the side, its good side facing away from the body, pulled inward. It holds only while the body leans the other way: the lean and the opposite foot do much of the work, and the arm can stay nearly straight.",
  TAKE_PHASES,
  [
    m("latissimus-dorsi", "Latissimus dorsi", "Pull", "prime-mover", "Right: draws the arm in toward the body, against the lean.", SHARES(0.7), LOADED(0.85)),
    m("posterior-deltoid", "Posterior deltoid", "Shoulders", "synergist", "Right: pulls the upper arm back.", FLAT(0.2), WITH_LOAD(0.7)),
    m("rhomboids", "Rhomboids", "Shoulders", "synergist", "Right: draw the shoulder blade toward the spine.", FLAT(0.3), WITH_LOAD(0.75)),
    m("middle-trapezius", "Middle trapezius", "Shoulders", "synergist", "Right: draws the shoulder blade back with the rhomboids.", FLAT(0.3), WITH_LOAD(0.7)),
    m("biceps-brachii", "Biceps brachii", "Arms", "synergist", "Right: keeps the elbow from being pulled straight.", SHARES(0.55), LOADED(0.65, 0.3)),
    m("brachialis", "Brachialis", "Arms", "synergist", "Elbow flexion under the biceps.", SHARES(0.55), LOADED(0.65, 0.3)),
    m("forearm-flexors", "Forearm flexors", "Forearm", "synergist", "Keep the fingers hooked on the edge.", SHARES(0.75), LOADED(0.8, 0.5)),
    m("forearm-extensors", "Forearm extensors", "Forearm", "stabiliser", "Steady the wrist behind the pull.", SHARES(0.45), LOADED(0.5, 0.3)),
    m("infraspinatus", "Infraspinatus", "Shoulders", "stabiliser", "Keeps the head of the arm bone centred.", SHARES(0.45), LOADED(0.55, 0.3)),
    m("external-obliques", "External obliques", "Trunk", "synergist", "Hold the lean: the trunk is stretched between the pulling hand and the opposite foot.", WITH_LOAD(0.5, 0.3), WITH_LOAD(0.65, 0.3)),
    m("gluteus-medius", "Gluteus medius", "Legs", "synergist", "Moves the hips out over the opposite foot and holds them there.", WITH_LOAD(0.7, 0.3), WITH_LOAD(0.4, 0.3)),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "synergist", "Left: carries most of the weight on that foot.", WITH_LOAD(0.65, 0.4), WITH_LOAD(0.35, 0.4)),
    m("soleus", "Soleus", "Legs", "synergist", "Left: holds the heel level under the weight.", WITH_LOAD(0.65, 0.4), WITH_LOAD(0.35, 0.4)),
  ],
);
