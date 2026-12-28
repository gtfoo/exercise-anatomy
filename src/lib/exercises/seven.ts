import type { Exercise } from "./types";
import { HELP, HOLD, PRIME, lift, m, scaled, t } from "./gym";
import { brace, flat, hands, sides, three, type Curve } from "./skills";

// The seven named and left out of the calisthenics and gymnastics before
// (owner, 2026-12-28), designed (tools/myo/designed_clip.py's SKILLS).
// Activation is qualitative.

const ON_BAR: Partial<Exercise> = { props: undefined, anchor: "hands", barHeight: 2.3 }; // designed_clip.py's HANG_BAR
const floor = (travel: readonly (readonly [number, number])[], every: number): Partial<Exercise> => ({ props: undefined, lane: { every, travel } });

// ---------- legs ----------
// down by 0.46, up from 0.52
const LEANS = t([0, 0.2], [0.2, 0.6], [0.46, 1], [0.58, 1], [0.78, 0.7], [1, 0.2]);
const KNEES_LONG = t([0, 0], [0.22, 0.4], [0.47, 0.9], [0.72, 0.4], [1, 0]);
const ON_TOES = t([0, 0.25], [0.15, 0.6], [0.46, 0.7], [0.85, 0.6], [1, 0.25]);
export const sissySquat = lift("sissy-squat", "Sissy squat", "Calisthenics", 3800, { position: [3.0, 1.2, 1.7], target: [0, 0.75, 0.05] }, [
  { name: "lean back and lower", t0: 0, t1: 0.46 },
  { name: "bottom", t0: 0.46, t1: 0.52 },
  { name: "push up", t0: 0.52, t1: 1 },
], [
  m("rectus-femoris", "Quadriceps", PRIME, LEANS, "Works at a long length: the knee bends while the hip stays straight, which other squats never ask of it.", { stretch: KNEES_LONG }),
  m("vastus-lateralis", "Quadriceps", PRIME, LEANS, "Slows the knees as they bend, and straightens them.", { stretch: scaled(KNEES_LONG, 0.75) }),
  m("vastus-medialis", "Quadriceps", PRIME, LEANS, "Straightens the knees with the vastus lateralis.", { stretch: scaled(KNEES_LONG, 0.75) }),
  m("vastus-intermedius", "Quadriceps", PRIME, scaled(LEANS, 0.95), "Straightens the knees under the rectus femoris.", { stretch: scaled(KNEES_LONG, 0.75) }),
  m("rectus-abdominis", "Trunk", HELP, scaled(LEANS, 0.65), "Keeps the leant-back trunk in line with the thighs."),
  m("external-obliques", "Trunk", HOLD, scaled(LEANS, 0.5), "Brace the waist."),
  m("transversus-abdominis", "Trunk", HOLD, scaled(LEANS, 0.45), "Draws the waist in and holds it firm."),
  m("gluteus-maximus", "Hips", HOLD, scaled(LEANS, 0.4), "Keeps the hips from folding."),
  m("soleus", "Lower leg", HELP, ON_TOES, "Holds the heels up."),
  m("gastrocnemius-medial", "Lower leg", HELP, scaled(ON_TOES, 0.7), "Holds the heels up with the soleus."),
  m("gastrocnemius-lateral", "Lower leg", HELP, scaled(ON_TOES, 0.65), "Holds the heels up with its inner half."),
  m("fibularis", "Lower leg", HOLD, scaled(ON_TOES, 0.75), "Steadies the ankles up on the toes."),
  m("anterior-deltoid", "Arms", HOLD, t([0, 0.1], [0.46, 0.4], [0.52, 0.4], [1, 0.1]), "Holds the arms out ahead for balance."),
], { props: undefined });

