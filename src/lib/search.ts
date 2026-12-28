import { exercises } from "./exercises";
import type { Exercise } from "./exercises/types";
import { MUSCLES } from "./muscles";
import { withDeepMuscles } from "./exercises/deep";

// The exercise search: by name, by the other names people use, by category, and by the muscle an exercise mainly works.

/** Other names, keyed by slug. Spaces and hyphens never matter: "pushup" already finds "Push-up". */
const ALSO: Record<string, string> = {
  "push-up": "press up",
  "pike-push-up": "press up",
  "bodyweight-squat": "air squat",
  "pistol-squat": "single leg squat one leg",
  "bulgarian-split-squat": "rear foot elevated",
  "calf-raise": "heel raise",
  "romanian-deadlift": "rdl",
  "single-leg-rdl-knee-up": "romanian deadlift",
  "overhead-press": "ohp shoulder press military press",
  "bicep-curl": "biceps curl",
  "one-arm-dumbbell-row": "single arm",
  "rear-delt-fly": "reverse fly",
  "lateral-raise": "side raise",
  "lat-pulldown": "pull down",
  "triceps-pushdown": "push down",
  "overhead-triceps-extension": "french press",
  "leg-curl": "hamstring curl",
  "ab-roller": "ab wheel rollout",
  "hollow-hold": "hollow body",
  "v-up": "jackknife",
  "windshield-wipers": "windscreen wipers",
  "jumping-jacks": "star jumps",
  sprint: "run fast",
  cycling: "bike bicycle",
  kayaking: "paddling paddle sports forward stroke",
  "kayak-back-paddle": "reverse stroke paddling paddle sports kayaking backward",
  sup: "stand up paddleboard paddle board paddleboarding paddle sports",
  canoeing: "canoe paddling paddle sports single blade",
  rowing: "row boat scull crew",
  "surf-paddling": "surfing paddle out prone",
  "surf-pop-up": "surfing popup take off stand up",
  "surf-turns": "surfing bottom turn cutback wave",
  wakeboarding: "wake board",
  "water-skiing": "waterski water skiing deep water start",
  windsurfing: "wind surf sail boom sailing",
  "butterfly-stretch": "groin adductor inner thigh",
  "figure-four-stretch": "piriformis glute hip",
  "knee-to-chest": "lower back glute",
  "supine-twist": "supine spinal twist lower back",
  "shoulder-stretch": "cross body rear delt",
  "triceps-stretch": "tricep",
  "chest-stretch": "pec doorway clasped hands",
  "side-bend-stretch": "lateral side stretch lat oblique",
  "neck-stretch": "upper trap",
  "forward-fold": "toe touch uttanasana hamstring",
  "straddle-stretch": "pancake splits groin",
  "wrist-stretch": "forearm",
  freestyle: "front crawl",
  dyno: "dynamic jump",
  "downward-dog": "down dog",
  "sun-salutation": "surya namaskar",
  snowplough: "snowplow pizza",
  "parallel-turns": "carving",
  crunch: "abdominal curl",
  "russian-twist": "medicine ball twist",
  "bird-dog": "quadruped arm and leg raise",
  superman: "back raise",
  "mountain-climber": "climbers running plank",
  "side-lunge": "lateral lunge",
  "reverse-lunge": "backward lunge step back lunge",
  "step-up": "box step",
  "jump-squat": "squat jump",
  "wall-sit": "wall squat chair hold",
  "skull-crusher": "skull crusher skullcrusher french press",
  "dumbbell-shoulder-press": "overhead press db",
  "bench-dip": "triceps dip chair dip",
  "inverted-row": "australian pull up bodyweight row",
  "high-knees": "running in place on the spot",
  walking: "walk gait steps",
  running: "run jog jogging gait hyrox",
  "skipping-rope": "jump rope skip",
  "rowing-machine": "ergometer erg rower rowerg indoor rowing hyrox",
  "box-jump": "plyometric plyo",
  "farmers-carry": "farmers walk farmer carry loaded carry hyrox",
  "dumbbell-bench-press": "db chest press flat",
  "close-grip-bench-press": "narrow grip triceps",
  "pec-deck": "machine fly chest fly butterfly",
  "preacher-curl": "scott curl biceps",
  "back-extension": "hyperextension roman chair",
  "hip-abduction": "abductor outer thigh",
  "hip-adduction": "adductor inner thigh",
  "seated-calf-raise": "heel raise",
  "donkey-kick": "quadruped hip extension",
  "reverse-crunch": "lower abs",
  "bear-crawl": "animal walk",
  thruster: "squat to press",
  "diamond-push-up": "press up triceps close grip",
  "wide-push-up": "press up wide grip",
  "incline-push-up": "press up hands raised elevated",
  "decline-push-up": "press up feet raised elevated",
  "clapping-push-up": "clap press up plyometric plyo explosive",
  "upward-dog": "up dog urdhva mukha svanasana",
  "camel-pose": "ustrasana backbend",
  "bow-pose": "dhanurasana backbend",
  "eagle-pose": "garudasana",
  "dancer-pose": "natarajasana king dancer",
  "happy-baby": "ananda balasana",
  "rope-climb": "climbing rope pull obstacle",
  "monkey-bars": "monkey bar brachiation hanging traverse obstacle",
  "balance-beam": "balancing beam tightrope heel to toe tandem walk obstacle",
  "jacobs-ladder": "jacob ladder climber treadmill machine",
  "ski-erg": "ski machine ergometer hyrox",
  "sled-push": "prowler hyrox",
  "sled-pull": "rope pull hyrox",
  "burpee-broad-jump": "long jump hyrox",
  "sandbag-lunge": "walking lunges hyrox",
  "back-lever": "rings gymnastics hold",
  "skin-the-cat": "german hang rings calisthenics shoulder",
  "toes-to-bar": "t2b toes to bar hanging abs crossfit",
  "archer-pull-up": "one arm pull up progression rings pullup",
  "handstand-push-up": "hspu press up",
  "archer-push-up": "press up one arm progression side to side",
  "pseudo-planche-push-up": "press up planche lean",
  "hindu-push-up": "dand press up dive bomber divebomber",
  "nordic-curl": "nordic hamstring curl russian leg curl",
  "shrimp-squat": "single leg squat one leg",
  "elbow-lever": "peacock pose mayurasana floor lever",
  "human-flag": "side lever pole flagpole street workout",
  "ring-dip": "rings dips calisthenics",
  "iron-cross": "rings crucifix hold",
  "press-to-handstand": "straddle press calisthenics",
  "cartwheel": "wheel tumbling floor",
  "forward-roll": "somersault tumbling tuck roll floor",
  "sissy-squat": "quad squat lean back",
  "tuck-jump": "plyometric plyo knees to chest",
  "v-sit": "vsit l-sit progression manna parallettes",
  "typewriter-pull-up": "side to side pull up pullup one arm progression",
  kip: "glide kip long hang kip bar gymnastics crossfit",
  "bridge-kickover": "back walkover backbend kick over tumbling",
  "back-handspring": "flic flac flik flak flip tumbling acrobatics",
  "back-tuck": "backflip back flip somersault tumbling acrobatics",
  "giant-swing": "giants high bar horizontal bar",
  "front-split": "splits hanumanasana stretch flexibility",
  "wide-grip-pull-up": "wide pullup lats",
  "l-sit-pull-up": "pullup l pull up",
  "commando-pull-up": "pullup neutral grip mixed side to side",
  "kipping-pull-up": "crossfit kip pullup swing",
  "hanging-knee-raise": "knee ups abs captains chair",
  "front-lever-row": "front lever pull tucked rows ice cream",
  "hanging-windshield-wipers": "wiper obliques abs bar",
  "straight-bar-dip": "bar dip",
  "back-hip-circle": "high bar uneven bars kickover",
  "ring-pull-up": "rings pullup",
  "ring-muscle-up": "rings muscle up mu",
  "ring-l-sit": "rings l sit support hold",
  "ring-push-up": "rings press up",
  "ring-fly": "rings flye chest flies",
  "ring-row": "rings inverted row bodyweight row australian pull up",
  "wall-ball": "wallball wall balls medicine ball throw hyrox",
};

