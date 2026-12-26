import * as THREE from "three";
import type { Exercise } from "@/lib/exercises/types";
import { gripPoints } from "./grip";
import { kit, type Moving } from "./gym-machine";
import { goneBy } from "./track-gear";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A sandbag laid round the back of the neck, its ends on the shoulders in the hands (designed_clip.py's sandbag_lunge). */
export function attachSandbag(scene: THREE.Group): Moving {
  const k = kit(scene);
  const cloth = new THREE.MeshStandardMaterial({ color: "#6b5b45", roughness: 0.95 });
  const strap = new THREE.MeshStandardMaterial({ color: "#2b2724", roughness: 0.9 });
  const path = new THREE.CatmullRomCurve3([v(-0.43, 0.075, -0.075), v(-0.22, 0.125, -0.1), v(0, 0.13, -0.165), v(0.22, 0.125, -0.1), v(0.43, 0.075, -0.075)]);
  const bag = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const m = new THREE.Mesh(geometry, material);
    bag.add(m);
    return m;
  };
  add(new THREE.TubeGeometry(path, 40, 0.092, 20), cloth);
  for (const s of [0, 1]) add(new THREE.SphereGeometry(0.092, 20, 14), cloth).position.copy(path.getPoint(s));
  for (const s of [0.14, 0.86]) {
    const ring = add(new THREE.TorusGeometry(0.094, 0.008, 8, 28), strap);
    ring.position.copy(path.getPoint(s));
    ring.quaternion.setFromUnitVectors(v(0, 0, 1), path.getTangent(s));
  }
  k.group.add(bag);
  const [l, r, spine] = ["LeftArm", "RightArm", "Spine2"].map((b) => scene.getObjectByName(`mixamorig${b}`)!);
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  const across = new THREE.Vector3();
  const up = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  return {
    update() {
      scene.updateMatrixWorld(true);
      l.getWorldPosition(L);
      r.getWorldPosition(R);
      across.subVectors(L, R).normalize();
      spine.getWorldPosition(up);
      bag.position.addVectors(L, R).multiplyScalar(0.5);
      up.subVectors(bag.position, up);
      ahead.crossVectors(across, up).normalize();
      up.crossVectors(ahead, across);
      bag.quaternion.setFromRotationMatrix(basis.makeBasis(across, up, ahead));
    },
    dispose() {
      k.dispose();
      cloth.dispose();
      strap.dispose();
    },
  };
}

const BALL = 0.15;
/** A ball held in both hands, thrown up at a mark on the wall and caught, and the mark. */
export function attachWallBall(scene: THREE.Group, exercise: Exercise, pose: (t: number) => void, time: () => number): Moving {
  const k = kit(scene);
  const leather = new THREE.MeshStandardMaterial({ color: "#2f3437", roughness: 0.85 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL, 32, 24), leather);
  k.group.add(ball);
  const { from, to, top } = exercise.flight!;
  const front = exercise.scenery?.kind === "wall" ? exercise.scenery.front : 0.8;
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.16, 40), new THREE.MeshStandardMaterial({ color: "#c2603f", roughness: 0.8, side: THREE.DoubleSide }));
  mark.position.set(0, top, front - 0.004);
  k.group.add(mark);
  const grips = gripPoints(scene, "sloper");
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  const between = (out: THREE.Vector3) => {
    grips?.(L, R);
    return out.addVectors(L, R).multiplyScalar(0.5);
  };
  // where it leaves the hands and comes back to them, and when it is at the mark: it rises and falls alike
  pose(from);
  const start = between(new THREE.Vector3());
  pose(to % 1);
  const end = between(new THREE.Vector3());
  const touch = v(0, top, front - BALL);
  const [rise, fall] = [Math.sqrt(top - start.y), Math.sqrt(top - end.y)];
  const peak = from + ((to - from) * rise) / (rise + fall);
  return {
    update() {
      const t = time() % 1;
      if (t <= from || t >= to) {
        between(ball.position);
        return;
      }
      const up = t < peak;
      const u = up ? (peak - t) / (peak - from) : (t - peak) / (to - peak); // 0 at the mark, 1 in the hands
      ball.position.lerpVectors(touch, up ? start : end, u);
      ball.position.y = top - (top - (up ? start : end).y) * u * u;
    },
    dispose() {
      k.dispose();
      leather.dispose();
      (mark.material as THREE.Material).dispose();
    },
  };
}

const ENDS = 2.6;
/** Lines across a strip of floor, going by as the figure travels. */
export function attachLane(scene: THREE.Group, lane: NonNullable<Exercise["lane"]>, time: () => number): Moving {
  const g = new THREE.Group();
  const paint = new THREE.MeshBasicMaterial({ color: "#b9b2a8", side: THREE.DoubleSide });
  const line = new THREE.PlaneGeometry(1, 1);
  const lay = (w: number, d: number, x = 0) => {
    const m = new THREE.Mesh(line, paint);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(w, d, 1);
    m.position.set(x, 0.002, 0);
    g.add(m);
    return m;
  };
  for (const x of [-0.7, 0.7]) lay(0.025, 2 * ENDS, x);
  const count = Math.floor((2 * ENDS) / lane.every) + 1;
  const across = Array.from({ length: count }, () => lay(1.4, 0.025));
  scene.add(g);
  const { travel } = lane;
  return {
    update() {
      const gone = goneBy(travel, time());
      across.forEach((m, n) => {
        const z = THREE.MathUtils.euclideanModulo(n * lane.every - gone, count * lane.every) - (count * lane.every) / 2;
        m.position.z = z;
        m.scale.x = 1.4 * THREE.MathUtils.clamp((ENDS - Math.abs(z)) / 0.3, 1e-3, 1); // drawn in and out at the ends
      });
    },
    dispose() {
      g.removeFromParent();
      line.dispose();
      paint.dispose();
    },
  };
}
