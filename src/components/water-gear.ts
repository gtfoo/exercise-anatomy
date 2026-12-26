import * as THREE from "three";
import { gripPoints, PADDLE_GRIPS } from "./grip";

/**
 * What the water sports hold and ride (tools/myo/designed_clip.py's water sports section, whose numbers these are):
 * placed each frame from the hands or the feet, as NativeFigure's barbell is.
 */
export type Gear = { update: () => void; dispose: () => void };

const UP = new THREE.Vector3(0, 1, 0);

/** Meshes in a group in the scene, and how to be rid of them. */
function kit(scene: THREE.Group) {
  const g = new THREE.Group();
  scene.add(g);
  const paint = (color: string, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...more });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = g) => {
    const m = new THREE.Mesh(geometry, material);
    parent.add(m);
    return m;
  };
  const dispose = () => {
    g.removeFromParent();
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
  };
  return { g, paint, add, dispose };
}

/** A unit cylinder stretched from a to b. */
function span(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const d = b.clone().sub(a);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(r, d.length(), r);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
}
const rod = () => new THREE.CylinderGeometry(1, 1, 1, 12);

/** A single-bladed paddle, `length` from the grip the left hand covers to the blade's tip, through the right hand. */
export function attachPaddle(scene: THREE.Group, length: number): Gear {
  const { g, paint, add, dispose } = kit(scene);
  const dark = paint("#2b2b2b", { metalness: 0.2 });
  const NECK = 0.09; // narrow where it comes out between the upper hand's fingers
  const neck = add(new THREE.CylinderGeometry(0.006, 0.015, NECK, 12), dark);
  neck.position.y = -NECK / 2;
  const shaft = add(new THREE.CylinderGeometry(0.015, 0.015, length - 0.35 - NECK, 12), dark);
  shaft.position.y = -NECK - (length - 0.35 - NECK) / 2;
  const cross = add(new THREE.CylinderGeometry(0.016, 0.016, 0.11, 12), dark);
  cross.rotation.set(0, -0.7, Math.PI / 2); // the grip across its top, the way the hand is turned on it (PADDLE_HANDS)
  const blade = add(new THREE.CircleGeometry(1, 32), paint("#e0a030", { side: THREE.DoubleSide }));
  blade.scale.set(0.095, 0.22, 1);
  blade.position.y = -length + 0.22;
  const grips = gripPoints(scene, PADDLE_GRIPS);
  const [L, R, x, y, z] = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  const basis = new THREE.Matrix4();
  return {
    update() {
      if (!grips) return;
      grips(L, R);
      y.subVectors(L, R).normalize();
      x.set(1, 0, 0).addScaledVector(y, -y.x).normalize(); // the blade's face to the bow
      z.crossVectors(x, y);
      g.position.copy(L);
      g.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
    },
    dispose,
  };
}

/** A pair of sculls, each from its hand out through its rowlock, and the sliding seat under the hips. */
export function attachOars(scene: THREE.Group, lock: readonly [number, number, number]): Gear {
  const { g, paint, add, dispose } = kit(scene);
  const LENGTH = 2.75;
  const oars = [1, -1].map((side) => {
    const oar = new THREE.Group();
    g.add(oar);
    const shaft = add(rod(), paint("#2b2b2b"), oar);
    shaft.scale.set(0.018, LENGTH, 0.018);
    shaft.position.y = LENGTH / 2 - 0.07;
    const blade = add(new THREE.BoxGeometry(0.2, 0.44, 0.012), paint("#c8452f"), oar);
    blade.position.y = LENGTH - 0.29;
    return { oar, lock: new THREE.Vector3(side * lock[0], lock[1], lock[2]) };
  });
  const seat = add(new THREE.BoxGeometry(0.3, 0.03, 0.22), paint("#2b2826"));
  const hips = scene.getObjectByName("mixamorigHips");
  const grips = gripPoints(scene);
  const [L, R, x, y, z] = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  const basis = new THREE.Matrix4();
  return {
    update() {
      if (!grips) return;
      grips(L, R);
      oars.forEach(({ oar, lock: at }, i) => {
        const hand = i ? R : L;
        y.subVectors(at, hand).normalize();
        x.copy(UP).addScaledVector(y, -y.y).normalize(); // the blade upright
        z.crossVectors(x, y);
        oar.position.copy(hand);
        oar.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
      });
      if (hips) {
        hips.getWorldPosition(x);
        seat.position.set(0, 0.5, x.z - 0.02);
      }
    },
    dispose,
  };
}

