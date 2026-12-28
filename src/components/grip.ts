import * as THREE from "three";
import type { Exercise } from "@/lib/exercises/types";
import grips from "@/lib/grips.json";

export type Side = "Left" | "Right";

/** The hands fit_grip.py shapes. */
type Shape = keyof typeof grips;
const SHAPES = Object.keys(grips) as Shape[];
/** One for both hands, or each its own. */
type Shapes = Shape | Record<Side, Shape>;
const shapeOf = (shapes: Shapes, side: Side): Shape => (typeof shapes === "string" ? shapes : shapes[side]);

/** A single-bladed paddle: the upper hand over the grip across its top, the lower on the shaft, square across the palm. */
export const PADDLE_GRIPS: Record<Side, Shape> = { Left: "handle", Right: "bar" };

/** The bones of a hand's fingers and thumb, which a grip holds still. */
const DIGIT = /^mixamorig(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)[123]\./;

/**
 * Close the given hands on what they hold (tools/myo/fit_grip.py): the
 * fingers' rotations are set once, since a grip is the same pose whatever
 * the arm does. `close` sets how far one hand is closed, from the pose it
 * was found in (0) to the grip (1), one of a climber's if named; `restore` opens them all.
 */
function closeHands(scene: THREE.Object3D, hands: readonly Side[], shapes: Shapes = "handle") {
  const digits: { side: Side; bone: THREE.Object3D; open: THREE.Quaternion; grip: Partial<Record<Shape, THREE.Quaternion>> }[] = [];
  for (const side of hands)
    for (const digit of Object.keys(grips.handle[side].fingers) as (keyof typeof grips.handle.Left.fingers)[]) {
      const bone = scene.getObjectByName(`mixamorig${side}Hand${digit}`);
      if (bone) digits.push({ side, bone, open: bone.quaternion.clone(), grip: Object.fromEntries(SHAPES.map((s) => [s, new THREE.Quaternion().fromArray(grips[s][side].fingers[digit])])) });
    }
  const close = (side: Side, w: number, as: Shape = shapeOf(shapes, side)) => {
    for (const d of digits) if (d.side === side) d.bone.quaternion.slerpQuaternions(d.open, d.grip[as]!, w);
  };
  for (const side of hands) close(side, 1);
  return {
    close,
    restore() {
      for (const d of digits) d.bone.quaternion.copy(d.open);
    },
  };
}

/** Where a closed hand holds a handle (or one shaped otherwise, what it holds), in its hand bone's frame: a point on the handle's axis, and the axis toward the thumb. */
export function held(side: Side, shape: Shape = "handle"): { point: THREE.Vector3; axis: THREE.Vector3 } {
  const { point, axis } = grips[shape][side];
  return { point: new THREE.Vector3().fromArray(point), axis: new THREE.Vector3().fromArray(axis).normalize() };
}

/**
 * Put a held thing in a hand bone's frame: its own x along the handle toward
 * the thumb, its z out of the palm, turned about the handle by `roll`
 * (radians), as a player turns a racket in the hand to square its face.
 */
export function placeInHand(g: THREE.Object3D, side: Side, roll = 0): void {
  const { point, axis } = held(side);
  const z = new THREE.Vector3(0, 0, 1).addScaledVector(axis, -axis.z).normalize();
  const y = new THREE.Vector3().crossVectors(z, axis);
  g.position.copy(point);
  g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(axis, y, z));
  g.rotateX(roll);
}

/** Both hands' grips in the world, for what is drawn from one hand to the other each frame. */
export function gripPoints(scene: THREE.Object3D, shapes: Shapes = "handle"): ((left: THREE.Vector3, right: THREE.Vector3) => void) | null {
  const left = scene.getObjectByName("mixamorigLeftHand");
  const right = scene.getObjectByName("mixamorigRightHand");
  if (!left || !right) return null;
  const inLeft = held("Left", shapeOf(shapes, "Left")).point;
  const inRight = held("Right", shapeOf(shapes, "Right")).point;
  return (l, r) => {
    scene.updateMatrixWorld(true);
    left.localToWorld(l.copy(inLeft));
    right.localToWorld(r.copy(inRight));
  };
}

/** A held handle's axis in the world. */
type Line = { point: THREE.Vector3; dir: THREE.Vector3 };

/** Each half of a triceps rope, from the clip to the knot below the hand (at 0.42 a face pull's clip came back to the face). */
const ROPE_HALF = 0.45;