// off the floor 0.33, landed 0.66
const LEAPS = t([0, 0.15], [0.1, 0.35], [0.21, 0.75], [0.29, 1], [0.35, 0.45], [0.42, 0.2], [0.6, 0.25], [0.66, 0.75], [0.76, 0.85], [0.9, 0.4], [1, 0.15]);
const PULLS_UP = t([0, 0.15], [0.28, 0.2], [0.35, 0.7], [0.44, 1], [0.52, 0.85], [0.6, 0.4], [0.75, 0.35], [1, 0.15]);
const SPRINGS = t([0, 0.15], [0.2, 0.45], [0.3, 1], [0.36, 0.4], [0.6, 0.25], [0.66, 0.9], [0.78, 0.5], [1, 0.15]);
export const tuckJump = lift("tuck-jump", "Tuck jump", "Cardio", 2000, { position: [3.6, 1.4, 1.9], target: [0, 1.0, 0] }, [
  { name: "arms back, dip", t0: 0, t1: 0.21 },
  { name: "jump", t0: 0.21, t1: 0.33 },
  { name: "knees to the chest", t0: 0.33, t1: 0.54 },
  { name: "open", t0: 0.54, t1: 0.66 },
  { name: "land", t0: 0.66, t1: 1 },
], [
  m("gluteus-maximus", "Hips", PRIME, LEAPS, "Straightens the hips into the jump, and takes the landing."),
  m("vastus-lateralis", "Knees", PRIME, LEAPS, "Straightens the knees into the jump, and takes the landing."),
  m("vastus-medialis", "Knees", PRIME, scaled(LEAPS, 0.95), "Straightens the knees with the vastus lateralis."),
  m("vastus-intermedius", "Knees", PRIME, scaled(LEAPS, 0.95), "The deep part of the quadriceps."),
  m("soleus", "Calves", PRIME, SPRINGS, "The last push off the toes, and the first catch on landing."),
  m("gastrocnemius-medial", "Calves", PRIME, SPRINGS, "Points the feet with the soleus."),
  m("gastrocnemius-lateral", "Calves", HELP, scaled(SPRINGS, 0.95), "With the medial head."),
  m("rectus-femoris", "Hips", PRIME, scaled(PULLS_UP, 0.95), "Pulls the knees up to the chest."),
  m("rectus-abdominis", "Trunk", PRIME, scaled(PULLS_UP, 0.9), "Curls the pelvis up under the knees, and braces the landing."),
  ...brace(PULLS_UP),
  m("biceps-femoris", "Knees", HELP, t([0, 0.15], [0.21, 0.5], [0.29, 0.6], [0.44, 0.55], [0.6, 0.3], [0.74, 0.5], [1, 0.15]), "Helps the jump, then folds the knees."),
  m("adductor-magnus", "Hips", HELP, scaled(LEAPS, 0.65), "Helps straighten the hips."),
  m("erector-spinae", "Trunk", HELP, t([0, 0.2], [0.2, 0.55], [0.29, 0.75], [0.44, 0.2], [0.62, 0.45], [0.76, 0.65], [1, 0.2]), "Straightens the back in the jump, and holds it up on landing."),
  m("anterior-deltoid", "Arms", HELP, t([0, 0.1], [0.18, 0.15], [0.29, 0.8], [0.4, 0.5], [0.6, 0.35], [1, 0.1]), "Throws the arms up, which lifts the jump."),
], { props: undefined });

