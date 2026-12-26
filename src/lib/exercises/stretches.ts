import { MUSCLES } from "../muscles";
import type { CurvePoint, Exercise, MuscleActivation } from "./types";

// Stretches, designed (tools/myo/designed_clip.py): each cycle moves
// into the stretch over its first 40 %, holds to 75 %, then eases out. The
// point of each is the teal channel: the muscle being lengthened. What works
// is whatever holds the position. Activation is qualitative.

const t = (...pts: [number, number][]): CurvePoint[] => pts;
const ENTER = 0.4;
const RELEASE = 0.75;
const HOLD = (v: number) => t([0, Math.min(v, 0.15)], [ENTER, v], [RELEASE, v], [1, Math.min(v, 0.15)]);
const PHASES = [
  { name: "ease in", t0: 0, t1: ENTER },
  { name: "hold", t0: ENTER, t1: RELEASE },
  { name: "ease out", t0: RELEASE, t1: 1 },
];
const DISCLAIMER =
  "Eased into, held, eased out.";
const m = (id: string, name: string, group: string, role: MuscleActivation["role"], v: number, note: string, vr?: number): MuscleActivation => ({
  id,
  name,
  group,
  role,
  note,
  curve: HOLD(v),
  ...(vr !== undefined ? { right: HOLD(vr) } : {}),
});
const st = (base: MuscleActivation, s: number, sr?: number): MuscleActivation => ({ ...base, stretch: HOLD(s), ...(sr !== undefined ? { stretchRight: HOLD(sr) } : {}) });
const stretch = (slug: string, name: string, what: string, camera: Exercise["camera"], muscles: MuscleActivation[], extra: Partial<Exercise> = {}): Exercise => ({
  slug,
  category: "Stretches",
  name,
  durationMs: 6000,
  anchor: "free",
  native: { clip: `/models/clips/${slug}.glb` },
  camera,
  disclaimer: DISCLAIMER + " " + what,
  phases: PHASES,
  muscles,
  ...extra,
});

export const quadStretch = stretch(
  "quad-stretch",
  "Standing quad stretch",
  "Standing on the left leg, the right heel drawn to the buttock and held.",
  { position: [3.0, 1.4, 1.8], target: [0, 0.9, 0] },
  [
    st(m("rectus-femoris", "Rectus femoris", "Bent leg", "stabiliser", 0.1, "Right: the target, lengthened over both the hip and the fully bent knee.", 0.1), 0.05, 0.9),
    st(m("vastus-lateralis", "Vastus lateralis", "Bent leg", "stabiliser", 0.45, "Right: lengthened by the full knee bend. Left: holds the standing knee.", 0.1), 0.05, 0.6),
    st(m("vastus-medialis", "Vastus medialis", "Bent leg", "stabiliser", 0.45, "Right: lengthened by the knee bend.", 0.1), 0.05, 0.6),
    st(m("vastus-intermedius", "Vastus intermedius", "Bent leg", "stabiliser", 0.3, "Right: lengthened with the other vasti.", 0.1), 0.05, 0.6),
    st(m("pectineus", "Pectineus", "Bent leg", "stabiliser", 0.1, "Right: lengthened as the thigh drops back.", 0.1), 0.05, 0.4),
    m("biceps-femoris", "Biceps femoris", "Bent leg", "synergist", 0.2, "Right: helps hold the heel up to the hand.", 0.35),
    m("gluteus-maximus", "Gluteus maximus", "Bent leg", "synergist", 0.4, "Right: draws the thigh back in line with the body. Left: the standing hip.", 0.5),
    m("gluteus-medius", "Gluteus medius", "Standing leg", "prime-mover", 0.85, "Left: keeps the pelvis level on one foot.", 0.2),
    m("gluteus-minimus", "Gluteus minimus", "Standing leg", "synergist", 0.65, "Left: pelvis control with the medius.", 0.2),
    m("soleus", "Soleus", "Standing leg", "stabiliser", 0.5, "Left: ankle balance.", 0.1),
    m("fibularis", "Fibularis longus and brevis", "Standing leg", "stabiliser", 0.5, "Left: steadies the standing ankle from the outside.", 0.1),
    m("tibialis-anterior", "Tibialis anterior", "Standing leg", "stabiliser", 0.5, "Left: ankle balance from the front.", 0.1),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "synergist", 0.45, "Tucks the pelvis so the front of the hip opens rather than the back arching."),
    m("erector-spinae", "Erector spinae", "Trunk", "stabiliser", 0.4, "Keeps the trunk tall."),
    m("posterior-deltoid", "Posterior deltoid", "Arms", "synergist", 0.3, "Right: holds the arm back to the foot. Left: the balancing arm.", 0.45),
    m("biceps-brachii", "Biceps brachii", "Arms", "stabiliser", 0.1, "Right: holds the foot.", 0.4),
    m("forearm-flexors", "Forearm flexors", "Arms", "stabiliser", 0.1, "Right: grips the foot.", 0.5),
    m("middle-deltoid", "Middle deltoid", "Arms", "stabiliser", 0.5, "Left: holds the arm out for balance.", 0.15),
  ],
);