/** Where the cable leaves a V-handle or a rope held at L and R: the point its two legs run to. */
export function handleApex(attachment: string, L: THREE.Vector3, R: THREE.Vector3, pulley: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  out.addVectors(L, R).multiplyScalar(0.5);
  const half = L.distanceTo(R) / 2;
  const reach = attachment === "rope" ? Math.sqrt(Math.max(ROPE_HALF * ROPE_HALF - half * half, 0.0025)) : 0.12;
  const toward = pulley.clone().sub(out).normalize();
  return out.addScaledVector(toward, reach);
}

/** As far as a hand bends from the forearm's line on what it holds, radians: a palm set on a parallel bar under the body's weight. */
const WRIST_BEND = (60 * Math.PI) / 180;

/** Between the handle's line and the forearm's, radians: no roll round the handle below the first, all of it past the second. */
const ROLL_FADE = [(8 * Math.PI) / 180, (35 * Math.PI) / 180];

/**
 * How far what is held may leave the forearm's own line on the thumb's side before the wrist would tilt too far, and by
 * how much it then lies askew in the fist instead; and how far the hand bends off the forearm before it rolls, radians. A rope simply bends; a bar gripped wide lies a little
 * diagonally across the palm.
 */
type Lie = { from: number; to: number; slack: number; bend: number };
const ROPE_LIE: Lie = { from: (42 * Math.PI) / 180, to: (88 * Math.PI) / 180, slack: Math.PI, bend: (25 * Math.PI) / 180 };
/** A barbell, held squarer across the palm. */
const BARBELL_LIE: Lie = { from: (70 * Math.PI) / 180, to: (118 * Math.PI) / 180, slack: (20 * Math.PI) / 180, bend: WRIST_BEND };
const BAR_LIE: Lie = { from: (68 * Math.PI) / 180, to: (104 * Math.PI) / 180, slack: (20 * Math.PI) / 180, bend: WRIST_BEND };
/** A pull-up bar with the arm gone out along it, the body at the other hand. */
const ASLANT_LIE: Lie = { ...BAR_LIE, slack: (30 * Math.PI) / 180 };

/** The sine of an elbow's bend below which the way it is bent is not to be trusted, and above which it is. */
const ELBOW_SURE = [0.17, 0.4];

/** One arm, moved to put its hand's grip on a line. */
class Arm {
  readonly bones: THREE.Object3D[];
  private readonly clip: THREE.Quaternion[];
  private moved = false;
  private readonly point: THREE.Vector3;
  private readonly axis: THREE.Vector3;

  constructor(
    scene: THREE.Object3D,
    readonly side: Side,
    shape?: Shape,
  ) {
    this.bones = ["Arm", "ForeArm", "Hand"].map((b) => scene.getObjectByName(`mixamorig${side}${b}`)!);
    this.clip = this.bones.map((b) => b.quaternion.clone());
    ({ point: this.point, axis: this.axis } = held(side, shape));
  }

  /** The way this elbow folds, in the upper arm's own frame: summed over the clip where it is bent enough to tell. */
  private readonly fold = new THREE.Vector3();

  /** Add how the elbow is folded at one moment. */
  learnFold(): void {
    const [s, e, w] = this.bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
    const u = e.clone().sub(s).normalize();
    const hinge = u.cross(w.sub(e).normalize());
    if (hinge.length() > ELBOW_SURE[0]) this.fold.add(hinge.applyQuaternion(this.bones[0].getWorldQuaternion(new THREE.Quaternion()).invert()));
  }

  /** Which way round the hand takes its line, the thumb along it (1) or against it (-1): settled by `lean` over the whole movement. */
  sense = 0;

  /** Add up how the hand lies along its line at one moment. */
  lean(line: Line): void {
    this.sense += this.way(new THREE.Vector3()).dot(line.dir);
  }

  /** Remember what the clip gave, before moving it. */
  save(): void {
    this.bones.forEach((b, i) => this.clip[i].copy(b.quaternion));
    this.moved = true;
  }

  /** Give the clip its own angles back: the mixer writes only what changes, so what is left here would add up. */
  release(): void {
    if (!this.moved) return;
    this.bones.forEach((b, i) => b.quaternion.copy(this.clip[i]));
    this.moved = false;
  }

  grip(out: THREE.Vector3): THREE.Vector3 {
    this.bones[2].updateWorldMatrix(true, false);
    return this.bones[2].localToWorld(out.copy(this.point));
  }

