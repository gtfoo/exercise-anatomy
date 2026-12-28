export type MuscleRole = "prime-mover" | "synergist" | "stabiliser";

/** A [t, level] keyframe: t is normalised time 0..1 across one rep, level is relative activation 0..1. */
export type CurvePoint = readonly [t: number, level: number];

export type MuscleActivation = {
  id: string;
  name: string;
  /** Anatomical group the panel lists it under, e.g. "Quadriceps". Display order follows first appearance. */
  group: string;
  role: MuscleRole;
  /** Relative activation across one rep. Linear between points, clamped at the ends. The left side, and the right unless `right` is given. */
  curve: readonly CurvePoint[];
  /** The right side's curve when the movement is asymmetric (a side plank, a lunge one leg at a time). */
  right?: readonly CurvePoint[];
  /**
   * How far the muscle is lengthened beyond its resting length, 0..1, across
   * the rep: a hamstring in a forward fold, a hip flexor behind a lunge, or a
   * muscle working while it lengthens (the glutes on the way down a squat).
   * Drawn teal; with activation it reads purple. Absent means not tracked.
   */
  stretch?: readonly CurvePoint[];
  /** The right side's stretch when asymmetric. */
  stretchRight?: readonly CurvePoint[];
  /** What this muscle is doing in this exercise — one or two sentences. */
  note: string;
  /**
   * Present only when the curve is grounded in something outside this file:
   * a measurement (%MVIC) or a model estimate. Absent means the curve is
   * qualitative (role-based) and the UI must not print a number for it.
   * "estimated-activation" is never presented as measured.
   */
  source?: { citation: string; measure: "%MVIC" | "estimated-activation"; conditions: string };
};

export type Phase = { name: string; t0: number; t1: number };

/** Switcher groups, in display order. */
export const CATEGORIES = ["Atlas", "Legs and hips", "Push and pull", "Calisthenics", "Gymnastics", "Climbing", "Weights", "Cable machine", "Core", "Cardio", "Racket sports", "Swimming", "Water sports", "Snow sports", "Yoga", "Stretches"] as const;
export type ExerciseCategory = (typeof CATEGORIES)[number];

import type { MotionClip, MotionClip3D } from "@/lib/kinematics/types";

