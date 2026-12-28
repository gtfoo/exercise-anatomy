"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Exercise } from "@/lib/exercises/types";
import { useViewer } from "@/lib/store";
import { bindMaterials, paintMaterials, partView, viewFor, type FigureMaterials } from "./figureMaterials";
import { nerveOf } from "@/lib/nerves";
import hashes from "@/lib/model-hashes.json";
import grips from "@/lib/grips.json";
import { gripPoints, held, handleApex, holdEquipment, placeInHand, type Hold as Grip } from "./grip";
import { attachOars, attachPaddle, attachSail, attachTow, boardGeometry } from "./water-gear";
import { attachGymMachine, attachRope } from "./gym-machine";
import { attachLane, attachSandbag, attachWallBall } from "./hyrox-gear";
import { attachTrack } from "./track-gear";
import { attachApparatus } from "./skill-gear";
import { attachLegMachine } from "./leg-machine";
import { kneecaps } from "./kneecap";
import { veil } from "./veil";

/**
 * The droplet serves /models/* with a one-day cache and the filenames never
 * change, so every URL carries a content hash (scripts/hash-models.mjs, run
 * before dev and build): a re-converted clip is a new URL, not a stale hit.
 */
export function versioned(path: string): string {
  const h = (hashes as Record<string, string>)[path];
  return h ? `${path}?v=${h}` : path;
}

/**
 * The écorché bound to a Mixamo skeleton (tools/blender/build_mixamo_rig.py),
 * playing a clip converted onto that skeleton (tools/blender/convert_clip.py).
 * The clip file holds only bones and one animation; its tracks are named by
 * bone, and the mixer binds them onto the figure's bones by name. No
 * retargeting happens here: a mixer scrubs the clip to the transport's t.
 */
export const FIGURE_URL = "/models/figure-mixamo.glb";

type Live = {
  materials: FigureMaterials;
  mixer: THREE.AnimationMixer;
  action: THREE.AnimationAction;
  duration: number;
  barbell?: Barbell;
  machine?: Barbell;
  lane?: Barbell;
  grip: Grip;
  patellae: () => void;
};

type Barbell = { update: () => void; dispose: () => void };

/**
 * A barbell drawn between the hands: not parented to either, because a
 * clean or a snatch turns the hands over, but placed each frame at their
 * midpoint and pointed from one to the other, so it stays in both palms.
 */
function attachBarbell(scene: THREE.Group, crossed = false): Barbell {
  const steel = new THREE.MeshStandardMaterial({
    color: "#4a4744",
    roughness: 0.5,
    metalness: 0.6,
  });
  const g = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 2.0, 16), steel);
  bar.rotation.z = Math.PI / 2;
  g.add(bar);
  for (const x of [-0.82, 0.82]) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.045, 32), steel);
    plate.rotation.z = Math.PI / 2;
    plate.position.x = x;
    g.add(plate);
  }
  scene.add(g);
  const grips = gripPoints(scene, crossed ? "draped" : "bar");
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const X = new THREE.Vector3(1, 0, 0);
  return {
    update() {
      if (!grips) return;
      grips(L, R);
      g.position.copy(L).add(R).multiplyScalar(0.5);
      g.quaternion.setFromUnitVectors(X, dir.copy(R).sub(L).normalize());
    },
    dispose() {
      g.removeFromParent();
      steel.dispose();
    },
  };
}

/**
 * A kayak paddle: a 2.2 m shaft between the hands, placed each frame at their
 * midpoint (the grip is centred) and pointed from one to the other, with a
 * blade at each end whose face is kept square to the boat's travel (+z), as on
 * an unfeathered paddle.
 */
function attachKayakPaddle(scene: THREE.Group): Barbell {
  const shaftMat = new THREE.MeshStandardMaterial({ color: "#2b2b2b", roughness: 0.6, metalness: 0.2 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: "#e0a030", roughness: 0.7, side: THREE.DoubleSide });
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.2, 12), shaftMat);
  shaft.rotation.z = Math.PI / 2;
  g.add(shaft);
  for (const x of [-0.88, 0.88]) {
    const blade = new THREE.Mesh(new THREE.CircleGeometry(1, 32), bladeMat);
    blade.scale.set(0.23, 0.085, 1); // 46 cm by 17 cm, its face the group's local z
    blade.position.x = x;
    g.add(blade);
  }
  scene.add(g);
  const grips = gripPoints(scene, "bar");
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  const x = new THREE.Vector3();
  const y = new THREE.Vector3();
  const z = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  return {
    update() {
      if (!grips) return;
      grips(L, R);
      g.position.copy(L).add(R).multiplyScalar(0.5);
      x.copy(R).sub(L).normalize();
      z.set(0, 0, 1).addScaledVector(x, -x.z);
      if (z.lengthSq() < 1e-6) z.set(0, 1, 0).addScaledVector(x, -x.y);
      z.normalize();
      y.crossVectors(z, x);
      g.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
    },
    dispose() {
      g.removeFromParent();
      shaftMat.dispose();
      bladeMat.dispose();
    },
  };
}

/**
 * A resistance band looped round both thighs just above the knees: a
 * flattened ring placed each frame between the two knees and pointed from
 * one to the other, so it stretches as the feet step apart.
 */