export const calfStretch = stretch(
  "calf-stretch",
  "Calf stretch",
  "The right leg back straight with the heel down, the left knee bent, the hands on the front thigh, leaning in.",
  { position: [1.6, 1.2, 3.0], target: [0, 0.75, 0.1] },
  [
    st(m("gastrocnemius-medial", "Gastrocnemius (medial)", "Back leg", "stabiliser", 0.1, "Right: the target, lengthened over the straight knee and the dropped heel.", 0.1), 0.05, 0.9),
    st(m("gastrocnemius-lateral", "Gastrocnemius (lateral)", "Back leg", "stabiliser", 0.1, "Right: lengthened with the medial head.", 0.1), 0.05, 0.9),
    st(m("soleus", "Soleus", "Back leg", "stabiliser", 0.15, "Right: lengthened by the dropped heel; more so with the knee bent, which this version does not do.", 0.15), 0.05, 0.6),
    st(m("biceps-femoris", "Biceps femoris", "Back leg", "stabiliser", 0.15, "Right: mildly lengthened behind the straight leg.", 0.15), 0.05, 0.3),
    m("tibialis-anterior", "Tibialis anterior", "Back leg", "synergist", 0.2, "Right: pulls the shin forward over the planted heel.", 0.5),
    m("vastus-lateralis", "Vastus lateralis", "Back leg", "synergist", 0.3, "Right: locks the back knee straight. Left: the bent front knee.", 0.45),
    m("gluteus-maximus", "Gluteus maximus", "Back leg", "synergist", 0.2, "Right: extends the back hip as the body leans in.", 0.45),
    m("anterior-deltoid", "Anterior deltoid", "Arms", "stabiliser", 0.2, "Rests the hands on the front thigh."),
    m("triceps-long-head", "Triceps, long head", "Arms", "stabiliser", 0.25, "Props a little of the lean on the front thigh."),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "stabiliser", 0.4, "Holds the body in one line from the heel to the head."),
    m("erector-spinae", "Erector spinae", "Trunk", "stabiliser", 0.35, "Keeps the back straight through the lean."),
  ],
);

export const hamstringStretch = stretch(
  "hamstring-stretch",
  "Seated hamstring stretch",
  "Sitting with the legs straight and the feet flexed, folding forward over them.",
  { position: [3.0, 1.2, 1.6], target: [0, 0.4, 0.3] },
  [
    st(m("biceps-femoris", "Biceps femoris", "Hamstrings", "stabiliser", 0.1, "The target: lengthened over the straight knees as the trunk folds over the legs."), 0.9),
    st(m("semitendinosus", "Semitendinosus", "Hamstrings", "stabiliser", 0.1, "Lengthened with biceps femoris."), 0.9),
    st(m("semimembranosus", "Semimembranosus", "Hamstrings", "stabiliser", 0.1, "Lengthened with the other hamstrings."), 0.9),
    st(m("gastrocnemius-medial", "Gastrocnemius (medial)", "Lower leg", "stabiliser", 0.1, "Lengthened by the flexed feet with the knees straight."), 0.5),
    st(m("gastrocnemius-lateral", "Gastrocnemius (lateral)", "Lower leg", "stabiliser", 0.1, "Lengthened by the flexed feet."), 0.5),
    st(m("gluteus-maximus", "Gluteus maximus", "Hips", "stabiliser", 0.1, "Lengthened by the deep hip fold."), 0.5),
    st(m("erector-spinae", "Erector spinae", "Trunk", "stabiliser", 0.2, "Lengthened as the back rounds over the legs."), 0.6),
    m("rectus-femoris", "Rectus femoris", "Hips", "prime-mover", 0.55, "Pulls the trunk forward at the hip and locks the knees straight."),
    m("pectineus", "Pectineus", "Hips", "synergist", 0.45, "Hip flexion with rectus femoris."),
    m("vastus-lateralis", "Vastus lateralis", "Legs", "synergist", 0.4, "Keeps the knees pressed straight."),
    m("tibialis-anterior", "Tibialis anterior", "Lower leg", "synergist", 0.55, "Flexes the feet, toes toward the shins."),
    m("rectus-abdominis", "Rectus abdominis", "Trunk", "synergist", 0.4, "Folds the trunk forward."),
    m("anterior-deltoid", "Anterior deltoid", "Arms", "stabiliser", 0.3, "Reaches the arms toward the feet."),
  ],
);