// ---------- on the bars ----------
// level at 0.24, up in the V by 0.42, held to 0.64
const VEES = t([0, 0.15], [0.08, 0.35], [0.24, 0.8], [0.34, 0.95], [0.42, 1], [0.64, 1], [0.76, 0.85], [0.92, 0.35], [1, 0.15]);
const CLOSES = t([0, 0.15], [0.24, 0.6], [0.42, 1], [0.64, 1], [0.8, 0.6], [1, 0.15]);
const HOLDS_UP = t([0, 0.65], [0.24, 0.8], [0.42, 1], [0.64, 1], [0.8, 0.8], [1, 0.65]);
const LEGS_LONG = t([0, 0], [0.24, 0.6], [0.42, 1], [0.64, 1], [0.8, 0.6], [1, 0]);
export const vSit = lift("v-sit", "V-sit", "Calisthenics", 6000, { position: [3.0, 1.5, 2.3], target: [0, 1.15, 0.15] }, [
  { name: "legs to level", t0: 0, t1: 0.24 },
  { name: "up into the V", t0: 0.24, t1: 0.42 },
  { name: "hold", t0: 0.42, t1: 0.64 },
  { name: "lower", t0: 0.64, t1: 1 },
], [
  m("rectus-abdominis", "Trunk", PRIME, CLOSES, "Curls the pelvis up toward the ribs: what takes an L-sit on into a V."),
  m("rectus-femoris", "Hips and legs", PRIME, VEES, "Lifts the straight legs, and keeps the knees locked; very short at the top, where it is weak."),
  m("pectineus", "Hips and legs", HELP, scaled(VEES, 0.75), "Helps lift the thighs."),
  m("adductor-longus", "Hips and legs", HELP, scaled(VEES, 0.6), "Helps lift the thighs, and keeps the legs together."),
  ...brace(CLOSES),
  m("vastus-lateralis", "Hips and legs", HOLD, scaled(VEES, 0.75), "Keeps the knees straight."),
  m("vastus-medialis", "Hips and legs", HOLD, scaled(VEES, 0.75), "Keeps the knees straight."),
  ...three("Arms", PRIME, scaled(HOLDS_UP, 0.9), "Keeps the elbows locked."),
  m("lower-trapezius", "Back", PRIME, scaled(HOLDS_UP, 0.95), "Presses the shoulders down, which lifts the hips clear."),
  m("latissimus-dorsi", "Back", PRIME, scaled(HOLDS_UP, 0.85), "Presses the arms down and back, and so pushes the hips up and forward between them."),
  m("posterior-deltoid", "Shoulders", HELP, scaled(HOLDS_UP, 0.7), "Presses the arms back as the trunk leans away."),
  m("pectoralis-minor", "Shoulders", HELP, scaled(HOLDS_UP, 0.65), "Holds the shoulders down."),
  ...hands(scaled(HOLDS_UP, 0.75), "bars"),
  m("biceps-femoris", "Hips and legs", HOLD, flat(0.1), "Long behind the straight legs: tight hamstrings stop most people short of the V.", { stretch: LEGS_LONG }),
  m("semitendinosus", "Hips and legs", HOLD, flat(0.1), "Lengthened with the biceps femoris.", { stretch: LEGS_LONG }),
  m("semimembranosus", "Hips and legs", HOLD, flat(0.1), "Lengthened with the other hamstrings.", { stretch: LEGS_LONG }),
], { props: undefined, anchor: "bars", barHeight: 0.985, barSpacing: 0.27 }); // designed_clip.py's LSIT_BAR

// up by 0.17, to the right hand 0.35 to 0.41, to the left 0.59 to 0.65, down from 0.83; this is the right side's
const PULLS = t([0, 0.3], [0.05, 0.75], [0.17, 0.9], [0.28, 0.95], [0.38, 1], [0.5, 0.85], [0.62, 0.65], [0.74, 0.8], [0.83, 0.8], [0.92, 0.55], [1, 0.3]);
const FAR = t([0, 0.15], [0.35, 0.2], [0.5, 0.35], [0.62, 0.85], [0.74, 0.4], [0.85, 0.2], [1, 0.15]);
const over = (c: Curve): Curve => { // the other side's: the visits to the two hands change places
  const at = (x: number) => { const n = c.findIndex(([y]) => y >= x); if (n <= 0) return c[0][1]; const [a, b] = [c[n - 1], c[n]]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); };
  return Array.from({ length: 25 }, (_, n) => { const x = n / 24; return [x, at(x < 0.2 || x > 0.8 ? x : 1 - x)] as [number, number]; });
};
const each = (id: string, group: string, role: Parameters<typeof m>[2], c: Curve, note: string) => sides(id, group, role, over(c), c, note);
export const typewriterPullUp = lift("typewriter-pull-up", "Typewriter pull-up", "Calisthenics", 6500, { position: [1.2, 2.0, 3.9], target: [0, 1.95, 0] }, [
  { name: "pull up", t0: 0, t1: 0.17 },
  { name: "across to the right hand", t0: 0.17, t1: 0.41 },
  { name: "across to the left hand", t0: 0.41, t1: 0.65 },
  { name: "back to the middle", t0: 0.65, t1: 0.83 },
  { name: "lower", t0: 0.83, t1: 1 },
], [
  each("latissimus-dorsi", "Back", PRIME, PULLS, "Keeps the body up at the bar; hardest on the side of the hand it has gone to."),
  each("teres-major", "Back", HELP, scaled(PULLS, 0.85), "Holds the upper arm down with the latissimus dorsi."),
  each("lower-trapezius", "Back", HELP, scaled(PULLS, 0.8), "Keeps the shoulder blade drawn down."),
  each("rhomboids", "Back", HELP, scaled(PULLS, 0.7), "Hold the shoulder blade in."),
  each("middle-trapezius", "Back", HELP, scaled(PULLS, 0.65), "Holds the shoulder blade in."),
  each("biceps-brachii", "Arms", PRIME, scaled(PULLS, 0.95), "Holds the elbow bent on the side that carries the body."),
  each("brachialis", "Arms", PRIME, scaled(PULLS, 0.95), "Holds the elbow bent under the biceps."),
  each("brachioradialis", "Arms", HELP, scaled(PULLS, 0.8), "Helps hold the elbow bent."),
  each("posterior-deltoid", "Shoulders", HELP, scaled(PULLS, 0.6), "Helps draw the elbow back."),
  each("pectoralis-major", "Shoulders", HELP, scaled(FAR, 0.75), "On the arm that goes out straight, presses down on the bar."),
  each("triceps-long-head", "Arms", HOLD, FAR, "Straightens the arm the body leaves, and presses it down on the bar."),
  ...hands(t([0, 0.7], [0.2, 0.85], [0.8, 0.9], [1, 0.7]), "bar"),
  m("rectus-abdominis", "Trunk", HOLD, flat(0.45), "Keeps the body from swinging."),
  m("external-obliques", "Trunk", HELP, t([0, 0.35], [0.38, 0.6], [0.5, 0.45], [0.62, 0.6], [1, 0.35]), "Keep the hips under the shoulders as they go from side to side."),
], { ...ON_BAR, aslant: true });