  way(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.axis).applyQuaternion(this.bones[2].getWorldQuaternion(new THREE.Quaternion()));
  }

  /** Turn a bone by a rotation given in the world. */
  private turn(i: number, q: THREE.Quaternion): void {
    const parent = this.bones[i].parent!.getWorldQuaternion(new THREE.Quaternion());
    this.bones[i].quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent));
    this.bones[i].updateWorldMatrix(false, true);
  }

  /**
   * Hold a line: the hand turned the least that lays its grip along it (the
   * part of that turn about the forearm's length made by the forearm, as an
   * arm makes it), and the elbow and shoulder given what brings the grip onto
   * it, the elbow staying in its own plane. `w` is how much it holds; `lie`,
   * how it may lie in the fist where the wrist cannot follow it.
   */
  hold(line: Line, at: THREE.Vector3, w = 1, lie?: Lie): void {
    const [upper, fore, hand] = this.bones;
    const s = upper.getWorldPosition(new THREE.Vector3());
    const turnBy = new THREE.Quaternion();
    for (let k = 0; k < 6; k++) {
      const e = fore.getWorldPosition(new THREE.Vector3());
      const wr = hand.getWorldPosition(new THREE.Vector3());
      const a = this.way(new THREE.Vector3());
      const dir = this.sense < 0 ? line.dir.clone().negate() : line.dir;
      const along = wr.clone().sub(e).normalize();
      const near = along.dot(dir) < 0 ? along.clone().negate() : along;
      const apart = near.angleTo(dir);
      const out = along.angleTo(dir);
      const askew = lie ? THREE.MathUtils.clamp(THREE.MathUtils.clamp(out, lie.from, lie.to) - out, -lie.slack, lie.slack) : 0;
      const to = askew ? dir.clone().applyAxisAngle(along.clone().cross(dir).normalize(), askew) : dir;
      if (lie === ROPE_LIE) {
        // pulling straight along the forearm, a rope leaves the fist to no side of its own: the hand stays as it is turned
        const own = a.clone().addScaledVector(along, -a.dot(along)).normalize();
        const side = dir.clone().addScaledVector(along, -dir.dot(along));
        const alone = 1 - THREE.MathUtils.smoothstep(side.length(), 0.2, 0.6);
        side.normalize().lerp(own, alone).normalize();
        to.copy(along).multiplyScalar(Math.cos(out + askew)).addScaledVector(side, Math.sin(out + askew));
      }
      turnBy.identity().slerp(new THREE.Quaternion().setFromUnitVectors(a, to), w);
      const t = along.dot(new THREE.Vector3(turnBy.x, turnBy.y, turnBy.z));
      const twist = new THREE.Quaternion(along.x * t, along.y * t, along.z * t, turnBy.w).normalize();
      this.turn(1, twist);
      this.turn(2, turnBy.multiply(twist.invert()));
      // a hand folded further back than a wrist goes rolls round the handle toward the forearm's own line, less as the
      // forearm nears the handle's line: rolling eases nothing there, and which way to roll flips from side to side
      const far = new THREE.Vector3(0, 1, 0).applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion()));
      const bend = far.angleTo(along);
      const most = lie?.bend ?? WRIST_BEND;
      if (bend > most) {
        const flat = (v: THREE.Vector3) => v.clone().addScaledVector(dir, -v.dot(dir));
        const from = flat(far);
        const onto = flat(along);
        const roll = Math.atan2(from.clone().cross(onto).dot(dir), from.dot(onto));
        this.turn(2, new THREE.Quaternion().setFromAxisAngle(dir, (roll * (bend - most) * THREE.MathUtils.smoothstep(apart, ROLL_FADE[0], ROLL_FADE[1])) / bend));
      }
      // the wrist, to where the turned hand's grip meets its place
      const goal = hand.getWorldPosition(new THREE.Vector3()).add(at.clone().sub(this.grip(new THREE.Vector3())).multiplyScalar(w));
      const l1 = e.distanceTo(s);
      const l2 = wr.distanceTo(e);
      const d = THREE.MathUtils.clamp(goal.distanceTo(s), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
      const angle = (x: number) => Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - x * x) / (2 * l1 * l2), -1, 1));
      const keep = hand.getWorldQuaternion(new THREE.Quaternion());
      // about its own hinge where it is all but straight: how it is bent there says little, and bending it further that way took a snatch's elbows backwards
      const hinge = e.clone().sub(s).normalize().cross(wr.clone().sub(e).normalize());
      const bent = Math.PI - angle(wr.distanceTo(s));
      const more = Math.PI - angle(d);
      if (this.fold.lengthSq() > 0) {
        const own = this.fold.clone().normalize().applyQuaternion(upper.getWorldQuaternion(new THREE.Quaternion()));
        const forward = hinge.dot(own);
        hinge.normalize().lerpVectors(own, hinge, THREE.MathUtils.smoothstep(forward, ELBOW_SURE[0], ELBOW_SURE[1]));
        this.turn(1, new THREE.Quaternion().setFromAxisAngle(hinge.normalize(), more - (forward < 0 ? -bent : bent)));
      } else if (hinge.lengthSq() > 1e-8) this.turn(1, new THREE.Quaternion().setFromAxisAngle(hinge.normalize(), more - bent));
      const now = hand.getWorldPosition(new THREE.Vector3()).sub(s).normalize();
      this.turn(0, new THREE.Quaternion().setFromUnitVectors(now, goal.sub(s).normalize()));
      // the hand keeps its turn while the arm moves under it
      const parent = hand.parent!.getWorldQuaternion(new THREE.Quaternion());
      hand.quaternion.copy(parent.invert().multiply(keep));
      hand.updateWorldMatrix(false, true);
    }
  }
}

