import type { CurvePoint, Exercise } from "./types";
import { shifted } from "./types";

// Designed cycling (tools/myo/designed_clip.py): seated on a drawn bike,
// trunk leant to the handlebar, the pedals a half turn apart. t = 0 is the
// left pedal at the bottom of its circle: the left leg lifts through the
// first half of the turn and pushes down through the second, the right leg
// the other way round. Each side follows its own pedal (`right` is the left
// curve shifted by half a turn). Activation is qualitative.

const scaled = (c: readonly CurvePoint[], k: number): CurvePoint[] => c.map(([x, y]) => [x, y * k] as CurvePoint);
const t = (...pts: [number, number][]): CurvePoint[] => pts;
// The left down-stroke: from the top of the circle (t = 0.5) to the bottom.
const VASTI = t([0, 0.2], [0.35, 0.2], [0.45, 0.45], [0.55, 0.8], [0.65, 1], [0.73, 0.9], [0.82, 0.5], [0.92, 0.25], [1, 0.2]); // over the top and down the front
const GLUTE = t([0, 0.2], [0.45, 0.25], [0.55, 0.55], [0.68, 1], [0.77, 0.85], [0.88, 0.4], [1, 0.2]); // the middle of the down-stroke
const RECTUS = t([0, 0.25], [0.15, 0.35], [0.3, 0.7], [0.45, 0.9], [0.55, 0.8], [0.68, 0.4], [0.85, 0.2], [1, 0.25]); // lifts the thigh, then kicks over the top
const HAMSTRING = t([0, 0.7], [0.12, 0.5], [0.25, 0.3], [0.6, 0.3], [0.75, 0.6], [0.88, 0.85], [1, 0.7]); // pulling back through the bottom of the circle
const CALF = t([0, 0.55], [0.1, 0.35], [0.5, 0.25], [0.65, 0.5], [0.78, 0.9], [0.88, 0.85], [1, 0.55]); // passes the leg's push on to the pedal
const TOES = t([0, 0.4], [0.15, 0.6], [0.35, 0.8], [0.5, 0.6], [0.62, 0.35], [0.85, 0.3], [1, 0.4]);
const BRACE = t([0, 0.4], [1, 0.4]);

export const cycling: Exercise = {
  slug: "cycling",
  category: "Cardio",
  name: "Cycling",
  durationMs: 1000, // one pedal turn at 60 rpm
  anchor: "free",
  props: "pedals",
  scenery: { kind: "bike" },
  native: { clip: "/models/clips/cycling.glb" },
  camera: { position: [2.9, 1.3, 1.4], target: [0, 0.75, 0.2] },
  disclaimer:
    "",
  phases: [
    { name: "right push", t0: 0, t1: 0.5 },
    { name: "left push", t0: 0.5, t1: 1 },
  ],
  muscles: [
    { id: "vastus-lateralis", name: "Vastus lateralis", group: "Knee", role: "prime-mover", note: "Straightens the knee through the down-stroke: the main pedalling force.", curve: VASTI, right: shifted(VASTI, 0.5) },
    { id: "vastus-medialis", name: "Vastus medialis", group: "Knee", role: "prime-mover", note: "Knee extension with the other vasti.", curve: VASTI, right: shifted(VASTI, 0.5) },
    { id: "vastus-intermedius", name: "Vastus intermedius", group: "Knee", role: "prime-mover", note: "Deep knee extensor.", curve: VASTI, right: shifted(VASTI, 0.5) },
    { id: "rectus-femoris", name: "Rectus femoris", group: "Knee", role: "synergist", note: "Extends the knee and lifts the thigh over the top of the stroke.", curve: RECTUS, right: shifted(RECTUS, 0.5) },
    { id: "gluteus-maximus", name: "Gluteus maximus", group: "Hip", role: "prime-mover", note: "Extends the hip from the top of the stroke through the front.", curve: GLUTE, right: shifted(GLUTE, 0.5) },
    { id: "biceps-femoris", name: "Biceps femoris", group: "Hip", role: "synergist", note: "Pulls back through the bottom of the circle.", curve: HAMSTRING, right: shifted(HAMSTRING, 0.5) },
    { id: "semitendinosus", name: "Semitendinosus", group: "Hip", role: "synergist", note: "Pulls back through the bottom with biceps femoris.", curve: HAMSTRING, right: shifted(HAMSTRING, 0.5) },
    { id: "gastrocnemius-medial", name: "Gastrocnemius (medial)", group: "Ankle", role: "synergist", note: "Points the foot through the bottom of the stroke.", curve: CALF, right: shifted(CALF, 0.5) },
    { id: "gastrocnemius-lateral", name: "Gastrocnemius (lateral)", group: "Ankle", role: "synergist", note: "Ankle push with the medial head.", curve: CALF, right: shifted(CALF, 0.5) },
    { id: "soleus", name: "Soleus", group: "Ankle", role: "synergist", note: "Steadies the ankle on the pedal.", curve: CALF, right: shifted(CALF, 0.5) },
    { id: "tibialis-anterior", name: "Tibialis anterior", group: "Ankle", role: "synergist", note: "Lifts the toes on the up-stroke.", curve: TOES, right: shifted(TOES, 0.5) },
    { id: "fibularis", name: "Fibularis longus and brevis", group: "Ankle", role: "stabiliser", note: "Steadies the ankle from the outside as the foot presses on the pedal.", curve: scaled(CALF, 0.7), right: scaled(shifted(CALF, 0.5), 0.7) },
    { id: "erector-spinae", name: "Erector spinae", group: "Trunk", role: "stabiliser", note: "Holds the leant trunk.", curve: BRACE },
    { id: "rectus-abdominis", name: "Rectus abdominis", group: "Trunk", role: "stabiliser", note: "Braces the trunk against the leg drive.", curve: BRACE },
    { id: "triceps-long-head", name: "Triceps, long head", group: "Arms", role: "stabiliser", note: "Props the trunk on the handlebar.", curve: BRACE },
    { id: "triceps-lateral-head", name: "Triceps, lateral head", group: "Arms", role: "stabiliser", note: "Straightens the elbow with the long head.", curve: BRACE },
    { id: "triceps-medial-head", name: "Triceps, medial head", group: "Arms", role: "stabiliser", note: "Deep elbow extensor, working in every press and lockout.", curve: BRACE },
  ],
};