function attachBand(scene: THREE.Group): Barbell {
  const rubber = new THREE.MeshStandardMaterial({ color: "#2f6f8f", roughness: 0.8, metalness: 0 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 10, 48), rubber);
  ring.rotation.x = Math.PI / 2; // the loop lies flat
  const g = new THREE.Group();
  g.add(ring);
  scene.add(g);
  const bones = (["mixamorigLeftUpLeg", "mixamorigLeftLeg", "mixamorigRightUpLeg", "mixamorigRightLeg"] as const).map((n) => scene.getObjectByName(n));
  const HL = new THREE.Vector3();
  const KL = new THREE.Vector3();
  const HR = new THREE.Vector3();
  const KR = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const X = new THREE.Vector3(1, 0, 0);
  const ABOVE_KNEE = 0.08;
  const THIGH_HALF = 0.075; // half the thigh's depth: the loop reaches round the front and back
  return {
    update() {
      if (bones.some((b) => !b)) return;
      scene.updateMatrixWorld(true);
      bones[0]!.getWorldPosition(HL);
      bones[1]!.getWorldPosition(KL);
      bones[2]!.getWorldPosition(HR);
      bones[3]!.getWorldPosition(KR);
      KL.add(dir.copy(HL).sub(KL).normalize().multiplyScalar(ABOVE_KNEE));
      KR.add(dir.copy(HR).sub(KR).normalize().multiplyScalar(ABOVE_KNEE));
      g.position.copy(KL).add(KR).multiplyScalar(0.5);
      dir.copy(KR).sub(KL);
      const half = dir.length() / 2 + THIGH_HALF;
      g.quaternion.setFromUnitVectors(X, dir.normalize());
      g.scale.set(half, 1, THIGH_HALF);
    },
    dispose() {
      g.removeFromParent();
      rubber.dispose();
    },
  };
}

/**
 * An ab wheel: a wheel on an axle with a grip either side, placed each frame
 * at the hands' midpoint and pointed from one to the other, spun by how far
 * it has travelled along z (tools/myo/designed_clip.py's WHEEL_R and
 * ROLL_HANDS). The hub's spokes are there to show it rolling.
 */
function attachWheel(scene: THREE.Group): Barbell {
  const R = 0.1;
  const steel = new THREE.MeshStandardMaterial({ color: "#8d8983", roughness: 0.45, metalness: 0.5 });
  const rubber = new THREE.MeshStandardMaterial({ color: "#2b2b2b", roughness: 0.9, metalness: 0 });
  const g = new THREE.Group();
  const spin = new THREE.Group(); // turned about the axle, so the spin never swings it
  const along = (radius: number, length: number, x: number, mat: THREE.Material, to: THREE.Object3D) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 32), mat);
    m.rotation.z = Math.PI / 2; // the cylinder's length along x, the axle
    m.position.x = x;
    to.add(m);
  };
  along(0.008, 0.4, 0, steel, g); // the axle
  for (const side of [-1, 1]) {
    along(0.016, 0.13, side * 0.127, rubber, g); // the grip the hand closes on, as thick as the fingers were fitted to
    along(0.021, 0.006, side * 0.194, rubber, g); // its end stop
  }
  along(R, 0.045, 0, rubber, spin);
  along(0.03, 0.054, 0, steel, spin); // the hub
  for (let k = 0; k < 3; k++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.049, 0.15, 0.014), steel);
    spoke.rotation.x = (k * Math.PI) / 3;
    spin.add(spoke);
  }
  g.add(spin);
  scene.add(g);
  const grips = gripPoints(scene);
  const L = new THREE.Vector3();
  const Rv = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const X = new THREE.Vector3(1, 0, 0);
  return {
    update() {
      if (!grips) return;
      grips(L, Rv);
      g.position.copy(L).add(Rv).multiplyScalar(0.5);
      g.quaternion.setFromUnitVectors(X, dir.copy(L).sub(Rv).normalize());
      spin.rotation.x = g.position.z / R; // rolls as it travels
    },
    dispose() {
      g.removeFromParent();
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      steel.dispose();
      rubber.dispose();
    },
  };
}

type CableScenery = Extract<NonNullable<Exercise["scenery"]>, { kind: "cable" }>;

const Y_AXIS = new THREE.Vector3(0, 1, 0);

/** A cylinder one unit tall along y, set to run from a to b. */
function span(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(d.length(), 1e-4);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(Y_AXIS, d.divideScalar(len));
  m.scale.set(1, len, 1);
}

const PLATE = 0.045; // a stack plate's thickness
const STACK = 9; // plates left resting
const LOAD = 4; // plates lifted with the cap
const RATIO = 0.5; // the stack rises half as far as the cable is drawn out, as on most cable stations (2:1); at 1:1 a crossover's plates rose a metre

/**
 * A cable machine's moving parts (tools/myo/designed_clip.py's cable exercises): the handle the hands hold, the
 * cable from it to its pulley and on up the column, and the weight stack, whose top plates rise as the hands draw
 * the cable out (RATIO). Everything is placed from the palms each frame (as the barbell is), so the
 * handle stays in the hands whatever the clip does; the lift is measured against the shortest the cable gets in
 * the cycle, found by sampling the clip once.
 */
