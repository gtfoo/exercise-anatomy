import type { CurvePoint, Exercise } from "./types";

// One clean and jerk from a Mixamo clip (frames 103-485 of a longer take that
// walked up to the bar and away again), converted bone for bone. It ends as the
// bar comes back to the floor, where the next one starts, and the recovery from
// the split brings the feet back to where they stood (tools/myo/loop_clip.py).
// The bar is drawn between the hands. As fractions of the 12.7 s, read off the
// bar's height and the feet: down to the bar and set until it leaves the floor
// at 0.23, first pull to 0.26, second pull to 0.3, caught in the front squat at
// 0.36, stood up by 0.42, racked to 0.59, dip and drive to 0.64, split jerk to
// 0.75, feet together by 0.8, held to 0.85, then lowered to the shoulders, the
// hips and the floor. Activation is qualitative.

const scaled = (c: readonly CurvePoint[], k: number): CurvePoint[] => c.map(([x, y]) => [x, y * k] as CurvePoint);
const t = (...pts: [number, number][]): CurvePoint[] => pts;
const BACK = t([0, 0.5], [0.14, 0.7], [0.245, 0.95], [0.28, 1], [0.356, 0.8], [0.4, 0.85], [0.595, 0.6], [0.745, 0.7], [0.85, 0.6], [1, 0.5]); // the spine held through the pull and under the rack
const SHRUG = t([0, 0.2], [0.245, 0.4], [0.28, 1], [0.321, 0.6], [0.4, 0.5], [0.595, 0.5], [0.641, 0.9], [0.745, 0.7], [0.85, 0.6], [0.92, 0.3], [1, 0.2]); // the second pull and the jerk
const OVERHEAD = t([0, 0.1], [0.595, 0.15], [0.635, 0.7], [0.66, 1], [0.745, 0.95], [0.85, 0.85], [0.88, 0.4], [1, 0.1]); // shoulders and triceps: the jerk and the lockout
const GRIP = t([0, 0.6], [0.28, 0.9], [0.356, 0.5], [0.595, 0.5], [0.85, 0.7], [0.95, 0.8], [1, 0.6]);
const BRACE = t([0, 0.5], [0.245, 0.7], [0.356, 0.8], [0.595, 0.7], [0.745, 0.85], [0.85, 0.7], [1, 0.5]);
// The split jerk lands the LEFT foot forward (t 0.64-0.75): the front leg's quads and glutes catch and then push
// back to recover; the back (right) foot is on its toes with the hip extended, so its calf works and its hip flexor
// is on stretch.
const PULL_L = t([0, 0.3], [0.14, 0.6], [0.245, 0.9], [0.28, 1], [0.321, 0.3], [0.356, 0.7], [0.4, 0.9], [0.476, 0.4], [0.595, 0.5], [0.625, 0.9], [0.641, 1], [0.66, 0.8], [0.745, 0.9], [0.85, 0.4], [0.95, 0.5], [1, 0.3]);
const PULL_R = t([0, 0.3], [0.14, 0.6], [0.245, 0.9], [0.28, 1], [0.321, 0.3], [0.356, 0.7], [0.4, 0.9], [0.476, 0.4], [0.595, 0.5], [0.625, 0.9], [0.641, 0.5], [0.66, 0.35], [0.745, 0.5], [0.85, 0.4], [0.95, 0.5], [1, 0.3]);
const CALF_L = t([0, 0.2], [0.26, 0.4], [0.28, 1], [0.304, 0.3], [0.595, 0.3], [0.625, 1], [0.654, 0.3], [0.745, 0.5], [0.85, 0.3], [1, 0.2]);
const CALF_R = t([0, 0.2], [0.26, 0.4], [0.28, 1], [0.304, 0.3], [0.595, 0.3], [0.625, 1], [0.654, 0.9], [0.745, 0.8], [0.792, 0.4], [0.85, 0.3], [1, 0.2]);
const BACK_HIP = t([0, 0], [0.625, 0], [0.654, 0.6], [0.745, 0.5], [0.815, 0], [1, 0]); // the back leg's hip flexor lengthened in the split
const ARMPULL = t([0, 0.1], [0.26, 0.2], [0.295, 0.7], [0.33, 0.9], [0.378, 0.5], [0.595, 0.4], [0.88, 0.6], [0.95, 0.4], [1, 0.1]); // pulling under the bar, then holding the rack