// Twelve more (owner, 2026-12-26). One-sided ones are shown on one side; the notes say which.
const names = new Map(MUSCLES.map((x) => [x.id, x.name]));
const PULLED = "stabiliser" as const;
/** A muscle at work, by its id: how hard, and the right side's if it differs. */
const w = (id: string, group: string, role: MuscleActivation["role"], v: number, note: string, vr?: number) => m(id, names.get(id)!, group, role, v, note, vr);
/** A muscle lengthened: how far, and the right side's if it differs. It rests while it is stretched. */
const l = (id: string, group: string, s: number, note: string, sr?: number) => st(w(id, group, PULLED, 0.08, note), s, sr);
const UPRIGHT_VIEW: Exercise["camera"] = { position: [2.2, 1.5, 2.8], target: [0, 0.95, 0] };
const LOW_VIEW: Exercise["camera"] = { position: [2.4, 1.3, 2.2], target: [0, 0.35, 0.1] };
const CHEST_VIEW: Exercise["camera"] = { position: [1.5, 1.6, 2.1], target: [0, 1.2, 0] };

export const butterflyStretch = stretch("butterfly-stretch", "Butterfly stretch", "Sitting with the soles of the feet together, the knees let down toward the floor and the trunk leaned forward from the hips.", LOW_VIEW, [
  l("adductor-longus", "Inner thigh", 0.95, "The main target: lengthened as the thighs fall open."),
  l("adductor-brevis", "Inner thigh", 0.85, "Lengthened with the long adductor."),
  l("adductor-magnus", "Inner thigh", 0.6, "Lengthened as the thighs open; its back part more as the trunk leans in."),
  l("pectineus", "Inner thigh", 0.6, "Short, high on the inner thigh; opens with the adductors."),
  l("gracilis", "Inner thigh", 0.35, "Crosses the knee too, so the bent knee leaves it some slack."),
  w("gluteus-medius", "Hips", "synergist", 0.3, "Helps draw the knees down and apart."),
  w("gluteus-maximus", "Hips", "synergist", 0.2, "Turns the thighs out."),
  w("erector-spinae", "Trunk", "stabiliser", 0.35, "Keeps the back long as the trunk leans."),
]);

export const figureFourStretch = stretch("figure-four-stretch", "Figure-four stretch", "Lying on the back, the right ankle across the left thigh, both legs drawn in with the hands behind the left thigh.", LOW_VIEW, [
  l("gluteus-maximus", "Hips", 0.45, "Right: the target, lengthened with the hip bent and turned out. Left: stretched a little as that thigh comes in.", 0.9),
  l("gluteus-medius", "Hips", 0.2, "Right: its back part lengthens with the hip bent and turned out.", 0.7),
  l("gluteus-minimus", "Hips", 0.15, "Right: lengthened a little under the medius.", 0.45),
  l("adductor-magnus", "Thighs", 0.3, "Right: lengthened as the knee points out. Left: as the thigh comes in.", 0.5),
  w("biceps-brachii", "Arms", "prime-mover", 0.45, "Draws the left thigh toward the chest."),
  w("latissimus-dorsi", "Arms", "synergist", 0.3, "Pulls the arms in with the thigh."),
  w("forearm-flexors", "Arms", "synergist", 0.4, "Hold the hands behind the thigh."),
  w("rectus-abdominis", "Trunk", "stabiliser", 0.2, "Keeps the low back from lifting."),
]);

