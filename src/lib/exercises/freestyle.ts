import type { CurvePoint, Exercise } from "./types";
import { shifted } from "./types";
import type { MotionClip3D } from "@/lib/kinematics/types";
import motion3d from "@/lib/motion/freestyle-3d.json";

// One stroke cycle (two arm pulls) from CMU subject 126 trial 12, captured on
// land with the subject miming the stroke. Timed to the LEFT arm from the
// clip's own hands (2026-12-28): t = 0 is just after its entry, it reaches out
// in front to 0.3, pulls to 0.55, pushes past the hip to 0.65 and recovers over
// the water; the right arm is half a cycle out of phase. The legs flutter five
// beats a cycle. Activation is qualitative: no water, no propulsive forces, so
// nothing can be estimated.

const scaled = (c: readonly CurvePoint[], k: number): CurvePoint[] => c.map(([x, y]) => [x, y * k] as CurvePoint);
const t = (...pts: [number, number][]): CurvePoint[] => pts;
const PULLER = t([0, 0.25], [0.2, 0.3], [0.3, 0.6], [0.4, 0.95], [0.48, 1], [0.56, 0.75], [0.64, 0.35], [0.75, 0.2], [1, 0.25]);
const FINISH = t([0, 0.2], [0.35, 0.3], [0.48, 0.65], [0.57, 0.95], [0.64, 0.5], [0.75, 0.25], [1, 0.2]);
const RECOVERY = t([0, 0.35], [0.1, 0.25], [0.5, 0.25], [0.6, 0.5], [0.7, 0.85], [0.82, 0.8], [0.92, 0.55], [1, 0.35]);
const BICEPS = t([0, 0.3], [0.25, 0.4], [0.38, 0.7], [0.5, 0.45], [0.6, 0.25], [0.72, 0.5], [0.85, 0.45], [1, 0.3]);
const ROLL = t([0, 0.8], [0.1, 0.85], [0.25, 0.45], [0.4, 0.3], [0.65, 0.3], [0.85, 0.5], [1, 0.8]); // rolls the left shoulder forward, onto the reach
const CUFF = t([0, 0.4], [0.5, 0.5], [1, 0.4]);
// The left leg's downbeats, five a cycle; its upbeats, and the right leg's downbeats, fall between them.
const DOWN: CurvePoint[] = Array.from({ length: 11 }, (_, i) => [i / 10, i % 2 ? 0.45 : 0.85] as CurvePoint);
const UP = shifted(DOWN, 0.1);
const BRACE = t([0, 0.35], [0.5, 0.45], [1, 0.35]);

