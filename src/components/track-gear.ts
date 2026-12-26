import * as THREE from "three";
import type { Exercise } from "@/lib/exercises/types";
import { kit, type Moving } from "./gym-machine";

type Track = Extract<NonNullable<Exercise["scenery"]>, { kind: "track" }>;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** How far a thing has gone by at a time of the cycle. */
export function goneBy(travel: Track["travel"], time: number): number {
  const t = time % 1;
  const i = Math.max(1, travel.findIndex(([at]) => at >= t));
  const [[a, from], [b, to]] = [travel[i - 1], travel[i]];
  return from + ((to - from) * (t - a)) / (b - a);
}

/** A rope, monkey bars, a beam or a ladder going by a figure that is kept in view: measures from tools/myo/designed_clip.py. */
export function attachTrack(scene: THREE.Group, track: Track, time: () => number): Moving {
  const k = kit(scene);
  const { box, tube, steel, pad } = k;
  const wood = new THREE.MeshStandardMaterial({ color: "#b08d62", roughness: 0.8 });
  const hemp = new THREE.MeshStandardMaterial({ color: "#a38f6d", roughness: 0.95 });
  const { every, travel, gear } = track;
  /** `count` marks from `from` on, `every` apart along `way`, moving back along it and round again. */
  const marks = (make: () => THREE.Mesh, from: THREE.Vector3, way: THREE.Vector3, count: number, phase = 0) => {
    const all = Array.from({ length: count }, make);
    return () => {
      const gone = goneBy(travel, time());
      all.forEach((m, i) => m.position.copy(from).addScaledVector(way, THREE.MathUtils.euclideanModulo(i * every + phase - gone, count * every)));
    };
  };
  let move = () => {};
  if (gear === "rope") {
    const [low, high] = [0.02, 3.3];
    tube(v(0, low, 0), v(0, high, 0), 0.016, hemp);
    tube(v(-0.5, high, 0), v(0.5, high, 0), 0.03);
    const band = () => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0172, 0.0172, 0.05, 20), pad);
      k.group.add(m);
      return m;
    };
    move = marks(band, v(0, 0.05, 0), v(0, 1, 0), Math.floor((high - 0.1) / every), 0.1);
  } else if (gear === "rungs") {
    const [y, far, half] = [2.35, 1.76, 0.4];
    for (const x of [-half, half]) {
      tube(v(x, y, -far), v(x, y, far), 0.025);
      for (const z of [-far, far]) tube(v(x, 0, z), v(x, y, z), 0.03);
    }
    // the right hand takes a rung at `reach` as the cycle starts
    const reach = 0.1856;
    const count = Math.round((2 * far) / every);
    const start = -far;
    move = marks(() => tube(v(-half, y, 0), v(half, y, 0), 0.0175), v(0, y, start), v(0, 0, 1), count, THREE.MathUtils.euclideanModulo(reach - start, every));
  } else if (gear === "beam") {
    const [top, far] = [0.3, 2.4];
    box([0.1, 0.12, 2 * far], [0, top - 0.06, 0], 0, wood);
    for (const z of [-far + 0.25, far - 0.25]) {
      box([0.06, top - 0.12, 0.06], [0, (top - 0.12) / 2, z], 0, steel);
      box([0.6, 0.03, 0.08], [0, 0.015, z], 0, steel);
    }
    move = marks(() => box([0.102, 0.122, 0.02], [0, top - 0.06, 0], 0, pad), v(0, top - 0.06, -far), v(0, 0, 1), Math.floor((2 * far) / every));
  } else {
    // rungs down a frame that slopes 40 degrees from level, the feet's middle rung at `foot` over the floor
    const a = (40 * Math.PI) / 180;
    const [foot, half] = [0.4, 0.31];
    const way = v(0, Math.sin(a), Math.cos(a));
    const on = (s: number, x = 0) => v(x, foot, 0).addScaledVector(way, s);
    const [low, high] = [-0.5, 1.74];
    for (const x of [-half, half]) {
      tube(on(low, x), on(high, x), 0.032);
      tube(on(high - 0.1, x), v(x, 0.03, on(high - 0.1).z + 0.12), 0.03);
      tube(v(x, 0.03, on(low).z), v(x, 0.03, on(high).z + 0.12), 0.03);
    }
    for (const s of [low, high]) tube(on(s, -half), on(s, half), 0.034);
    // the right foot and the left hand take theirs at `reach` past their middles as the cycle starts
    const reach = every * 0.58;
    move = marks(() => tube(v(-half, 0, 0), v(half, 0, 0), 0.0175), on(low), way, Math.round((high - low) / every), THREE.MathUtils.euclideanModulo(reach - low, every));
  }
  return {
    update: () => move(),
    dispose() {
      k.dispose();
      wood.dispose();
      hemp.dispose();
    },
  };
}