function attachCable(scene: THREE.Group, scenery: CableScenery, action: THREE.AnimationAction, mixer: THREE.AnimationMixer, duration: number): Barbell {
  const steel = new THREE.MeshStandardMaterial({ color: "#4a4744", roughness: 0.5, metalness: 0.6 });
  const black = new THREE.MeshStandardMaterial({ color: "#1c1c1c", roughness: 0.6 });
  const iron = new THREE.MeshStandardMaterial({ color: "#2f2d2b", roughness: 0.7, metalness: 0.3 });
  const g = new THREE.Group();
  scene.add(g);
  const geos: THREE.BufferGeometry[] = [];
  const keep = <T extends THREE.BufferGeometry>(geo: T): T => {
    geos.push(geo);
    return geo;
  };
  const tube = (r: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(keep(new THREE.CylinderGeometry(r, r, 1, 10)), mat);
    g.add(m);
    return m;
  };
  const grips = gripPoints(scene);
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  const pulleys = scenery.pulleys.map((p) => new THREE.Vector3(...p.at));
  const two = scenery.attachment === "handles";
  const ankle = scenery.attachment === "ankle";
  // which pulley each cable runs to: with a D-handle in each hand, the one on that hand's side (the right is -x),
  // or the other side's when the cables cross
  const rightHands = (p: THREE.Vector3) => (scenery.crossed ? p.x >= 0 : p.x < 0); // the pulley the right hand takes
  const used = two ? [pulleys.findIndex((p) => rightHands(p)), pulleys.findIndex((p) => !rightHands(p))] : [0];
  const foot = ankle ? scene.getObjectByName("mixamorigRightFoot") : undefined;
  const shin = ankle ? scene.getObjectByName("mixamorigRightLeg") : undefined;
  const A = new THREE.Vector3();
  const K = new THREE.Vector3();

  // the handle's parts
  const rope = scenery.attachment === "rope";
  const bar = scenery.attachment === "bar" ? tube(0.014, steel) : null;
  const legs = rope ? [tube(0.012, black), tube(0.012, black)] : [];
  const inFist = rope ? [tube(0.0125, black), tube(0.0125, black)] : [];
  const knotGeo = keep(new THREE.SphereGeometry(0.024, 12, 8));
  const knots = rope ? [new THREE.Mesh(knotGeo, black), new THREE.Mesh(knotGeo, black)] : [];
  // a D-handle: the grip through the fist along its x, and the strap from its ends to the cable along its y
  const pair = two || scenery.attachment === "v-handle"; // one in each hand, a seated row's two joined at the cable
  const half = pair ? 0.062 : 0.1; // wide enough for the one hand or both
  const strapGeo = keep(new THREE.TorusGeometry(half, 0.006, 8, 24, Math.PI));
  const barGeo = keep(new THREE.CylinderGeometry(0.016, 0.016, 2 * half, 14));
  const dHandle = () => {
    const d = new THREE.Group();
    const strap = new THREE.Mesh(strapGeo, black);
    strap.scale.y = 0.11 / half;
    const hold = new THREE.Mesh(barGeo, steel);
    hold.rotation.z = Math.PI / 2;
    d.add(strap, hold);
    return d;
  };
  const rings = scenery.attachment === "handle" ? [dHandle()] : pair ? [dHandle(), dHandle()] : [];
  const hands = (["Right", "Left"] as const).map((s) => ({ bone: scene.getObjectByName(`mixamorig${s}Hand`)!, axis: held(s).axis }));
  const turned = new THREE.Quaternion();
  // an ankle strap: a cuff round the shin just above the ankle, the cable clipped to its front
  const cuffGeo = keep(new THREE.TorusGeometry(0.05, 0.016, 8, 24));
  const cuff = ankle ? new THREE.Mesh(cuffGeo, black) : null;
  for (const m of [...knots, ...rings, ...(cuff ? [cuff] : [])]) g.add(m);

  // each cable: from the handle to its pulley, and from the column's top down to its lifted plates
  const cables = used.map(() => ({ run: tube(0.004, black), riser: tube(0.004, black) }));
  // each stack: beside its column, on the side away from the figure
  const plateGeo = keep(new THREE.BoxGeometry(0.3, PLATE - 0.004, 0.12));
  const stacks = used.map((i) => {
    const post = scenery.pulleys[i].post;
    const away = new THREE.Vector3(post[0], 0, post[1]);
    if (away.lengthSq() < 1e-4) away.set(0, 0, 1);
    away.normalize();
    const base = new THREE.Vector3(post[0], 0, post[1]).addScaledVector(away, 0.2);
    const top = Math.max(scenery.pulleys[i].at[1] + 0.15, 2.2);
    const s = new THREE.Group();
    s.position.copy(base);
    s.rotation.y = Math.atan2(away.x, away.z);
    for (let k = 0; k < STACK; k++) {
      const plate = new THREE.Mesh(plateGeo, iron);
      plate.position.y = PLATE * (k + 0.5);
      s.add(plate);
    }
    const lifted = new THREE.Group();
    for (let k = 0; k < LOAD; k++) {
      const plate = new THREE.Mesh(plateGeo, iron);
      plate.position.y = PLATE * (STACK + k + 0.5);
      lifted.add(plate);
    }
    s.add(lifted);
    const railGeo = keep(new THREE.CylinderGeometry(0.008, 0.008, top - 0.1, 8));
    for (const x of [-0.12, 0.12]) {
      const rail = new THREE.Mesh(railGeo, steel);
      rail.position.set(x, (top - 0.1) / 2, 0);
      s.add(rail);
    }
    g.add(s);
    return { lifted, base, top, capY: PLATE * (STACK + LOAD) };
  });

  const palms = () => {
    grips!(L, R);
    if (foot && shin) {
      foot.getWorldPosition(A);
      shin.getWorldPosition(K);
      A.addScaledVector(K.sub(A).normalize(), 0.05); // the cuff, up the shin from the ankle
    }
  };
  // where each cable leaves the handle
  const ends = (): THREE.Vector3[] => {
    if (ankle) return [A.clone().addScaledVector(pulleys[0].clone().sub(A).normalize(), 0.05)];
    if (two) return [R.clone(), L.clone()].map((h, c) => h.addScaledVector(pulleys[used[c]].clone().sub(h).normalize(), 0.11));
    const mid = new THREE.Vector3().addVectors(L, R).multiplyScalar(0.5);
    const toward = pulleys[0].clone().sub(mid).normalize();
    if (scenery.attachment === "v-handle" || rope) return [handleApex(scenery.attachment, L, R, pulleys[0], mid)];
    if (scenery.attachment === "handle") return [mid.addScaledVector(toward, 0.11)];
    return [mid];
  };

  // the shortest each cable gets through the cycle: there the stack rests
  const shortest = used.map(() => Infinity);
  if (grips) {
    const n = 48;
    for (let k = 0; k < n; k++) {
      action.time = (k / n) * duration;
      mixer.update(0);
      palms();
      ends().forEach((e, c) => (shortest[c] = Math.min(shortest[c], e.distanceTo(pulleys[used[c]]))));
    }
  }

  const across = new THREE.Vector3();
  const y = new THREE.Vector3();
  const z = new THREE.Vector3();
  const xx = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  return {
    update() {
      if (!grips) return;
      palms();
      const e = ends();
      across.subVectors(L, R).normalize(); // the right palm to the left
      if (bar) span(bar, a.copy(R).addScaledVector(across, -0.4), b.copy(L).addScaledVector(across, 0.4));
      if (legs.length) {
        // through the fist the way the hand holds it, a knot below, and from its top to the cable
        [R, L].forEach((palm, i) => {
          xx.copy(hands[i].axis).applyQuaternion(hands[i].bone.getWorldQuaternion(turned));
          if (xx.dot(a.subVectors(e[0], palm)) < 0) xx.negate();
          a.copy(palm).addScaledVector(xx, -0.07);
          b.copy(palm).addScaledVector(xx, 0.055);
          knots[i].position.copy(a);
          span(inFist[i], a, b);
          span(legs[i], b, e[0]);
        });
      }
      rings.forEach((ring, i) => {
        // the grip as the hand holds it (or along both hands), the strap turned about it toward the cable
        const palm = pair ? (i ? L : R) : a.addVectors(L, R).multiplyScalar(0.5);
        const end = e[two ? i : 0];
        if (pair) xx.copy(hands[i].axis).applyQuaternion(hands[i].bone.getWorldQuaternion(turned));
        else xx.copy(across);
        y.subVectors(end, palm);
        ring.children[0].scale.y = y.length() / half; // the strap, to the cable
        y.addScaledVector(xx, -y.dot(xx)).normalize();
        z.crossVectors(xx, y);
        ring.quaternion.setFromRotationMatrix(basis.makeBasis(xx, y, z));
        ring.position.copy(palm);
      });
      if (cuff) {
        // K is the unit direction up the shin (palms() left it so)
        cuff.position.copy(A);
        cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), K);
      }
      cables.forEach((c, i) => {
        const p = pulleys[used[i]];
        span(c.run, e[i], p);
        const st = stacks[i];
        const lift = Math.max(0, e[i].distanceTo(p) - shortest[i]) * RATIO;
        st.lifted.position.y = lift;
        span(c.riser, a.set(st.base.x, st.capY + lift, st.base.z), b.set(st.base.x, st.top, st.base.z));
      });
    },
    dispose() {
      g.removeFromParent();
      for (const geo of geos) geo.dispose();
      steel.dispose();
      black.dispose();
      iron.dispose();
    },
  };
}