export const freestyle: Exercise = {
  slug: "freestyle",
  category: "Swimming",
  name: "Freestyle swimming",
  durationMs: 2230, // the captured cycle at its real tempo
  anchor: "free",
  // Root motion starts at the figure's standing pelvis height; lifted so the
  // back breaks the surface (the same placement as before the extractor made
  // root motion relative to the cycle start rather than the take start).
  rootOffset: [0, 0.216, 0],
  environment: "water",
  waterLevel: 0.92,
  camera: { position: [2.6, 2.2, 2.4], target: [0, 0.95, 0] },
  motion3d: motion3d as unknown as MotionClip3D,
  // The same CMU retarget, converted onto the rigged figure's skeleton with the root offset baked in.
  native: { clip: "/models/clips/freestyle.glb" },
  disclaimer:
    "Captured on land, not in water.",
  phases: [
    { name: "left reach, right pull", t0: 0, t1: 0.3 },
    { name: "left pull", t0: 0.3, t1: 0.55 },
    { name: "left push", t0: 0.55, t1: 0.65 },
    { name: "left recovery", t0: 0.65, t1: 1 },
  ],
  muscles: [
    // Back and shoulder
    {
      id: "latissimus-dorsi",
      name: "Latissimus dorsi",
      group: "Back",
      role: "prime-mover",
      note: "The engine of the pull: brings the arm from extended in front to the hip against the water.",
      curve: PULLER, right: shifted(PULLER, 0.5),
    },
    {
      id: "teres-major",
      name: "Teres major",
      group: "Back",
      role: "synergist",
      note: "Pulls with the lat through the middle of the stroke.",
      curve: PULLER, right: shifted(PULLER, 0.5),
    },
    {
      id: "pectoralis-major",
      name: "Pectoralis major",
      group: "Chest",
      role: "prime-mover",
      note: "Drives the early pull, sweeping the arm down and in from the catch.",
      curve: PULLER, right: shifted(PULLER, 0.5),
    },
    {
      id: "pectoralis-minor",
      name: "Pectoralis minor",
      group: "Chest",
      role: "stabiliser",
      note: "Pulls the shoulder blade forward and down under the pectoralis major.",
      curve: scaled(PULLER, 0.6), right: scaled(shifted(PULLER, 0.5), 0.6),
    },
    {
      id: "posterior-deltoid",
      name: "Posterior deltoid",
      group: "Shoulder",
      role: "synergist",
      note: "Lifts the elbow out of the water and leads the recovery.",
      curve: RECOVERY, right: shifted(RECOVERY, 0.5),
    },
    {
      id: "middle-trapezius",
      name: "Middle trapezius",
      group: "Shoulder",
      role: "synergist",
      note: "Holds the shoulder blade back through the recovery and re-entry.",
      curve: RECOVERY, right: shifted(RECOVERY, 0.5),
    },
    {
      id: "rhomboids",
      name: "Rhomboids",
      group: "Shoulder",
      role: "synergist",
      note: "Retract the shoulder blade during recovery.",
      curve: RECOVERY, right: shifted(RECOVERY, 0.5),
    },
    {
      id: "infraspinatus",
      name: "Infraspinatus",
      group: "Shoulder",
      role: "stabiliser",
      note: "Rotator cuff. Keeps the humeral head centred through the full circle of the stroke; the muscle most swimmers injure.",
      curve: CUFF, right: shifted(CUFF, 0.5),
    },
    {
      id: "subscapularis",
      name: "Subscapularis",
      group: "Shoulder",
      role: "stabiliser",
      note: "The front of the rotator cuff: holds the humeral head in the socket under load.",
      curve: CUFF, right: shifted(CUFF, 0.5),
    },
    {
      id: "teres-minor",
      name: "Teres minor",
      group: "Shoulder",
      role: "stabiliser",
      note: "Rotator cuff, with infraspinatus.",
      curve: CUFF, right: shifted(CUFF, 0.5),
    },

    // Arm
    {
      id: "triceps-long-head",
      name: "Triceps, long head",
      group: "Arm",
      role: "prime-mover",
      note: "Finishes the stroke: extends the elbow to push water past the hip.",
      curve: FINISH, right: shifted(FINISH, 0.5),
    },
    {
      id: "triceps-lateral-head",
      name: "Triceps, lateral head",
      group: "Arm",
      role: "prime-mover",
      note: "Straightens the elbow with the long head.",
      curve: FINISH, right: shifted(FINISH, 0.5),
    },
    {
      id: "triceps-medial-head",
      name: "Triceps, medial head",
      group: "Arm",
      role: "prime-mover",
      note: "Deep elbow extensor, working in every press and lockout.",
      curve: FINISH, right: shifted(FINISH, 0.5),
    },
    {
      id: "biceps-brachii",
      name: "Biceps brachii",
      group: "Arm",
      role: "synergist",
      note: "Bends the elbow into the high-elbow catch, then relaxes.",
      curve: BICEPS, right: shifted(BICEPS, 0.5),
    },
    {
      id: "forearm-flexors",
      name: "Forearm flexors",
      group: "Arm",
      role: "stabiliser",
      note: "Hold the hand as a paddle against the water.",
      curve: PULLER, right: shifted(PULLER, 0.5),
    },
    {
      id: "forearm-extensors",
      name: "Forearm extensors",
      group: "Arm",
      role: "stabiliser",
      note: "Hold the wrist steady from the back against the flexors' grip.",
      curve: scaled(PULLER, 0.6), right: scaled(shifted(PULLER, 0.5), 0.6),
    },

    // Trunk
    {
      id: "rectus-abdominis",
      name: "Rectus abdominis",
      group: "Trunk",
      role: "stabiliser",
      note: "Keeps the body long and level between the strokes.",
      curve: BRACE,
    },
    {
      id: "external-obliques",
      name: "External obliques",
      group: "Trunk",
      role: "synergist",
      note: "Drive and control the body roll from one side to the other.",
      curve: ROLL, right: shifted(ROLL, 0.5),
    },
    {
      id: "internal-obliques",
      name: "Internal obliques",
      group: "Trunk",
      role: "synergist",
      note: "Brace and rotate the trunk with the external obliques, fibres the other way.",
      curve: shifted(ROLL, 0.5), right: ROLL,
    },
    {
      id: "erector-spinae",
      name: "Erector spinae",
      group: "Trunk",
      role: "stabiliser",
      note: "Hold the spine straight against the kick and the roll.",
      curve: BRACE,
    },

    // Kick
    {
      id: "gluteus-maximus",
      name: "Gluteus maximus",
      group: "Kick",
      role: "prime-mover",
      note: "Powers the upbeat of the flutter kick with the hamstrings.",
      curve: UP, right: DOWN,
    },
    {
      id: "rectus-femoris",
      name: "Rectus femoris",
      group: "Kick",
      role: "prime-mover",
      note: "Flexes the hip for the downbeat, the propulsive half of the kick.",
      curve: DOWN, right: UP,
    },
    {
      id: "biceps-femoris",
      name: "Biceps femoris",
      group: "Kick",
      role: "synergist",
      note: "Extends the hip on the upbeat and controls the knee.",
      curve: UP, right: DOWN,
    },
    {
      id: "gastrocnemius-medial",
      name: "Gastrocnemius (medial)",
      group: "Kick",
      role: "stabiliser",
      note: "Points the foot so the kick pushes water rather than dragging.",
      curve: BRACE,
    },
    {
      id: "gastrocnemius-lateral",
      name: "Gastrocnemius (lateral)",
      group: "Kick",
      role: "stabiliser",
      note: "Points the foot with the medial head.",
      curve: BRACE,
    },
  ],
};
