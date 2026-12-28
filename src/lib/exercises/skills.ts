import type { CurvePoint, Exercise } from "./types";
import { HELP, HOLD, PRIME, lift, m, scaled, t, type Muscle } from "./gym";
import { shifted } from "./types";

// Calisthenics and gymnastics (owner, 2026-12-28: "more calisthenic and
// gymastic movements"), designed (tools/myo/designed_clip.py's SKILLS)
// because no free capture exists. Activation is qualitative.

export type Curve = readonly CurvePoint[];
type Group = string;
export const flat = (v: number) => t([0, v], [1, v]);
export const sides = (id: string, group: Group, role: Muscle["role"], left: Curve, right: Curve, note: string, extra: Partial<Muscle> = {}): Muscle => ({ ...m(id, group, role, left, note, extra), right });
/** Right, then the left's the same half a cycle later. */
export const turns = (id: string, group: Group, role: Muscle["role"], right: Curve, note: string): Muscle => sides(id, group, role, shifted(right, 0.5), right, note);
export const three = (group: Group, role: Muscle["role"], c: Curve, note: string): Muscle[] => [
  m("triceps-lateral-head", group, role, c, note),
  m("triceps-long-head", group, role, scaled(c, 0.9), `${note} The long head also crosses the shoulder.`),
  m("triceps-medial-head", group, role, scaled(c, 0.85), "Works on the elbow with the other two heads."),
];
/** The waist, braced around the rectus abdominis. */
export const brace = (c: Curve): Muscle[] => [
  m("external-obliques", "Trunk", HELP, scaled(c, 0.8), "Brace the waist with the rectus abdominis."),
  m("internal-obliques", "Trunk", HELP, scaled(c, 0.75), "Brace the waist from underneath the external obliques."),
  m("transversus-abdominis", "Trunk", HOLD, scaled(c, 0.7), "Draws the waist in and holds it firm."),
];
export const hands = (c: Curve, on: string): Muscle[] => [
  m("forearm-flexors", "Arms", HOLD, c, `Grip the ${on}.`),
  m("forearm-extensors", "Arms", HOLD, scaled(c, 0.6), "Hold the wrists steady against the grip."),
];
const palms = (c: Curve): Muscle[] => [
  m("forearm-flexors", "Arms", HOLD, c, "Press the fingers into the floor to keep the balance."),
  m("forearm-extensors", "Arms", HOLD, scaled(c, 0.5), "Steady the bent-back wrists."),
];
export const line = (c: Curve): Muscle[] => [
  m("gluteus-maximus", "Hips and legs", HELP, c, "Keeps the hips straight, so that the body stays one line."),
  m("biceps-femoris", "Hips and legs", HELP, scaled(c, 0.75), "Holds the legs up behind with the gluteus maximus."),
  m("semitendinosus", "Hips and legs", HELP, scaled(c, 0.75), "Holds the legs up with the biceps femoris."),
  m("vastus-lateralis", "Hips and legs", HOLD, scaled(c, 0.6), "Keeps the knees locked."),
];

const bare: Partial<Exercise> = { props: undefined };
const RINGS_HUNG: Partial<Exercise> = { props: undefined, scenery: { kind: "apparatus", gear: "rings", top: 3.9 } }; // designed_clip.py's RINGS
const RINGS_PRESSED: Partial<Exercise> = { props: undefined, scenery: { kind: "apparatus", gear: "rings", top: 3.6 } };

// ---------- from the bar and the rings ----------
// tucked and turned over by 0.22, let down behind to 0.46, held to 0.7, and back
const OVER = t([0, 0.3], [0.1, 0.85], [0.22, 0.9], [0.32, 0.45], [0.46, 0.4], [0.7, 0.4], [0.8, 0.5], [0.88, 0.85], [0.95, 0.7], [1, 0.3]);
const BEHIND = t([0, 0.15], [0.22, 0.25], [0.34, 0.5], [0.46, 1], [0.7, 1], [0.78, 0.7], [0.88, 0.3], [1, 0.15]);
const TUCKS = t([0, 0.25], [0.1, 0.95], [0.22, 0.8], [0.32, 0.4], [0.46, 0.5], [0.7, 0.5], [0.8, 0.5], [0.9, 0.85], [1, 0.25]);
const ON_THEM = t([0, 0.65], [0.15, 0.85], [0.46, 0.95], [0.7, 0.95], [0.88, 0.85], [1, 0.65]);
const HANG_LONG = t([0, 0.8], [0.12, 0.35], [0.25, 0], [0.86, 0], [0.93, 0.35], [1, 0.8]);
export const backLever = lift("back-lever", "Back lever", "Calisthenics", 8000, { position: [3.6, 2.5, 2.0], target: [0, 2.0, 0] }, [
  { name: "tuck and turn over", t0: 0, t1: 0.24 },
  { name: "lower behind", t0: 0.24, t1: 0.46 },
  { name: "hold", t0: 0.46, t1: 0.7 },
  { name: "back over", t0: 0.7, t1: 1 },
], [
  m("pectoralis-major", "Shoulders and chest", PRIME, BEHIND, "Presses the arms down toward the rings, which are behind the back: what holds the body up in the lever.", { stretch: scaled(BEHIND, 0.6) }),
  m("anterior-deltoid", "Shoulders and chest", PRIME, BEHIND, "Pulls against the arms being taken behind the body, while it is stretched.", { stretch: scaled(BEHIND, 0.8) }),
  m("coracobrachialis", "Shoulders and chest", HELP, scaled(BEHIND, 0.75), "Works with the front of the shoulder.", { stretch: scaled(BEHIND, 0.6) }),
  m("biceps-brachii", "Arms", PRIME, scaled(BEHIND, 0.95), "Holds the straight elbows and helps the front of the shoulder; under a heavy load at its full length.", { stretch: scaled(BEHIND, 0.9) }),
  m("latissimus-dorsi", "Back", PRIME, OVER, "Draws the arms down to lift the hips up and over, then steadies the shoulders.", { stretch: HANG_LONG }),
  m("teres-major", "Back", HELP, scaled(OVER, 0.8), "Draws the arms down with the latissimus dorsi.", { stretch: HANG_LONG }),
  m("rhomboids", "Back", HELP, scaled(BEHIND, 0.7), "Hold the shoulder blades back."),
  m("lower-trapezius", "Back", HELP, scaled(ON_THEM, 0.6), "Keeps the shoulder blades drawn down."),
  m("erector-spinae", "Trunk", PRIME, scaled(BEHIND, 0.9), "Holds the back straight, face down, against the weight of the legs."),
  m("rectus-abdominis", "Trunk", HELP, TUCKS, "Curls the hips up into the tuck, and keeps the back from arching in the lever."),
  ...brace(TUCKS),
  ...line(scaled(BEHIND, 0.85)),
  m("rectus-femoris", "Hips and legs", HELP, scaled(TUCKS, 0.7), "Draws the knees in to turn over."),
  ...hands(ON_THEM, "rings"),
], RINGS_HUNG);

const CAT = t([0, 0.3], [0.12, 0.9], [0.25, 0.85], [0.36, 0.5], [0.48, 0.35], [0.56, 0.45], [0.66, 0.85], [0.76, 0.9], [0.88, 0.75], [1, 0.3]);
const CAT_LONG = t([0, 0], [0.28, 0.05], [0.38, 0.5], [0.48, 1], [0.56, 1], [0.66, 0.5], [0.76, 0.05], [1, 0]);
export const skinTheCat = lift("skin-the-cat", "Skin the cat", "Gymnastics", 8000, { position: [3.6, 2.5, 2.0], target: [0, 1.95, 0] }, [
  { name: "tuck up", t0: 0, t1: 0.16 },
  { name: "turn over backward", t0: 0.16, t1: 0.36 },
  { name: "hang behind", t0: 0.36, t1: 0.6 },
  { name: "pull back over", t0: 0.6, t1: 0.84 },
  { name: "lower", t0: 0.84, t1: 1 },
], [
  m("latissimus-dorsi", "Back", PRIME, CAT, "Draws the straight arms down to lift the hips over, and again on the way back.", { stretch: HANG_LONG }),
  m("teres-major", "Back", PRIME, scaled(CAT, 0.85), "Draws the arms down with the latissimus dorsi.", { stretch: HANG_LONG }),
  m("lower-trapezius", "Back", HELP, scaled(CAT, 0.65), "Keeps the shoulder blades drawn down."),
  m("rhomboids", "Back", HELP, scaled(CAT, 0.55), "Draw the shoulder blades together as the arms go behind."),
  m("posterior-deltoid", "Shoulders and chest", HELP, scaled(CAT, 0.6), "Helps draw the arms down and back."),
  m("anterior-deltoid", "Shoulders and chest", HELP, t([0, 0.1], [0.3, 0.2], [0.42, 0.7], [0.5, 0.6], [0.6, 0.9], [0.72, 0.5], [1, 0.1]), "Slows the arms as they go behind the body, and starts them back.", { stretch: CAT_LONG }),
  m("pectoralis-major", "Shoulders and chest", HELP, t([0, 0.15], [0.3, 0.25], [0.42, 0.65], [0.5, 0.55], [0.6, 0.85], [0.72, 0.5], [1, 0.15]), "Works with the front of the shoulder; opened wide in the hang behind.", { stretch: scaled(CAT_LONG, 0.9) }),
  m("biceps-brachii", "Arms", HOLD, scaled(CAT, 0.6), "Guards the straight elbows; stretched in the hang behind.", { stretch: CAT_LONG }),
  m("rectus-abdominis", "Trunk", PRIME, TUCKS, "Curls the hips up toward the hands."),
  ...brace(TUCKS),
  m("rectus-femoris", "Hips and legs", HELP, scaled(TUCKS, 0.8), "Draws the knees in to the chest."),
  ...hands(ON_THEM, "rings"),
], RINGS_HUNG);

