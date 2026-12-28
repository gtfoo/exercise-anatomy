import type { CurvePoint, Exercise } from "./types";
import { shifted } from "./types";

// Four steps up a staircase from a Mixamo clip played twice with its travel
// carried over, converted bone for bone: 0.88 m up in four strides. The climb
// is held in place (tools/myo/loop_clip.py) and the staircase, drawn to its
// rise and run, comes down under it, so it goes on without a drop. Each leg
// steps up twice per cycle, so every curve repeats at the half (TWICE). Timed
// from the clip's own feet (2026-12-28): the left foot bears the body from
// 0.30 to 0.64 and again from 0.80 to 0.14, the right a quarter later.
// Activation is qualitative.

const scaled = (c: readonly CurvePoint[], k: number): CurvePoint[] => c.map(([x, y]) => [x, y * k] as CurvePoint);
const t = (...pts: [number, number][]): CurvePoint[] => pts;
const TWICE = (...pts: [number, number][]): CurvePoint[] => [...pts, ...pts.slice(1).map(([x, y]) => [x + 0.5, y] as CurvePoint)]; // the first half of the cycle, and again
const STEP_UP = TWICE([0, 0.65], [0.08, 0.4], [0.14, 0.25], [0.22, 0.25], [0.28, 0.45], [0.35, 1], [0.42, 0.9], [0.5, 0.65]); // the leg on the upper step lifts the body
const PELVIS = TWICE([0, 0.7], [0.1, 0.55], [0.16, 0.3], [0.25, 0.3], [0.33, 0.8], [0.42, 0.75], [0.5, 0.7]);
const PUSH = TWICE([0, 0.55], [0.1, 0.85], [0.16, 0.4], [0.22, 0.2], [0.3, 0.3], [0.42, 0.4], [0.5, 0.55]); // the trailing foot's push
const SWING = TWICE([0, 0.25], [0.1, 0.3], [0.17, 0.8], [0.24, 0.75], [0.3, 0.35], [0.4, 0.25], [0.5, 0.25]); // the leg carried up to the next step
const BRACE = t([0, 0.45], [0.5, 0.5], [1, 0.45]);

export const stairs: Exercise = {
  slug: "stairs",
  category: "Legs and hips",
  name: "Climbing stairs",
  durationMs: 2400, // the captured strides at their real tempo, twice
  anchor: "free",
  credit: "Mixamo (Adobe)",
  // The clip's own rise and run per step (loop_clip.py prints the four's), and the riser just clear of the toes below it.
  scenery: { kind: "stairs", rise: 0.2196, run: 0.2244, count: 6, first: -0.199, steps: 4 },
  native: { clip: "/models/clips/stairs.glb" },
  camera: { position: [3.3, 2.0, 1.3], target: [0, 1.25, 0.15] },
  disclaimer:
    "Climbing in place: the stairs come down as fast as the figure goes up.",
  phases: [
    { name: "right leg lifts", t0: 0, t1: 0.25 },
    { name: "left leg lifts", t0: 0.25, t1: 0.5 },
    { name: "right leg lifts", t0: 0.5, t1: 0.75 },
    { name: "left leg lifts", t0: 0.75, t1: 1 },
  ],
  muscles: [
    { id: "vastus-lateralis", name: "Vastus lateralis", group: "Knee", role: "prime-mover", note: "Straightens the knee to lift the body onto the step.", curve: STEP_UP, right: shifted(STEP_UP, 0.25) },
    { id: "vastus-medialis", name: "Vastus medialis", group: "Knee", role: "prime-mover", note: "Knee extension with the other vasti.", curve: STEP_UP, right: shifted(STEP_UP, 0.25) },
    { id: "vastus-intermedius", name: "Vastus intermedius", group: "Knee", role: "prime-mover", note: "Deep knee extensor.", curve: STEP_UP, right: shifted(STEP_UP, 0.25) },
    { id: "rectus-femoris", name: "Rectus femoris", group: "Knee", role: "synergist", note: "Extends the knee and lifts the swinging leg to the next step.", curve: SWING, right: shifted(SWING, 0.25) },
    { id: "gluteus-maximus", name: "Gluteus maximus", group: "Hip", role: "prime-mover", note: "Extends the hip to drive the body up each step.", curve: STEP_UP, right: shifted(STEP_UP, 0.25) },
    { id: "gluteus-medius", name: "Gluteus medius", group: "Hip", role: "stabiliser", note: "Levels the pelvis on each single-leg step.", curve: PELVIS, right: shifted(PELVIS, 0.25) },
    { id: "biceps-femoris", name: "Biceps femoris", group: "Hip", role: "synergist", note: "Helps extend the hip.", curve: scaled(STEP_UP, 0.6), right: scaled(shifted(STEP_UP, 0.25), 0.6) },
    { id: "adductor-magnus", name: "Adductor magnus", group: "Hip", role: "synergist", note: "Its hamstring-like part adds hip extension.", curve: scaled(STEP_UP, 0.55), right: scaled(shifted(STEP_UP, 0.25), 0.55) },
    { id: "gastrocnemius-medial", name: "Gastrocnemius (medial)", group: "Ankle", role: "prime-mover", note: "Pushes off the trailing foot.", curve: PUSH, right: shifted(PUSH, 0.25) },
    { id: "gastrocnemius-lateral", name: "Gastrocnemius (lateral)", group: "Ankle", role: "prime-mover", note: "Pushes off the trailing foot.", curve: PUSH, right: shifted(PUSH, 0.25) },
    { id: "soleus", name: "Soleus", group: "Ankle", role: "synergist", note: "Push-off and ankle stiffness.", curve: PUSH, right: shifted(PUSH, 0.25) },
    { id: "tibialis-anterior", name: "Tibialis anterior", group: "Ankle", role: "synergist", note: "Lifts the toes over the next step.", curve: SWING, right: shifted(SWING, 0.25) },
    { id: "fibularis", name: "Fibularis longus and brevis", group: "Ankle", role: "stabiliser", note: "Steadies the ankle from the outside and helps the calf point the foot at push-off.", curve: scaled(PUSH, 0.7), right: scaled(shifted(PUSH, 0.25), 0.7) },
    { id: "erector-spinae", name: "Erector spinae", group: "Trunk", role: "stabiliser", note: "Holds the trunk upright on the lean.", curve: BRACE },
    { id: "rectus-abdominis", name: "Rectus abdominis", group: "Trunk", role: "stabiliser", note: "Braces the trunk.", curve: BRACE },
  ],
};
