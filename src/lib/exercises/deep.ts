import { MUSCLES } from "../muscles";
import { shifted, type CurvePoint, type Exercise, type MuscleActivation } from "./types";

/**
 * The deep muscles the figure gained on 2026-12-28 (owner: "fix the not perfect"), on the pages where they work or are
 * stretched: the iliopsoas, the deep hip rotators, the quadratus lumborum, the levator scapulae and the tibialis
 * posterior. They are added here rather than in some fifty exercise files, because on nearly every page one of them
 * does what a muscle already listed there does: the iliopsoas lifts the thigh with the rectus femoris, the levator
 * lifts the shoulder blade with the upper trapezius. Such a page's curve (and stretch) follows that muscle's, scaled.
 * Where the listed muscle has a second job of its own, the curve is written out. All qualitative.
 */
type Role = MuscleActivation["role"];
type Add = (e: Exercise) => MuscleActivation;

const NAME = new Map(MUSCLES.map((m) => [m.id, m]));
const t = (...pts: [number, number][]): CurvePoint[] => pts;
const by = (c: readonly CurvePoint[] | undefined, k: number): CurvePoint[] | undefined => c?.map(([x, v]) => [x, Math.min(1, v * k)] as CurvePoint);
const own = (id: string, role: Role, note: string, curves: Pick<MuscleActivation, "curve"> & Partial<MuscleActivation>): MuscleActivation => ({ id, name: NAME.get(id)!.name, group: NAME.get(id)!.group, role, note, ...curves });
/** What `from` does on the page: its curves `k` times over, its stretch `s` times. */
const like = (id: string, from: string, k: number, role: Role, note: string, s = 1): Add => (e) => {
  const m = e.muscles.find((x) => x.id === from);
  if (!m) throw new Error(`${e.slug} has no ${from} for ${id} to follow`);
  return own(id, role, note, { curve: by(m.curve, k)!, right: by(m.right, k), stretch: by(m.stretch, s), stretchRight: by(m.stretchRight, s) });
};
/** Slack or barely working, and lengthened as `from` is. */
const lengthened = (id: string, from: string, s: number, note: string): Add => (e) => {
  const m = like(id, from, 1, "stabiliser", note, s)(e);
  return { ...m, curve: t([0, 0.1], [1, 0.1]), right: undefined };
};
const legs = (id: string, role: Role, note: string, right: CurvePoint[]): Add => () => own(id, role, note, { curve: shifted(right, 0.5), right });

const PSOAS = "iliopsoas";
const LIFTS = "The strongest hip flexor, from the lower spine and the inside of the pelvis to the top of the thigh: lifts the thigh.";
const flexes = (k: number, role: Role, note: string) => like(PSOAS, "rectus-femoris", k, role, note);
const opened = (s: number, note: string) => lengthened(PSOAS, "rectus-femoris", s, note);
const inTree = (id: string, left: number, right: number, role: Role, note: string) => own(id, role, note, { curve: t([0, 0.15], [0.4, left], [0.75, left], [1, 0.15]), right: t([0, Math.min(0.15, right)], [0.4, right], [0.75, right], [1, Math.min(0.15, right)]) });
const ARCH = "Holds up the arch of the foot and steadies the ankle from the inside, against the fibularis on the outside.";
const arch = (from: string, k: number, role: Role = "stabiliser", note = ARCH) => like("tibialis-posterior", from, k, role, note, 0.6);
const WALKS = t([0, 0.1], [0.45, 0.15], [0.55, 0.5], [0.66, 0.45], [0.8, 0.15], [1, 0.1]); // the right thigh, from just before its toe-off
const RUNS = t([0, 0.15], [0.3, 0.2], [0.4, 0.6], [0.5, 0.85], [0.62, 0.6], [0.78, 0.2], [1, 0.15]);
const PEDALS = t([0, 0.3], [0.05, 0.3], [0.2, 0.15], [0.4, 0.15], [0.5, 0.25], [0.62, 0.5], [0.78, 0.8], [0.92, 0.65], [1, 0.3]); // the right thigh, up the back of the circle