// dropped back by 0.28, stretched out ahead 0.38, the feet at the bar 0.57, over it by 0.87
const PRESS = t([0, 0.4], [0.1, 0.5], [0.24, 0.5], [0.38, 0.35], [0.5, 0.55], [0.6, 0.9], [0.7, 1], [0.8, 0.95], [0.88, 0.6], [1, 0.4]);
const FOLDS = t([0, 0.3], [0.1, 0.5], [0.2, 0.75], [0.28, 0.6], [0.36, 0.35], [0.46, 0.85], [0.56, 1], [0.66, 0.8], [0.78, 0.45], [1, 0.3]);
const OPENS = t([0, 0.3], [0.2, 0.2], [0.32, 0.6], [0.4, 0.55], [0.48, 0.2], [0.64, 0.3], [0.74, 0.75], [0.84, 0.6], [1, 0.3]);
const HANGS = t([0, 0.5], [0.2, 0.75], [0.36, 0.95], [0.6, 0.9], [0.75, 0.8], [0.88, 0.6], [1, 0.5]);
export const kip = lift("kip", "Kip", "Gymnastics", 4200, { position: [4.6, 2.4, 1.9], target: [0, 2.15, 0] }, [
  { name: "drop back from the support", t0: 0, t1: 0.28 },
  { name: "stretch out ahead", t0: 0.28, t1: 0.4 },
  { name: "feet to the bar", t0: 0.4, t1: 0.58 },
  { name: "slide the bar up the legs", t0: 0.58, t1: 0.78 },
  { name: "over to the support", t0: 0.78, t1: 1 },
], [
  m("latissimus-dorsi", "Back", PRIME, PRESS, "Presses the straight arms down, which draws the bar up the legs to the hips and lifts the shoulders over it.", { stretch: t([0, 0], [0.24, 0.2], [0.38, 0.75], [0.5, 0.5], [0.62, 0.1], [1, 0]) }),
  m("teres-major", "Back", HELP, scaled(PRESS, 0.85), "Presses the arms down with the latissimus dorsi."),
  m("posterior-deltoid", "Shoulders and chest", HELP, scaled(PRESS, 0.65), "Helps press the arms down."),
  m("pectoralis-major", "Shoulders and chest", HELP, scaled(PRESS, 0.75), "Its lower part presses the arms down with the back."),
  m("triceps-long-head", "Arms", HELP, scaled(PRESS, 0.8), "Presses the arm down at the shoulder, and keeps the elbow straight."),
  m("triceps-lateral-head", "Arms", HELP, t([0, 0.6], [0.2, 0.35], [0.6, 0.4], [0.8, 0.75], [0.88, 0.8], [1, 0.6]), "Keeps the elbows straight, most of all in the support."),
  m("lower-trapezius", "Back", HELP, scaled(PRESS, 0.75), "Keeps the shoulder blades drawn down."),
  m("rectus-abdominis", "Trunk", PRIME, FOLDS, "Folds the body to bring the feet to the bar."),
  ...brace(FOLDS),
  m("rectus-femoris", "Hips and legs", PRIME, scaled(FOLDS, 0.95), "Lifts the straight legs to the bar."),
  m("gluteus-maximus", "Hips and legs", HELP, OPENS, "Opens the hips along the bar: the legs' swing down helps the shoulders up."),
  m("erector-spinae", "Trunk", HELP, scaled(OPENS, 0.8), "Straightens the back in the swing and into the support."),
  m("biceps-femoris", "Hips and legs", HOLD, scaled(OPENS, 0.6), "Long behind the straight legs while the feet are at the bar.", { stretch: t([0, 0], [0.2, 0.5], [0.36, 0.1], [0.56, 0.9], [0.68, 0.6], [0.82, 0.1], [1, 0]) }),
  m("adductor-longus", "Hips and legs", HOLD, flat(0.4), "Keeps the legs together."),
  ...hands(HANGS, "bar"),
], ON_BAR);