/** The hands a page's equipment closes, and the line each of them holds, if it is not simply carried in the hand. */
function heldBy(exercise: Exercise): { hands: Side[]; shape?: Shapes; line?: "between" | "fixed" | "rope" | "shared" | "racket" | "holds" } {
  const { props, scenery, anchor } = exercise;
  const both: Side[] = ["Left", "Right"];
  if (scenery?.kind === "wall" && scenery.holds) return { hands: scenery.holds.some((h) => h.part === "palm") ? [] : both, line: "holds" };
  if (exercise.crossed) return { hands: both, shape: "draped" }; // the clip lays them on the bar
  if (props === "dumbbell") return { hands: ["Right"] };
  if (props === "dumbbells" || props === "skis" || props === "xc-skis") return { hands: both };
  if (props === "racket" || props === "paddle") return { hands: both, line: "racket" };
  if (props === "barbell") return { hands: both, shape: "bar", line: "between" };
  if (props === "kayak-paddle") return { hands: both, shape: "bar", line: "between" };
  if (props === "wheel") return { hands: both, line: "between" };
  if (props === "sup-paddle" || props === "canoe-paddle") return { hands: both, shape: PADDLE_GRIPS }; // and these: the clip puts them on it
  if (props === "oars" || props === "water-skis" || props === "wakeboard" || props === "sail") return { hands: both }; // the clip puts them on it
  if (props === "kettlebell") return { hands: both, line: "shared" };
  if (props === "rope") return { hands: both };
  if (props === "sandbag") return { hands: both, shape: "bar" };
  if (props === "wall-ball") return { hands: both, shape: "sloper" };
  if (props === "goblet") return { hands: both, shape: "cup" };
  if (props === "ball") return { hands: both, shape: "sloper" };
  if (scenery?.kind === "cable") {
    if (scenery.handlebar) return { hands: both, line: "fixed" };
    if (scenery.attachment === "handles" || scenery.attachment === "v-handle") return { hands: both };
    if (scenery.attachment === "bar") return { hands: both, line: "between" };
    if (scenery.attachment === "handle") return { hands: both, line: "shared" };
    if (scenery.attachment === "rope") return { hands: both, line: "rope" };
  }
  if (scenery?.kind === "track") return { hands: scenery.gear === "beam" ? [] : both, shape: scenery.gear === "rope" ? "handle" : "bar" }; // the clip takes the hands to it
  if (scenery?.kind === "apparatus") return { hands: scenery.gear === "ankle-bar" ? [] : both, shape: "bar" }; // and to these
  if (scenery?.kind === "gym-machine") {
    if (scenery.moves === "pec" || scenery.moves === "ski" || scenery.moves === "sled-pull") return { hands: both }; // what they hold goes where the hands do
    if (scenery.moves === "calf" || scenery.moves === "row") return { hands: both, shape: "bar", line: "between" };
    return scenery.grip ? { hands: both, line: "fixed" } : { hands: [] };
  }
  if (anchor === "bars") return { hands: both, shape: "bar", line: "fixed" }; // square across the palm: laid aslant, it bent the wrists 38 degrees sideways
  if (scenery?.kind === "leg-machine" || (scenery?.kind === "bench" && scenery.handlebar) || scenery?.kind === "bike" || anchor === "hands") return { hands: both, line: "fixed" };
  return { hands: [] };
}