export const kneeToChest = stretch("knee-to-chest", "Knee-to-chest stretch", "Lying on the back, the right knee drawn in to the chest with both hands on the shin, the left leg long on the floor.", LOW_VIEW, [
  l("gluteus-maximus", "Hips", 0.05, "Right: the target, lengthened as the thigh comes to the chest.", 0.85),
  l("erector-spinae", "Trunk", 0.45, "Lengthened low down as the pelvis tips back."),
  l("adductor-magnus", "Thighs", 0.05, "Right: its back part helps extend the hip, so it lengthens here.", 0.5),
  l("vastus-lateralis", "Thighs", 0.05, "Right: lengthened by the bent knee.", 0.5),
  w("biceps-brachii", "Arms", "prime-mover", 0.45, "Draws the shin in."),
  w("latissimus-dorsi", "Arms", "synergist", 0.3, "Pulls the arms in toward the trunk."),
  w("forearm-flexors", "Arms", "synergist", 0.45, "Hold the hands on the shin."),
]);

export const supineTwist = stretch("supine-twist", "Lying spinal twist", "Lying on the back with the arms out, the right knee taken across the body toward the floor on the left, both shoulders staying down.", LOW_VIEW, [
  l("external-obliques", "Trunk", 0.35, "Right and left lengthen in different parts as the pelvis turns under the ribs.", 0.7),
  l("internal-obliques", "Trunk", 0.65, "The deep layer runs the other way, so the other side lengthens more.", 0.35),
  l("erector-spinae", "Trunk", 0.35, "Right: lengthened along the low back.", 0.6),
  l("gluteus-maximus", "Hips", 0.05, "Right: lengthened as the thigh crosses the body.", 0.75),
  l("gluteus-medius", "Hips", 0.05, "Right: lengthened with the thigh across.", 0.7),
  l("tensor-fasciae-latae", "Hips", 0.05, "Right: slackened by the bent hip, lengthened by the crossing: a little in all.", 0.3),
  l("pectoralis-major", "Chest", 0.3, "Right: lengthened as that shoulder stays down.", 0.5),
  w("serratus-anterior", "Shoulders", "stabiliser", 0.2, "Steadies the shoulder blades on the floor."),
]);

export const shoulderStretch = stretch("shoulder-stretch", "Cross-body shoulder stretch", "Standing, the left arm drawn across the chest by the right hand at the elbow.", CHEST_VIEW, [
  l("posterior-deltoid", "Shoulder", 0.95, "Left: the target, lengthened as the arm crosses the chest.", 0.05),
  l("infraspinatus", "Shoulder", 0.65, "Left: lengthened across the back of the shoulder.", 0.05),
  l("teres-minor", "Shoulder", 0.6, "Left: lengthened with the infraspinatus.", 0.05),
  l("rhomboids", "Upper back", 0.55, "Left: lengthened as the shoulder blade slides round the ribs.", 0.05),
  l("middle-trapezius", "Upper back", 0.5, "Left: lengthened with the rhomboids.", 0.05),
  l("triceps-long-head", "Arm", 0.25, "Left: crosses the back of the shoulder, so it lengthens a little.", 0.05),
  w("biceps-brachii", "Pulling arm", "prime-mover", 0.08, "Right: bends the elbow to draw the other arm in.", 0.5),
  w("brachialis", "Pulling arm", "synergist", 0.08, "Right: bends the elbow with the biceps.", 0.45),
  w("anterior-deltoid", "Pulling arm", "synergist", 0.2, "Right: holds the arm up in front.", 0.35),
  w("pectoralis-major", "Pulling arm", "synergist", 0.1, "Right: draws the arm across.", 0.35),
]);