// ---------- over backward ----------
/** How far each has gone by at every 28th of its cycle (designed_clip.py's KICKOVER_GONE and SPRING_GONE); backward, so less than nothing. */
const KICKOVER_TRAVEL: readonly (readonly [number, number])[] = [[0, 0], [0.0357, 0.0], [0.0714, 0.0], [0.1071, 0.0], [0.1429, -0.0055], [0.1786, -0.032], [0.2143, -0.0724], [0.25, -0.1199], [0.2857, -0.1998], [0.3214, -0.2973], [0.3571, -0.3809], [0.3929, -0.4376], [0.4286, -0.4853], [0.4643, -0.5314], [0.5, -0.5821], [0.5357, -0.6357], [0.5714, -0.6885], [0.6071, -0.7374], [0.6429, -0.7851], [0.6786, -0.8309], [0.7143, -0.8712], [0.75, -0.9032], [0.7857, -0.9313], [0.8214, -0.956], [0.8571, -0.9745], [0.8929, -0.985], [0.9286, -0.9926], [0.9643, -0.9979], [1, -1]];
const SPRING_TRAVEL: readonly (readonly [number, number])[] = [[0, 0], [0.0357, 0.0], [0.0714, 0.0], [0.1071, -0.0016], [0.1429, -0.048], [0.1786, -0.1298], [0.2143, -0.2082], [0.25, -0.2761], [0.2857, -0.3474], [0.3214, -0.4265], [0.3571, -0.5166], [0.3929, -0.6131], [0.4286, -0.7111], [0.4643, -0.8131], [0.5, -0.9236], [0.5357, -1.0432], [0.5714, -1.1539], [0.6071, -1.2562], [0.6429, -1.3467], [0.6786, -1.4318], [0.7143, -1.5082], [0.75, -1.56], [0.7857, -1.5917], [0.8214, -1.6172], [0.8571, -1.6344], [0.8929, -1.6418], [0.9286, -1.6461], [0.9643, -1.649], [1, -1.65]];
// the hands down at 0.34, the left foot off at 0.36 and the right at 0.43, the split handstand 0.58, the left foot down 0.74, the hands off 0.81
const CARRIES = t([0, 0.1], [0.1, 0.35], [0.28, 0.4], [0.36, 0.7], [0.46, 0.9], [0.58, 1], [0.72, 0.85], [0.81, 0.4], [0.9, 0.15], [1, 0.1]);
const ARCHES = t([0, 0.2], [0.1, 0.35], [0.22, 0.75], [0.34, 1], [0.44, 0.95], [0.54, 0.6], [0.7, 0.3], [0.86, 0.6], [1, 0.2]);
const OPENED = t([0, 0], [0.12, 0.2], [0.24, 0.65], [0.36, 0.9], [0.46, 0.7], [0.56, 0.3], [0.7, 0.1], [1, 0]);
export const bridgeKickover = lift("bridge-kickover", "Bridge kickover", "Gymnastics", 6500, { position: [4.6, 1.4, 1.2], target: [0, 0.85, 0] }, [
  { name: "arch back", t0: 0, t1: 0.34 },
  { name: "bridge", t0: 0.34, t1: 0.4 },
  { name: "kick over", t0: 0.4, t1: 0.58 },
  { name: "step down", t0: 0.58, t1: 0.82 },
  { name: "stand up", t0: 0.82, t1: 1 },
], [
  m("erector-spinae", "Trunk", PRIME, ARCHES, "Arches the back and holds the bridge."),
  m("rectus-abdominis", "Trunk", HELP, t([0, 0.2], [0.14, 0.6], [0.26, 0.75], [0.36, 0.35], [0.46, 0.45], [0.58, 0.6], [0.75, 0.5], [1, 0.2]), "Slows the way back to the floor, lengthening as it works.", { stretch: OPENED }),
  m("external-obliques", "Trunk", HOLD, t([0, 0.2], [0.26, 0.55], [0.36, 0.35], [0.58, 0.55], [0.8, 0.4], [1, 0.2]), "Slow the arch, and keep the hips square in the split."),
  m("anterior-deltoid", "Shoulders", PRIME, CARRIES, "Carries the body over the hands.", { stretch: flat(0) }),
  m("middle-deltoid", "Shoulders", HELP, scaled(CARRIES, 0.85), "Carries the body with the front of the shoulder."),
  m("upper-trapezius", "Shoulders", HELP, scaled(CARRIES, 0.85), "Turns the shoulder blades up and pushes the shoulders tall."),
  m("serratus-anterior", "Shoulders", HELP, scaled(CARRIES, 0.85), "Turns the shoulder blades up and holds them to the ribs."),
  ...three("Arms", HELP, scaled(CARRIES, 0.85), "Keeps the elbows straight under the body."),
  m("latissimus-dorsi", "Back", HOLD, flat(0.15), "Lengthened with the arms overhead in the arch.", { stretch: scaled(OPENED, 0.8) }),
  sides("gluteus-maximus", "Hips and legs", PRIME, t([0, 0.2], [0.2, 0.65], [0.34, 0.85], [0.42, 0.6], [0.6, 0.35], [0.74, 0.6], [0.86, 0.75], [1, 0.2]), t([0, 0.2], [0.2, 0.65], [0.34, 0.9], [0.42, 1], [0.5, 0.6], [0.66, 0.6], [0.8, 0.45], [0.88, 0.55], [1, 0.2]), "Holds the hips up in the bridge. Right: drives off the floor. Left: takes the landing."),
  sides("rectus-femoris", "Hips and legs", HELP, t([0, 0.2], [0.24, 0.6], [0.36, 0.85], [0.46, 0.75], [0.56, 0.4], [0.74, 0.45], [1, 0.2]), t([0, 0.2], [0.24, 0.65], [0.38, 0.8], [0.5, 0.45], [0.7, 0.2], [1, 0.2]), "Left: kicks the leg up and over. Both: long across the opened hips in the arch.", { stretch: OPENED, stretchRight: OPENED }),
  sides("vastus-lateralis", "Hips and legs", HELP, t([0, 0.2], [0.24, 0.65], [0.34, 0.6], [0.44, 0.35], [0.7, 0.3], [0.78, 0.7], [0.88, 0.75], [1, 0.2]), t([0, 0.2], [0.24, 0.65], [0.36, 0.75], [0.42, 0.95], [0.5, 0.35], [0.82, 0.3], [0.9, 0.55], [1, 0.2]), "Slows the knees on the way down. Right: pushes off. Left: takes the landing."),
  sides("gastrocnemius-medial", "Hips and legs", HELP, t([0, 0.15], [0.34, 0.5], [0.42, 0.3], [0.72, 0.4], [0.8, 0.6], [1, 0.15]), t([0, 0.15], [0.34, 0.5], [0.42, 0.9], [0.5, 0.35], [0.85, 0.3], [0.9, 0.45], [1, 0.15]), "Right: the last push off the floor."),
  sides("biceps-femoris", "Hips and legs", HELP, t([0, 0.15], [0.34, 0.4], [0.5, 0.2], [0.74, 0.45], [0.86, 0.5], [1, 0.15]), t([0, 0.15], [0.34, 0.45], [0.46, 0.5], [0.66, 0.45], [0.86, 0.35], [1, 0.15]), "Left: long behind the leg that comes over first.", { stretch: t([0, 0], [0.42, 0.1], [0.56, 0.4], [0.72, 0.8], [0.86, 0.5], [1, 0]), stretchRight: t([0, 0], [0.74, 0.1], [0.86, 0.4], [1, 0]) }),
  m("forearm-flexors", "Arms", HOLD, scaled(CARRIES, 0.75), "Press the fingers into the floor for balance."),
], floor(KICKOVER_TRAVEL, 0.5));