/** The bike's handlebar: Scene.tsx's Bike and tools/myo/designed_clip.py's BIKE_*. */
const HANDLEBAR = { y: 0.98, z: 0.55 };
/** The top hand on a racket's handle, this far up it from the bottom hand (designed_clip.py's HANDLE_GAP). */
const HANDLE_GAP = 0.13;
/** And on a pickleball paddle's shorter one. */
const PADDLE_GAP = 0.1;

/** How long a climbing hand takes to close on a hold or let go of it, as a share of the cycle. */
const CLOSING = 0.03;

/** Each hand on one handle held in both (a kettlebell, a woodchop's D-handle), from its middle. */
const SHARED_HANDLE = 0.046;

export type Hold = {
  /** Whether an animation track moves a finger the grip holds still. */
  moves(track: string): boolean;
  /**
   * Settle which way round each hand takes its line, from the clip posed
   * through its cycle. Chosen frame by frame, a captured hand lying nearly
   * square to the bar turned over and back within a frame.
   */
  learn(pose: (u: number) => void): void;
  /** Before the clip is sampled: the arms given back to it. */
  release(): void;
  /** After it, at t of the cycle: the hands put on what they hold. */
  hold(t: number): void;
  dispose(): void;
};

/**
 * The hands of a figure closed on its equipment. A clip only brings each hand
 * near a handle, with the fingers of whoever was captured, holding something
 * else or nothing; this closes them (fit_grip.py) and moves each arm the
 * little it takes for the handle to lie in the fist (owner, 2026-12-23).
 */