/**
 * A snowboard under both feet (tools/myo/designed_clip.py's snowboarding): placed each frame between the two
 * feet's points on the board's centre line, its length from the back (right) foot to the front (left), its face
 * square to the feet's soles, so it rolls onto an edge and lifts its nose as the feet do. The point is the foot
 * bone's floor point under the boot (as the skis use; ~/.cache/ea-footframe.py) moved 2 cm on toward the toes.
 */
function attachSnowboard(scene: THREE.Group, kind: "snowboard" | "wakeboard" | "surfboard" = "snowboard"): Barbell {
  const deck = new THREE.MeshStandardMaterial({ color: "#2a6f8f", roughness: 0.5, metalness: 0.1 });
  const black = new THREE.MeshStandardMaterial({ color: "#222222", roughness: 0.6 });
  const g = new THREE.Group();
  const LENGTH = 1.4;
  if (kind !== "snowboard") deck.color.set(kind === "wakeboard" ? "#c8452f" : "#f0ead8");
  const body = kind === "surfboard" ? new THREE.Mesh(boardGeometry(1.9, 0.5, 0.055, 0.1), deck) : new THREE.Mesh(new THREE.BoxGeometry(LENGTH, 0.016, kind === "wakeboard" ? 0.38 : 0.26), deck);
  if (kind === "surfboard") {
    body.rotation.y = Math.PI / 2; // the nose the way the front foot is, the back foot over the fins
    body.position.set(0.3, 0, 0);
  }
  g.add(body);
  const kicks = (kind === "surfboard" ? [] : [1, -1]).map((sgn) => {
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, kind === "wakeboard" ? 0.34 : 0.25), deck);
    k.position.set(sgn * (LENGTH / 2 + 0.06), 0.028, 0);
    k.rotation.z = sgn * 0.45; // nose and tail turned up
    return k;
  });
  if (kicks.length) g.add(...kicks);
  const bindings = (kind === "surfboard" ? [] : [0, 1]).map(() => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.27), black);
    g.add(b);
    return b;
  });
  scene.add(g);
  const left = scene.getObjectByName("mixamorigLeftFoot");
  const right = scene.getObjectByName("mixamorigRightFoot");
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  const nL = new THREE.Vector3();
  const nR = new THREE.Vector3();
  const x = new THREE.Vector3();
  const y = new THREE.Vector3();
  const z = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const basis = new THREE.Matrix4();
  const UP = new THREE.Vector3(0, -0.632, 0.775); // the foot bone's local direction of the sole's normal
  return {
    update() {
      if (!left || !right) return;
      scene.updateMatrixWorld(true);
      left.localToWorld(L.set(0, 0.0815, -0.0214));
      right.localToWorld(R.set(0, 0.0815, -0.0214));
      nL.copy(UP).applyQuaternion(left.getWorldQuaternion(q));
      nR.copy(UP).applyQuaternion(right.getWorldQuaternion(q));
      x.subVectors(L, R);
      const half = x.length() / 2;
      x.normalize();
      y.addVectors(nL, nR).addScaledVector(x, -x.dot(nL.clone().add(nR))).normalize();
      z.crossVectors(x, y);
      g.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
      g.position.copy(L).add(R).multiplyScalar(0.5).addScaledVector(y, 0.01); // on the snow, sharing the soles' height
      bindings.forEach((b, i) => b.position.set(i ? -half : half, 0.02, 0));
    },
    dispose() {
      g.removeFromParent();
      body.geometry.dispose();
      for (const k of kicks) k.geometry.dispose();
      for (const b of bindings) b.geometry.dispose();
      deck.dispose();
      black.dispose();
    },
  };
}

/**
 * A kettlebell swung in both hands: its handle through both fists, the bell
 * beyond them in line with the arms, which is where the swing carries it.
 */
