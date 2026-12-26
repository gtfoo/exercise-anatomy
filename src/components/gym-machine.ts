import * as THREE from "three";
import type { Exercise } from "@/lib/exercises/types";
import { held } from "./grip";

type Spec = Extract<NonNullable<Exercise["scenery"]>, { kind: "gym-machine" }>;
type V = [number, number, number];
export type Moving = { update: () => void; dispose: () => void };

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
/** From the hip joints to the skin behind them and under them (as leg-machine.ts). */
const BEHIND = 0.115;
const UNDER = 0.1;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Steel and padding, and the boxes and tubes a machine is built of. */
export function kit(scene: THREE.Group) {
  const steel = new THREE.MeshStandardMaterial({ color: "#5a5652", roughness: 0.45, metalness: 0.6 });
  const pad = new THREE.MeshStandardMaterial({ color: "#d9d4cc", roughness: 0.95 });
  const g = new THREE.Group();
  scene.add(g);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const m = new THREE.Mesh(geometry, material);
    g.add(m);
    return m;
  };
  /** A rod of unit length, to be stretched between two points. */
  const rod = (r: number, material: THREE.Material = steel) => add(new THREE.CylinderGeometry(r, r, 1, 16), material);
  const dir = new THREE.Vector3();
  const span = (m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) => {
    dir.subVectors(b, a);
    m.scale.y = Math.max(dir.length(), 1e-4);
    m.position.addVectors(a, b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(Y, dir.normalize());
  };
  return {
    group: g,
    steel,
    pad,
    rod,
    span,
    box(size: V, at: V = [0, 0, 0], turn = 0, material: THREE.Material = pad) {
      const m = add(new THREE.BoxGeometry(...size), material);
      m.position.set(...at);
      m.rotation.x = turn;
      return m;
    },
    tube(a: THREE.Vector3, b: THREE.Vector3, r = 0.02, material: THREE.Material = steel) {
      const m = rod(r, material);
      span(m, a, b);
      return m;
    },
    dispose() {
      g.removeFromParent();
      g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      steel.dispose();
      pad.dispose();
    },
  };
}
type Kit = ReturnType<typeof kit>;

/** A seat under hips at (y, z) on a post, and with `tilt` the back pad behind them; where its back ends, along z. */
function seat({ box, tube }: Kit, [hy, hz]: readonly [number, number], front: number, tilt?: number): { top: number; back: number } {
  const top = hy - UNDER;
  const a = ((tilt ?? 90) * Math.PI) / 180;
  const corner = tilt ? hz - BEHIND * Math.sin(a) - ((BEHIND * Math.cos(a) - UNDER) / Math.sin(a)) * Math.cos(a) : hz - 0.15;
  const middle = (front + corner) / 2;
  box([0.34, 0.06, front - corner], [0, top - 0.03, middle]);
  tube(v(0, top - 0.05, middle), v(0, 0.02, middle), 0.03);
  if (!tilt) {
    for (const z of [corner, front]) tube(v(-0.2, 0.02, z), v(0.2, 0.02, z), 0.02);
    tube(v(0, 0.02, corner), v(0, 0.02, front), 0.022);
    return { top, back: corner };
  }
  const long = 0.74;
  box([0.3, 0.06, long], [0, top + (long / 2) * Math.sin(a) - 0.03 * Math.cos(a), corner - (long / 2) * Math.cos(a) - 0.03 * Math.sin(a)], a);
  const back = corner - long * 0.6 * Math.cos(a) - 0.075;
  tube(v(0, top + long * 0.6 * Math.sin(a), back), v(0, 0.02, back), 0.025);
  tube(v(0, 0.02, back), v(0, 0.02, front), 0.025);
  for (const z of [back, front]) tube(v(-0.24, 0.02, z), v(0.24, 0.02, z), 0.022);
  return { top, back };
}

const SIDES = ["Left", "Right"] as const;