export function holdEquipment(scene: THREE.Object3D, exercise: Exercise): Hold {
  const { hands, line, shape } = heldBy(exercise);
  const open = closeHands(scene, hands, shape);
  const climb = exercise.scenery?.kind === "wall" ? exercise.scenery.holds : undefined;
  const arms = line && line !== "holds" ? hands.map((s) => new Arm(scene, s, shape && shapeOf(shape, s))) : [];
  const [left, right] = arms;
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  let order = 0; // which of two hands on one handle is further along it
  let agree = 0; // and whether their grips run the same way along it: over the whole clip, since at a moment they may cross
  const nearest = (l: Line, p: THREE.Vector3) => l.dir.clone().multiplyScalar(l.dir.dot(p.clone().sub(l.point))).add(l.point);
  const cable = exercise.scenery?.kind === "cable" ? exercise.scenery : null;
  const grabBar = exercise.scenery?.kind === "cable" || exercise.scenery?.kind === "bench" ? exercise.scenery.handlebar : undefined;
  const pulley = cable ? new THREE.Vector3(...cable.pulleys[0].at) : null;
  const fixed = (side: Side): Line => {
    if (exercise.anchor === "bars") {
      const x = (side === "Left" ? 1 : -1) * (exercise.barSpacing ?? 0.27);
      return { dir: new THREE.Vector3(0, 0, 1), point: new THREE.Vector3(x, exercise.barHeight ?? 1.0, 0) };
    }
    const machine = exercise.scenery;
    if ((machine?.kind === "leg-machine" || machine?.kind === "gym-machine") && machine.grip && machine.along) {
      const { grip, along } = machine;
      return { dir: new THREE.Vector3(...along).normalize(), point: new THREE.Vector3(side === "Left" ? grip[0] : -grip[0], grip[1], grip[2]) };
    }
    const [y, z] = exercise.anchor === "hands" ? [exercise.barHeight ?? 2.3, 0] : grabBar ? [grabBar.y, grabBar.z] : [HANDLEBAR.y, HANDLEBAR.z];
    return { dir: new THREE.Vector3(1, 0, 0), point: new THREE.Vector3(0, y, z) };
  };
  /** The line each hand holds, the left's then the right's, with the grips at L and R. */
  const lines = (): [Line, Line] => {
    if (line === "fixed") return [fixed("Left"), fixed("Right")];
    if (line === "rope") {
      const apex = handleApex(cable!.attachment, L, R, pulley!, new THREE.Vector3());
      const leg = (p: THREE.Vector3): Line => ({ point: p.clone(), dir: apex.clone().sub(p).normalize() });
      return [leg(L), leg(R)];
    }
    // Along the racket the right hand holds; one handle in both hands midway between the ways they would each hold it, so
    // neither wrist takes all the bend; else from hand to hand. Hands side by side on one handle are too close for that:
    // as they passed each other the line between them turned end for end.
    const dir = line === "racket" || line === "shared" ? right.way(new THREE.Vector3()).normalize() : new THREE.Vector3().subVectors(L, R).normalize();
    if (line === "shared") dir.addScaledVector(left.way(new THREE.Vector3()).normalize(), agree < 0 ? -1 : 1).normalize();
    const one = { point: R.clone(), dir };
    return [one, one];
  };
  return {
    moves: (track) => {
      const m = DIGIT.exec(track);
      return !!m && hands.includes(m[1] as Side);
    },
    release: () => arms.forEach((a) => a.release()),
    learn(pose) {
      if (!arms.length || line === "racket") return; // on a racket both thumbs are toward its head
      const at = (k: number) => {
        pose(k / 24);
        scene.updateMatrixWorld(true);
      };
      if (line === "shared")
        for (let k = 0; k < 24; k++) {
          at(k);
          agree += left.way(new THREE.Vector3()).dot(right.way(new THREE.Vector3()));
        }
      for (let k = 0; k < 24; k++) {
        at(k);
        left.grip(L);
        right.grip(R);
        arms.forEach((a) => a.learnFold());
        const [l, r] = lines();
        left.lean(l);
        right.lean(r);
        order += L.clone().sub(R).dot(l.dir);
      }
    },
    hold(t) {
      // on a climbing wall the clip itself brings the hand to its hold (tools/myo/climb_clip.py): it closes there, and opens to leave
      if (climb)
        for (const side of hands) {
          const near = climb.filter((h) => h.limb === `${side}Hand`).map((h) => ({ shape: h.grip, by: Math.max(...[-1, 0, 1].map((k) => Math.min(t + k - h.from, h.to - t - k))) }));
          const at = near.reduce((a, b) => (b.by > a.by ? b : a));
          open.close(side, THREE.MathUtils.smoothstep(at.by, -CLOSING, 0), at.shape);
        }
      for (const side of hands) {
        const free = exercise.lets?.[side];
        if (!free) continue;
        const into = Math.max(...[0, 1].map((k) => Math.min(t + k - free[0], free[1] - t - k))); // how long since it let go, or until it takes hold
        open.close(side, 1 - 0.7 * THREE.MathUtils.smoothstep(into, 0, CLOSING));
      }
      if (!arms.length) return;
      scene.updateMatrixWorld(true);
      arms.forEach((a) => a.save());
      left.grip(L);
      right.grip(R);
      const [l, r] = lines();
      if (line === "racket") {
        // The left hand on the racket the right one carries: all through a two-hander, and in a one-handed stroke at
        // the ready, which it starts and ends in, letting go as it leaves (left to its nearness alone, it snatched at
        // the racket swinging past it).
        const at = nearest(l, L);
        const fromReady = Math.min(t % 1, 1 - (t % 1));
        const w = exercise.twoHanded ? 1 : (1 - THREE.MathUtils.smoothstep(at.distanceTo(L), 0.05, 0.16)) * (1 - THREE.MathUtils.smoothstep(fromReady, 0.02, 0.1));
        open.close("Left", w);
        const gap = exercise.props === "paddle" ? PADDLE_GAP : HANDLE_GAP;
        if (exercise.twoHanded || l.dir.dot(at.clone().sub(R)) < gap) at.copy(R).addScaledVector(l.dir, gap);
        if (w > 0) left.hold(l, at, w);
        return;
      }
      if (line === "shared") {
        // side by side on a handle just wide enough for both
        const mid = L.clone().add(R).multiplyScalar(0.5);
        const half = order < 0 ? -SHARED_HANDLE : SHARED_HANDLE;
        left.hold(l, mid.clone().addScaledVector(l.dir, half));
        right.hold(l, mid.addScaledVector(l.dir, -half));
        return;
      }
      const lie = line === "rope" ? ROPE_LIE : exercise.props === "barbell" ? BARBELL_LIE : cable?.attachment === "bar" ? BAR_LIE : exercise.aslant ? ASLANT_LIE : undefined;
      left.hold(l, nearest(l, L), 1, lie);
      right.hold(r, nearest(r, R), 1, lie);
    },
    dispose() {
      arms.forEach((a) => a.release());
      open.restore();
    },
  };
}