export const cleanAndJerk: Exercise = {
  slug: "clean-and-jerk",
  category: "Weights",
  name: "Clean and jerk",
  durationMs: 12730, // the captured lift at its real tempo
  anchor: "free",
  props: "barbell",
  credit: "Mixamo (Adobe)",
  native: { clip: "/models/clips/clean-and-jerk.glb" },
  camera: { position: [3.2, 1.5, 2.2], target: [0, 1.0, 0.1] },
  disclaimer:
    "",
  phases: [
    { name: "set", t0: 0, t1: 0.23 },
    { name: "first pull", t0: 0.23, t1: 0.26 },
    { name: "second pull", t0: 0.26, t1: 0.3 },
    { name: "catch", t0: 0.3, t1: 0.36 },
    { name: "front squat", t0: 0.36, t1: 0.42 },
    { name: "rack", t0: 0.42, t1: 0.59 },
    { name: "dip and drive", t0: 0.59, t1: 0.64 },
    { name: "split jerk (left foot forward)", t0: 0.64, t1: 0.75 },
    { name: "recover", t0: 0.75, t1: 0.8 },
    { name: "hold", t0: 0.8, t1: 0.85 },
    { name: "lower", t0: 0.85, t1: 1 },
  ],
  muscles: [
    { id: "vastus-lateralis", name: "Vastus lateralis", group: "Quadriceps", role: "prime-mover", note: "Knee extension in both pulls, out of the front squat, and in the drive.", curve: PULL_L, right: PULL_R },
    { id: "vastus-medialis", name: "Vastus medialis", group: "Quadriceps", role: "prime-mover", note: "Knee extension with the other vasti.", curve: PULL_L, right: PULL_R },
    { id: "vastus-intermedius", name: "Vastus intermedius", group: "Quadriceps", role: "prime-mover", note: "Deep knee extensor.", curve: PULL_L, right: PULL_R },
    { id: "rectus-femoris", name: "Rectus femoris", group: "Quadriceps", role: "synergist", note: "Knee extension; slack when the hip is flexed at the bottom. On the back leg of the split it is on stretch.", curve: t([0, 0.2], [0.28, 0.7], [0.4, 0.6], [0.625, 0.7], [0.85, 0.4], [1, 0.2]), stretchRight: BACK_HIP },
    { id: "gluteus-maximus", name: "Gluteus maximus", group: "Gluteals", role: "prime-mover", note: "Hip extension: the second pull, standing from the front squat, the split recovery.", curve: PULL_L, right: PULL_R },
    { id: "biceps-femoris", name: "Biceps femoris", group: "Hamstrings", role: "prime-mover", note: "Hip extension through the first pull, on stretch at the set.", curve: t([0, 0.4], [0.14, 0.7], [0.245, 0.9], [0.28, 0.8], [0.356, 0.5], [0.4, 0.7], [0.595, 0.4], [0.745, 0.6], [0.85, 0.5], [1, 0.4]), stretch: t([0, 0.7], [0.14, 0.7], [0.245, 0.3], [0.28, 0.05], [0.95, 0.05], [1, 0.7]) },
    { id: "semitendinosus", name: "Semitendinosus", group: "Hamstrings", role: "synergist", note: "Hip extension with biceps femoris.", curve: t([0, 0.4], [0.14, 0.65], [0.245, 0.85], [0.28, 0.75], [0.356, 0.5], [0.4, 0.65], [0.595, 0.4], [0.745, 0.55], [0.85, 0.5], [1, 0.4]), stretch: t([0, 0.7], [0.14, 0.7], [0.245, 0.3], [0.28, 0.05], [0.95, 0.05], [1, 0.7]) },
    { id: "adductor-magnus", name: "Adductor magnus", group: "Adductors", role: "synergist", note: "Hip extension from the deep catch.", curve: t([0, 0.3], [0.245, 0.6], [0.356, 0.8], [0.4, 0.7], [0.595, 0.3], [0.745, 0.6], [1, 0.3]) },
    { id: "erector-spinae", name: "Erector spinae", group: "Trunk", role: "prime-mover", note: "Holds the back flat through the pulls and upright under the rack and the jerk.", curve: BACK },
    { id: "gastrocnemius-medial", name: "Gastrocnemius (medial)", group: "Lower leg", role: "synergist", note: "Finishes the second pull and the drive on the toes.", curve: CALF_L, right: CALF_R },
    { id: "gastrocnemius-lateral", name: "Gastrocnemius (lateral)", group: "Lower leg", role: "synergist", note: "Ankle extension with the medial head.", curve: CALF_L, right: CALF_R },
    { id: "soleus", name: "Soleus", group: "Lower leg", role: "synergist", note: "Ankle extension and balance in the split.", curve: CALF_L, right: CALF_R },
    { id: "upper-trapezius", name: "Upper trapezius", group: "Shoulder", role: "prime-mover", note: "Shrugs the bar high in the second pull; supports it in the rack and overhead.", curve: SHRUG },
    { id: "anterior-deltoid", name: "Anterior deltoid", group: "Shoulder", role: "prime-mover", note: "Drives the bar up in the jerk and holds it overhead.", curve: OVERHEAD },
    { id: "serratus-anterior", name: "Serratus anterior", group: "Shoulder", role: "synergist", note: "Pins the shoulder blade to the ribs and pulls it forward as the arm reaches or presses.", curve: scaled(OVERHEAD, 0.8) },
    { id: "coracobrachialis", name: "Coracobrachialis", group: "Shoulder", role: "stabiliser", note: "Helps lift the arm forward and draws it in to the body.", curve: scaled(OVERHEAD, 0.5) },
    { id: "middle-deltoid", name: "Middle deltoid", group: "Shoulder", role: "synergist", note: "Overhead support with the anterior fibres.", curve: OVERHEAD },
    { id: "triceps-long-head", name: "Triceps, long head", group: "Arm", role: "prime-mover", note: "Locks the elbows out overhead.", curve: OVERHEAD },
    { id: "triceps-lateral-head", name: "Triceps, lateral head", group: "Arm", role: "prime-mover", note: "Straightens the elbow with the long head.", curve: OVERHEAD },
    { id: "triceps-medial-head", name: "Triceps, medial head", group: "Arm", role: "prime-mover", note: "Deep elbow extensor, working in every press and lockout.", curve: OVERHEAD },
    { id: "supraspinatus", name: "Supraspinatus", group: "Shoulder", role: "stabiliser", note: "Seats the shoulder under the overhead load.", curve: t([0, 0.2], [0.595, 0.3], [0.66, 0.8], [0.85, 0.7], [0.92, 0.3], [1, 0.2]) },
    { id: "infraspinatus", name: "Infraspinatus", group: "Shoulder", role: "stabiliser", note: "Rotator cuff, steadying the bar overhead.", curve: t([0, 0.2], [0.595, 0.3], [0.66, 0.7], [0.85, 0.6], [0.92, 0.3], [1, 0.2]) },
    { id: "subscapularis", name: "Subscapularis", group: "Shoulder", role: "stabiliser", note: "The front of the rotator cuff: holds the humeral head in the socket under load.", curve: t([0, 0.2], [0.595, 0.3], [0.66, 0.7], [0.85, 0.6], [0.92, 0.3], [1, 0.2]) },
    { id: "latissimus-dorsi", name: "Latissimus dorsi", group: "Back", role: "synergist", note: "Keeps the bar close to the body through the pull.", curve: t([0, 0.4], [0.245, 0.7], [0.28, 0.6], [0.356, 0.3], [0.85, 0.4], [0.95, 0.6], [1, 0.4]) },
    { id: "biceps-brachii", name: "Biceps brachii", group: "Arm", role: "synergist", note: "Pulls the body under the bar into the rack.", curve: ARMPULL },
    { id: "forearm-flexors", name: "Forearm flexors", group: "Arm", role: "stabiliser", note: "Grip the bar.", curve: GRIP },
    { id: "forearm-extensors", name: "Forearm extensors", group: "Arm", role: "stabiliser", note: "Hold the wrist steady from the back against the flexors' grip.", curve: scaled(GRIP, 0.6) },
    { id: "middle-trapezius", name: "Middle trapezius", group: "Shoulder", role: "stabiliser", note: "Holds the shoulder blades back under the bar.", curve: BRACE },
    { id: "rhomboids", name: "Rhomboids", group: "Shoulder", role: "stabiliser", note: "Shoulder blade control with the middle trapezius.", curve: BRACE },
    { id: "rectus-abdominis", name: "Rectus abdominis", group: "Trunk", role: "stabiliser", note: "Braces the trunk under the rack and the overhead bar.", curve: BRACE },
    { id: "external-obliques", name: "External obliques", group: "Trunk", role: "stabiliser", note: "Brace the trunk with rectus abdominis.", curve: BRACE },
    { id: "internal-obliques", name: "Internal obliques", group: "Trunk", role: "stabiliser", note: "Brace and rotate the trunk with the external obliques, fibres the other way.", curve: BRACE },
    { id: "transversus-abdominis", name: "Transversus abdominis", group: "Trunk", role: "stabiliser", note: "Deep brace.", curve: BRACE },
  ],
};
