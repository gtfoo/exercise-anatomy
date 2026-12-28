import type { CurvePoint, Exercise } from "./types";
import { shifted } from "./types";

// One sprint stride cycle (both legs) from a Mixamo clip, converted bone for
// bone and played in place. Timed from the clip's own feet (2026-12-28): the
// left foot is on the ground from 0.30 to 0.55, the right from 0.80 to 1.05,
// and between them both are in the air. "Left" curves are the left side's;
// the right side is half a cycle later. The arms go the other way round: the
// left arm comes forward with the right leg. Activation is qualitative.

const scaled = (c: readonly CurvePoint[], k: number): CurvePoint[] => c.map(([x, y]) => [x, y * k] as CurvePoint);
const t = (...pts: [number, number][]): CurvePoint[] => pts;
const GLUTE = t([0, 0.2], [0.15, 0.3], [0.28, 0.7], [0.38, 1], [0.5, 0.7], [0.6, 0.25], [1, 0.2]); // through the strike and the drive
const HAMSTRING = t([0, 0.25], [0.12, 0.5], [0.24, 0.95], [0.36, 1], [0.5, 0.7], [0.6, 0.35], [0.75, 0.4], [1, 0.25]); // brakes the reaching shin, then drives
const VASTI = t([0, 0.2], [0.2, 0.35], [0.3, 0.8], [0.4, 1], [0.5, 0.6], [0.58, 0.2], [1, 0.2]); // props the knee at the strike
const CALF = t([0, 0.15], [0.25, 0.3], [0.35, 0.75], [0.47, 0.95], [0.56, 0.6], [0.64, 0.2], [1, 0.15]); // the ball of the foot
const SWING = t([0, 0.65], [0.1, 0.4], [0.2, 0.25], [0.45, 0.2], [0.55, 0.5], [0.68, 0.95], [0.82, 0.9], [1, 0.65]); // the knee driven up after the toe leaves
const TOES = t([0, 0.5], [0.2, 0.55], [0.3, 0.6], [0.4, 0.3], [0.55, 0.2], [0.65, 0.5], [1, 0.5]); // the toes held up through the swing
const PELVIS = t([0, 0.3], [0.2, 0.4], [0.3, 0.75], [0.38, 0.85], [0.5, 0.6], [0.6, 0.3], [1, 0.3]);
const ARM = t([0, 0.35], [0.1, 0.55], [0.25, 0.75], [0.4, 0.55], [0.55, 0.25], [0.9, 0.25], [1, 0.35]); // the left arm forward, with the right knee
const BRACE = t([0, 0.55], [0.5, 0.6], [1, 0.55]);