/** A tow handle in both hands and its rope away to the boat at `to`; and for a skier, a ski under each foot. */
export function attachTow(scene: THREE.Group, to: readonly [number, number, number], skis: boolean): Gear {
  const { g, paint, add, dispose } = kit(scene);
  const black = paint("#222222");
  const bar = add(rod(), black);
  const cord = paint("#d9b13a");
  const ropes = [0, 1, 2].map(() => add(rod(), cord));
  const boat = new THREE.Vector3(...to);
  const feet = skis ? ["Left", "Right"].map((side) => scene.getObjectByName(`mixamorig${side}Foot`)) : [];
  const planks = feet.map(() => {
    const p = new THREE.Group();
    g.add(p);
    const red = paint("#c8452f");
    add(new THREE.BoxGeometry(0.15, 0.018, 1.45), red, p).position.set(0, 0.009, 0.06);
    const tip = add(new THREE.BoxGeometry(0.15, 0.018, 0.2), red, p);
    tip.position.set(0, 0.045, 0.87);
    tip.rotation.x = -0.4;
    add(new THREE.BoxGeometry(0.13, 0.04, 0.28), black, p).position.set(0, 0.03, 0.02);
    return p;
  });
  // the Mixamo foot bone's own axes and the floor under the boot, as for the snow skis (NativeFigure's attachProps)
  const sole = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.632, 0.775), new THREE.Vector3(0, 0.775, 0.632)));
  const grips = gripPoints(scene);
  const [L, R, a, b, c] = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  return {
    update() {
      if (!grips) return;
      grips(L, R);
      a.subVectors(L, R).normalize();
      L.addScaledVector(a, 0.06);
      R.addScaledVector(a, -0.06);
      span(bar, R, L, 0.0155);
      b.addVectors(L, R).multiplyScalar(0.5);
      c.subVectors(boat, b).normalize().multiplyScalar(0.4).add(b); // where the handle's two cords meet
      span(ropes[0], L, c, 0.005);
      span(ropes[1], R, c, 0.005);
      span(ropes[2], c, boat, 0.006);
      feet.forEach((foot, i) => {
        if (!foot) return;
        foot.localToWorld(planks[i].position.set(0, 0.066, -0.034));
        foot.getWorldQuaternion(planks[i].quaternion).multiply(sole);
      });
    },
    dispose,
  };
}

/** A sail on its mast, hung from the boom in the hands: the mast from its foot on the board to the boom's front end. */
export function attachSail(scene: THREE.Group, foot: readonly [number, number, number]): Gear {
  const { paint, add, dispose, g } = kit(scene);
  const dark = paint("#2b2b2b");
  const mast = add(rod(), dark);
  const booms = [0, 1].map(() => add(rod(), dark));
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9 * 3), 3));
  cloth.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
  // translucent and writing no depth, so it never hides a muscle
  const sail = add(cloth, paint("#e6603a", { transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  sail.renderOrder = 12;
  sail.frustumCulled = false;
  g.renderOrder = 12;
  const at = new THREE.Vector3(...foot);
  const grips = gripPoints(scene);
  const [L, R, along, front, back, up] = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3());
  return {
    update() {
      if (!grips) return;
      grips(L, R);
      along.subVectors(L, R).normalize();
      front.copy(L).addScaledVector(along, 0.3);
      back.copy(R).addScaledVector(along, -0.85);
      span(booms[0], back, front, 0.0155);
      up.subVectors(front, at).normalize();
      const top = at.clone().addScaledVector(up, 3.9);
      span(mast, at, top, 0.02);
      const p = cloth.getAttribute("position") as THREE.BufferAttribute;
      const points = [at.clone().addScaledVector(up, 0.12), at.clone().addScaledVector(up, 0.4).addScaledVector(along, -1.0), back, at.clone().addScaledVector(up, 2.7).addScaledVector(along, -1.0), at.clone().addScaledVector(up, 3.6).addScaledVector(along, -0.45), top];
      points.forEach((v, i) => p.setXYZ(i, v.x, v.y, v.z));
      p.needsUpdate = true;
      cloth.computeVertexNormals();
      span(booms[1], front.clone().addScaledVector(up, 0.03), front.clone().addScaledVector(up, -0.03), 0.032); // the boom's head round the mast
    },
    dispose,
  };
}

/** A board's outline, nose to +y: `square` 0 for a pointed nose, 1 for one as round as the tail. */
function outline(length: number, width: number, square: number): THREE.Shape {
  const [l, w] = [length / 2, width / 2];
  const s = new THREE.Shape();
  s.moveTo(0, l);
  s.bezierCurveTo(w * (0.35 + 0.65 * square), l * (0.92 + 0.08 * square), w, l * 0.55, w, 0);
  s.bezierCurveTo(w, -l * 0.6, w * 0.8, -l, 0, -l);
  s.bezierCurveTo(-w * 0.8, -l, -w, -l * 0.6, -w, 0);
  s.bezierCurveTo(-w, l * 0.55, -w * (0.35 + 0.65 * square), l * (0.92 + 0.08 * square), 0, l);
  return s;
}

/** A board lying flat, its deck at y = 0 and its nose to +z. */
export function boardGeometry(length: number, width: number, thick: number, square: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(outline(length, width, square), { depth: thick, bevelEnabled: false, curveSegments: 24 });
  geo.rotateX(Math.PI / 2); // the nose to +z, the thickness down from the deck
  return geo;
}