const LIFTED = t([0, 0.2], [0.1, 0.55], [0.24, 0.9], [0.4, 1], [0.5, 1], [0.62, 0.8], [0.78, 0.6], [0.92, 0.35], [1, 0.2]);
const LAST = t([0, 0.3], [0.2, 0.5], [0.36, 0.95], [0.5, 1], [0.64, 0.7], [0.8, 0.4], [1, 0.3]);
export const toesToBar = lift("toes-to-bar", "Toes to bar", "Calisthenics", 4000, { position: [3.4, 1.9, 2.2], target: [0, 1.6, 0.1] }, [
  { name: "lift", t0: 0, t1: 0.44 },
  { name: "toes at the bar", t0: 0.44, t1: 0.5 },
  { name: "lower", t0: 0.5, t1: 1 },
], [
  m("rectus-abdominis", "Trunk", PRIME, LAST, "Curls the pelvis up once the legs pass level: without it the feet stop halfway."),
  m("rectus-femoris", "Hips and legs", PRIME, LIFTED, "Lifts the straight legs."),
  m("pectineus", "Hips and legs", HELP, scaled(LIFTED, 0.75), "Helps lift the thighs."),
  m("adductor-longus", "Hips and legs", HELP, scaled(LIFTED, 0.6), "Helps lift the thighs, and keeps the legs together."),
  ...brace(LAST),
  m("latissimus-dorsi", "Back", PRIME, scaled(LAST, 0.85), "Presses the straight arms down, which tips the body back under the bar and makes room for the legs.", { stretch: t([0, 0.8], [0.4, 0.2], [0.5, 0.15], [1, 0.8]) }),
  m("teres-major", "Back", HELP, scaled(LAST, 0.7), "Presses the arms down with the latissimus dorsi."),
  m("lower-trapezius", "Back", HOLD, flat(0.45), "Keeps the shoulder blades drawn down under the body's weight."),
  m("biceps-femoris", "Hips and legs", HOLD, flat(0.1), "Long behind the straight leg: tight hamstrings are what stops most people.", { stretch: scaled(LIFTED, 0.95) }),
  m("semitendinosus", "Hips and legs", HOLD, flat(0.1), "Lengthened with the biceps femoris.", { stretch: scaled(LIFTED, 0.95) }),
  m("semimembranosus", "Hips and legs", HOLD, flat(0.1), "Lengthened with the other hamstrings.", { stretch: scaled(LIFTED, 0.95) }),
  ...hands(t([0, 0.7], [0.45, 0.9], [1, 0.7]), "bar"),
], { anchor: "hands", barHeight: 2.3, props: undefined });

// one side's half: pulled up to it by 0.21, held to 0.25, down by 0.5; then this side's arm is the straight one
const PULLS = t([0, 0.4], [0.06, 0.8], [0.15, 0.95], [0.23, 1], [0.35, 0.75], [0.5, 0.4], [0.62, 0.55], [0.73, 0.65], [0.85, 0.5], [1, 0.4]);
const BENDS = t([0, 0.35], [0.06, 0.75], [0.15, 0.95], [0.23, 1], [0.35, 0.7], [0.5, 0.35], [0.73, 0.25], [1, 0.35]);
const REACHES = t([0, 0.2], [0.23, 0.25], [0.5, 0.2], [0.6, 0.55], [0.73, 0.8], [0.88, 0.5], [1, 0.2]);
export const archerPullUp = lift("archer-pull-up", "Archer pull-up", "Calisthenics", 6000, { position: [1.2, 1.9, 3.9], target: [0, 1.85, 0] }, [
  { name: "pull to the right hand", t0: 0, t1: 0.21 },
  { name: "lower", t0: 0.21, t1: 0.5 },
  { name: "pull to the left hand", t0: 0.5, t1: 0.71 },
  { name: "lower", t0: 0.71, t1: 1 },
], [
  turns("latissimus-dorsi", "Back", PRIME, PULLS, "On the bending arm draws the elbow down and does most of the pull; on the straight arm presses down on the ring to help."),
  turns("teres-major", "Back", HELP, scaled(PULLS, 0.8), "Draws the upper arm down with the latissimus dorsi."),
  turns("lower-trapezius", "Back", HELP, scaled(PULLS, 0.75), "Draws the shoulder blade down."),
  turns("rhomboids", "Back", HELP, scaled(PULLS, 0.65), "Draw the shoulder blade back and down."),
  turns("middle-trapezius", "Back", HELP, scaled(PULLS, 0.6), "Draws the shoulder blade in."),
  turns("biceps-brachii", "Arms", PRIME, BENDS, "Bends the elbow of the arm that pulls."),
  turns("brachialis", "Arms", PRIME, scaled(BENDS, 0.95), "Bends the elbow under the biceps."),
  turns("brachioradialis", "Arms", HELP, scaled(BENDS, 0.8), "Helps bend the elbow."),
  turns("pectoralis-major", "Shoulders and chest", HELP, scaled(REACHES, 0.9), "On the straight arm, presses the ring down as it goes out to the side."),
  turns("posterior-deltoid", "Shoulders and chest", HELP, scaled(PULLS, 0.6), "Helps draw the elbow back."),
  turns("triceps-long-head", "Arms", HOLD, REACHES, "Keeps the arm that goes out to the side straight."),
  ...hands(flat(0.8), "rings"),
  m("rectus-abdominis", "Trunk", HOLD, flat(0.4), "Keeps the body from swinging."),
  m("external-obliques", "Trunk", HOLD, flat(0.4), "Keep the hips from twisting toward the hand that pulls."),
], RINGS_HUNG);

// lowered to 0.42, up from 0.5
const DIPPED = t([0, 0.4], [0.2, 0.6], [0.42, 0.9], [0.56, 1], [0.75, 0.75], [0.9, 0.45], [1, 0.4]);
const STEADIES = t([0, 0.7], [0.42, 0.95], [0.6, 0.95], [1, 0.7]);
export const ringDip = lift("ring-dip", "Ring dip", "Gymnastics", 3600, { position: [2.9, 2.0, 2.4], target: [0, 1.65, 0] }, [
  { name: "lower", t0: 0, t1: 0.42 },
  { name: "bottom", t0: 0.42, t1: 0.5 },
  { name: "press up", t0: 0.5, t1: 0.9 },
  { name: "turn the rings out", t0: 0.9, t1: 1 },
], [
  m("pectoralis-major", "Shoulders and chest", PRIME, DIPPED, "Presses the body up, and keeps the rings from drifting apart: more work than on fixed bars.", { stretch: t([0, 0], [0.3, 0.5], [0.45, 0.85], [0.6, 0.5], [0.9, 0]) }),
  ...three("Arms", PRIME, DIPPED, "Straightens the elbows."),
  m("anterior-deltoid", "Shoulders and chest", PRIME, scaled(DIPPED, 0.9), "Swings the upper arms forward as the body rises."),
  m("pectoralis-minor", "Shoulders and chest", HELP, scaled(DIPPED, 0.7), "Holds the shoulders down."),
  m("latissimus-dorsi", "Back", HELP, scaled(STEADIES, 0.6), "Keeps the arms against the ribs, and the rings with them."),
  m("subscapularis", "Shoulders and chest", HOLD, scaled(STEADIES, 0.75), "Holds the head of the arm bone in its socket while the rings wobble."),
  m("infraspinatus", "Shoulders and chest", HOLD, scaled(STEADIES, 0.7), "Steadies the shoulder from behind, and turns the rings out at the top."),
  m("lower-trapezius", "Back", HELP, scaled(STEADIES, 0.7), "Keeps the shoulders from rising to the ears."),
  m("serratus-anterior", "Shoulders and chest", HELP, scaled(STEADIES, 0.65), "Holds the shoulder blades against the ribs."),
  m("biceps-brachii", "Arms", HOLD, scaled(STEADIES, 0.55), "Steadies the elbow against the triceps."),
  ...hands(STEADIES, "rings"),
  m("rectus-abdominis", "Trunk", HOLD, scaled(STEADIES, 0.6), "Keeps the body still under the rings."),
], RINGS_PRESSED);