/**
 * The machines of thirty.ts: what does not move is built where the exercise says (tools/myo/designed_clip.py's
 * PEC_SEAT, LEG_SEAT, CALF_SEAT, PREACH, EXTENSION_FOOT, ERG_*), and what does is put each frame where the hands,
 * the knees or the hips have it, so that it never leaves them.
 */
export function attachGymMachine(scene: THREE.Group, spec: Spec, time: () => number): Moving {
  const k = kit(scene);
  const { box, tube, rod, span, steel, pad } = k;
  const bone = (name: string) => scene.getObjectByName(`mixamorig${name}`)!;
  const where = (name: string, out = new THREE.Vector3()) => bone(name).getWorldPosition(out);
  const grips = SIDES.map((side) => ({ hand: bone(`${side}Hand`), bar: held(side, "bar"), handle: held(side) }));
  const palm = (i: number, shape: "bar" | "handle") => grips[i].hand.localToWorld(grips[i][shape].point.clone());
  const [hy, hz] = spec.hips;
  const [ay, az] = spec.at ?? [0, 0];
  let move = () => {};

  if (spec.moves === "pec") {
    // an arm over each shoulder, turning about a post above it, and an upright handle hung from its end
    const { back } = seat(k, spec.hips, hz + 0.32, spec.tilt);
    const over = hy + 1.0;
    const pivots = [0.173, -0.173].map((x) => v(x, over, hz - 0.04));
    tube(v(0, 0.02, back), v(0, over, back), 0.028);
    for (const p of pivots) {
      tube(v(0, over, back), p, 0.02);
      tube(v(p.x, over - 0.035, p.z), v(p.x, over + 0.035, p.z), 0.032);
    }
    const parts = SIDES.map(() => ({ arm: rod(0.018), drop: rod(0.014), handle: rod(0.016) }));
    move = () =>
      parts.forEach(({ arm, drop, handle }, i) => {
        const at = palm(i, "handle");
        const axis = grips[i].handle.axis.clone().applyQuaternion(grips[i].hand.getWorldQuaternion(new THREE.Quaternion()));
        if (axis.y < 0) axis.negate();
        const top = at.clone().addScaledVector(axis, 0.075);
        const end = v(top.x, over, top.z);
        span(handle, at.clone().addScaledVector(axis, -0.075), top);
        span(drop, top, end);
        span(arm, pivots[i], end);
      });
  } else if (spec.moves === "abduct" || spec.moves === "adduct") {
    const { top } = seat(k, spec.hips, hz + 0.24, spec.tilt);
    const along = new THREE.Vector3(...spec.along!).normalize();
    for (const side of [1, -1]) {
      const at = v(side * spec.grip![0], spec.grip![1], spec.grip![2]);
      const low = at.clone().addScaledVector(along, -0.075);
      tube(low, at.clone().addScaledVector(along, 0.075), 0.015);
      tube(low, v(side * 0.14, top - 0.05, Math.max(low.z, hz - 0.08)), 0.012);
    }
    // a pad on the outside of each knee or the inside of it, and the plate under the foot, on an arm turning under the hip
    const out = spec.moves === "abduct" ? 1 : -1;
    const low = top - 0.09;
    const parts = SIDES.map((side, i) => ({
      s: i ? -1 : 1,
      side,
      cushion: box([0.045, 0.13, 0.24]),
      plate: box([0.1, 0.018, 0.25], [0, 0, 0], 0, steel),
      post: rod(0.014),
      arm: rod(0.02),
      down: rod(0.014),
      link: rod(0.014),
    }));
    tube(v(-0.1, low, hz + 0.02), v(0.1, low, hz + 0.02), 0.03);
    const upright = new THREE.Matrix4();
    move = () => {
      for (const { s, side, cushion, plate, post, arm, down, link } of parts) {
        const hip = where(`${side}UpLeg`);
        const knee = where(`${side}Leg`);
        const ankle = where(`${side}Foot`);
        const thigh = knee.clone().sub(hip).setY(0).normalize();
        const across = new THREE.Vector3().crossVectors(Y, thigh).multiplyScalar(s * out); // away from the thigh, on the pad's side
        const at = knee.clone().addScaledVector(thigh, -0.08).addScaledVector(across, 0.098);
        cushion.position.copy(at);
        cushion.quaternion.setFromRotationMatrix(upright.makeBasis(new THREE.Vector3().crossVectors(Y, thigh), Y, thigh));
        const outer = at.clone().addScaledVector(across, 0.03);
        const elbow = v(outer.x, low, outer.z);
        span(post, outer, elbow);
        span(arm, elbow, v(s * 0.1, low, hz + 0.02));
        const sole = v(ankle.x, ankle.y - 0.079, ankle.z);
        plate.position.copy(sole).addScaledVector(thigh, 0.07);
        plate.quaternion.copy(cushion.quaternion);
        const beside = sole.clone().addScaledVector(across, 0.06).addScaledVector(thigh, -0.02);
        const foot = v(beside.x, low, beside.z);
        span(down, foot, beside);
        span(link, elbow, foot);
      }
    };
  } else if (spec.moves === "calf") {
    seat(k, spec.hips, hz + 0.2);
    box([0.5, ay, 0.26], [0, ay / 2, az]);
    // the pad across the thighs just behind the knees, the bar over it for the hands, and the arms it hangs on, hinged ahead
    const hinge = v(0, 0.42, az + 0.3);
    for (const x of [-0.27, 0.27]) tube(v(x, 0.02, hinge.z), v(x, hinge.y, hinge.z), 0.022);
    tube(v(-0.27, 0.02, hinge.z), v(0.27, 0.02, hinge.z), 0.022);
    tube(v(-0.29, hinge.y, hinge.z), v(0.29, hinge.y, hinge.z), 0.018);
    tube(v(0, 0.02, hz + 0.2), v(0, 0.02, hinge.z), 0.022);
    const over = rod(0.045, pad);
    const bar = rod(0.014);
    const posts = [-1, 1].map((s) => ({ s, up: rod(0.012), arm: rod(0.018), side: rod(0.014) }));
    move = () => {
      const knee = where("LeftLeg").add(where("RightLeg")).multiplyScalar(0.5);
      const at = v(0, knee.y + 0.098, knee.z - 0.055);
      span(over, v(-0.23, at.y, at.z), v(0.23, at.y, at.z));
      const hands = palm(0, "bar").add(palm(1, "bar")).multiplyScalar(0.5);
      span(bar, v(-0.23, hands.y, hands.z), v(0.23, hands.y, hands.z));
      for (const { s, up, arm, side } of posts) {
        span(side, v(s * 0.22, at.y, at.z), v(s * 0.27, at.y, at.z));
        span(up, v(s * 0.23, hands.y, hands.z), v(s * 0.25, at.y, at.z));
        span(arm, v(s * 0.27, at.y, at.z), v(s * 0.27, hinge.y, hinge.z));
      }
    };
  } else if (spec.moves === "row") {
    // the rail, the plates under the feet and the wheel stay; the seat, the handle and the chain go with the rower
    const top = hy - UNDER;
    const rail = top - 0.085;
    box([0.05, 0.05, 1.62], [0, rail, 0.4], 0, steel);
    for (const z of [-0.36, 1.12]) {
      tube(v(0, rail, z), v(0, 0.02, z), 0.022);
      tube(v(-0.24, 0.02, z), v(0.24, 0.02, z), 0.022);
    }
    const lean = (40 * Math.PI) / 180;
    const ankle = where("LeftFoot");
    for (const x of [Math.abs(ankle.x), -Math.abs(ankle.x)])
      box([0.105, 0.018, 0.29], [x, ankle.y - 0.082 * Math.cos(lean) + 0.06 * Math.sin(lean), ankle.z + 0.082 * Math.sin(lean) + 0.06 * Math.cos(lean)], -lean);
    tube(v(-0.14, ankle.y - 0.05, ankle.z + 0.09), v(0.14, ankle.y - 0.05, ankle.z + 0.09), 0.014);
    const wheel = rod(0.23);
    span(wheel, v(-0.045, ay - 0.13, az + 0.1), v(0.045, ay - 0.13, az + 0.1));
    const hub = rod(0.06, pad);
    span(hub, v(-0.055, ay - 0.13, az + 0.1), v(0.055, ay - 0.13, az + 0.1));
    tube(v(0, rail, 1.12), v(0, ay - 0.13, az + 0.1), 0.03);
    const sliding = box([0.28, 0.045, 0.22]);
    const truck = box([0.09, 0.05, 0.16], [0, 0, 0], 0, steel);
    const bar = rod(0.015);
    const chain = rod(0.004);
    move = () => {
      const hips = where("LeftUpLeg").add(where("RightUpLeg")).multiplyScalar(0.5);
      sliding.position.set(0, top - 0.0225, hips.z - 0.02);
      truck.position.set(0, top - 0.06, hips.z - 0.02);
      const [l, r] = [palm(0, "bar"), palm(1, "bar")];
      const way = l.clone().sub(r).normalize();
      span(bar, r.clone().addScaledVector(way, -0.06), l.clone().addScaledVector(way, 0.06));
      span(chain, l.add(r).multiplyScalar(0.5), v(0, ay, az));
    };
  } else if (spec.moves === "ski") {
    // a tall column with its wheel at the top, and a cord to each hand from either side of it
    const face = az + 0.09;
    box([0.62, 0.03, 0.9], [0, 0.015, az - 0.1], 0, steel);
    box([0.1, ay - 0.1, 0.07], [0, (ay - 0.1) / 2, face + 0.04], 0, steel);
    tube(v(-0.05, ay - 0.12, face + 0.12), v(0.05, ay - 0.12, face + 0.12), 0.25);
    tube(v(-0.06, ay - 0.12, face + 0.12), v(0.06, ay - 0.12, face + 0.12), 0.07, pad);
    box([0.16, 0.11, 0.03], [0, 1.45, face - 0.02], -0.2);
    tube(v(-0.17, ay + 0.02, az + 0.03), v(0.17, ay + 0.02, az + 0.03), 0.02);
    tube(v(0, ay + 0.02, az + 0.03), v(0, ay - 0.05, face + 0.05), 0.02);
    const pulleys = [0.15, -0.15].map((x) => v(x, ay, az));
    for (const p of pulleys) tube(v(p.x - 0.012, p.y, p.z), v(p.x + 0.012, p.y, p.z), 0.03);
    const parts = SIDES.map(() => ({ handle: rod(0.016), cord: rod(0.004) }));
    move = () =>
      parts.forEach(({ handle, cord }, i) => {
        const at = palm(i, "handle");
        const axis = grips[i].handle.axis.clone().applyQuaternion(grips[i].hand.getWorldQuaternion(new THREE.Quaternion()));
        span(handle, at.clone().addScaledVector(axis, -0.065), at.clone().addScaledVector(axis, 0.065));
        span(cord, at.addScaledVector(axis, 0.065), pulleys[i]);
      });
  } else if (spec.moves === "sled-push" || spec.moves === "sled-pull") {
    // runners, a deck, and a post with its plates; pushed by two poles at its near end, or pulled by a rope
    const pushed = spec.moves === "sled-push";
    const near = pushed ? spec.grip![2] : az;
    for (const x of [-0.27, 0.27]) {
      box([0.06, 0.05, 1.0], [x, 0.03, near + 0.48], 0, steel);
      tube(v(x, 0.05, near + 0.98), v(x, 0.12, near + 1.06), 0.025);
    }
    box([0.5, 0.03, 0.7], [0, 0.07, near + 0.5], 0, steel);
    tube(v(0, 0.08, near + 0.5), v(0, 0.5, near + 0.5), 0.025);
    for (let i = 0; i < 4; i++) tube(v(0, 0.09 + i * 0.05, near + 0.5), v(0, 0.13 + i * 0.05, near + 0.5), 0.225, i % 2 ? steel : pad);
    if (pushed) {
      for (const x of [-spec.grip![0], spec.grip![0]]) {
        tube(v(x, 0.05, near), v(x, 1.2, near), 0.0175);
        tube(v(x, 0.05, near), v(x, 0.05, near + 0.2), 0.0175);
        tube(v(x, 0.55, near), v(x, 0.08, near + 0.35), 0.014);
      }
      tube(v(-0.27, 0.05, near), v(0.27, 0.05, near), 0.0175);
    } else {
      tube(v(0, 0.08, near + 0.12), v(0, ay, near), 0.014);
      // the rope: taut from the sled to the hand drawing it, and what has been drawn in hanging from there
      const taut = rod(0.012, pad);
      const slack = Array.from({ length: 48 }, () => rod(0.012, pad));
      const tie = v(0, ay, az);
      move = () => {
        const t = time() % 1;
        const hands = [palm(0, "handle"), palm(1, "handle")];
        // the right hand draws from 0 to a half, the left after; as they change over, the slack passes from one to the other
        const first = t < 0.5 ? 1 : 0;
        const since = (t % 0.5) / 0.5;
        const drawing = hands[first];
        const held = hands[1 - first].clone().lerp(drawing, THREE.MathUtils.smoothstep(since, 0, 0.16));
        span(taut, tie, drawing);
        const over = THREE.MathUtils.smoothstep(since, 0, 0.16);
        const x = (first ? 1 : -1) * (1 - 2 * over) * 0.12;
        const mid = held.clone().setY(held.y * 0.45);
        mid.z += 0.07;
        // between the hands while both are on it, then down to the floor and round in a loose coil
        const points = new THREE.CatmullRomCurve3([
          drawing,
          ...(held.distanceTo(drawing) > 0.03 ? [held] : []),
          mid,
          v(held.x * 0.6 + x * 0.4, 0.06, held.z + 0.1),
          v(x, 0.013, 0.5),
          v(-0.14, 0.013, 0.6),
          v(-0.2, 0.013, 0.42),
          v(0.02, 0.026, 0.36),
          v(0.2, 0.013, 0.48),
          v(0.12, 0.013, 0.66),
          v(-0.1, 0.026, 0.68),
        ]).getPoints(slack.length);
        slack.forEach((m, i) => span(m, points[i], points[i + 1]));
      };
    }
  } else if (spec.moves === "preacher") {
    seat(k, spec.hips, hz + 0.16);
    // the pad runs down and away from its upper edge at `at`, `tilt` degrees from plumb
    const a = (spec.tilt * Math.PI) / 180;
    const long = 0.32; // its upper edge clear of the ribs
    const down = v(0, -Math.cos(a), Math.sin(a));
    const face = v(0, Math.sin(a), Math.cos(a));
    const middle = v(0, ay, az).addScaledVector(down, long / 2).addScaledVector(face, -0.03);
    const board = box([0.6, 0.06, long]);
    board.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, face, down));
    board.position.copy(middle);
    const foot = v(0, 0.02, middle.z + 0.06);
    tube(middle.clone().addScaledVector(face, -0.03), foot, 0.028);
    tube(v(-0.26, 0.02, foot.z), v(0.26, 0.02, foot.z), 0.022);
    tube(v(0, 0.02, hz), foot, 0.022);
  } else {
    // back extension: along the legs from the ankles at `hips`, leaning ahead `tilt` degrees; the body's front is the side the pad is on
    const a = (spec.tilt * Math.PI) / 180;
    const up = v(0, Math.cos(a), Math.sin(a));
    const front = v(0, -Math.sin(a), Math.cos(a));
    const at = (s: number, f: number, x = 0) => v(x, hy, hz).addScaledVector(up, s).addScaledVector(front, f);
    const lie = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, front, up.clone().negate()));
    for (const x of [-0.105, 0.105]) {
      const cushion = box([0.19, 0.07, 0.24]);
      cushion.quaternion.copy(lie);
      cushion.position.copy(at(0.57, 0.135, x));
    }
    const plate = box([0.42, 0.24, 0.02], [0, 0, 0], 0, steel);
    plate.quaternion.copy(lie);
    plate.position.copy(at(-0.085, 0.07));
    tube(at(0.1, -0.095, -0.2), at(0.1, -0.095, 0.2), 0.045, pad);
    for (const x of [-0.22, 0.22]) {
      tube(at(0.1, -0.095, x), at(0.1, 0.17, x), 0.014);
      tube(at(-0.085, 0.17, x), at(0.1, 0.17, x), 0.014);
    }
    tube(at(0.1, 0.17, -0.22), at(0.1, 0.17, 0.22), 0.018);
    tube(at(-0.085, 0.17, -0.22), at(-0.085, 0.17, 0.22), 0.018);
    tube(at(0.1, 0.17), at(0.57, 0.19), 0.028);
    tube(at(0.57, 0.17, -0.18), at(0.57, 0.17, 0.18), 0.018);
    const under = at(0.5, 0.19);
    const heel = at(0.1, 0.17);
    tube(under, v(0, 0.02, under.z + 0.12), 0.028);
    tube(heel, v(0, 0.02, heel.z - 0.1), 0.028);
    tube(v(0, 0.02, heel.z - 0.1), v(0, 0.02, under.z + 0.12), 0.025);
    for (const z of [heel.z - 0.1, under.z + 0.12]) tube(v(-0.28, 0.02, z), v(0.28, 0.02, z), 0.022);
  }
  return {
    update() {
      scene.updateMatrixWorld(true);
      move();
    },
    dispose: k.dispose,
  };
}