export const sprint: Exercise = {
  slug: "sprint",
  category: "Cardio",
  name: "Sprint",
  durationMs: 570, // the captured stride at its real tempo
  anchor: "free",
  credit: "Mixamo (Adobe)",
  native: { clip: "/models/clips/sprint.glb" },
  camera: { position: [2.8, 1.3, 2.2], target: [0, 0.95, 0] },
  disclaimer:
    "Played in place.",
  phases: [
    { name: "right push-off", t0: 0, t1: 0.1 },
    { name: "left reaches", t0: 0.1, t1: 0.3 },
    { name: "left drives", t0: 0.3, t1: 0.6 },
    { name: "right reaches", t0: 0.6, t1: 0.8 },
    { name: "right drives", t0: 0.8, t1: 1 },
  ],
  muscles: [
    { id: "gluteus-maximus", name: "Gluteus maximus", group: "Hip", role: "prime-mover", note: "Drives the hip through as the foot strikes.", curve: GLUTE, right: shifted(GLUTE, 0.5) },
    { id: "biceps-femoris", name: "Biceps femoris", group: "Hip", role: "prime-mover", note: "Slows the shin as the leg reaches out, then extends the hip through the strike: at its hardest just before and at the landing, which is when sprinters strain it.", curve: HAMSTRING, right: shifted(HAMSTRING, 0.5) },
    { id: "semitendinosus", name: "Semitendinosus", group: "Hip", role: "prime-mover", note: "Hip extension with biceps femoris.", curve: HAMSTRING, right: shifted(HAMSTRING, 0.5) },
    { id: "semimembranosus", name: "Semimembranosus", group: "Hip", role: "prime-mover", note: "Hip extension with the other hamstrings.", curve: HAMSTRING, right: shifted(HAMSTRING, 0.5) },
    { id: "rectus-femoris", name: "Rectus femoris", group: "Hip", role: "prime-mover", note: "Flexes the hip to swing the leg through, then extends the knee.", curve: SWING, right: shifted(SWING, 0.5) },
    { id: "adductor-longus", name: "Adductor longus", group: "Hip", role: "synergist", note: "Helps bring the thigh forward on the swing.", curve: SWING, right: shifted(SWING, 0.5) },
    { id: "pectineus", name: "Pectineus", group: "Hip", role: "synergist", note: "Adducts and flexes the hip with adductor longus.", curve: scaled(SWING, 0.8), right: scaled(shifted(SWING, 0.5), 0.8) },
    { id: "gracilis", name: "Gracilis", group: "Hip", role: "synergist", note: "Adducts the hip along the inner thigh.", curve: scaled(SWING, 0.7), right: scaled(shifted(SWING, 0.5), 0.7) },
    { id: "gluteus-medius", name: "Gluteus medius", group: "Hip", role: "stabiliser", note: "Levels the pelvis on each single-leg stance.", curve: PELVIS, right: shifted(PELVIS, 0.5) },
    { id: "vastus-lateralis", name: "Vastus lateralis", group: "Knee", role: "synergist", note: "Holds the knee from folding as the foot strikes, then helps straighten it.", curve: VASTI, right: shifted(VASTI, 0.5) },
    { id: "vastus-medialis", name: "Vastus medialis", group: "Knee", role: "synergist", note: "Knee extension with the other vasti.", curve: VASTI, right: shifted(VASTI, 0.5) },
    { id: "gastrocnemius-medial", name: "Gastrocnemius (medial)", group: "Ankle", role: "prime-mover", note: "The push-off from the ball of the foot.", curve: CALF, right: shifted(CALF, 0.5) },
    { id: "gastrocnemius-lateral", name: "Gastrocnemius (lateral)", group: "Ankle", role: "prime-mover", note: "Push-off with the medial head.", curve: CALF, right: shifted(CALF, 0.5) },
    { id: "soleus", name: "Soleus", group: "Ankle", role: "synergist", note: "Adds to the push-off and stiffens the ankle at contact.", curve: CALF, right: shifted(CALF, 0.5) },
    { id: "tibialis-anterior", name: "Tibialis anterior", group: "Ankle", role: "synergist", note: "Lifts the toes clear on the swing.", curve: TOES, right: shifted(TOES, 0.5) },
    { id: "fibularis", name: "Fibularis longus and brevis", group: "Ankle", role: "stabiliser", note: "Steadies the ankle from the outside and helps the calf point the foot at push-off.", curve: scaled(CALF, 0.7), right: scaled(shifted(CALF, 0.5), 0.7) },
    { id: "rectus-abdominis", name: "Rectus abdominis", group: "Trunk", role: "stabiliser", note: "Keeps the trunk from folding under the leg drive.", curve: BRACE },
    { id: "external-obliques", name: "External obliques", group: "Trunk", role: "stabiliser", note: "Resist the twist of the arm and leg swing.", curve: BRACE },
    { id: "internal-obliques", name: "Internal obliques", group: "Trunk", role: "stabiliser", note: "Brace and rotate the trunk with the external obliques, fibres the other way.", curve: BRACE },
    { id: "erector-spinae", name: "Erector spinae", group: "Trunk", role: "stabiliser", note: "Hold the trunk tall.", curve: BRACE },
    { id: "anterior-deltoid", name: "Anterior deltoid", group: "Arms", role: "synergist", note: "Drives the arm forward, with the opposite knee.", curve: ARM, right: shifted(ARM, 0.5) },
    { id: "serratus-anterior", name: "Serratus anterior", group: "Arms", role: "synergist", note: "Pins the shoulder blade to the ribs and pulls it forward as the arm reaches or presses.", curve: scaled(ARM, 0.8), right: scaled(shifted(ARM, 0.5), 0.8) },
    { id: "coracobrachialis", name: "Coracobrachialis", group: "Arms", role: "stabiliser", note: "Helps lift the arm forward and draws it in to the body.", curve: scaled(ARM, 0.5), right: scaled(shifted(ARM, 0.5), 0.5) },
    { id: "posterior-deltoid", name: "Posterior deltoid", group: "Arms", role: "synergist", note: "Drives the elbow back.", curve: shifted(ARM, 0.5), right: ARM },
  ],
};