const CROSS = t([0, 0.35], [0.12, 0.45], [0.28, 0.8], [0.42, 1], [0.62, 1], [0.78, 0.95], [0.9, 0.6], [1, 0.35]);
export const ironCross = lift("iron-cross", "Iron cross", "Gymnastics", 6000, { position: [1.3, 2.1, 3.9], target: [0, 1.5, 0] }, [
  { name: "open the arms", t0: 0, t1: 0.42 },
  { name: "hold the cross", t0: 0.42, t1: 0.62 },
  { name: "press back up", t0: 0.62, t1: 1 },
], [
  m("pectoralis-major", "Shoulders and chest", PRIME, CROSS, "Presses the straight arms down on the rings: with the latissimus dorsi, it holds the whole body up."),
  m("latissimus-dorsi", "Back", PRIME, CROSS, "Pulls the arms down toward the sides against the body's weight."),
  m("teres-major", "Back", PRIME, scaled(CROSS, 0.9), "Pulls the arms down with the latissimus dorsi."),
  m("coracobrachialis", "Arms", HELP, scaled(CROSS, 0.8), "Draws the upper arm in toward the side."),
  m("biceps-brachii", "Arms", PRIME, scaled(CROSS, 0.9), "Guards the locked elbows, which carry the whole load at the end of the arms.", { stretch: scaled(CROSS, 0.4) }),
  m("brachialis", "Arms", HELP, scaled(CROSS, 0.7), "Guards the elbow under the biceps."),
  m("triceps-long-head", "Arms", HELP, scaled(CROSS, 0.8), "Crosses the shoulder: helps draw the arm down, and keeps the elbow straight."),
  m("pectoralis-minor", "Shoulders and chest", HELP, scaled(CROSS, 0.8), "Holds the shoulder blades down."),
  m("lower-trapezius", "Back", HELP, scaled(CROSS, 0.8), "Holds the shoulder blades down."),
  m("rhomboids", "Back", HELP, scaled(CROSS, 0.65), "Hold the shoulder blades against being pulled apart."),
  m("subscapularis", "Shoulders and chest", HOLD, scaled(CROSS, 0.8), "Holds the head of the arm bone in its socket."),
  m("infraspinatus", "Shoulders and chest", HOLD, scaled(CROSS, 0.6), "Steadies the shoulder from behind."),
  ...hands(t([0, 0.6], [0.42, 0.95], [0.62, 0.95], [1, 0.6]), "rings"),
  m("rectus-abdominis", "Trunk", HOLD, scaled(CROSS, 0.55), "Keeps the body straight and still."),
  m("gluteus-maximus", "Hips and legs", HOLD, scaled(CROSS, 0.4), "Keeps the legs in line with the trunk."),
], RINGS_PRESSED);

// from the handstand: level going down at 0.33, under the bar at 0.5, level coming up at 0.67
const KICK = t([0, 0.4], [0.3, 0.35], [0.46, 0.4], [0.52, 0.95], [0.6, 1], [0.72, 0.6], [1, 0.4]);
const ARCHES = t([0, 0.4], [0.3, 0.45], [0.42, 0.8], [0.5, 0.75], [0.58, 0.3], [1, 0.4]);
const PULLING = t([0, 0.3], [0.33, 0.35], [0.5, 0.75], [0.6, 1], [0.75, 0.85], [0.9, 0.5], [1, 0.3]);
const HELD_BAR = t([0, 0.6], [0.33, 0.75], [0.5, 1], [0.62, 0.95], [0.8, 0.7], [1, 0.6]);
export const giantSwing = lift("giant-swing", "Giant swing", "Gymnastics", 2600, { position: [5.6, 2.7, 2.4], target: [0, 2.6, 0] }, [
  { name: "over the top", t0: 0, t1: 0.22 },
  { name: "fall", t0: 0.22, t1: 0.45 },
  { name: "kick through the bottom", t0: 0.45, t1: 0.6 },
  { name: "rise", t0: 0.6, t1: 0.85 },
  { name: "to the handstand", t0: 0.85, t1: 1 },
], [
  m("latissimus-dorsi", "Back", PRIME, PULLING, "Presses the straight arms down on the bar as the body rises, to bring the shoulders over it.", { stretch: t([0, 0.3], [0.33, 0.4], [0.48, 0.8], [0.62, 0.4], [1, 0.3]) }),
  m("teres-major", "Back", HELP, scaled(PULLING, 0.8), "Presses the arms down with the latissimus dorsi."),
  m("posterior-deltoid", "Shoulders", HELP, scaled(PULLING, 0.65), "Helps press the arms down."),
  m("lower-trapezius", "Back", HELP, HELD_BAR, "Holds the shoulder blades under the pull at the bottom, which is several times the body's weight."),
  m("upper-trapezius", "Shoulders", HELP, t([0, 0.7], [0.25, 0.3], [0.6, 0.2], [0.85, 0.5], [1, 0.7]), "Holds the shoulders pushed up tall in the handstand."),
  m("serratus-anterior", "Shoulders", HELP, t([0, 0.7], [0.25, 0.35], [0.6, 0.3], [0.85, 0.55], [1, 0.7]), "Pushes the shoulder blades up in the handstand."),
  m("anterior-deltoid", "Shoulders", HELP, t([0, 0.55], [0.25, 0.3], [0.6, 0.15], [0.85, 0.4], [1, 0.55]), "Keeps the arms overhead over the top."),
  m("triceps-lateral-head", "Arms", HOLD, t([0, 0.55], [0.3, 0.3], [0.6, 0.3], [0.85, 0.45], [1, 0.55]), "Keeps the elbows locked."),
  m("forearm-flexors", "Arms", PRIME, HELD_BAR, "Hold on to the bar: hardest as the body whips through the bottom."),
  m("forearm-extensors", "Arms", HOLD, scaled(HELD_BAR, 0.6), "Hold the wrists steady against the grip."),
  m("rectus-abdominis", "Trunk", PRIME, KICK, "Pulls the arched body straight and the legs ahead just past the bottom: the kick that keeps the swing going."),
  ...brace(KICK),
  m("rectus-femoris", "Hips and legs", PRIME, scaled(KICK, 0.9), "Kicks the legs through."),
  m("erector-spinae", "Trunk", HELP, ARCHES, "Arches the body into the bottom, ready to kick."),
  m("gluteus-maximus", "Hips and legs", HELP, ARCHES, "Holds the legs back until the kick."),
  m("vastus-lateralis", "Hips and legs", HOLD, flat(0.4), "Keeps the knees straight."),
  m("adductor-longus", "Hips and legs", HOLD, flat(0.35), "Keeps the legs together."),
], { anchor: "hands", barHeight: 2.75, props: undefined });

// ---------- on the hands ----------
const UPSIDE = t([0, 0.55], [0.2, 0.75], [0.44, 0.9], [0.56, 1], [0.75, 0.85], [0.92, 0.55], [1, 0.55]);
const BALANCES = t([0, 0.7], [0.45, 0.85], [1, 0.7]);
export const handstandPushUp = lift("handstand-push-up", "Handstand push-up", "Calisthenics", 4200, { position: [3.4, 1.3, 1.6], target: [0, 0.95, 0] }, [
  { name: "lower", t0: 0, t1: 0.44 },
  { name: "head to the floor", t0: 0.44, t1: 0.5 },
  { name: "press", t0: 0.5, t1: 0.92 },
  { name: "handstand", t0: 0.92, t1: 1 },
], [
  m("anterior-deltoid", "Shoulders", PRIME, UPSIDE, "Presses the whole body up over the head."),
  m("middle-deltoid", "Shoulders", PRIME, scaled(UPSIDE, 0.85), "Presses with the front of the shoulder."),
  ...three("Arms", PRIME, UPSIDE, "Straightens the elbows."),
  m("upper-trapezius", "Shoulders", PRIME, scaled(UPSIDE, 0.85), "Turns the shoulder blades up and pushes the shoulders tall."),
  m("serratus-anterior", "Shoulders", HELP, scaled(UPSIDE, 0.85), "Turns the shoulder blades up and holds them to the ribs."),
  m("lower-trapezius", "Shoulders", HELP, scaled(UPSIDE, 0.6), "Helps turn the shoulder blades up."),
  m("pectoralis-major", "Shoulders", HELP, scaled(UPSIDE, 0.6), "Its upper part helps at the bottom, as the chest leans over the hands."),
  m("supraspinatus", "Shoulders", HOLD, scaled(UPSIDE, 0.6), "Keeps the head of the arm bone centred."),
  m("infraspinatus", "Shoulders", HOLD, scaled(UPSIDE, 0.6), "Steadies the shoulder from behind."),
  ...palms(BALANCES),
  m("rectus-abdominis", "Trunk", HOLD, scaled(BALANCES, 0.7), "Keeps the back from arching."),
  ...brace(scaled(BALANCES, 0.7)),
  m("erector-spinae", "Trunk", HOLD, scaled(BALANCES, 0.55), "Keeps the trunk upright over the hands."),
  m("gluteus-maximus", "Hips and legs", HOLD, scaled(BALANCES, 0.55), "Holds the legs in line."),
], bare);