const DEEP: Record<string, readonly Add[]> = {
  // the thigh lifted, or the legs held up
  "high-knees": [flexes(1.1, "prime-mover", LIFTS)],
  "mountain-climber": [flexes(1, "prime-mover", LIFTS)],
  "bicycle-crunch": [flexes(1, "prime-mover", LIFTS + " Holds both legs off the floor and draws each knee in.")],
  "dead-bug": [flexes(1, "prime-mover", "Holds the legs up from the floor, and slows each as it is lowered.")],
  "flutter-kicks": [flexes(1, "prime-mover", LIFTS + " Holds the legs off the floor and lifts each in turn.")],
  "toes-to-bar": [flexes(1, "prime-mover", LIFTS)],
  "skin-the-cat": [flexes(1, "synergist", "Draws the knees in to the chest to turn over.")],
  "back-lever": [flexes(1, "synergist", "Draws the knees in to turn over under the rings.")],
  "giant-swing": [flexes(1, "prime-mover", "Kicks the legs ahead through the bottom of the swing.")],
  "forward-roll": [flexes(1, "prime-mover", "Keeps the thighs folded to the chest.")],
  "back-tuck": [flexes(1, "prime-mover", "Pulls the knees up to the chest: the tuck that makes the body turn fast.")],
  "tuck-jump": [flexes(1, "prime-mover", "Pulls the knees up to the chest at the top of the jump.")],
  "v-sit": [flexes(1, "prime-mover", "Lifts the legs past level, closing the angle at the hip, where it does more than the rectus femoris.")],
  kip: [flexes(1, "prime-mover", "Lifts the straight legs to the bar.")],
  "sissy-squat": [flexes(0.4, "stabiliser", "Keeps the hips straight as the trunk leans back.")],
  "bridge-kickover": [flexes(0.7, "synergist", "Left: lifts the first leg. Both: lengthened as the hips open in the arch.")],
  "back-handspring": [flexes(1, "synergist", "Whips the legs down with the abdominals; lengthened in the arch before it.")],
  "hanging-knee-raise": [flexes(1.1, "prime-mover", "Lifts the thighs, most of all once they pass level.")],
  "l-sit-pull-up": [flexes(1, "prime-mover", "Holds the straight legs level.")],
  "ring-l-sit": [flexes(1, "prime-mover", "Holds the straight legs level.")],
  "kipping-pull-up": [flexes(1, "synergist", "Swings the legs ahead into the hollow.")],
  "hanging-windshield-wipers": [flexes(1, "synergist", "Holds the straight legs up.")],
  "hanging-leg-raise": [flexes(1, "prime-mover", LIFTS)],
  "hollow-hold": [flexes(1, "prime-mover", "Holds the legs up off the floor; it also pulls the lower back into an arch, which is what the abdominals hold down.")],
  "sit-up": [flexes(1, "prime-mover", "Once the abdominals have curled the trunk, tips it and the pelvis up over the thighs.")],
  "straight-leg-sit-up": [flexes(1.05, "prime-mover", "Once the abdominals have curled the trunk, tips it and the pelvis up over the thighs.")],
  "straight-leg-hold": [flexes(1, "prime-mover", "Holds the legs up with the rectus femoris.")],
  "straight-leg-raise": [flexes(1, "prime-mover", LIFTS)],
  "v-up": [flexes(1, "prime-mover", LIFTS)],
  "boat-pose": [flexes(1, "prime-mover", "Holds the thighs up and the trunk from falling back: the angle at the hip.")],
  "l-sit": [flexes(1, "prime-mover", LIFTS + " Hardest with the legs level, where it is short.")],
  "front-lever": [flexes(1, "prime-mover", "Holds the straight legs level with the trunk, and draws the knees in for the tuck.")],
  "dragon-flag": [flexes(1, "stabiliser", "Holds the legs in line with the trunk, against their weight.")],
  "standing-leg-raise": [flexes(1, "prime-mover", LIFTS)],
  "scale-pose": [flexes(1, "prime-mover", "Holds the crossed legs up off the floor.")],
  "single-leg-rdl-knee-up": [flexes(0.95, "prime-mover", "Right: drives the knee up at the top.")],
  "reverse-crunch": [flexes(1, "synergist", "Holds the thighs over the hips as the abdominals roll the pelvis up.")],
  "windshield-wipers": [flexes(1, "synergist", "Holds the legs up as they swing from side to side.")],
  "russian-twist": [flexes(1, "stabiliser", "Holds the leant-back trunk and the thighs together.")],
  "ab-roller": [flexes(0.8, "synergist", "Steadies the hips against the abdominals as the body stretches out, and helps draw it back.")],
  "rope-climb": [flexes(1, "prime-mover", "Draws the knees up for the next hold of the rope.")],
  "jacobs-ladder": [flexes(1, "prime-mover", LIFTS)],
  stairs: [flexes(1, "synergist", LIFTS + " Carries the leg up to the next step.")],
  sprint: [flexes(1, "prime-mover", LIFTS + " Drives the knee forward and up after the toe leaves the ground.")],
  "cross-country-classic": [flexes(0.9, "synergist", "Swings the leg forward after its kick.")],
  cycling: [legs(PSOAS, "synergist", "Lifts the thigh through the up-stroke, taking its weight off the other pedal.", PEDALS)],
  walking: [legs(PSOAS, "synergist", "Starts each leg swinging forward as the toe leaves the ground.", WALKS), arch("soleus", 0.8)],
  "farmers-carry": [
    legs(PSOAS, "synergist", "Starts each leg swinging forward as the toe leaves the ground.", WALKS),
    like("quadratus-lumborum", "external-obliques", 0.75, "stabiliser", "Holds the pelvis up on the side of the lifted foot, and the waist from bending under the weights."),
    like("levator-scapulae", "upper-trapezius", 0.85, "synergist", "Holds the shoulder blades up under the weights with the upper trapezius."),
  ],
  running: [legs(PSOAS, "synergist", "Drives the thigh forward after the toe leaves the ground.", RUNS), arch("soleus", 0.7)],
  // the front of the hip opened
  "front-split": [opened(1.1, "Right: the main stretch of the back leg, the thigh taken far behind the hip.")],
  "hindu-push-up": [opened(1, "Lengthened as the hips open under the lifted chest.")],
  "low-lunge": [opened(1, "Right: the main stretch of the pose, the thigh taken behind the hip as the pelvis sinks.")],
  "pigeon-pose": [
    opened(1.1, "Right: lengthened over the leg stretched out behind."),
    lengthened("deep-hip-rotators", "gluteus-maximus", 1, "Left: the piriformis and its neighbours behind the hip joint, the deep part of the front hip's stretch."),
  ],
  "warrior-1": [() => own(PSOAS, "stabiliser", "Right: lengthened over the leg behind as the hips turn to face ahead.", { curve: t([0, 0.15], [0.4, 0.3], [0.75, 0.3], [1, 0.15]), right: t([0, 0.1], [1, 0.1]), stretch: t([0, 0], [1, 0]), stretchRight: t([0, 0.05], [0.4, 0.65], [0.75, 0.65], [1, 0.05]) })],
  "camel-pose": [opened(0.8, "Lengthened as the hips press forward over the knees.")],
  "bow-pose": [opened(0.75, "Lengthened as the thighs lift behind the hips.")],
  "upward-dog": [opened(1.1, "Lengthened as the hips open between the thighs and the lifted trunk.")],
  "cobra-pose": [opened(0.7, "Lengthened a little as the trunk lifts from the floor.")],
  "dancer-pose": [opened(0.8, "Right: lengthened as the thigh lifts behind."), arch("fibularis", 0.95)],
  "bulgarian-split-squat": [opened(0.8, "Right: lengthened over the leg behind, most at the bottom.")],
  // turning the thigh out, and that turn's stretch
  clamshell: [(e) => ({ ...like("deep-hip-rotators", "gluteus-medius", 0.85, "prime-mover", "The piriformis and its neighbours, behind the hip joint: turn the top (right) thigh out, which is what opens the knee.")(e) })],
  "figure-four-stretch": [lengthened("deep-hip-rotators", "gluteus-maximus", 1, "The piriformis and its neighbours behind the hip joint: what the figure four is for, on the crossed (right) leg.")],
  "tree-pose": [
    () => inTree("deep-hip-rotators", 0.3, 0.6, "synergist", "Right: turn the lifted thigh out to open the knee to the side. Left: steady the standing hip."),
    () => inTree("tibialis-posterior", 0.55, 0.1, "stabiliser", "Left: holds up the arch of the standing foot and balances the ankle from the inside."),
  ],
  // the side of the waist
  "human-flag": [like("quadratus-lumborum", "external-obliques", 0.9, "prime-mover", "Left: from the lowest rib to the pelvis beside the spine, on the upper side: holds the hips up level.")],
  cartwheel: [like("quadratus-lumborum", "external-obliques", 0.75, "synergist", "Beside the spine from the lowest rib to the pelvis: helps tip the trunk to the side and bring it up.")],
  "side-plank": [like("quadratus-lumborum", "external-obliques", 0.85, "prime-mover", "Left: runs from the lowest rib to the pelvis beside the spine, and holds the hips up off the floor.", 0.8)],
  "copenhagen-plank": [like("quadratus-lumborum", "external-obliques", 0.8, "synergist", "Beside the spine from the lowest rib to the pelvis: holds the waist level on the lower side.")],
  "side-bend-stretch": [lengthened("quadratus-lumborum", "external-obliques", 1, "Right: from the lowest rib to the pelvis beside the spine; lengthened as the trunk leans away.")],
  // the shoulder blade lifted
  "dumbbell-shrug": [like("levator-scapulae", "upper-trapezius", 0.85, "prime-mover", "From the neck to the top corner of the shoulder blade: lifts the blade with the upper trapezius.")],
  "neck-stretch": [lengthened("levator-scapulae", "upper-trapezius", 0.85, "Right: from the neck to the top corner of the shoulder blade; lengthened with the upper trapezius as the head tips away.")],
  // the arch of the foot
  "balance-beam": [arch("fibularis", 0.95, "prime-mover", "Corrects the tilt of the standing foot from the inside, turn about with the fibularis on the outside, and holds up the arch.")],
  "calf-raise": [arch("soleus", 0.6, "synergist", "Helps point the foot, and turns the heel in to lock the arch at the top.")],
  "shrimp-squat": [arch("fibularis", 0.95)],
  "eagle-pose": [arch("fibularis", 0.95)],
  "half-moon": [arch("fibularis", 0.95)],
};

/** The exercise with the deep muscles that work or are stretched in it. */
export function withDeepMuscles(e: Exercise): Exercise {
  const more = DEEP[e.slug]?.map((add) => add(e)).filter((m) => !e.muscles.some((x) => x.id === m.id));
  return more?.length ? { ...e, muscles: [...e.muscles, ...more] } : e;
}
