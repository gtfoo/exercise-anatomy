import * as THREE from "three";

/**
 * A climbing wall and its holds hide the climber from a camera on the far side of the wall, the only side the front of the
 * body is seen from (owner, 2026-12-24). They are solid from the climber's side and, as the camera goes round the wall, turn
 * into a veil of `least` opacity that is drawn over the figure and hides nothing.
 */
export function veil(root: THREE.Object3D, camera: THREE.Camera, front: number, least: number): void {
  const opacity = 1 - (1 - least) * THREE.MathUtils.smoothstep(camera.position.z - front, -0.15, 0.25);
  const clear = opacity < 1;
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const material = o.material as THREE.Material;
    material.opacity = opacity;
    o.renderOrder = clear ? 10 : 0;
    if (material.transparent === clear) return;
    material.transparent = clear;
    material.depthWrite = !clear;
    material.needsUpdate = true;
  });
}