const PRESSES = t([0, 0.3], [0.08, 0.6], [0.2, 0.95], [0.3, 1], [0.4, 0.75], [0.48, 0.6], [0.66, 0.6], [0.72, 0.75], [0.8, 0.95], [0.9, 0.8], [0.97, 0.4], [1, 0.3]);
const OPENS = t([0, 0.25], [0.12, 0.6], [0.24, 1], [0.34, 0.75], [0.46, 0.25], [0.68, 0.25], [0.78, 0.75], [0.84, 1], [0.92, 0.6], [1, 0.25]);
export const pressToHandstand = lift("press-to-handstand", "Press to handstand", "Gymnastics", 8000, { position: [2.9, 1.3, 3.0], target: [0, 0.9, 0] }, [
  { name: "lean", t0: 0, t1: 0.16 },
  { name: "legs up and round", t0: 0.16, t1: 0.4 },
  { name: "close", t0: 0.4, t1: 0.48 },
  { name: "handstand", t0: 0.48, t1: 0.66 },
  { name: "lower", t0: 0.66, t1: 1 },
], [
  m("anterior-deltoid", "Shoulders", PRIME, PRESSES, "Holds the shoulders leant past the hands, then opens them as the hips rise over."),
  m("upper-trapezius", "Shoulders", PRIME, scaled(PRESSES, 0.85), "Pushes the shoulders tall under the body."),
  m("serratus-anterior", "Shoulders", PRIME, scaled(PRESSES, 0.9), "Turns the shoulder blades up and holds them to the ribs."),
  m("middle-deltoid", "Shoulders", HELP, scaled(PRESSES, 0.75), "Helps open the shoulders."),
  m("pectoralis-major", "Shoulders", HELP, scaled(PRESSES, 0.6), "Its upper part holds the lean."),
  ...three("Arms", HELP, scaled(PRESSES, 0.8), "Keeps the elbows locked."),
  ...palms(scaled(PRESSES, 0.9)),
  m("gluteus-medius", "Hips and legs", PRIME, OPENS, "Lifts the legs out to the sides."),
  m("gluteus-minimus", "Hips and legs", HELP, scaled(OPENS, 0.85), "Lifts the legs out with the gluteus medius."),
  m("gluteus-maximus", "Hips and legs", HELP, t([0, 0.2], [0.24, 0.55], [0.38, 0.85], [0.48, 0.5], [0.66, 0.5], [0.76, 0.85], [0.88, 0.5], [1, 0.2]), "Lifts the legs from level to overhead."),
  m("erector-spinae", "Trunk", PRIME, t([0, 0.3], [0.16, 0.8], [0.28, 0.9], [0.48, 0.5], [0.66, 0.5], [0.82, 0.9], [0.92, 0.7], [1, 0.3]), "Unrolls the back to stack the hips over the shoulders."),
  m("rectus-abdominis", "Trunk", HELP, scaled(PRESSES, 0.75), "Draws the hips in over the hands at the start, and keeps the handstand from arching."),
  ...brace(scaled(PRESSES, 0.75)),
  m("adductor-magnus", "Hips and legs", HELP, t([0, 0.15], [0.3, 0.15], [0.42, 0.7], [0.5, 0.45], [0.66, 0.45], [0.72, 0.5], [0.8, 0.15], [1, 0.15]), "Closes the legs overhead; stretched while they are wide.", { stretch: scaled(OPENS, 0.9) }),
  m("gracilis", "Hips and legs", HELP, t([0, 0.1], [0.3, 0.1], [0.42, 0.6], [0.5, 0.4], [0.66, 0.4], [0.8, 0.1], [1, 0.1]), "Closes the legs with the adductors; stretched while they are wide.", { stretch: OPENS }),
  m("biceps-femoris", "Hips and legs", HOLD, flat(0.2), "Long behind the straight legs at the start.", { stretch: t([0, 0.7], [0.2, 0.7], [0.36, 0.3], [0.48, 0], [0.66, 0], [0.8, 0.4], [0.92, 0.7], [1, 0.7]) }),
], bare);

const LEVER = t([0, 0.3], [0.05, 0.35], [0.2, 0.75], [0.32, 0.95], [0.44, 1], [0.68, 1], [0.78, 0.9], [0.86, 0.7], [0.96, 0.35], [1, 0.3]);
export const elbowLever = lift("elbow-lever", "Elbow lever", "Calisthenics", 6500, { position: [3.0, 1.0, 1.9], target: [0, 0.35, -0.1] }, [
  { name: "lean onto the elbows", t0: 0, t1: 0.2 },
  { name: "lift the legs", t0: 0.2, t1: 0.44 },
  { name: "hold", t0: 0.44, t1: 0.68 },
  { name: "lower", t0: 0.68, t1: 1 },
], [
  m("erector-spinae", "Trunk", PRIME, LEVER, "Holds the trunk level over the elbows."),
  m("gluteus-maximus", "Hips and legs", PRIME, scaled(LEVER, 0.95), "Lifts the straight legs level behind."),
  m("biceps-femoris", "Hips and legs", HELP, scaled(LEVER, 0.8), "Lifts the legs with the gluteus maximus."),
  m("semitendinosus", "Hips and legs", HELP, scaled(LEVER, 0.8), "Lifts the legs with the biceps femoris."),
  m("semimembranosus", "Hips and legs", HELP, scaled(LEVER, 0.75), "Lifts the legs with the other hamstrings."),
  m("rectus-abdominis", "Trunk", PRIME, scaled(LEVER, 0.8), "Firm against the elbows, which carry the body there."),
  ...brace(scaled(LEVER, 0.85)),
  m("biceps-brachii", "Arms", HELP, scaled(LEVER, 0.7), "Holds the elbows bent under the load."),
  m("brachialis", "Arms", HELP, scaled(LEVER, 0.7), "Holds the elbows bent with the biceps."),
  m("anterior-deltoid", "Shoulders and chest", HELP, scaled(LEVER, 0.65), "Holds the chest up ahead of the hands."),
  m("pectoralis-major", "Shoulders and chest", HELP, scaled(LEVER, 0.6), "Keeps the elbows in under the belly."),
  m("serratus-anterior", "Shoulders and chest", HOLD, scaled(LEVER, 0.6), "Holds the shoulder blades against the ribs."),
  m("vastus-lateralis", "Hips and legs", HOLD, scaled(LEVER, 0.5), "Keeps the knees straight."),
  m("adductor-longus", "Hips and legs", HOLD, scaled(LEVER, 0.45), "Keeps the legs together."),
  ...palms(LEVER),
], bare);

