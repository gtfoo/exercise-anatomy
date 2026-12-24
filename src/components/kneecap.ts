import * as THREE from "three";

/**
 * The kneecap's glide. Carried rigidly on the shin, past a half bend it hung up to 2 cm clear of the thigh bone, loose
 * under the knee (owner, 2026-12-24, on tree pose: "the patella is popping out of place"). A real one swings on the
 * patellar tendon from the front of the shin and slides down the groove at the femur's end. PATH is fitted to this
 * figure's own bones, keeping the patella as far from the femur as it is with the leg straight. Helper bones in
 * the figure ride it (tools/blender/knee_bones.py): KneeCap, with the patella and the tendon round it, and KneeUpper and
 * KneeLower with the quadriceps above it, which slides down the thigh as far as the patella has gone, and over its end.
 */
const PATH = [
  // the knee's bend, the swing back about the tendon's foot, the tilt about the patella's own middle: degrees
  [0, 0, 0],
  [20, 4.6, -6],
  [40, 9.6, -10],
  [60, 12.8, -10],
  [80, 14, -10],
  [100, 14.2, -10],
  [120, 13.4, -10],
  [140, 11.9, -6],
  [160, 9.5, -2],
] as const;
// In the shin bone's own frame (y down the shin, z ahead), as shares of its length.
const TENDON_FOOT = [0.0848 / 0.3774, 0.0408 / 0.3774] as const;
const MIDDLE = [-0.0015 / 0.3774, 0.0397 / 0.3774] as const;

function along(bend: number): [number, number] {
  if (bend <= PATH[0][0]) return [0, 0];
  for (let i = 1; i < PATH.length; i++) {
    const [a, swingA, tiltA] = PATH[i - 1];
    const [b, swingB, tiltB] = PATH[i];
    if (bend <= b) {
      const f = (bend - a) / (b - a);
      return [swingA + (swingB - swingA) * f, tiltA + (tiltB - tiltA) * f];
    }
  }
  const end = PATH[PATH.length - 1];
  return [end[1], end[2]];
}

// where the two that slide are with the leg straight, down the thigh from the knee, as the patella's middle is
const SLIDES = { KneeUpper: -0.1 / 0.3774, KneeLower: -0.06 / 0.3774 } as const;

/** Turn about the shin's x axis through the point (y, z). */
function turn(out: THREE.Matrix4, degrees: number, y: number, z: number): THREE.Matrix4 {
  const a = THREE.MathUtils.degToRad(degrees);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return out.set(1, 0, 0, 0, 0, c, -s, y - c * y + s * z, 0, s, c, z - s * y - c * z, 0, 0, 0, 1);
}

/** Where the patella has got to at a bend, in the shin's frame. */
function glide(out: THREE.Matrix4, bend: number, length: number): THREE.Matrix4 {
  const [back, lean] = along(bend);
  turn(out, back, TENDON_FOOT[0] * length, TENDON_FOOT[1] * length);
  return out.multiply(turn(new THREE.Matrix4(), lean, MIDDLE[0] * length, MIDDLE[1] * length));
}

/** Finds both knees; the returned function sets their helper bones for the pose the legs are in. */
export function kneecaps(scene: THREE.Object3D): () => void {
  const knees = (["Left", "Right"] as const).flatMap((side) => {
    const [shin, foot, cap, upper, lower] = ["Leg", "Foot", "KneeCap", "KneeUpper", "KneeLower"].map((b) => scene.getObjectByName(`mixamorig${side}${b}`));
    if (!shin || !foot || !cap || !upper || !lower) return [];
    // the shin as the figure was bound to it, in the thigh's frame: the bend is measured from there. The figure is shared
    // between pages, and only the matrices of these bones are ever set, so their own position and turn stay as made
    const rest = new THREE.Matrix4().compose(upper.position, upper.quaternion, upper.scale);
    for (const b of [cap, upper, lower]) b.matrixAutoUpdate = false;
    const unbend = new THREE.Quaternion().setFromRotationMatrix(rest).invert();
    const length = foot.position.length();
    const slides = [
      { bone: upper, from: SLIDES.KneeUpper * length },
      { bone: lower, from: SLIDES.KneeLower * length },
    ];
    return [{ shin, cap, slides, rest, unbend, length }];
  });
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  const at = new THREE.Vector3();
  return () => {
    for (const { shin, cap, slides, rest, unbend, length } of knees) {
      q.copy(unbend).multiply(shin.quaternion);
      const bend = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(1 - 2 * (q.x * q.x + q.z * q.z), -1, 1)));
      glide(cap.matrix, bend, length);
      cap.matrixWorldNeedsUpdate = true;
      // how far the patella has gone round the end of the thigh bone, measured over the front of the knee
      const radius = MIDDLE[1] * length;
      at.set(0, MIDDLE[0] * length, radius).applyMatrix4(cap.matrix).applyMatrix4(turn(m, -bend, 0, 0));
      const gone = Math.max(0, Math.atan2(at.y, at.z) - Math.atan2(MIDDLE[0], MIDDLE[1])) * radius;
      for (const { bone, from } of slides) {
        const over = Math.max(0, from + gone); // past the thigh's front, round its end
        bone.matrix.copy(rest).multiply(turn(m, -THREE.MathUtils.radToDeg(over / radius), 0, 0)).multiply(m.makeTranslation(0, gone - over, 0));
        bone.matrixWorldNeedsUpdate = true;
      }
    }
  };
}