/** What people call the muscles, and the ids (their beginnings) of the muscles meant. */
const MUSCLE_WORDS: Record<string, readonly string[]> = {
  glutes: ["gluteus"],
  quads: ["rectus-femoris", "vastus"],
  hamstrings: ["biceps-femoris", "semitendinosus", "semimembranosus"],
  calves: ["gastrocnemius", "soleus"],
  abs: ["rectus-abdominis", "transversus-abdominis"],
  obliques: ["external-oblique", "internal-oblique"],
  lats: ["latissimus"],
  traps: ["trapezius"],
  pecs: ["pectoralis"],
  chest: ["pectoralis"],
  delts: ["deltoid"],
  shoulders: ["deltoid"],
  "lower back": ["erector-spinae", "quadratus-lumborum"],
  "hip flexors": ["iliopsoas"],
  psoas: ["iliopsoas"],
  iliacus: ["iliopsoas"],
  piriformis: ["deep-hip-rotators"],
  ql: ["quadratus-lumborum"],
  "inner thigh": ["adductor", "gracilis", "pectineus"],
  biceps: ["biceps-brachii"],
  triceps: ["triceps"],
  forearms: ["forearm"],
};

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
/** The words run together from each one on, so that "pushup" is found in "Pike push-up", and "row" not in "Crow pose". */
const runs = (list: readonly string[]) => list.map((_, i) => list.slice(i).join(""));
const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3" };