function attachKettlebell(scene: THREE.Group): Barbell {
  const steel = new THREE.MeshStandardMaterial({ color: "#4a4744", roughness: 0.5, metalness: 0.6 });
  const g = new THREE.Group();
  const half = 0.085;
  const post = 0.075;
  const curve = new THREE.CurvePath<THREE.Vector3>();
  const at = (x: number, y: number) => new THREE.Vector3(x, y, 0);
  curve.add(new THREE.LineCurve3(at(-0.055, -0.13), at(-half, -post + 0.02)));
  curve.add(new THREE.QuadraticBezierCurve3(at(-half, -post + 0.02), at(-half - 0.005, 0), at(-half + 0.03, 0)));
  curve.add(new THREE.LineCurve3(at(-half + 0.03, 0), at(half - 0.03, 0)));
  curve.add(new THREE.QuadraticBezierCurve3(at(half - 0.03, 0), at(half + 0.005, 0), at(half, -post + 0.02)));
  curve.add(new THREE.LineCurve3(at(half, -post + 0.02), at(0.055, -0.13)));
  const handle = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.016, 12), steel);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.095, 28, 20), steel);
  bell.position.y = -0.19;
  g.add(handle, bell);
  scene.add(g);
  const grips = gripPoints(scene);
  const elbows = ["Left", "Right"].map((s) => scene.getObjectByName(`mixamorig${s}ForeArm`));
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  const e = new THREE.Vector3();
  const x = new THREE.Vector3();
  const y = new THREE.Vector3();
  const z = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  return {
    update() {
      if (!grips || !elbows[0] || !elbows[1]) return;
      grips(L, R);
      x.subVectors(L, R).normalize();
      g.position.addVectors(L, R).multiplyScalar(0.5);
      y.setFromMatrixPosition(elbows[0].matrixWorld).add(e.setFromMatrixPosition(elbows[1].matrixWorld)).multiplyScalar(0.5).sub(g.position); // back up the arms
      y.addScaledVector(x, -x.dot(y)).normalize();
      g.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z.crossVectors(x, y)));
    },
    dispose() {
      g.removeFromParent();
      handle.geometry.dispose();
      bell.geometry.dispose();
      steel.dispose();
    },
  };
}

/**
 * One dumbbell held upright in both hands, the palms cupped under its top plate (an overhead triceps extension):
 * placed each frame at the palms' midpoint, hanging straight down from them whatever the arms do.
 */
function attachOverheadDumbbell(scene: THREE.Group, cupped: boolean): Barbell {
  const steel = new THREE.MeshStandardMaterial({ color: "#4a4744", roughness: 0.5, metalness: 0.6 });
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.235, 16), steel);
  handle.position.y = -0.085;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.045, 6), steel);
  top.position.y = 0.035; // resting on the palms
  const bottom = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.045, 6), steel);
  bottom.position.y = -0.2; // above the head with the arms straight
  g.add(handle, top, bottom);
  scene.add(g);
  const end = gripPoints(scene, "cup"); // the middle of the end, both hands round it
  const left = scene.getObjectByName("mixamorigLeftHand");
  const right = scene.getObjectByName("mixamorigRightHand");
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  return {
    update() {
      if (!end || !left || !right) return;
      if (cupped) end(L, R);
      else {
        scene.updateMatrixWorld(true);
        left.localToWorld(L.set(0, 0.07, 0.03)); // in the palm, as the barbell
        right.localToWorld(R.set(0, 0.07, 0.03));
      }
      g.position.copy(L).add(R).multiplyScalar(0.5);
      if (cupped) g.position.y -= top.position.y;
    },
    dispose() {
      g.removeFromParent();
      for (const m of [handle, top, bottom]) m.geometry.dispose();
      steel.dispose();
    },
  };
}