const FLAG = t([0, 0.3], [0.06, 0.5], [0.2, 0.85], [0.32, 0.95], [0.45, 1], [0.68, 1], [0.78, 0.9], [0.88, 0.7], [1, 0.3]);
export const humanFlag = lift("human-flag", "Human flag", "Calisthenics", 6500, { position: [1.6, 1.5, 4.0], target: [0.8, 1.15, 0] }, [
  { name: "swing up", t0: 0, t1: 0.3 },
  { name: "straighten", t0: 0.3, t1: 0.45 },
  { name: "hold", t0: 0.45, t1: 0.68 },
  { name: "lower", t0: 0.68, t1: 1 },
], [
  sides("latissimus-dorsi", "Back", PRIME, FLAG, scaled(FLAG, 0.5), "Left: the top arm pulls, and it does the most of that. Right: steadies the bottom shoulder."),
  sides("teres-major", "Back", HELP, scaled(FLAG, 0.85), scaled(FLAG, 0.4), "Left: pulls the top arm with the latissimus dorsi."),
  sides("rhomboids", "Back", HELP, scaled(FLAG, 0.75), scaled(FLAG, 0.4), "Left: hold the top shoulder blade in against the pull."),
  sides("biceps-brachii", "Arms", HELP, scaled(FLAG, 0.6), scaled(FLAG, 0.2), "Left: guards the straight elbow of the arm that pulls."),
  sides("middle-deltoid", "Shoulders", PRIME, scaled(FLAG, 0.35), FLAG, "Right: the bottom arm pushes the body away from the pole."),
  sides("anterior-deltoid", "Shoulders", PRIME, scaled(FLAG, 0.35), scaled(FLAG, 0.9), "Right: pushes with the middle of the shoulder."),
  sides("triceps-lateral-head", "Arms", PRIME, scaled(FLAG, 0.25), scaled(FLAG, 0.95), "Right: keeps the arm that pushes straight."),
  sides("triceps-long-head", "Arms", HELP, scaled(FLAG, 0.4), scaled(FLAG, 0.85), "Right: keeps the arm that pushes straight."),
  sides("serratus-anterior", "Shoulders", PRIME, scaled(FLAG, 0.4), scaled(FLAG, 0.95), "Right: pushes the shoulder blade out behind the arm."),
  sides("upper-trapezius", "Shoulders", HELP, scaled(FLAG, 0.4), scaled(FLAG, 0.75), "Right: turns the shoulder blade up under the push."),
  sides("external-obliques", "Trunk", PRIME, FLAG, scaled(FLAG, 0.4), "Left: on the upper side, holds the hips up level with the shoulders."),
  sides("internal-obliques", "Trunk", PRIME, scaled(FLAG, 0.9), scaled(FLAG, 0.4), "Left: holds the upper side of the waist with the external oblique."),
  m("rectus-abdominis", "Trunk", HELP, scaled(FLAG, 0.7), "Keeps the body from bending or turning."),
  m("transversus-abdominis", "Trunk", HOLD, scaled(FLAG, 0.7), "Draws the waist in and holds it firm."),
  sides("erector-spinae", "Trunk", HELP, scaled(FLAG, 0.75), scaled(FLAG, 0.35), "Left: helps hold the trunk level from behind."),
  sides("gluteus-medius", "Hips and legs", PRIME, scaled(FLAG, 0.95), scaled(FLAG, 0.2), "Left: holds the upper leg level."),
  sides("gluteus-minimus", "Hips and legs", HELP, scaled(FLAG, 0.8), scaled(FLAG, 0.2), "Left: holds the upper leg with the gluteus medius."),
  sides("adductor-magnus", "Hips and legs", HELP, scaled(FLAG, 0.2), scaled(FLAG, 0.8), "Right: holds the lower leg up against the upper one."),
  sides("adductor-longus", "Hips and legs", HELP, scaled(FLAG, 0.2), scaled(FLAG, 0.75), "Right: holds the lower leg up with the adductor magnus."),
  ...hands(scaled(FLAG, 0.95), "pole"),
], { props: undefined, scenery: { kind: "apparatus", gear: "pole", at: [0, 0.1], height: 2.4 } }); // designed_clip.py's FLAG_POLE

// ---------- push-ups ----------
const PUSHES = t([0, 0.4], [0.25, 0.6], [0.44, 0.9], [0.56, 1], [0.78, 0.7], [1, 0.4]);
const PLANKED = t([0, 0.45], [0.46, 0.65], [1, 0.45]);
const planked = (c: Curve): Muscle[] => [
  m("rectus-abdominis", "Trunk", HOLD, c, "Keeps the hips from sagging."),
  ...brace(c),
  m("gluteus-maximus", "Hips and legs", HOLD, scaled(c, 0.7), "Keeps the hips straight."),
  m("vastus-lateralis", "Hips and legs", HOLD, scaled(c, 0.6), "Keeps the knees straight."),
];
const LOADED = t([0, 0.45], [0.08, 0.6], [0.2, 0.9], [0.27, 1], [0.38, 0.75], [0.5, 0.45], [0.62, 0.5], [0.75, 0.55], [0.88, 0.5], [1, 0.45]);
export const archerPushUp = lift("archer-push-up", "Archer push-up", "Calisthenics", 6000, { position: [1.8, 1.4, 3.2], target: [0, 0.25, 0.1] }, [
  { name: "down to the right hand", t0: 0, t1: 0.22 },
  { name: "press up", t0: 0.22, t1: 0.5 },
  { name: "down to the left hand", t0: 0.5, t1: 0.72 },
  { name: "press up", t0: 0.72, t1: 1 },
], [
  turns("pectoralis-major", "Chest", PRIME, LOADED, "On the bending arm presses most of the body's weight; on the straight arm helps from out wide."),
  turns("triceps-lateral-head", "Arms", PRIME, LOADED, "Straightens the arm that presses, and keeps the other straight."),
  turns("triceps-long-head", "Arms", PRIME, scaled(LOADED, 0.85), "Straightens the elbow with the lateral head."),
  turns("triceps-medial-head", "Arms", PRIME, scaled(LOADED, 0.85), "Straightens the elbow under the other two."),
  turns("anterior-deltoid", "Shoulders", PRIME, scaled(LOADED, 0.9), "Presses with the chest."),
  turns("serratus-anterior", "Shoulders", HELP, scaled(LOADED, 0.75), "Holds the shoulder blade to the ribs."),
  turns("infraspinatus", "Shoulders", HOLD, scaled(LOADED, 0.55), "Steadies the shoulder from behind."),
  turns("biceps-brachii", "Arms", HOLD, scaled(shifted(LOADED, 0.5), 0.45), "Guards the elbow of the arm held straight."),
  m("external-obliques", "Trunk", HELP, t([0, 0.4], [0.24, 0.65], [0.5, 0.4], [0.74, 0.65], [1, 0.4]), "Keep the hips from turning as the weight goes to one side."),
  m("internal-obliques", "Trunk", HELP, t([0, 0.4], [0.24, 0.6], [0.5, 0.4], [0.74, 0.6], [1, 0.4]), "Keep the hips from turning with the external obliques."),
  m("rectus-abdominis", "Trunk", HOLD, flat(0.5), "Keeps the hips from sagging."),
  m("gluteus-maximus", "Hips and legs", HOLD, flat(0.35), "Keeps the hips straight."),
  m("vastus-lateralis", "Hips and legs", HOLD, flat(0.3), "Keeps the knees straight."),
  m("forearm-extensors", "Arms", HOLD, flat(0.3), "Steady the bent-back wrists."),
], bare);

export const pseudoPlanchePushUp = lift("pseudo-planche-push-up", "Pseudo planche push-up", "Calisthenics", 3400, { position: [3.0, 1.1, 1.5], target: [0, 0.3, 0] }, [
  { name: "lower", t0: 0, t1: 0.46 },
  { name: "press up", t0: 0.46, t1: 1 },
], [
  m("anterior-deltoid", "Shoulders", PRIME, PUSHES, "Carries the shoulders leant ahead of the hands: far harder on it than a push-up."),
  m("pectoralis-major", "Chest", PRIME, scaled(PUSHES, 0.9), "Presses with the front of the shoulder."),
  ...three("Arms", PRIME, scaled(PUSHES, 0.9), "Straightens the elbows."),
  m("serratus-anterior", "Shoulders", PRIME, scaled(PUSHES, 0.9), "Pushes the shoulder blades apart, and holds the lean at the top."),
  m("coracobrachialis", "Shoulders", HELP, scaled(PUSHES, 0.65), "Helps hold the arm against the lean."),
  m("biceps-brachii", "Arms", HOLD, scaled(PUSHES, 0.5), "Guards the elbows, the fingers pointing back toward the feet."),
  ...palms(scaled(PUSHES, 0.75)),
  ...planked(PLANKED),
], bare);