export const tricepsStretch = stretch("triceps-stretch", "Overhead triceps stretch", "Standing, the right elbow pointed up beside the head with the hand down between the shoulder blades, the left hand drawing the elbow in.", CHEST_VIEW, [
  l("triceps-long-head", "Arm", 0.05, "Right: the target, lengthened over both the raised shoulder and the bent elbow.", 0.95),
  l("triceps-lateral-head", "Arm", 0.05, "Right: lengthened by the bent elbow.", 0.6),
  l("triceps-medial-head", "Arm", 0.05, "Right: lengthened by the bent elbow.", 0.6),
  l("latissimus-dorsi", "Back", 0.15, "Right: lengthened as the arm goes up and in.", 0.65),
  l("teres-major", "Back", 0.15, "Right: lengthened with the lat.", 0.6),
  w("biceps-brachii", "Pulling arm", "synergist", 0.4, "Left: draws the elbow in.", 0.1),
  w("posterior-deltoid", "Pulling arm", "synergist", 0.35, "Left: pulls the arm back behind the head.", 0.1),
  w("middle-deltoid", "Shoulder", "stabiliser", 0.45, "Holds the arms up.", 0.35),
  w("upper-trapezius", "Shoulder", "stabiliser", 0.35, "Turns the shoulder blades up under the raised arms.", 0.4),
  w("rectus-abdominis", "Trunk", "stabiliser", 0.25, "Keeps the ribs down so the stretch stays in the arm."),
], { durationMs: 8000 });

export const chestStretch = stretch("chest-stretch", "Standing chest stretch", "Standing, the hands clasped behind the back, the arms straightened and lifted away as the chest opens.", { position: [2.4, 1.5, 1.6], target: [0, 1.15, -0.05] }, [
  l("pectoralis-major", "Chest", 0.9, "The main target: lengthened as the arms go back and the shoulders open."),
  l("anterior-deltoid", "Shoulder", 0.9, "Lengthened as the arm moves behind the body."),
  l("pectoralis-minor", "Chest", 0.7, "Lengthened as the shoulder blades draw back."),
  l("biceps-brachii", "Arm", 0.65, "Lengthened over both the shoulder and the straight elbow."),
  l("coracobrachialis", "Arm", 0.55, "Lengthened with the biceps at the front of the shoulder."),
  w("rhomboids", "Upper back", "prime-mover", 0.6, "Draw the shoulder blades together."),
  w("middle-trapezius", "Upper back", "prime-mover", 0.6, "Draws the shoulder blades together."),
  w("posterior-deltoid", "Shoulder", "synergist", 0.55, "Lifts the arms back."),
  w("triceps-long-head", "Arm", "synergist", 0.45, "Straightens the elbows and helps lift the arms back."),
  w("latissimus-dorsi", "Upper back", "synergist", 0.35, "Helps take the arms back."),
]);

export const sideBendStretch = stretch("side-bend-stretch", "Standing side bend", "Standing with the feet apart, the right arm reached overhead and the trunk bent to the left.", UPRIGHT_VIEW, [
  l("latissimus-dorsi", "Side", 0.05, "Right: the target with the obliques, lengthened from the raised arm down to the pelvis.", 0.9),
  l("external-obliques", "Side", 0.05, "Right: lengthened as the ribs leave the hip.", 0.85),
  l("internal-obliques", "Side", 0.05, "Right: lengthened with the outer layer.", 0.8),
  l("teres-major", "Shoulder", 0.05, "Right: lengthened with the arm overhead.", 0.6),
  l("triceps-long-head", "Shoulder", 0.05, "Right: lengthened by the raised arm.", 0.35),
  st(w("erector-spinae", "Trunk", "stabiliser", 0.2, "Right: lets the trunk down under control, and is lengthened by it.", 0.45), 0.05, 0.6),
  st(w("gluteus-medius", "Hips", "stabiliser", 0.3, "Keeps the pelvis level over both feet.", 0.35), 0.05, 0.2),
  w("middle-deltoid", "Shoulder", "synergist", 0.1, "Right: holds the arm overhead.", 0.45),
  w("upper-trapezius", "Shoulder", "synergist", 0.15, "Right: turns the shoulder blade up.", 0.4),
], { durationMs: 8000 });

export const neckStretch = stretch("neck-stretch", "Neck side stretch", "Standing, the head tipped to the left with the left hand resting on it, the right shoulder kept down.", CHEST_VIEW, [
  l("upper-trapezius", "Neck", 0.05, "Right: the target, lengthened as the ear leaves the shoulder.", 0.95),
  l("middle-trapezius", "Neck", 0.05, "Right: its upper edge lengthens a little.", 0.25),
  w("lower-trapezius", "Shoulder", "synergist", 0.1, "Right: keeps the shoulder down.", 0.35),
  w("latissimus-dorsi", "Shoulder", "synergist", 0.1, "Right: helps hold the shoulder down.", 0.25),
  w("middle-deltoid", "Raised arm", "stabiliser", 0.45, "Left: holds the arm up; the hand only rests on the head.", 0.05),
  w("supraspinatus", "Raised arm", "stabiliser", 0.35, "Left: holds the arm up with the deltoid.", 0.05),
  w("biceps-brachii", "Raised arm", "stabiliser", 0.25, "Left: keeps the elbow bent over the head.", 0.05),
  w("erector-spinae", "Trunk", "stabiliser", 0.25, "Keeps the trunk upright, so only the neck bends."),
], { durationMs: 8000 });