export type Exercise = {
  slug: string;
  name: string;
  /** One rep at default playback speed. */
  durationMs: number;
  phases: readonly Phase[];
  muscles: readonly MuscleActivation[];
  /** Captured motion for one rep as four sagittal angles. Absent means the designed joint-angle function is used. */
  motion?: MotionClip;
  /** Full 3D motion for one cycle. When present it drives the figure; `motion` still feeds the activation estimate. */
  motion3d?: MotionClip3D;
  /**
   * The clip to play on the Mixamo-skeleton figure (tools/blender/convert_clip.py
   * writes one animation-only GLB per exercise). When present the viewer scrubs
   * that animation with a mixer and ignores `motion`/`motion3d` for display;
   * `figure` overrides the default rigged model.
   */
  native?: { clip: string; figure?: string };
  /**
   * What the body is fixed to: feet on the floor (default), hands on a pull-up
   * bar, hands on parallel bars, or nothing (root follows the clip). "bars"
   * only draws the parallel bars; a converted clip already carries the root.
   */
  anchor?: "feet" | "hands" | "bars" | "free";
  /** Bar height in metres when anchored by the hands (pull-up bar, or the top of the parallel bars). */
  barHeight?: number;
  /** Half the distance between parallel bars, metres: where the hands rest. */
  barSpacing?: number;
  /** Equipment the viewer attaches to bones: to the hands (`dumbbell`: the right hand's only), pedals to the feet, or a barbell drawn between the hands each frame (`overhead-dumbbell`: one dumbbell held upright on both palms; `goblet`: one held upright by its upper end, in both hands; `ball`: a ball between them; `rope`: a skipping rope, swung round by the time in the cycle; `sandbag`: across the back of the shoulders; `wall-ball`: a ball thrown as `flight` says). */
  props?: "dumbbells" | "kettlebell" | "pedals" | "barbell" | "band" | "wheel" | "racket" | "paddle" | "kayak-paddle" | "skis" | "xc-skis" | "snowboard" | "dumbbell" | "overhead-dumbbell" | "goblet" | "ball" | "sup-paddle" | "canoe-paddle" | "oars" | "water-skis" | "wakeboard" | "surfboard" | "sail" | "rope" | "sandbag" | "wall-ball";
  /** A bar on the front of the shoulders, the arms crossed and the hands laid over it. */
  crossed?: boolean;
  /** How far the racket is turned about its handle in the hand, degrees, so that its face meets the ball square. */
  racketRoll?: number;
  /** The left hand stays on the racket the right one holds all through the stroke. */
  twoHanded?: boolean;
  /** Fixed scenery besides the floor: a wall to climb, a staircase, or a bicycle (drawn to tools/myo/designed_clip.py's BIKE_* constants). */
  scenery?:
    | {
        kind: "wall";
        height: number;
        front: number;
        /** Full-width ledges at these heights. */
        ledges?: number[];
        /** Climbing holds (src/lib/holds.json, which the clips are made to): where each limb holds, a hand by its grip (or, pressing on the wall's top, its wrist) and a foot by its ball, its heel or the top of the forefoot, and from when to when (past 1 it runs on through the loop). */
        holds?: { limb: "LeftHand" | "RightHand" | "LeftFoot" | "RightFoot"; at: [number, number, number]; from: number; to: number; part?: "heel" | "top" | "smear" | "palm"; size?: "edge"; /** One of fit_grip.py's climbing hands (a jug, if not given), the way its fingertips point and the way they press. */ grip?: "open-hand" | "half-crimp" | "full-crimp" | "pinch" | "sloper" | "undercling"; into?: [number, number, number]; press?: [number, number, number] }[];
      }
    /** A staircase going by under a climber who stays in place: `count` steps from z = `first` up, `steps` of them passed in a cycle. */
    | { kind: "stairs"; rise: number; run: number; count: number; first: number; steps: number }
    | { kind: "bike" }
    /** A foam roller lying across the figure's path (axis along x) at z, drawn to tools/myo/designed_clip.py's ROLLER_R. */
    | { kind: "roller"; radius: number; z: number }
    /** A flat bench along z, its top at `top` (tools/myo/designed_clip.py's BENCH_TOP), centred at z; with a grab bar past its end at (y, z), `half` its half width; or with a back, hinged at its far end and raised `tilt` degrees. */
    | { kind: "bench"; top: number; length: number; z: number; x?: number; handlebar?: { y: number; z: number; half: number }; back?: { tilt: number; length: number } }
    /** A step to stand on (designed_clip.py's STEP_TOP): its back edge at z = `back`, `depth` from there forward, `half` its half width. */
    | { kind: "step"; height: number; back: number; depth: number; half: number }
    /**
     * A leg machine (src/components/leg-machine.ts): a seat and a back pad fitted to hips at (y, z) with the trunk leaning
     * back to `tilt` degrees from level, a handle for each hand at `grip` (the left's; the right's its mirror) running along
     * `along`, and what the legs move: a padded lever in front of the shins or behind them, or a sled at 45 degrees.
     */
    | { kind: "leg-machine"; moves: "extension" | "curl" | "press"; hips: readonly [y: number, z: number]; tilt: number; grip: readonly [number, number, number]; along: readonly [number, number, number] }
    /**
     * The gym machines of src/components/gym-machine.ts: a seat fitted to hips at (y, z), its back pad `tilt` degrees from
     * level, and what the exercise moves. `at` is, up and along, the top of a calf machine's step and its middle, where a
     * rowing machine's chain goes in, or the upper edge of a preacher bench's pad, which slopes `tilt` degrees from plumb.
     * A ski machine's cords come out at `at`, and a sled's rope is tied there; the sled pushed has its poles at `grip`.
     * A back extension bench has its `hips` at the ankles, the legs leaning ahead `tilt` degrees. `grip` and `along` as a leg machine's.
     */
    | { kind: "gym-machine"; moves: "pec" | "abduct" | "adduct" | "calf" | "row" | "preacher" | "back-extension" | "ski" | "sled-push" | "sled-pull"; hips: readonly [y: number, z: number]; tilt: number; at?: readonly [y: number, z: number]; grip?: readonly [number, number, number]; along?: readonly [number, number, number] }
    /**
     * What goes by a figure that climbs or walks along it but is kept in view (src/components/track-gear.ts), to
     * designed_clip.py's measures: a hanging rope, monkey bars, a balance beam or a Jacob's ladder; the marks or rungs on
     * it are `every` metres apart, and `travel` is how far it has gone by at each time, in all a whole number of them.
     */
    | { kind: "track"; gear: "rope" | "rungs" | "beam" | "ladder"; every: number; travel: readonly (readonly [t: number, gone: number])[] }
    /**
     * What a calisthenics or gymnastics skill is done on (src/components/skill-gear.ts), to designed_clip.py's measures:
     * rings hung from `top`, wherever the hands have them; an upright pole at (x, z); or a padded bar over the ankles at (y, z).
     */
    | { kind: "apparatus"; gear: "rings"; top: number }
    | { kind: "apparatus"; gear: "pole"; at: readonly [x: number, z: number]; height: number } | { kind: "apparatus"; gear: "bar"; height: number }
    | { kind: "apparatus"; gear: "ankle-bar"; at: readonly [y: number, z: number] }
    /** Two yoga blocks on edge under the hands, `height` tall (designed_clip.py's BLOCK_H), at x = +-spacing and z. */
    | { kind: "blocks"; height: number; spacing: number; z: number }
    /** A wall behind the figure, its face at z (designed_clip.py's wall_angel_geometry), the slab behind it. */
    | { kind: "backwall"; z: number; height: number }
    /** A sit-in kayak round the figure, its seat at `seat`, and the water's surface at `water` (designed_clip.py's KAYAK_SEAT, KAYAK_WATER). */
    | { kind: "kayak"; seat: number; water: number }
    /** What a water sport floats on (src/components/WaterCraft.tsx): a board its deck at `deck`, or a hull its floor there; a scull's rowlocks at `lock` (the left's). */
    | { kind: "craft"; craft: "sup" | "surfboard" | "windsurfer" | "canoe" | "scull"; deck: number; lock?: readonly [number, number, number] }
    /** Snow under the figure; with `tracks`, the two grooves of a classic cross-country track. */
    | { kind: "snow"; tracks?: boolean }
    /**
     * A cable machine (tools/myo/designed_clip.py's cable constants): a column for each pulley, and what the
     * figure sits on or braces against. The cable, the handle and the weight stack, which rises as the cable is
     * drawn out, are placed from the hands each frame (NativeFigure's attachCable).
     */
    | {
        kind: "cable";
        /** Each pulley, and where its column stands on the floor (x, z). */
        pulleys: readonly { at: readonly [number, number, number]; post: readonly [number, number] }[];
        /** What the cable pulls: a V-handle, a wide bar, a rope, a D-handle in each hand (each on the pulley on its side, or the far side's when `crossed`), one held in both, or a strap on the right ankle. */
        attachment: "v-handle" | "bar" | "rope" | "handles" | "handle" | "ankle";
        /** With a D-handle in each hand, each holds the cable from the pulley on the other side, the cables crossing in front. */
        crossed?: boolean;
        /** A seat, its top at `top`, centred at z. */
        seat?: { top: number; z: number; length: number };
        /** A foot plate, the middle of its face at (y, z), tipped back `tilt` radians from upright. */
        footplate?: { y: number; z: number; tilt: number };
        /** A roller pad across the thighs, its axis at (y, z). */
        kneePad?: { y: number; z: number };
        /** A grab bar across the column at (y, z), `half` its half width, for the hands to hold. */
        handlebar?: { y: number; z: number; half: number };
      };
  /** When each hand lets go of what it holds and takes hold again, as shares of the cycle (past 1 it runs on through the loop). */
  lets?: Partial<Record<"Left" | "Right", readonly [from: number, to: number]>>;
  /** Whether a fixed bar may lie diagonally across the palms, where an arm goes out along it. */
  aslant?: boolean;
  /** When a thrown ball leaves the hands and is caught, and how high it touches the wall. */
  flight?: { from: number; to: number; top: number };
  /** Lines on the floor `every` metres, going by under a figure that travels but is kept in view: how far it has come at each time of the cycle, in all a whole number of them. */
  lane?: { every: number; travel: readonly (readonly [t: number, z: number])[] };
  /** Where the switcher lists it. */
  category: ExerciseCategory;
  /** Who captured the movement, when the clip came straight from a source file rather than through `motion`/`motion3d`. */
  credit?: string;
  /** A resting figure and a plain muscle list: no transport, no roles, no provenance line. */
  static?: boolean;
  /** Named bone groups the page lists and lets the reader select (the atlas); ids match src/lib/bones.ts and the figure's "bone-<id>" meshes. */
  bones?: readonly { id: string; name: string; group: string; note: string }[];
  /** Named ligament groups the page lists and lets the reader select (the atlas); ids match src/lib/ligaments.ts and the figure's "lig-<id>" meshes. */
  ligaments?: readonly { id: string; name: string; group: string; note: string }[];
  /** Named tendon groups the page lists and lets the reader select (the atlas); ids match src/lib/tendons.ts and the figure's "tendon-<id>" meshes. */
  tendons?: readonly { id: string; name: string; group: string; note: string }[];
  /** Nerves the page lists (the atlas); ids match src/lib/nerves.ts and the figure's "nerve-<id>" tubes, each shown with the muscles it supplies. */
  nerves?: readonly { id: string; name: string; group: string; note: string; muscles: readonly string[]; partly?: readonly string[]; drawn?: boolean }[];
  /** Added to the root when free: where to put a body the clip does not place (a swimmer at the surface). */
  rootOffset?: [number, number, number];
  /** Floor by default; water draws a surface at `waterLevel` and no floor shadow. */
  environment?: "floor" | "water";
  waterLevel?: number;
  /** Where to look from; the default frames a standing figure. */
  camera?: { position: [number, number, number]; target: [number, number, number] };
  /** Shown under the title after ILLUSTRATION_NOTE: the page's own note on the movement (its source, what it is, a Sanskrit name). May be empty. */
  disclaimer: string;
};