// hips high to 0.06, swept through low at 0.38, up by 0.55, and pushed back by 0.94
const SWOOPS = t([0, 0.35], [0.12, 0.45], [0.28, 0.85], [0.38, 1], [0.48, 0.8], [0.6, 0.45], [0.75, 0.55], [0.94, 0.4], [1, 0.35]);
const ARCHED = t([0, 0.1], [0.3, 0.2], [0.42, 0.55], [0.54, 0.8], [0.62, 0.75], [0.78, 0.3], [1, 0.1]);
export const hinduPushUp = lift("hindu-push-up", "Hindu push-up", "Calisthenics", 4200, { position: [3.4, 1.2, 1.2], target: [0, 0.4, -0.1] }, [
  { name: "hips high", t0: 0, t1: 0.1 },
  { name: "sweep down and through", t0: 0.1, t1: 0.4 },
  { name: "chest up", t0: 0.4, t1: 0.62 },
  { name: "push the hips back", t0: 0.62, t1: 1 },
], [
  m("pectoralis-major", "Chest", PRIME, SWOOPS, "Carries the chest down between the hands and up the other side.", { stretch: scaled(ARCHED, 0.6) }),
  m("anterior-deltoid", "Shoulders", PRIME, SWOOPS, "Presses through the whole sweep, and pushes the hips back up."),
  ...three("Arms", PRIME, SWOOPS, "Straightens the elbows as the chest comes up."),
  m("serratus-anterior", "Shoulders", HELP, scaled(SWOOPS, 0.8), "Holds the shoulder blades to the ribs."),
  m("upper-trapezius", "Shoulders", HELP, t([0, 0.55], [0.1, 0.55], [0.3, 0.3], [0.6, 0.2], [0.94, 0.55], [1, 0.55]), "Turns the shoulder blades up while the hips are high."),
  m("latissimus-dorsi", "Back", HOLD, t([0, 0.25], [0.35, 0.35], [0.6, 0.3], [0.8, 0.35], [1, 0.25]), "Lengthened with the hips high.", { stretch: t([0, 0.7], [0.1, 0.7], [0.35, 0.1], [0.62, 0], [0.94, 0.7], [1, 0.7]) }),
  m("erector-spinae", "Back", PRIME, ARCHED, "Lifts the chest into the arch."),
  m("gluteus-maximus", "Hips and legs", HELP, scaled(ARCHED, 0.75), "Holds the hips open under the arch."),
  m("rectus-abdominis", "Trunk", HELP, t([0, 0.4], [0.3, 0.6], [0.42, 0.45], [0.55, 0.15], [0.65, 0.3], [0.8, 0.75], [0.94, 0.4], [1, 0.4]), "Holds the middle through the low point and pulls the hips back up; stretched in the arch.", { stretch: scaled(ARCHED, 0.9) }),
  m("external-obliques", "Trunk", HOLD, t([0, 0.35], [0.3, 0.5], [0.55, 0.2], [0.8, 0.55], [1, 0.35]), "Brace the waist."),
  m("rectus-femoris", "Hips and legs", HELP, t([0, 0.35], [0.35, 0.4], [0.6, 0.2], [0.8, 0.6], [1, 0.35]), "Keeps the knees straight and folds the hips on the way back.", { stretch: scaled(ARCHED, 0.6) }),
  m("biceps-femoris", "Hips and legs", HOLD, flat(0.15), "Long with the hips high.", { stretch: t([0, 0.65], [0.1, 0.65], [0.35, 0.1], [0.6, 0], [0.94, 0.65], [1, 0.65]) }),
  m("gastrocnemius-medial", "Hips and legs", HOLD, flat(0.2), "Long with the hips high.", { stretch: t([0, 0.4], [0.1, 0.4], [0.3, 0.1], [0.75, 0.1], [0.94, 0.4], [1, 0.4]) }),
  m("forearm-extensors", "Arms", HOLD, flat(0.3), "Steady the bent-back wrists."),
], bare);

// ---------- legs ----------
// lowered to 0.48, on the hands to 0.62, pulled up by 0.92
const NORDIC = t([0, 0.2], [0.08, 0.4], [0.25, 0.8], [0.42, 1], [0.5, 0.65], [0.6, 0.55], [0.68, 0.95], [0.8, 0.75], [0.92, 0.3], [1, 0.2]);
const CAUGHT = t([0, 0.1], [0.4, 0.15], [0.48, 0.55], [0.55, 0.7], [0.62, 0.6], [0.7, 0.15], [1, 0.1]);
export const nordicCurl = lift("nordic-curl", "Nordic curl", "Calisthenics", 6000, { position: [3.2, 1.1, 1.8], target: [0, 0.55, 0.2] }, [
  { name: "lower slowly", t0: 0, t1: 0.46 },
  { name: "catch", t0: 0.46, t1: 0.56 },
  { name: "push off", t0: 0.56, t1: 0.64 },
  { name: "pull up", t0: 0.64, t1: 1 },
], [
  m("biceps-femoris", "Hamstrings", PRIME, NORDIC, "Slows the fall of the whole body from the knees, lengthening as it works, then helps pull it up."),
  m("semitendinosus", "Hamstrings", PRIME, NORDIC, "Works on the knee with the biceps femoris."),
  m("semimembranosus", "Hamstrings", PRIME, scaled(NORDIC, 0.95), "Works on the knee with the other two hamstrings."),
  m("gastrocnemius-medial", "Hips and legs", HELP, scaled(NORDIC, 0.55), "Crosses the back of the knee: helps the hamstrings."),
  m("gastrocnemius-lateral", "Hips and legs", HELP, scaled(NORDIC, 0.55), "Helps the hamstrings with its inner half."),
  m("gracilis", "Hips and legs", HELP, scaled(NORDIC, 0.45), "Helps bend the knee."),
  m("gluteus-maximus", "Hips and legs", HELP, scaled(NORDIC, 0.65), "Keeps the hips straight, so that the hamstrings carry everything."),
  m("erector-spinae", "Trunk", HOLD, scaled(NORDIC, 0.6), "Keeps the trunk in line with the thighs."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(NORDIC, 0.45), "Keeps the lower back from arching."),
  m("external-obliques", "Trunk", HOLD, scaled(NORDIC, 0.4), "Brace the waist."),
  m("pectoralis-major", "Chest and arms", HELP, CAUGHT, "Catches the body and pushes it off the floor."),
  m("triceps-lateral-head", "Chest and arms", HELP, CAUGHT, "Pushes off the floor with the chest."),
  m("anterior-deltoid", "Chest and arms", HELP, scaled(CAUGHT, 0.9), "Pushes off the floor with the chest."),
], { props: undefined, scenery: { kind: "apparatus", gear: "ankle-bar", at: [0.17, -0.4] } });

const STANDS = t([0, 0.4], [0.25, 0.7], [0.44, 0.95], [0.56, 1], [0.78, 0.75], [1, 0.4]);
const DEEP = t([0, 0], [0.25, 0.4], [0.47, 0.85], [0.7, 0.4], [1, 0]);
export const shrimpSquat = lift("shrimp-squat", "Shrimp squat", "Calisthenics", 4000, { position: [-2.9, 1.2, 2.2], target: [0, 0.75, 0] }, [
  { name: "lower", t0: 0, t1: 0.44 },
  { name: "knee to the floor", t0: 0.44, t1: 0.5 },
  { name: "stand up", t0: 0.5, t1: 1 },
], [
  sides("vastus-lateralis", "Quadriceps", PRIME, flat(0.05), STANDS, "Right: straightens the standing knee under the whole body.", { stretch: t([0, 0.4], [1, 0.4]), stretchRight: scaled(DEEP, 0.7) }),
  sides("vastus-medialis", "Quadriceps", PRIME, flat(0.05), STANDS, "Right: straightens the standing knee.", { stretch: t([0, 0.4], [1, 0.4]), stretchRight: scaled(DEEP, 0.7) }),
  sides("vastus-intermedius", "Quadriceps", PRIME, flat(0.05), scaled(STANDS, 0.95), "Right: straightens the standing knee under the rectus femoris.", { stretch: t([0, 0.4], [1, 0.4]), stretchRight: scaled(DEEP, 0.7) }),
  sides("rectus-femoris", "Quadriceps", HELP, flat(0.05), scaled(STANDS, 0.65), "Right: helps straighten the knee. Left: stretched, the foot held behind.", { stretch: t([0, 0.75], [0.47, 0.9], [1, 0.75]), stretchRight: flat(0) }),
  sides("gluteus-maximus", "Hips", PRIME, flat(0.15), scaled(STANDS, 0.9), "Right: straightens the hip to stand up.", { stretch: flat(0), stretchRight: DEEP }),
  sides("gluteus-medius", "Hips", HELP, flat(0.1), scaled(STANDS, 0.8), "Right: keeps the pelvis level over one leg."),
  sides("gluteus-minimus", "Hips", HELP, flat(0.1), scaled(STANDS, 0.7), "Right: keeps the pelvis level with the gluteus medius."),
  sides("adductor-magnus", "Hips", HELP, flat(0.05), scaled(STANDS, 0.7), "Right: helps straighten the hip from the bottom."),
  sides("biceps-femoris", "Hips", HELP, flat(0.3), scaled(STANDS, 0.45), "Right: helps the hip. Left: keeps the knee bent."),
  sides("soleus", "Lower leg", HELP, flat(0.05), scaled(STANDS, 0.65), "Right: keeps the shin from tipping too far."),
  sides("tibialis-anterior", "Lower leg", HOLD, flat(0.05), flat(0.4), "Right: balances the ankle."),
  sides("fibularis", "Lower leg", HOLD, flat(0.05), flat(0.45), "Right: balances the ankle from the outside."),
  m("erector-spinae", "Trunk", HOLD, scaled(STANDS, 0.6), "Holds the leant trunk."),
  m("rectus-abdominis", "Trunk", HOLD, flat(0.3), "Steadies the trunk."),
  m("external-obliques", "Trunk", HOLD, flat(0.35), "Keep the trunk from turning over one leg."),
  sides("forearm-flexors", "Arms", HOLD, flat(0.45), flat(0.05), "Left: hold the foot behind."),
  sides("anterior-deltoid", "Arms", HOLD, flat(0.05), t([0, 0.2], [0.44, 0.45], [0.5, 0.45], [1, 0.2]), "Right: reaches ahead for balance."),
], bare);