export const forwardFold = stretch("forward-fold", "Standing forward fold", "Standing, the hips tipped back and the trunk folded down over the legs, the arms hanging toward the feet.", { position: [2.9, 1.1, 1.6], target: [0, 0.6, 0.05] }, [
  l("biceps-femoris", "Hamstrings", 0.95, "The main target: lengthened as the pelvis tips over straight knees."),
  l("semitendinosus", "Hamstrings", 0.95, "Lengthened with the other hamstrings."),
  l("semimembranosus", "Hamstrings", 0.95, "Lengthened with the other hamstrings."),
  l("gluteus-maximus", "Hips", 0.55, "Lengthened as the hips fold."),
  l("adductor-magnus", "Hips", 0.5, "Its back part extends the hip, so it lengthens in the fold."),
  st(w("erector-spinae", "Trunk", "synergist", 0.3, "Lowers the trunk, then lets go: at the bottom the back hangs, lengthened."), 0.65),
  l("gastrocnemius-medial", "Calves", 0.4, "Lengthened a little behind the straight knee."),
  l("gastrocnemius-lateral", "Calves", 0.4, "Lengthened a little behind the straight knee."),
  w("soleus", "Calves", "stabiliser", 0.4, "Keeps the balance over the feet."),
]);

export const straddleStretch = stretch("straddle-stretch", "Seated straddle stretch", "Sitting with the legs wide and the knees straight, the hands walked forward as the trunk leans from the hips.", { position: [2.6, 1.6, 2.2], target: [0, 0.25, 0.2] }, [
  l("gracilis", "Inner thigh", 0.9, "Crosses both the hip and the knee, so a wide straight leg lengthens it most."),
  l("adductor-magnus", "Inner thigh", 0.9, "Lengthened by the wide legs, and more as the trunk leans."),
  l("adductor-longus", "Inner thigh", 0.7, "Lengthened as the legs open."),
  l("adductor-brevis", "Inner thigh", 0.65, "Lengthened as the legs open."),
  l("semitendinosus", "Hamstrings", 0.8, "Lengthened over the straight knee as the pelvis tips forward."),
  l("semimembranosus", "Hamstrings", 0.8, "Lengthened with it."),
  l("biceps-femoris", "Hamstrings", 0.65, "Lengthened with the inner hamstrings, a little less."),
  w("erector-spinae", "Trunk", "stabiliser", 0.4, "Keeps the back long as the trunk leans."),
  w("vastus-lateralis", "Thighs", "stabiliser", 0.25, "Keeps the knees straight."),
  w("tibialis-anterior", "Lower leg", "stabiliser", 0.25, "Keeps the toes pointing up."),
]);

export const wristStretch = stretch("wrist-stretch", "Wrist flexor stretch", "Standing, the left arm straight ahead with the hand bent back, the fingers drawn toward the body by the right hand.", CHEST_VIEW, [
  l("forearm-flexors", "Stretched arm", 0.95, "Left: the target, lengthened over the straight elbow and the wrist bent back. Right: the hand that pulls.", 0.05),
  l("biceps-brachii", "Stretched arm", 0.3, "Left: a little length from the straight, turned-out arm.", 0.05),
  w("anterior-deltoid", "Stretched arm", "stabiliser", 0.45, "Holds both arms up in front.", 0.4),
  w("triceps-lateral-head", "Stretched arm", "stabiliser", 0.3, "Left: keeps the elbow straight.", 0.05),
  w("brachialis", "Pulling arm", "synergist", 0.08, "Right: draws the fingers back.", 0.4),
  w("forearm-extensors", "Pulling arm", "stabiliser", 0.1, "Right: steady the pulling wrist.", 0.3),
]);
