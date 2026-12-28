import type { CurvePoint, Exercise } from "./types";
import { shifted } from "./types";

// One bicycle-crunch cycle (both sides) from a Mixamo clip, converted bone for
// bone: lying on the back, elbow to the opposite knee as the other leg
// extends, then the other way. Activation is qualitative.

const scaled = (c: readonly CurvePoint[], k: number): CurvePoint[] => c.map(([x, y]) => [x, y * k] as CurvePoint);
const t = (...pts: [number, number][]): CurvePoint[] => pts;
// Each side by the clip's own turn and legs (2026-12-28): the trunk is furthest to the right, the left elbow to the
// right knee, at about 0.3; the right knee comes in for it as the left leg goes out.
const CRUNCH = t([0, 0.7], [0.1, 0.6], [0.35, 0.95], [0.5, 0.7], [0.6, 0.6], [0.85, 0.95], [1, 0.7]);
const TWIST = t([0, 0.45], [0.15, 0.7], [0.3, 1], [0.45, 0.85], [0.6, 0.45], [0.75, 0.35], [0.9, 0.35], [1, 0.45]);
const HIPFLEX = t([0, 0.6], [0.2, 0.55], [0.4, 0.7], [0.6, 0.85], [0.8, 0.7], [1, 0.6]); // both legs are held off the floor throughout
const QUAD = t([0, 0.5], [0.15, 0.75], [0.3, 0.8], [0.42, 0.45], [0.55, 0.3], [0.85, 0.3], [1, 0.5]); // the leg that goes out
const HAMSTRING = t([0, 0.3], [0.4, 0.35], [0.55, 0.7], [0.7, 0.65], [0.85, 0.35], [1, 0.3]); // the knee that comes in
const BRACE = t([0, 0.6], [0.5, 0.65], [1, 0.6]);

export const bicycleCrunch: Exercise = {
  slug: "bicycle-crunch",
  category: "Core",
  name: "Bicycle crunch",
  durationMs: 1100, // the captured cycle at its real tempo
  anchor: "free",
  credit: "Mixamo (Adobe)",
  native: { clip: "/models/clips/bicycle-crunch.glb" },
  camera: { position: [2.5, 1.7, 1.9], target: [0, 0.3, 0.1] },
  disclaimer:
    "",
  phases: [
    { name: "left elbow to right knee", t0: 0, t1: 0.5 },
    { name: "right elbow to left knee", t0: 0.5, t1: 1 },
  ],
  muscles: [
    { id: "rectus-abdominis", name: "Rectus abdominis", group: "Trunk", role: "prime-mover", note: "Curls the trunk up off the floor on every rep.", curve: CRUNCH },
    { id: "external-obliques", name: "External obliques", group: "Trunk", role: "prime-mover", note: "Twist the trunk to bring the elbow across: the left one takes the left elbow to the right knee.", curve: TWIST, right: shifted(TWIST, 0.5) },
    { id: "internal-obliques", name: "Internal obliques", group: "Trunk", role: "prime-mover", note: "Turn the trunk with the other side's external oblique, their fibres running the other way.", curve: shifted(TWIST, 0.5), right: TWIST },
    { id: "transversus-abdominis", name: "Transversus abdominis", group: "Trunk", role: "stabiliser", note: "Holds the lower back to the floor.", curve: BRACE },
    { id: "rectus-femoris", name: "Rectus femoris", group: "Hip", role: "synergist", note: "Holds the legs up and draws each knee in.", curve: HIPFLEX, right: shifted(HIPFLEX, 0.5) },
    { id: "adductor-longus", name: "Adductor longus", group: "Hip", role: "synergist", note: "Helps flex the hip on the knee that comes in.", curve: HIPFLEX, right: shifted(HIPFLEX, 0.5) },
    { id: "pectineus", name: "Pectineus", group: "Hip", role: "synergist", note: "Adducts and flexes the hip with adductor longus.", curve: scaled(HIPFLEX, 0.8), right: scaled(shifted(HIPFLEX, 0.5), 0.8) },
    { id: "gracilis", name: "Gracilis", group: "Hip", role: "synergist", note: "Adducts the hip along the inner thigh.", curve: scaled(HIPFLEX, 0.7), right: scaled(shifted(HIPFLEX, 0.5), 0.7) },
    { id: "vastus-lateralis", name: "Vastus lateralis", group: "Leg", role: "synergist", note: "Straightens the leg that extends out.", curve: QUAD, right: shifted(QUAD, 0.5) },
    { id: "biceps-femoris", name: "Biceps femoris", group: "Leg", role: "synergist", note: "Bends the knee that comes in.", curve: HAMSTRING, right: shifted(HAMSTRING, 0.5) },
    { id: "tibialis-anterior", name: "Tibialis anterior", group: "Leg", role: "stabiliser", note: "Holds the feet flexed.", curve: BRACE },
    { id: "fibularis", name: "Fibularis longus and brevis", group: "Leg", role: "stabiliser", note: "Steadies the ankle from the outside against tibialis anterior.", curve: scaled(BRACE, 0.8) },
  ],
};
