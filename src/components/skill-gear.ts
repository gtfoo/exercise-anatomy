import * as THREE from "three";
import type { Exercise } from "@/lib/exercises/types";
import { held } from "./grip";
import { kit, type Moving } from "./gym-machine";

type Apparatus = Extract<NonNullable<Exercise["scenery"]>, { kind: "apparatus" }>;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const RING = 0.09; // a ring's radius, to the middle of its wood
const APART = 0.25; // half the space between the straps (tools/myo/designed_clip.py's RING_OUT)

/** Gymnastic rings in the hands, an upright pole, a bar running front to back, or the bar that holds the ankles down: measures from tools/myo/designed_clip.py. */
export function attachApparatus(scene: THREE.Group, spec: Apparatus): Moving {
  const k = kit(scene);
  const { box, tube, rod, span, pad, steel } = k;
  const extra: THREE.Material[] = [];
  let move = () => {};
  if (spec.gear === "rings") {
    const wood = new THREE.MeshStandardMaterial({ color: "#b08d62", roughness: 0.7 });
    const web = new THREE.MeshStandardMaterial({ color: "#8d867c", roughness: 0.95 });
    extra.push(wood, web);
    tube(v(-1.5, spec.top, 0), v(1.5, spec.top, 0), 0.025);
    for (const x of [-1.5, 1.5]) tube(v(x, 0, 0), v(x, spec.top, 0), 0.022);
    const parts = (["Left", "Right"] as const).map((side) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(RING, 0.014, 14, 48), wood);
      k.group.add(ring);
      return { hand: scene.getObjectByName(`mixamorig${side}Hand`)!, grip: held(side, "bar"), from: v(side === "Left" ? APART : -APART, spec.top, 0), ring, strap: rod(0.009, web) };
    });
    const turn = new THREE.Quaternion();
    const face = new THREE.Matrix4();
    move = () => {
      scene.updateMatrixWorld(true);
      for (const { hand, grip, from, ring, strap } of parts) {
        const at = hand.localToWorld(grip.point.clone());
        const up = from.clone().sub(at).normalize();
        // the ring hangs in line with its strap, and is turned to the hand that holds the bottom of it
        const across = grip.axis.clone().applyQuaternion(hand.getWorldQuaternion(turn));
        across.addScaledVector(up, -across.dot(up)).normalize();
        ring.position.copy(at).addScaledVector(up, RING);
        ring.quaternion.setFromRotationMatrix(face.makeBasis(across, up, across.clone().cross(up)));
        span(strap, at.clone().addScaledVector(up, 2 * RING), from);
      }
    };
  } else if (spec.gear === "pole") {
    const [x, z] = spec.at;
    tube(v(x, 0, z), v(x, spec.height, z), 0.017);
    box([0.5, 0.02, 0.5], [x, 0.01, z], 0, steel);
  } else if (spec.gear === "bar") {
    // a pull-up bar seen from its end: it runs from front to back
    tube(v(0, spec.height, -1.0), v(0, spec.height, 1.0), 0.016);
    for (const z of [-1.0, 1.0]) tube(v(0, 0, z), v(0, spec.height, z), 0.022);
  } else {
    const [y, z] = spec.at;
    const roll = tube(v(-0.24, y, z), v(0.24, y, z), 0.045, pad);
    roll.name = "ankle-pad";
    for (const x of [-0.3, 0.3]) {
      tube(v(x, 0.01, z), v(x, y, z), 0.016);
      tube(v(x, 0.015, z - 0.2), v(x, 0.015, z + 0.2), 0.016);
    }
    tube(v(-0.3, y, z), v(0.3, y, z), 0.014);
  }
  return {
    update: () => move(),
    dispose() {
      k.dispose();
      for (const m of extra) m.dispose();
    },
  };
}