/** How far the rope swings out from the hands: just enough to brush the floor under the feet. */
const ROPE_CLEAR = 0.012;

/**
 * A skipping rope: a handle in each fist and the rope from one to the other, swung once round the body in a cycle, up
 * behind, over the head and down in front, passing under the feet at the middle of it (designed_clip.py's skipping).
 */
export function attachRope(scene: THREE.Group, time: () => number): Moving {
  const k = kit(scene);
  const hands = SIDES.map((side) => ({ bone: scene.getObjectByName(`mixamorig${side}Hand`)!, ...held(side), handle: k.rod(0.013) }));
  const COUNT = 40;
  const links = Array.from({ length: COUNT }, () => k.rod(0.0045, k.pad));
  k.pad.color.set("#c2603f");
  const turned = new THREE.Quaternion();
  const points = Array.from({ length: COUNT + 1 }, () => new THREE.Vector3());
  const out = new THREE.Vector3();
  return {
    update() {
      scene.updateMatrixWorld(true);
      const ends = hands.map(({ bone, point, axis, handle }) => {
        const at = bone.localToWorld(point.clone());
        const way = axis.clone().applyQuaternion(bone.getWorldQuaternion(turned));
        const tip = at.clone().addScaledVector(way, 0.085);
        k.span(handle, at.addScaledVector(way, -0.06), tip);
        return tip;
      });
      const angle = 2 * Math.PI * (time() - 0.5);
      out.set(0, -Math.cos(angle), -Math.sin(angle));
      const reach = (ends[0].y + ends[1].y) / 2 - ROPE_CLEAR;
      points.forEach((p, i) => {
        const s = (2 * i) / COUNT - 1;
        p.lerpVectors(ends[0], ends[1], i / COUNT).addScaledVector(out, reach * (1 - Math.abs(s) ** 2.6));
        p.x -= 0.1 * Math.sin(Math.PI * s); // it bellies out past the hands
      });
      links.forEach((m, i) => k.span(m, points[i], points[i + 1]));
    },
    dispose: k.dispose,
  };
}