export const ROLE_LABEL: Record<MuscleRole, string> = {
  "prime-mover": "prime mover",
  synergist: "synergist",
  stabiliser: "stabiliser",
};

export function levelAt(curve: readonly CurvePoint[], t: number): number {
  if (curve.length === 0) return 0;
  if (t <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [t1, v1] = curve[i];
    if (t <= t1) {
      const [t0, v0] = curve[i - 1];
      const f = t1 === t0 ? 1 : (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * f;
    }
  }
  return curve[curve.length - 1][1];
}

/** The same curve later in the cycle by `d` (0..1), wrapping: the other side of an alternating movement. */
export function shifted(curve: readonly CurvePoint[], d: number, n = 24): CurvePoint[] {
  const out: CurvePoint[] = [];
  for (let i = 0; i <= n; i++) {
    const x = i / n;
    out.push([x, levelAt(curve, (((x - d) % 1) + 1) % 1)]);
  }
  return out;
}

/** A curve that plays `curve` compressed into one half of the cycle and rests at `rest` in the other. */
export function inHalf(curve: readonly CurvePoint[], half: 0 | 1, rest: number, n = 24): CurvePoint[] {
  const out: CurvePoint[] = [];
  for (let i = 0; i <= n; i++) {
    const x = i / n;
    const own = half === 0 ? x < 0.5 : x >= 0.5;
    out.push([x, own ? levelAt(curve, (x - half * 0.5) * 2) : rest]);
  }
  return out;
}

export function phaseAt(phases: readonly Phase[], t: number): Phase | undefined {
  return phases.find((p) => t >= p.t0 && t < p.t1) ?? phases[phases.length - 1];
}

/** Under every page title (owner, 2026-09-20): what the page is for, and that the figure's form is not a demonstration. */
export const ILLUSTRATION_NOTE = "This page illustrates how each muscle is activated through the movement. The figure's form is not an accurate demonstration of the exercise.";