// off the feet 0.32, on the hands 0.47 to 0.63, landed 0.74
const JUMPS = t([0, 0.15], [0.1, 0.2], [0.2, 0.7], [0.28, 1], [0.34, 0.5], [0.44, 0.35], [0.6, 0.3], [0.72, 0.7], [0.78, 0.85], [0.9, 0.4], [1, 0.15]);
const LANDS = t([0, 0.1], [0.24, 0.35], [0.31, 0.6], [0.42, 0.5], [0.48, 1], [0.56, 0.9], [0.63, 1], [0.7, 0.35], [0.85, 0.2], [1, 0.1]);
const SNAPS = t([0, 0.15], [0.2, 0.3], [0.32, 0.25], [0.46, 0.45], [0.56, 0.8], [0.64, 1], [0.72, 0.8], [0.82, 0.45], [1, 0.15]);
const BOWS = t([0, 0.2], [0.2, 0.45], [0.3, 0.9], [0.4, 1], [0.5, 0.7], [0.6, 0.35], [0.74, 0.5], [0.86, 0.5], [1, 0.2]);
export const backHandspring = lift("back-handspring", "Back handspring", "Gymnastics", 3000, { position: [4.9, 1.5, 1.3], target: [0, 0.9, 0] }, [
  { name: "sit back", t0: 0, t1: 0.21 },
  { name: "jump back", t0: 0.21, t1: 0.32 },
  { name: "reach for the floor", t0: 0.32, t1: 0.47 },
  { name: "over the hands", t0: 0.47, t1: 0.63 },
  { name: "snap down and land", t0: 0.63, t1: 0.78 },
  { name: "stand", t0: 0.78, t1: 1 },
], [
  m("gluteus-maximus", "Hips and legs", PRIME, JUMPS, "Drives the hips open into the jump, and takes the landing."),
  m("vastus-lateralis", "Hips and legs", PRIME, JUMPS, "Straightens the knees into the jump, and takes the landing."),
  m("vastus-medialis", "Hips and legs", PRIME, scaled(JUMPS, 0.95), "Straightens the knees with the vastus lateralis."),
  m("gastrocnemius-medial", "Hips and legs", PRIME, scaled(JUMPS, 0.95), "Drives off the toes."),
  m("soleus", "Hips and legs", HELP, scaled(JUMPS, 0.85), "Drives off the toes, and softens the landing."),
  m("biceps-femoris", "Hips and legs", HELP, scaled(BOWS, 0.7), "Helps drive the hips open."),
  m("erector-spinae", "Trunk", PRIME, BOWS, "Arches the back to reach the hands to the floor."),
  m("rectus-abdominis", "Trunk", PRIME, SNAPS, "Snaps the legs down from the handstand to the floor.", { stretch: t([0, 0], [0.28, 0.2], [0.4, 0.8], [0.5, 0.5], [0.58, 0.1], [1, 0]) }),
  ...brace(SNAPS),
  m("rectus-femoris", "Hips and legs", HELP, scaled(SNAPS, 0.85), "Whips the legs down with the abdominals.", { stretch: t([0, 0], [0.28, 0.2], [0.4, 0.7], [0.5, 0.4], [0.58, 0.1], [1, 0]) }),
  m("anterior-deltoid", "Shoulders and arms", PRIME, LANDS, "Throws the arms overhead, then takes the body on the hands and pushes it off again."),
  m("middle-deltoid", "Shoulders and arms", HELP, scaled(LANDS, 0.85), "Works with the front of the shoulder."),
  m("upper-trapezius", "Shoulders and arms", PRIME, scaled(LANDS, 0.9), "Shrugs the shoulders tall: most of the push off the hands, the elbows staying straight."),
  m("serratus-anterior", "Shoulders and arms", HELP, scaled(LANDS, 0.85), "Turns the shoulder blades up and holds them to the ribs."),
  ...three("Shoulders and arms", PRIME, scaled(LANDS, 0.9), "Keeps the elbows from folding as the hands land."),
  m("forearm-flexors", "Shoulders and arms", HELP, scaled(LANDS, 0.75), "Push off through the fingers."),
], floor(SPRING_TRAVEL, 0.55));
