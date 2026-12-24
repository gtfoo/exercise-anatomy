import type { CurvePoint, Exercise } from "./types";

// The squat out of a Mixamo clip of one (frames 173-227 of three clips that
// also picked the bar up, pressed it and set it down), its ends eased together
// so that it repeats (tools/myo/loop_clip.py): down to the bottom at 0.5 and up
// again. Captured at 1.8 s, played a little slower. The bar is drawn between
// the hands. Activation is qualitative.

const scaled = (c: readonly CurvePoint[], k: number): CurvePoint[] => c.map(([x, y]) => [x, y * k] as CurvePoint);
const t = (...pts: [number, number][]): CurvePoint[] => pts;
const LEGS = t([0, 0.45], [0.5, 1], [1, 0.45]);
const BACK = t([0, 0.7], [0.5, 0.85], [1, 0.7]);
const OVERHEAD = t([0, 0.97], [0.5, 1], [1, 0.97]);
const HINGE = t([0, 0.46], [0.5, 0.5], [1, 0.46]);
const CALF = t([0, 0.4], [0.5, 0.6], [1, 0.4]);
const GRIP = t([0, 0.7], [1, 0.7]);
const BRACE = t([0, 0.85], [1, 0.85]);

export const overheadSquat: Exercise = {
  slug: "overhead-squat",
  category: "Weights",
  name: "Overhead squat",
  durationMs: 2600,
  anchor: "free",
  props: "barbell",
  credit: "Mixamo (Adobe)",
  native: { clip: "/models/clips/overhead-squat.glb" },
  camera: { position: [3.2, 1.6, 2.2], target: [0, 1.0, 0.1] },
  disclaimer:
    "The bar stays locked out overhead from the first squat to the last.",
  phases: [
    { name: "squat down", t0: 0, t1: 0.5 },
    { name: "stand up", t0: 0.5, t1: 1 },
  ],
  muscles: [
    { id: "vastus-lateralis", name: "Vastus lateralis", group: "Quadriceps", role: "prime-mover", note: "Knee extension out of the squat.", curve: LEGS, stretch: t([0, 0.08], [0.5, 0.7], [1, 0.08]) },
    { id: "vastus-medialis", name: "Vastus medialis", group: "Quadriceps", role: "prime-mover", note: "Knee extension with the other vasti.", curve: LEGS, stretch: t([0, 0.08], [0.5, 0.7], [1, 0.08]) },
    { id: "vastus-intermedius", name: "Vastus intermedius", group: "Quadriceps", role: "prime-mover", note: "Deep knee extensor.", curve: LEGS },
    { id: "rectus-femoris", name: "Rectus femoris", group: "Quadriceps", role: "synergist", note: "Knee extension; slack at the bottom where the hip is flexed.", curve: t([0, 0.58], [0.5, 0.5], [1, 0.58]) },
    { id: "gluteus-maximus", name: "Gluteus maximus", group: "Gluteals", role: "prime-mover", note: "Hip extension out of the deep squat.", curve: LEGS, stretch: t([0, 0.08], [0.5, 0.8], [1, 0.08]) },
    { id: "gluteus-medius", name: "Gluteus medius", group: "Gluteals", role: "stabiliser", note: "Keeps the knees tracking over the feet.", curve: t([0, 0.63], [0.5, 0.7], [1, 0.63]) },
    { id: "biceps-femoris", name: "Biceps femoris", group: "Hamstrings", role: "synergist", note: "Helps extend the hip out of the squat.", curve: HINGE },
    { id: "semitendinosus", name: "Semitendinosus", group: "Hamstrings", role: "synergist", note: "Hip extension with biceps femoris.", curve: HINGE },
    { id: "adductor-magnus", name: "Adductor magnus", group: "Adductors", role: "synergist", note: "Hip extension from the bottom of the squat.", curve: t([0, 0.4], [0.5, 0.8], [1, 0.4]) },
    { id: "erector-spinae", name: "Erector spinae", group: "Trunk", role: "prime-mover", note: "Holds the trunk upright under the overhead bar.", curve: BACK },
    { id: "gastrocnemius-medial", name: "Gastrocnemius (medial)", group: "Lower leg", role: "synergist", note: "Ankle balance under the bar.", curve: CALF },
    { id: "gastrocnemius-lateral", name: "Gastrocnemius (lateral)", group: "Lower leg", role: "synergist", note: "Ankle balance with the medial head.", curve: CALF },
    { id: "soleus", name: "Soleus", group: "Lower leg", role: "synergist", note: "Ankle work with the knees far forward at the bottom.", curve: t([0, 0.4], [0.5, 0.8], [1, 0.4]) },
    { id: "anterior-deltoid", name: "Anterior deltoid", group: "Shoulder", role: "prime-mover", note: "Holds the bar overhead through the squat.", curve: OVERHEAD },
    { id: "serratus-anterior", name: "Serratus anterior", group: "Shoulder", role: "synergist", note: "Pins the shoulder blade to the ribs and pulls it forward as the arm reaches or presses.", curve: scaled(OVERHEAD, 0.8) },
    { id: "coracobrachialis", name: "Coracobrachialis", group: "Shoulder", role: "stabiliser", note: "Helps lift the arm forward and draws it in to the body.", curve: scaled(OVERHEAD, 0.5) },
    { id: "middle-deltoid", name: "Middle deltoid", group: "Shoulder", role: "synergist", note: "Overhead support with the anterior fibres.", curve: OVERHEAD },
    { id: "triceps-long-head", name: "Triceps, long head", group: "Arm", role: "prime-mover", note: "Locks the elbows out under the bar.", curve: OVERHEAD },
    { id: "triceps-lateral-head", name: "Triceps, lateral head", group: "Arm", role: "prime-mover", note: "Straightens the elbow with the long head.", curve: OVERHEAD },
    { id: "triceps-medial-head", name: "Triceps, medial head", group: "Arm", role: "prime-mover", note: "Deep elbow extensor, working in every press and lockout.", curve: OVERHEAD },
    { id: "upper-trapezius", name: "Upper trapezius", group: "Shoulder", role: "synergist", note: "Rotates the shoulder blades up and supports the bar overhead.", curve: OVERHEAD },
    { id: "lower-trapezius", name: "Lower trapezius", group: "Shoulder", role: "stabiliser", note: "Keeps the shoulder blades down and back under the bar.", curve: OVERHEAD },
    { id: "supraspinatus", name: "Supraspinatus", group: "Shoulder", role: "stabiliser", note: "Seats the shoulder under the load.", curve: OVERHEAD },
    { id: "infraspinatus", name: "Infraspinatus", group: "Shoulder", role: "stabiliser", note: "Rotator cuff, steadying the bar overhead.", curve: OVERHEAD },
    { id: "subscapularis", name: "Subscapularis", group: "Shoulder", role: "stabiliser", note: "The front of the rotator cuff: holds the humeral head in the socket under load.", curve: OVERHEAD },
    { id: "latissimus-dorsi", name: "Latissimus dorsi", group: "Back", role: "stabiliser", note: "Lengthened with the arms overhead; steadies the bar.", curve: t([0, 0.5], [1, 0.5]), stretch: t([0, 0.6], [1, 0.6]) },
    { id: "forearm-flexors", name: "Forearm flexors", group: "Arm", role: "stabiliser", note: "Grip the bar.", curve: GRIP },
    { id: "forearm-extensors", name: "Forearm extensors", group: "Arm", role: "stabiliser", note: "Hold the wrist steady from the back against the flexors' grip.", curve: scaled(GRIP, 0.6) },
    { id: "rectus-abdominis", name: "Rectus abdominis", group: "Trunk", role: "stabiliser", note: "Braces the trunk under the overhead bar.", curve: BRACE },
    { id: "external-obliques", name: "External obliques", group: "Trunk", role: "stabiliser", note: "Brace the trunk with rectus abdominis.", curve: BRACE },
    { id: "internal-obliques", name: "Internal obliques", group: "Trunk", role: "stabiliser", note: "Brace and rotate the trunk with the external obliques, fibres the other way.", curve: BRACE },
    { id: "transversus-abdominis", name: "Transversus abdominis", group: "Trunk", role: "stabiliser", note: "Deep brace.", curve: BRACE },
  ],
};