// ---------- on the floor and in the air ----------
// the right's: its foot takes the step, its hand goes down first; then, going back, second
const CART_ARM = t([0, 0.25], [0.12, 0.35], [0.17, 0.75], [0.25, 1], [0.3, 0.6], [0.36, 0.3], [0.5, 0.25], [0.68, 0.45], [0.73, 0.95], [0.82, 0.8], [0.88, 0.35], [1, 0.25]);
const CART_LEG = t([0, 0.3], [0.1, 0.75], [0.17, 0.9], [0.23, 0.35], [0.4, 0.3], [0.46, 0.5], [0.5, 0.35], [0.6, 0.5], [0.66, 0.35], [0.82, 0.3], [0.88, 0.75], [0.95, 0.55], [1, 0.3]);
const CART_OPEN = t([0, 0.25], [0.12, 0.6], [0.25, 0.95], [0.38, 0.6], [0.5, 0.25], [0.62, 0.6], [0.75, 0.95], [0.88, 0.6], [1, 0.25]);
export const cartwheel = lift("cartwheel", "Cartwheel", "Gymnastics", 4400, { position: [0.8, 1.4, 4.8], target: [0, 0.9, 0] }, [
  { name: "step and reach", t0: 0, t1: 0.15 },
  { name: "over the hands", t0: 0.15, t1: 0.35 },
  { name: "land", t0: 0.35, t1: 0.5 },
  { name: "step back the other way", t0: 0.5, t1: 0.65 },
  { name: "over the hands", t0: 0.65, t1: 0.85 },
  { name: "land", t0: 0.85, t1: 1 },
], [
  turns("anterior-deltoid", "Shoulders", PRIME, CART_ARM, "Carries the body over the hand."),
  turns("middle-deltoid", "Shoulders", PRIME, scaled(CART_ARM, 0.9), "Carries the body over the hand with the front of the shoulder."),
  turns("upper-trapezius", "Shoulders", HELP, scaled(CART_ARM, 0.8), "Pushes the shoulder up tall."),
  turns("serratus-anterior", "Shoulders", HELP, scaled(CART_ARM, 0.8), "Turns the shoulder blade up and holds it to the ribs."),
  turns("triceps-lateral-head", "Arms", PRIME, scaled(CART_ARM, 0.85), "Keeps the elbow straight and pushes off the floor."),
  turns("triceps-long-head", "Arms", HELP, scaled(CART_ARM, 0.75), "Keeps the elbow straight."),
  turns("forearm-flexors", "Arms", HOLD, scaled(CART_ARM, 0.7), "Press the fingers into the floor."),
  m("external-obliques", "Trunk", PRIME, CART_OPEN, "Tip the trunk to the side and bring it up again."),
  m("internal-obliques", "Trunk", HELP, scaled(CART_OPEN, 0.85), "Tip and raise the trunk with the external obliques."),
  m("rectus-abdominis", "Trunk", HOLD, scaled(CART_OPEN, 0.55), "Keeps the back from arching."),
  m("gluteus-medius", "Hips and legs", PRIME, CART_OPEN, "Lifts the legs out wide and holds them there."),
  m("gluteus-minimus", "Hips and legs", HELP, scaled(CART_OPEN, 0.85), "Lifts the legs out with the gluteus medius."),
  m("gracilis", "Hips and legs", HOLD, flat(0.15), "Stretched while the legs are wide.", { stretch: scaled(CART_OPEN, 0.8) }),
  m("adductor-longus", "Hips and legs", HOLD, flat(0.15), "Stretched while the legs are wide.", { stretch: scaled(CART_OPEN, 0.8) }),
  turns("gluteus-maximus", "Hips and legs", HELP, scaled(CART_LEG, 0.8), "Drives the leg that steps off, and takes the landing."),
  turns("vastus-lateralis", "Hips and legs", PRIME, CART_LEG, "Pushes off the bent leg, and takes the landing."),
  turns("vastus-medialis", "Hips and legs", HELP, scaled(CART_LEG, 0.9), "Pushes off and lands with the vastus lateralis."),
  turns("gastrocnemius-medial", "Hips and legs", HELP, scaled(CART_LEG, 0.75), "Pushes off the ball of the foot."),
  turns("soleus", "Hips and legs", HELP, scaled(CART_LEG, 0.7), "Pushes off, and steadies the landing."),
], bare);

const CURLS = t([0, 0.15], [0.16, 0.4], [0.28, 0.75], [0.42, 1], [0.56, 0.95], [0.66, 0.7], [0.8, 0.3], [1, 0.15]);
const RISES = t([0, 0.2], [0.08, 0.5], [0.16, 0.7], [0.26, 0.6], [0.34, 0.2], [0.56, 0.25], [0.66, 0.8], [0.76, 1], [0.9, 0.5], [1, 0.2]);
const ON_HANDS = t([0, 0.1], [0.12, 0.3], [0.22, 0.85], [0.3, 0.8], [0.38, 0.25], [0.5, 0.1], [1, 0.1]);
/** How far designed_clip.py's roll has gone by at each 28th of its cycle (ROLL_GONE there). */
const ROLL_TRAVEL: readonly (readonly [number, number])[] = [[0, 0], [0.0357, 0.0028], [0.0714, 0.011], [0.1071, 0.0238], [0.1429, 0.0406], [0.1786, 0.0696], [0.2143, 0.1483], [0.25, 0.2593], [0.2857, 0.3769], [0.3214, 0.484], [0.3571, 0.5985], [0.3929, 0.7155], [0.4286, 0.8269], [0.4643, 0.9297], [0.5, 1.0319], [0.5357, 1.1263], [0.5714, 1.2046], [0.6071, 1.2643], [0.6429, 1.3157], [0.6786, 1.3592], [0.7143, 1.395], [0.75, 1.4259], [0.7857, 1.4546], [0.8214, 1.4773], [0.8571, 1.4896], [0.8929, 1.4939], [0.9286, 1.4971], [0.9643, 1.4993], [1, 1.5]];
export const forwardRoll = lift("forward-roll", "Forward roll", "Gymnastics", 3600, { position: [3.5, 1.2, 1.4], target: [0, 0.6, 0] }, [
  { name: "crouch, hands down", t0: 0, t1: 0.22 },
  { name: "tuck the head and roll", t0: 0.22, t1: 0.56 },
  { name: "up over the feet", t0: 0.56, t1: 0.7 },
  { name: "stand", t0: 0.7, t1: 1 },
], [
  m("rectus-abdominis", "Trunk", PRIME, CURLS, "Keeps the body curled in a ball, and pulls it up over the feet."),
  ...brace(CURLS),
  m("rectus-femoris", "Hips and legs", PRIME, scaled(CURLS, 0.85), "Keeps the thighs folded to the chest."),
  m("anterior-deltoid", "Shoulders and arms", PRIME, ON_HANDS, "Takes the weight as the hips go over, so that the head does not."),
  m("triceps-lateral-head", "Shoulders and arms", PRIME, ON_HANDS, "Lets the shoulders down to the floor softly."),
  m("triceps-long-head", "Shoulders and arms", HELP, scaled(ON_HANDS, 0.85), "Lets the shoulders down with the lateral head."),
  m("serratus-anterior", "Shoulders and arms", HELP, scaled(ON_HANDS, 0.8), "Rounds the upper back and holds the shoulder blades."),
  m("pectoralis-major", "Shoulders and arms", HELP, scaled(ON_HANDS, 0.75), "Takes the weight with the front of the shoulder."),
  m("gluteus-maximus", "Hips and legs", PRIME, scaled(RISES, 0.85), "Pushes the hips up over the head, and stands the body up at the end."),
  m("vastus-lateralis", "Hips and legs", PRIME, RISES, "Pushes off into the roll, and stands up out of it."),
  m("vastus-medialis", "Hips and legs", PRIME, scaled(RISES, 0.95), "Straightens the knees with the vastus lateralis."),
  m("biceps-femoris", "Hips and legs", HELP, t([0, 0.1], [0.3, 0.3], [0.45, 0.6], [0.58, 0.55], [0.7, 0.4], [1, 0.1]), "Draws the heels in to the seat."),
  m("gastrocnemius-medial", "Hips and legs", HELP, scaled(RISES, 0.7), "Pushes off the balls of the feet."),
  m("soleus", "Hips and legs", HELP, scaled(RISES, 0.7), "Pushes off, and steadies the crouch."),
  m("tibialis-anterior", "Hips and legs", HELP, t([0, 0.1], [0.5, 0.2], [0.6, 0.7], [0.7, 0.6], [0.85, 0.2], [1, 0.1]), "Draws the body forward over the feet."),
  m("erector-spinae", "Trunk", HOLD, t([0, 0.2], [0.15, 0.4], [0.3, 0.1], [0.6, 0.1], [0.76, 0.6], [1, 0.2]), "Slack and lengthened in the roll; straightens the back to stand.", { stretch: scaled(CURLS, 0.7) }),
], { props: undefined, lane: { every: 0.5, travel: ROLL_TRAVEL } });