type Entry = { exercise: Exercise; name: string[]; runs: string[]; also: string[]; alsoRuns: string[]; category: string[]; muscles: { label: string; words: string[] }[] };

const NAMES = new Map(MUSCLES.map((m) => [m.id, m.name]));
const index: readonly Entry[] = exercises.map((exercise) => {
  const prime = exercise.static ? [] : withDeepMuscles(exercise).muscles.filter((m) => m.role === "prime-mover");
  const name = words(exercise.name);
  const also = [...words(ALSO[exercise.slug] ?? ""), ...name.flatMap((w) => ROMAN[w] ?? [])];
  return {
    exercise,
    name,
    runs: runs(name),
    also,
    alsoRuns: runs(also),
    category: words(exercise.category),
    muscles: prime.map((m) => {
      const label = NAMES.get(m.id) ?? m.name;
      const called = Object.entries(MUSCLE_WORDS).filter(([, ids]) => ids.some((id) => m.id.includes(id)));
      return { label, words: [...words(label), ...called.flatMap(([w]) => words(w))] };
    }),
  };
});

const starts = (list: readonly string[], q: string) => list.some((w) => w.startsWith(q));

/** One slip of the finger: a letter wrong, missing, extra, or two swapped. */
function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: string, n: number) => x.slice(i + n);
  return rest(a, 1) === rest(b, 1) || rest(a, 1) === rest(b, 0) || rest(a, 0) === rest(b, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, 2) === rest(b, 2));
}

export type Found = {
  exercise: Exercise;
  /** The muscle that was matched, where nothing in the name was. */
  works?: string;
};

function look(asked: readonly string[], loose: boolean): Found[] {
  const run = asked.join("");
  const found: { rank: number; item: Found }[] = [];
  for (const e of index) {
    let rank = -1;
    let works: string | undefined;
    if (e.runs[0].startsWith(run)) rank = 0;
    else if (asked.every((q) => starts(e.name, q))) rank = 1;
    else if (starts(e.runs, run)) rank = 2;
    else if (starts(e.alsoRuns, run)) rank = 3;
    else {
      // each word somewhere: the name, another name, the category, a muscle it mainly works
      const spots = asked.map((q) => {
        if (starts(e.name, q)) return 1;
        if (starts(e.also, q)) return 3;
        if (starts(e.category, q)) return 4;
        const m = q.length > 1 ? e.muscles.find((x) => starts(x.words, q)) : undefined;
        if (m) {
          works ??= m.label;
          return 5;
        }
        return loose && q.length > 3 && [...e.name, ...e.also, ...e.category, ...e.muscles.flatMap((x) => x.words)].some((w) => nearly(q, w) || nearly(q, w.slice(0, q.length))) ? 6 : -1;
      });
      if (!spots.includes(-1)) rank = Math.max(...spots);
    }
    if (rank >= 0) found.push({ rank, item: { exercise: e.exercise, works } });
  }
  return found.sort((a, b) => a.rank - b.rank || a.item.exercise.name.localeCompare(b.item.exercise.name, "en", { sensitivity: "base" })).map((f) => f.item);
}

/** The exercises a query finds, best first; `null` for an empty query. Slips of spelling are forgiven only when nothing matches as typed. */
export function findExercises(query: string): Found[] | null {
  const asked = words(query);
  if (!asked.length) return null;
  const exact = look(asked, false);
  return exact.length ? exact : look(asked, true);
}