/** A ball held between the palms (a Russian twist), as big as the sloper's hand was fitted to (fit_grip.py). */
function attachBall(scene: THREE.Group): Barbell {
  const rubber = new THREE.MeshStandardMaterial({ color: "#5b4a42", roughness: 0.9 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(grips.sloper.radius, 32, 24), rubber);
  scene.add(ball);
  const left = scene.getObjectByName("mixamorigLeftHand");
  const right = scene.getObjectByName("mixamorigRightHand");
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  return {
    update() {
      if (!left || !right) return;
      scene.updateMatrixWorld(true);
      left.localToWorld(L.fromArray(grips.sloper.Left.point));
      right.localToWorld(R.fromArray(grips.sloper.Right.point));
      ball.position.copy(L).add(R).multiplyScalar(0.5);
    },
    dispose() {
      ball.removeFromParent();
      ball.geometry.dispose();
      rubber.dispose();
    },
  };
}

const HOLD_COLOURS = ["#c2603f", "#3f7fbf", "#6aa84f", "#d4a017", "#8e5fa8"];

/**
 * Draws a climbing wall's holds (src/lib/holds.json; tools/myo/climb_clip.py puts the limbs on them) into `group`: for a hand
 * a jug, a rounded rung standing out from its base for the fingers to close round, and for a foot a step under the
 * ball of the foot and the toes; two feet or two hands side by side share one. A foot's
 * top hooks round the side of a horn; a smear is only a scuff on the wall; a palm presses on the wall's own top. A hold taken
 * with one of a climber's grips is a ball for a sloper, an upright block for a pinch, and else an edge whose flat side faces
 * the fingertips. Returns the remover.
 */
function placeHolds(group: THREE.Group, holds: NonNullable<Extract<NonNullable<Exercise["scenery"]>, { kind: "wall" }>["holds"]>, front: number): () => void {
  const ball = new THREE.SphereGeometry(1, 24, 16);
  const geos: THREE.BufferGeometry[] = [ball];
  const materials = HOLD_COLOURS.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
  const steps = new Set<string>();
  const scuff = new THREE.MeshStandardMaterial({ color: "#6f675d", roughness: 1 });
  holds.forEach(({ limb, at: [x, y, z], part, size, grip, into, press }, i) => {
    if (y < 0.05 || part === "palm") return; // standing on the floor, or on the wall itself
    const foot = limb.endsWith("Foot");
    const place = `${foot} ${x} ${y}`;
    if (steps.has(place)) return; // the same hold, held twice
    steps.add(place);
    const beside = holds.filter((h) => h.limb.endsWith("Foot") === foot && Math.abs(h.at[1] - y) < 0.01 && Math.abs(h.at[0] - x) < 0.13).map((h) => h.at[0]);
    const [from, to] = [Math.min(...beside), Math.max(...beside)];
    for (const at of beside) steps.add(`${foot} ${at} ${y}`);
    const middle = (from + to) / 2;
    const material = part === "smear" ? scuff : materials[i % materials.length];
    const base = new THREE.Mesh<THREE.BufferGeometry>(ball, material);
    group.add(base);
    if (grip && into && press) {
      if (grip === "sloper") {
        base.position.set(x, y, z);
        base.scale.setScalar(grips.sloper.radius);
        return;
      }
      const down = new THREE.Vector3(press[0], press[1], 0).normalize();
      const along = new THREE.Vector3(down.y, -down.x, 0);
      const turn = new THREE.Matrix4().makeBasis(along, down, new THREE.Vector3(0, 0, 1));
      const out = grip === "pinch" ? z - 0.04 : z - (size === "edge" ? 0.004 : 0.013);
      const [long, thick] = grip === "pinch" ? [0.2, grips.pinch.width] : size === "edge" ? [0.13, 0.022] : [0.14, 0.04];
      const block = new RoundedBoxGeometry(long, thick, 2 * (front - out), 4, size === "edge" ? 0.004 : 0.009);
      geos.push(block);
      base.geometry = block;
      base.setRotationFromMatrix(turn);
      base.position.set(x, y, front).addScaledVector(down, grip === "pinch" ? 0 : thick / 2);
      return;
    }
    if (part === "smear") {
      base.position.set(x, y, front);
      base.scale.set(0.045, 0.075, 0.002);
      return;
    }
    if (part === "top") {
      base.position.set(x + 0.04, y, front);
      base.scale.set(0.04, 0.07, front - z + 0.05);
      return;
    }
    if (foot) {
      const [half, thick, out] = size === "edge" ? [0.05, 0.009, front - z + 0.012] : [0.075, 0.022, front - z + 0.025];
      base.position.set(middle, y - thick, front);
      base.scale.set(half + (to - from) / 2, thick, out);
      return;
    }
    base.position.set(middle, y - 0.01, front);
    base.scale.set(0.1 + (to - from) / 2, 0.05, 0.022);
    const [half, out] = [0.085 + (to - from) / 2, front - z];
    const rung = new THREE.CatmullRomCurve3([[-half, out], [-half, out * 0.45], [-half + 0.014, 0.008], [-half + 0.035, 0], [half - 0.035, 0], [half - 0.014, 0.008], [half, out * 0.45], [half, out]].map(([dx, dz]) => new THREE.Vector3(middle + dx, y, z + dz)));
    const tube = new THREE.TubeGeometry(rung, 64, 0.016, 14);
    geos.push(tube);
    group.add(new THREE.Mesh(tube, material));
  });
  return () => {
    group.clear();
    for (const g of [...geos, ...materials, scuff]) g.dispose();
  };
}

/** The water sports' equipment, placed per frame (water-gear.ts). */
const WATER_GEAR: ReadonlySet<string> = new Set(["sup-paddle", "canoe-paddle", "oars", "water-skis", "wakeboard", "surfboard", "sail"]);

function attachWaterGear(scene: THREE.Group, { props, scenery }: Exercise): Barbell | undefined {
  if (props === "sup-paddle") return attachPaddle(scene, 1.95); // designed_clip.py's SUP_PADDLE and CANOE_PADDLE
  if (props === "canoe-paddle") return attachPaddle(scene, 1.4);
  if (props === "oars" && scenery?.kind === "craft" && scenery.lock) return attachOars(scene, scenery.lock);
  if (props === "water-skis") return attachTow(scene, [0, 1.3, 9], true);
  if (props === "sail") return attachSail(scene, [0.72, 0.56, 0.1]);
  if (props === "surfboard") return attachSnowboard(scene, "surfboard");
  const [board, tow] = [attachSnowboard(scene, "wakeboard"), attachTow(scene, [9, 1.7, 2.2], false)];
  const each = (f: "update" | "dispose") => () => [board, tow].forEach((x) => x[f]());
  return { update: each("update"), dispose: each("dispose") };
}

/**
 * Hand-held equipment, parented to the hand bones so it follows the clip,
 * its handle where the closed hand holds one (grip.ts). Returns the function that removes it again.
 */
function attachProps(scene: THREE.Group, props: Exercise["props"], racketRoll = 0): () => void {
  if (!props || props === "barbell" || props === "kettlebell" || props === "band" || props === "wheel" || props === "kayak-paddle" || props === "snowboard" || props === "overhead-dumbbell" || props === "goblet" || props === "ball" || props === "rope" || props === "sandbag" || props === "wall-ball" || WATER_GEAR.has(props)) return () => {}; // placed per frame, see attachBarbell, attachKettlebell, attachBand, attachWheel, attachKayakPaddle, attachSnowboard, attachOverheadDumbbell, attachBall, attachRope, attachSandbag and attachWallBall
  const steel = new THREE.MeshStandardMaterial({
    color: "#4a4744",
    roughness: 0.5,
    metalness: 0.6,
  });
  const added: THREE.Object3D[] = [];
  if (props === "pedals") {
    // A pedal platform under each foot, on the sole side (local +Z of the Mixamo foot bone is the top of the foot in its T-pose bind).
    for (const side of ["Left", "Right"]) {
      const foot = scene.getObjectByName(`mixamorig${side}Foot`);
      if (!foot) continue;
      const g = new THREE.Group();
      g.position.set(0, 0.12, -0.06);
      const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.07), steel);
      g.add(pedal);
      foot.add(g);
      added.push(g);
    }
    return () => {
      for (const g of added) g.removeFromParent();
      steel.dispose();
    };
  }
  if (props === "skis" || props === "xc-skis") {
    // A ski under each foot, fixed to the foot bone so it turns and rolls onto its edge with the foot. The Mixamo
    // foot bone's own axes are tipped: at a flat-footed rest (measured from the rig, ~/.cache/ea-footframe.py) the
    // world's left, up and forward are its local (-1, 0, 0), (0, -0.632, 0.775) and (0, 0.775, 0.632), and the
    // floor under the middle of the boot is at local (0, 0.066, -0.034).
    const alpine = props === "skis";
    const base = new THREE.MeshStandardMaterial({ color: alpine ? "#c8452f" : "#2f5f9e", roughness: 0.5, metalness: 0.1 });
    const black = new THREE.MeshStandardMaterial({ color: "#222222", roughness: 0.6 });
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -0.632, 0.775), new THREE.Vector3(0, 0.775, 0.632));
    const length = alpine ? 1.65 : 1.95;
    const width = alpine ? 0.075 : 0.045;
    for (const side of ["Left", "Right"]) {
      const foot = scene.getObjectByName(`mixamorig${side}Foot`);
      if (!foot) continue;
      const g = new THREE.Group();
      g.quaternion.setFromRotationMatrix(basis);
      g.position.set(0, 0.066, -0.034);
      const ski = new THREE.Mesh(new THREE.BoxGeometry(width, 0.016, length), base);
      ski.position.set(0, 0.01, 0.04); // on the snow: the board shares the sole's height (below it, the snow hid it)
      const tip = new THREE.Mesh(new THREE.BoxGeometry(width, 0.016, 0.14), base);
      tip.position.set(0, 0.04, 0.04 + length / 2 + 0.055);
      tip.rotation.x = -0.5; // the tip turned up
      const binding = new THREE.Mesh(new THREE.BoxGeometry(width + 0.01, 0.03, 0.3), black);
      binding.position.set(0, 0.03, 0.03);
      g.add(ski, tip, binding);
      foot.add(g);
      added.push(g);
    }
    // A pole in each hand: it leaves the fist out of the little finger's side, the way a racket handle leaves the
    // thumb's (the racket below; tools/myo/designed_clip.py's POLE), the grip above the thumb, a basket near the tip.
    const POLE = 1.15;
    for (const side of ["Left", "Right"] as const) {
      const hand = scene.getObjectByName(`mixamorig${side}Hand`);
      if (!hand) continue;
      const g = new THREE.Group();
      placeInHand(g, side);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, POLE + 0.08, 10), steel);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = (0.08 - POLE) / 2;
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 12), black);
      grip.rotation.z = Math.PI / 2;
      grip.position.x = 0.02;
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.008, 20), black);
      basket.rotation.z = Math.PI / 2;
      basket.position.x = -POLE + 0.09;
      g.add(shaft, grip, basket);
      hand.add(g);
      added.push(g);
    }
    return () => {
      for (const g of added) g.removeFromParent();
      steel.dispose();
      base.dispose();
      black.dispose();
    };
  }
  if (props === "racket" || props === "paddle") {
    // Held in the right hand like a hammer: the handle lies diagonally across the palm and runs out of the thumb
    // side, the head beyond it, the face turned in the hand by the stroke's own grip (racketRoll).
    const hand = scene.getObjectByName("mixamorigRightHand");
    if (hand) {
      const frame = new THREE.MeshStandardMaterial({ color: "#2b2b2b", roughness: 0.6 });
      const strings = new THREE.MeshStandardMaterial({ color: "#d8d8d0", roughness: 0.9, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
      const g = new THREE.Group();
      placeInHand(g, "Right", (racketRoll * Math.PI) / 180);
      if (props === "racket") {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.28, 12), steel);
        handle.rotation.z = Math.PI / 2;
        handle.position.x = 0.11;
        const head = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.011, 10, 40), frame);
        head.position.x = 0.42;
        head.scale.set(1.25, 1, 1);
        const face = new THREE.Mesh(new THREE.CircleGeometry(0.128, 40), strings);
        face.position.x = 0.42;
        face.scale.set(1.25, 1, 1);
        g.add(handle, head, face);
      } else {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.19, 12), steel);
        handle.rotation.z = Math.PI / 2;
        handle.position.x = 0.055; // long enough for the backhand's second hand
        const face = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 40), frame);
        face.rotation.x = Math.PI / 2;
        face.position.x = 0.27;
        face.scale.set(1.2, 1, 1);
        g.add(handle, face);
      }
      hand.add(g);
      added.push(g);
    }
    return () => {
      for (const g of added) g.removeFromParent();
      steel.dispose();
    };
  }
  for (const side of props === "dumbbell" ? (["Right"] as const) : (["Left", "Right"] as const)) {
    const hand = scene.getObjectByName(`mixamorig${side}Hand`);
    if (!hand) continue;
    const g = new THREE.Group();
    placeInHand(g, side);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.17, 16), steel);
    handle.rotation.z = Math.PI / 2;
    g.add(handle);
    for (const x of [-0.095, 0.095]) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.035, 24), steel);
      plate.rotation.z = Math.PI / 2;
      plate.position.x = x;
      g.add(plate);
    }
    hand.add(g);
    added.push(g);
  }
  return () => {
    for (const g of added) g.removeFromParent();
    steel.dispose();
  };
}

