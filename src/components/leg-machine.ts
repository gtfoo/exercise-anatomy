import * as THREE from "three";
import type { Exercise } from "@/lib/exercises/types";

type Spec = Extract<NonNullable<Exercise["scenery"]>, { kind: "leg-machine" }>;
type V = [number, number, number];

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
/** From the hip joints to the skin behind them, on a back pad, and under them, on a seat (tools/myo/designed_clip.py's gym). */
const BEHIND = 0.115;
const UNDER = 0.1;
const ROLLER = 0.045;
/** From the shin's bone, 7 cm above the ankle, to the middle of the roller on its front or behind it. */
const SHIN = { extension: 0.093, curl: 0.09 };
const LEVER = 0.27;
/** From the ankles to the plate's face, along the sled. */
const SOLE = 0.07;
const SLED = new THREE.Vector3(0, 1, 1).normalize();
const TOES = new THREE.Vector3(0, 1, -1).normalize();

/**
 * A leg machine: its seat, back pad and handles where the exercise says, and the lever or the sled where the legs have
 * it each frame, so that it is always against the shins or the soles.
 */
export function attachLegMachine(scene: THREE.Group, spec: Spec): { update: () => void; dispose: () => void } {
  const steel = new THREE.MeshStandardMaterial({ color: "#5a5652", roughness: 0.45, metalness: 0.6 });
  const pad = new THREE.MeshStandardMaterial({ color: "#d9d4cc", roughness: 0.95 });
  const g = new THREE.Group();
  const box = (size: V, at: V, turn = 0, material: THREE.Material = pad) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    m.position.set(...at);
    m.rotation.x = turn;
    g.add(m);
    return m;
  };
  /** A rod of unit length, to be stretched between two points. */
  const rod = (r: number, material: THREE.Material = steel) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 20), material);
    g.add(m);
    return m;
  };
  const dir = new THREE.Vector3();
  const span = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
    dir.subVectors(b, a);
    m.scale.y = dir.length();
    m.position.addVectors(a, b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(Y, dir.normalize());
  };
  const tube = (a: V, b: V, r = 0.02) => span(rod(r), new THREE.Vector3(...a), new THREE.Vector3(...b));

  // the seat under the hips, and the back pad behind them, meeting where their faces do
  const [hy, hz] = spec.hips;
  const press = spec.moves === "press";
  const top = hy - UNDER;
  const a = (spec.tilt * Math.PI) / 180;
  const corner = hz - BEHIND * Math.sin(a) - ((BEHIND * Math.cos(a) - UNDER) / Math.sin(a)) * Math.cos(a);
  const front = press ? hz + 0.1 : hz + 0.32;
  box([0.36, 0.06, front - corner], [0, top - 0.03, (front + corner) / 2]);
  const long = 0.74;
  box([0.34, 0.06, long], [0, top + (long / 2) * Math.sin(a) - 0.03 * Math.cos(a), corner - (long / 2) * Math.cos(a) - 0.03 * Math.sin(a)], a);
  const behind = corner - long * 0.6 * Math.cos(a) - 0.04;
  tube([0, top - 0.05, (front + corner) / 2], [0, 0.02, (front + corner) / 2], 0.03);
  tube([0, top + long * 0.6 * Math.sin(a) - 0.05, behind], [0, 0.02, behind], 0.025);
  tube([0, 0.02, behind], [0, 0.02, front], 0.025);
  for (const z of [behind, front]) tube([-0.24, 0.02, z], [0.24, 0.02, z], 0.022);
  // a handle for each hand, on a post from under the seat
  const along = new THREE.Vector3(...spec.along).normalize();
  for (const side of [1, -1]) {
    const at = new THREE.Vector3(side * spec.grip[0], spec.grip[1], spec.grip[2]);
    const low = at.clone().addScaledVector(along, -0.075);
    span(rod(0.015), low, at.clone().addScaledVector(along, 0.075));
    tube([low.x, low.y, low.z], [side * 0.15, top - 0.05, THREE.MathUtils.clamp(low.z, corner + 0.03, front - 0.03)], 0.012);
  }

  const bone = (name: string) => scene.getObjectByName(`mixamorig${name}`);
  const between = (name: string) => {
    const [l, r] = [bone(`Left${name}`), bone(`Right${name}`)];
    const other = new THREE.Vector3();
    return (out: THREE.Vector3) => {
      if (l && r) l.getWorldPosition(out).add(r.getWorldPosition(other)).multiplyScalar(0.5);
      return out;
    };
  };
  const ankles = between("Foot");
  const knees = between("Leg");
  const ankle = new THREE.Vector3();
  const knee = new THREE.Vector3();
  let move: () => void;
  if (press) {
    const foot = new THREE.Vector3(0, hy, hz);
    const rail = (x: number, s: number) => foot.clone().addScaledVector(SLED, s).addScaledVector(TOES, -0.2).setX(x);
    for (const x of [-0.36, 0.36]) {
      const [lo, hi] = [rail(x, 0.35), rail(x, 1.2)];
      span(rod(0.022), lo, hi);
      for (const p of [lo, hi]) tube([x, p.y, p.z], [x, 0.02, p.z], 0.022);
      tube([x, 0.02, lo.z], [x, 0.02, hi.z], 0.022);
    }
    const sled = new THREE.Group();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, at: V, across = false) => {
      const m = new THREE.Mesh(geometry, material);
      m.position.set(...at);
      if (across) m.rotation.z = Math.PI / 2;
      sled.add(m);
    };
    // its own y out along the sled, its z toward the heels
    add(new THREE.BoxGeometry(0.62, 0.03, 0.44), pad, [0, 0.015, 0]);
    add(new THREE.CylinderGeometry(0.02, 0.02, 1.12, 16), steel, [0, 0.16, 0.1], true);
    for (const x of [-0.2, 0.2]) add(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 16), steel, [x, 0.09, 0.1]);
    for (const x of [-0.47, 0.47]) add(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 32), steel, [x, 0.16, 0.1], true);
    sled.quaternion.setFromUnitVectors(Y, SLED);
    g.add(sled);
    move = () => sled.position.copy(ankles(ankle)).addScaledVector(SLED, SOLE).addScaledVector(TOES, 0.05);
  } else {
    const roller = rod(ROLLER, pad);
    roller.scale.y = 0.5;
    roller.quaternion.setFromUnitVectors(Y, X);
    const lever = rod(0.018);
    const hub = rod(0.035);
    const axle = rod(0.014);
    const frame = rod(0.02);
    if (spec.moves === "curl") {
      // a pad over the thighs keeps them down
      const over = rod(0.05, pad);
      over.scale.y = 0.44;
      over.position.set(0, hy + 0.118, hz + 0.27);
      over.quaternion.copy(roller.quaternion);
      for (const x of [-0.25, 0.25]) tube([x, hy + 0.118, hz + 0.27], [x, top - 0.05, hz + 0.24], 0.014);
      tube([-0.25, hy + 0.118, hz + 0.27], [0.25, hy + 0.118, hz + 0.27], 0.014);
      tube([-0.25, top - 0.05, hz + 0.24], [0.25, top - 0.05, hz + 0.24], 0.014);
    }
    const shin = new THREE.Vector3();
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    move = () => {
      ankles(ankle);
      knees(knee);
      shin.subVectors(knee, ankle).setX(0).normalize();
      const side = spec.moves === "extension" ? 1 : -1;
      p.copy(ankle).addScaledVector(shin, 0.07);
      p.y -= side * shin.z * SHIN[spec.moves as "extension" | "curl"];
      p.z += side * shin.y * SHIN[spec.moves as "extension" | "curl"];
      roller.position.copy(p).setX(0);
      span(axle, p.clone().setX(-LEVER), p.clone().setX(0.25));
      span(lever, p.setX(-LEVER), q.copy(knee).setX(-LEVER));
      span(hub, q.setX(-LEVER - 0.03), p.copy(q).setX(-LEVER + 0.03));
      span(frame, q.setX(-LEVER), p.set(-LEVER * 0.6, top - 0.05, front - 0.04));
    };
  }
  scene.add(g);
  move();
  return {
    update: move,
    dispose() {
      g.removeFromParent();
      g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      steel.dispose();
      pad.dispose();
    },
  };
}