// off the floor 0.30, landed 0.66
const LEAPS = t([0, 0.15], [0.1, 0.3], [0.2, 0.75], [0.27, 1], [0.32, 0.5], [0.38, 0.2], [0.6, 0.3], [0.66, 0.75], [0.75, 0.9], [0.88, 0.5], [1, 0.15]);
const TUCKED = t([0, 0.15], [0.25, 0.3], [0.33, 0.75], [0.42, 1], [0.54, 0.9], [0.62, 0.45], [0.72, 0.4], [1, 0.15]);
export const backTuck = lift("back-tuck", "Back tuck", "Gymnastics", 2800, { position: [4.1, 1.5, 1.6], target: [0, 1.05, 0] }, [
  { name: "arms back, dip", t0: 0, t1: 0.2 },
  { name: "jump", t0: 0.2, t1: 0.3 },
  { name: "tuck and turn over", t0: 0.3, t1: 0.56 },
  { name: "open", t0: 0.56, t1: 0.66 },
  { name: "land", t0: 0.66, t1: 1 },
], [
  m("gluteus-maximus", "Hips and legs", PRIME, LEAPS, "Straightens the hips into the jump, and takes the landing."),
  m("vastus-lateralis", "Hips and legs", PRIME, LEAPS, "Straightens the knees into the jump, and takes the landing."),
  m("vastus-medialis", "Hips and legs", PRIME, scaled(LEAPS, 0.95), "Straightens the knees with the vastus lateralis."),
  m("gastrocnemius-medial", "Hips and legs", PRIME, scaled(LEAPS, 0.95), "Drives off the toes."),
  m("gastrocnemius-lateral", "Hips and legs", PRIME, scaled(LEAPS, 0.9), "Drives off the toes."),
  m("soleus", "Hips and legs", HELP, scaled(LEAPS, 0.85), "Drives off the toes, and softens the landing."),
  m("biceps-femoris", "Hips and legs", HELP, t([0, 0.15], [0.2, 0.5], [0.28, 0.7], [0.42, 0.7], [0.54, 0.65], [0.62, 0.35], [0.74, 0.5], [1, 0.15]), "Helps the jump, then draws the heels in."),
  m("rectus-abdominis", "Trunk", PRIME, TUCKED, "Curls the body tight: the smaller it is, the faster it turns."),
  ...brace(TUCKED),
  m("rectus-femoris", "Hips and legs", PRIME, scaled(TUCKED, 0.95), "Pulls the knees up to the chest."),
  m("erector-spinae", "Trunk", HELP, t([0, 0.2], [0.18, 0.55], [0.28, 0.8], [0.4, 0.2], [0.55, 0.3], [0.62, 0.55], [0.75, 0.65], [1, 0.2]), "Straightens the back in the jump, and holds it up on landing."),
  m("anterior-deltoid", "Shoulders and arms", PRIME, t([0, 0.2], [0.08, 0.5], [0.18, 0.2], [0.27, 1], [0.34, 0.6], [0.5, 0.3], [0.7, 0.45], [1, 0.2]), "Throws the arms up, which lifts the jump."),
  m("middle-deltoid", "Shoulders and arms", HELP, t([0, 0.15], [0.18, 0.2], [0.27, 0.8], [0.34, 0.5], [0.5, 0.25], [0.7, 0.4], [1, 0.15]), "Throws the arms up with the front of the shoulder."),
  m("latissimus-dorsi", "Shoulders and arms", HELP, t([0, 0.1], [0.14, 0.45], [0.24, 0.15], [0.34, 0.6], [0.44, 0.65], [0.56, 0.3], [1, 0.1]), "Swings the arms back for the jump, then brings them down to the knees."),
  m("biceps-brachii", "Shoulders and arms", HELP, scaled(TUCKED, 0.5), "Holds the shins in."),
], bare);

// slid down by 0.4, held to 0.75
const SPLITS = t([0, 0.1], [0.05, 0.12], [0.22, 0.6], [0.4, 1], [0.75, 1], [0.86, 0.6], [0.97, 0.12], [1, 0.1]);
export const frontSplit = lift("front-split", "Front split", "Gymnastics", 9000, { position: [3.5, 1.1, 1.5], target: [0, 0.4, 0] }, [
  { name: "slide the legs apart", t0: 0, t1: 0.4 },
  { name: "hold", t0: 0.4, t1: 0.75 },
  { name: "come out", t0: 0.75, t1: 1 },
], [
  sides("biceps-femoris", "Hamstrings", HOLD, flat(0.15), flat(0.1), "Left: the main stretch of the front leg.", { stretch: SPLITS, stretchRight: flat(0) }),
  sides("semitendinosus", "Hamstrings", HOLD, flat(0.15), flat(0.1), "Left: lengthened with the biceps femoris.", { stretch: SPLITS, stretchRight: flat(0) }),
  sides("semimembranosus", "Hamstrings", HOLD, flat(0.15), flat(0.1), "Left: lengthened with the other hamstrings.", { stretch: SPLITS, stretchRight: flat(0) }),
  sides("gluteus-maximus", "Hips", HOLD, flat(0.1), t([0, 0.15], [0.4, 0.3], [0.75, 0.3], [1, 0.15]), "Left: lengthened behind the front hip. Right: squeezing it opens the back hip further.", { stretch: scaled(SPLITS, 0.7), stretchRight: flat(0) }),
  sides("rectus-femoris", "Hips", HOLD, t([0, 0.15], [0.4, 0.25], [0.75, 0.25], [1, 0.15]), flat(0.1), "Right: the front of the back leg's hip. Left: keeps the front knee straight.", { stretch: flat(0), stretchRight: scaled(SPLITS, 0.9) }),
  sides("adductor-magnus", "Hips", HOLD, t([0, 0.15], [0.3, 0.35], [0.75, 0.3], [1, 0.15]), t([0, 0.15], [0.3, 0.35], [0.75, 0.3], [1, 0.15]), "Keeps the legs from sliding apart too fast; lengthened in front.", { stretch: scaled(SPLITS, 0.7), stretchRight: flat(0) }),
  sides("adductor-longus", "Hips", HOLD, flat(0.15), flat(0.15), "Right: lengthened as the back thigh goes behind.", { stretch: flat(0), stretchRight: scaled(SPLITS, 0.7) }),
  sides("pectineus", "Hips", HOLD, flat(0.1), flat(0.1), "Right: lengthened with the front of the hip.", { stretch: flat(0), stretchRight: scaled(SPLITS, 0.7) }),
  sides("gastrocnemius-medial", "Lower leg", HOLD, flat(0.1), flat(0.05), "Left: lengthened behind the straight front knee.", { stretch: scaled(SPLITS, 0.45), stretchRight: flat(0) }),
  m("erector-spinae", "Trunk", HOLD, t([0, 0.3], [0.4, 0.35], [0.75, 0.35], [1, 0.3]), "Holds the chest up."),
  m("rectus-abdominis", "Trunk", HOLD, flat(0.25), "Steadies the pelvis."),
  m("triceps-lateral-head", "Arms", HOLD, t([0, 0.3], [0.22, 0.4], [0.4, 0.2], [0.75, 0.2], [0.88, 0.45], [1, 0.3]), "Takes some of the body's weight on the hands."),
  m("anterior-deltoid", "Arms", HOLD, t([0, 0.25], [0.22, 0.35], [0.4, 0.15], [0.75, 0.15], [0.88, 0.4], [1, 0.25]), "Helps carry the body on the hands."),
], bare);