export default function NativeFigure({ exercise }: { exercise: Exercise }) {
  const figureUrl = versioned(exercise.native?.figure ?? FIGURE_URL);
  const clipUrl = versioned(exercise.native!.clip);
  const { scene } = useGLTF(figureUrl);
  const { animations } = useGLTF(clipUrl);
  const ids = useMemo(() => new Set(exercise.muscles.map((m) => m.id)), [exercise]);
  const boneIds = useMemo(() => new Set((exercise.bones ?? []).map((b) => b.id)), [exercise]);
  const ligamentIds = useMemo(() => new Set((exercise.ligaments ?? []).map((b) => b.id)), [exercise]);
  const tendonIds = useMemo(() => new Set((exercise.tendons ?? []).map((b) => b.id)), [exercise]);
  const nerveIds = useMemo(() => new Set((exercise.nerves ?? []).map((b) => b.id)), [exercise]);
  const live = useRef<Live | null>(null);
  const holdsGroup = useRef<THREE.Group>(null);
  const wall = exercise.scenery?.kind === "wall" ? exercise.scenery : null;
  const cable = exercise.scenery?.kind === "cable" ? exercise.scenery : null;

  useEffect(() => {
    const materials = bindMaterials(scene, ids, boneIds, ligamentIds, tendonIds, nerveIds);
    const props = attachProps(scene, exercise.props, exercise.racketRoll);
    const grip = holdEquipment(scene, exercise);
    // A converted clip carries position and scale tracks for every bone, baked
    // from the rig it was converted against; only the rotations and the hips'
    // travel are the movement. Applying the rest would pull the bones to that
    // rig's joint positions (moving the neck-head joint to the atlas left the
    // head floating over a gap, 2026-09-12), so the figure's own rest stands.
    const raw = animations[0];
    const clip = raw
      ? new THREE.AnimationClip(
          raw.name,
          raw.duration,
          raw.tracks.filter((tr) => (tr.name.endsWith(".quaternion") && !grip.moves(tr.name)) || tr.name === "mixamorigHips.position"),
        )
      : undefined;
    if (!clip) {
      console.warn(`${clipUrl} has no animation clip`);
      live.current = null;
      return () => {
        props();
        grip.dispose();
        for (const m of Object.values(materials)) m.dispose();
      };
    }
    // The figure is shared across pages; whatever the previous clip left on
    // its bones is overwritten by this clip's first update.
    const mixer = new THREE.AnimationMixer(scene);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    action.paused = true; // the transport drives time, not the clock
    grip.learn((u) => {
      action.time = u * clip.duration;
      mixer.update(0);
    });
    const now = () => useViewer.getState().t;
    const pose = (u: number) => {
      action.time = u * clip.duration;
      mixer.update(0);
    };
    const barbell =
      exercise.props && WATER_GEAR.has(exercise.props)
        ? attachWaterGear(scene, exercise)
        : exercise.props === "barbell"
        ? attachBarbell(scene, exercise.crossed)
        : exercise.props === "kettlebell"
          ? attachKettlebell(scene)
        : exercise.props === "band"
          ? attachBand(scene)
          : exercise.props === "wheel"
            ? attachWheel(scene)
            : exercise.props === "kayak-paddle"
              ? attachKayakPaddle(scene)
              : exercise.props === "snowboard"
                ? attachSnowboard(scene)
                : exercise.props === "overhead-dumbbell" || exercise.props === "goblet"
                  ? attachOverheadDumbbell(scene, exercise.props === "goblet")
                : exercise.props === "ball"
                  ? attachBall(scene)
                : exercise.props === "rope"
                  ? attachRope(scene, now)
                : exercise.props === "sandbag"
                  ? attachSandbag(scene)
                : exercise.props === "wall-ball"
                  ? attachWallBall(scene, exercise, pose, now)
                : cable
                  ? attachCable(scene, cable, action, mixer, clip.duration)
                  : exercise.scenery?.kind === "leg-machine"
                    ? attachLegMachine(scene, exercise.scenery)
                    : undefined;
    const machine = exercise.scenery?.kind === "gym-machine" ? attachGymMachine(scene, exercise.scenery, now) : exercise.scenery?.kind === "track" ? attachTrack(scene, exercise.scenery, now) : exercise.scenery?.kind === "apparatus" ? attachApparatus(scene, exercise.scenery) : undefined; // beside a barbell, on a preacher bench
    const lane = exercise.lane && attachLane(scene, exercise.lane, now);
    const holds = wall?.holds && holdsGroup.current ? placeHolds(holdsGroup.current, wall.holds, wall.front) : () => {};
    live.current = {
      materials,
      mixer,
      action,
      duration: clip.duration,
      barbell,
      machine,
      lane,
      grip,
      patellae: kneecaps(scene),
    };
    return () => {
      action.stop();
      mixer.uncacheRoot(scene);
      props();
      grip.dispose();
      barbell?.dispose();
      machine?.dispose();
      lane?.dispose();
      holds();
      for (const m of Object.values(materials)) m.dispose();
      live.current = null;
    };
  }, [scene, animations, ids, boneIds, ligamentIds, tendonIds, nerveIds, clipUrl, exercise, wall, cable]);

  const setHovered = useViewer((s) => s.setHovered);
  const setSelected = useViewer((s) => s.setSelected);
  const tab = useViewer((s) => s.tab);
  // On a page with several lists only the open tab's parts respond to the pointer: its bones, ligaments, tendons or
  // muscles. On the nerves tab a nerve answers for itself, and a muscle stands for the nerve that supplies it in full.
  const view = viewFor(exercise, tab);
  const pickId = (id: string): string | null =>
    view === "nerves" ? (partView(id) === "nerves" ? id : partView(id) === "muscles" ? nerveOf(exercise.nerves, id) : null) : partView(id) === view ? id : null;

  useFrame(({ camera }) => {
    if (wall && holdsGroup.current) veil(holdsGroup.current, camera, wall.front, 0.4);
    const l = live.current;
    if (!l) return;
    const { t, hovered, previewed, selected, tab } = useViewer.getState();
    paintMaterials(l.materials, exercise, t, hovered, selected, viewFor(exercise, tab), previewed);
    // Scrub: the clip's last frame equals its first for a loop, so t = 1 wraps to 0.
    l.action.time = (t % 1) * l.duration;
    l.grip.release();
    l.mixer.update(0);
    l.patellae();
    l.grip.hold(t);
    l.barbell?.update();
    l.machine?.update();
    l.lane?.update();
    (window as unknown as { __figure?: THREE.Group }).__figure = scene; // for probing bone positions from the console
  });

  return (
    <>
      <group ref={holdsGroup} />
      <primitive
        object={scene}
        onPointerOver={(e: { object: THREE.Object3D; stopPropagation: () => void }) => {
          const id = pickId((e.object.userData.partId as string | null) ?? "");
          if (!id) return;
          e.stopPropagation();
          setHovered(id);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(null);
          document.body.style.cursor = "auto";
        }}
        onClick={(e: { object: THREE.Object3D; stopPropagation: () => void }) => {
          const id = pickId((e.object.userData.partId as string | null) ?? "");
          if (!id) return;
          e.stopPropagation();
          setSelected(id);
        }}
      />
    </>
  );
}

useGLTF.preload(versioned(FIGURE_URL));
