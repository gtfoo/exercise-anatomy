"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls as ThreeOrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Exercise } from "@/lib/exercises/types";
import { STUDIO } from "@/lib/palette";
import { useViewer } from "@/lib/store";
import AnatomyFigure from "./AnatomyFigure";
import WaterCraft from "./WaterCraft";
import NativeFigure from "./NativeFigure";
import { veil } from "./veil";

function Ticker({ durationMs }: { durationMs: number }) {
  useFrame((_, delta) => {
    const s = useViewer.getState();
    if (!s.playing) return;
    s.setT((s.t + (delta * 1000 * s.speed) / durationMs) % 1);
  });
  return null;
}

/**
 * A soft disc under the feet. The feet never move, so a static gradient does the
 * job of a contact shadow without re-rendering 450k skinned vertices into a
 * depth buffer every frame.
 */
function FloorShadow() {
  const texture = useMemo(() => {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(40,30,25,0.42)");
    g.addColorStop(0.55, "rgba(40,30,25,0.16)");
    g.addColorStop(1, "rgba(40,30,25,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.002, 0.05]} scale={[1.1, 0.8, 1]}>
      <planeGeometry args={[1.4, 1.4]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  );
}

/** A pull-up bar on two posts, at the height the exercise hangs from. */
function Bar({ height }: { height: number }) {
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: "#5a5652", roughness: 0.45, metalness: 0.6 }), []);
  return (
    <group>
      <mesh material={steel} position={[0, height, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.017, 0.017, 1.5, 24]} />
      </mesh>
      {[-0.7, 0.7].map((x) => (
        <mesh key={x} material={steel} position={[x, height / 2, 0]}>
          <cylinderGeometry args={[0.022, 0.022, height, 16]} />
        </mesh>
      ))}
    </group>
  );
}

/** Two parallel bars running forward, one under each hand, on posts. */
function ParallelBars({ height, spacing }: { height: number; spacing: number }) {
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: "#5a5652", roughness: 0.45, metalness: 0.6 }), []);
  const length = 1.6;
  return (
    <group>
      {[-spacing, spacing].map((x) => (
        <group key={x}>
          <mesh material={steel} position={[x, height, 0]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.017, 0.017, length, 24]} />
          </mesh>
          {[-length / 2 + 0.1, length / 2 - 0.1].map((z) => (
            <mesh key={z} material={steel} position={[x, height / 2, z]}>
              <cylinderGeometry args={[0.022, 0.022, height, 16]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** The leg that holds an inclined bench's back up, from two thirds of the way along it to the floor. */
function Strut({ top, z, back, material }: { top: number; z: number; back: { tilt: number; length: number }; material: THREE.Material }) {
  const a = (back.tilt * Math.PI) / 180;
  const along = back.length * 0.66;
  const far = z - along * Math.cos(a);
  return (
    <>
      <Tube a={[0, top + along * Math.sin(a) - 0.05, far]} b={[0, 0.02, far]} r={0.022} material={material} />
      <Tube a={[-0.2, 0.02, far]} b={[0.2, 0.02, far]} r={0.02} material={material} />
    </>
  );
}

/** A tube between two points. */
function Tube({ a, b, r = 0.018, material }: { a: [number, number, number]; b: [number, number, number]; r?: number; material: THREE.Material }) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const mid = va.clone().add(vb).multiplyScalar(0.5);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return (
    <mesh material={material} position={mid} quaternion={quat}>
      <cylinderGeometry args={[r, r, len, 12]} />
    </mesh>
  );
}

/**
 * A bicycle the designed cycling clip sits on: bottom bracket at (0, 0.30, 0.20),
 * the hips at 0.92 on a saddle under the sit bones, the top tube sloped clear of the thighs, handlebar at (0, 0.98, 0.55) — the same numbers as
 * tools/myo/designed_clip.py. Cranks and pedals ride on the feet (props).
 */
function Bike() {
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3d3a37", roughness: 0.5, metalness: 0.5 }), []);
  const rubber = useMemo(() => new THREE.MeshStandardMaterial({ color: "#26241f", roughness: 0.9 }), []);
  const bb: [number, number, number] = [0, 0.3, 0.2];
  const seat: [number, number, number] = [0, 0.83, -0.045];
  const fork: [number, number, number] = [0, 0.62, 0.052]; // where the top tube and the stays meet the seat tube
  const head: [number, number, number] = [0, 0.86, 0.5];
  const rear: [number, number, number] = [0, 0.34, -0.32];
  const front: [number, number, number] = [0, 0.34, 0.74];
  return (
    <group>
      {[rear, front].map((c, i) => (
        <mesh key={i} material={rubber} position={c} rotation-y={Math.PI / 2}>
          <torusGeometry args={[0.34, 0.022, 12, 40]} />
        </mesh>
      ))}
      <Tube a={bb} b={seat} material={steel} />
      <Tube a={bb} b={head} material={steel} />
      <Tube a={fork} b={head} material={steel} r={0.012} />
      <Tube a={bb} b={rear} material={steel} r={0.012} />
      <Tube a={fork} b={rear} material={steel} r={0.012} />
      <Tube a={head} b={front} material={steel} r={0.012} />
      <Tube a={head} b={[0, 0.98, 0.55]} material={steel} r={0.014} />
      <mesh material={steel} position={[0, 0.98, 0.55]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.014, 0.014, 0.52, 12]} />
      </mesh>
      <mesh material={rubber} position={[0, 0.845, -0.065]}>
        <boxGeometry args={[0.13, 0.03, 0.1]} />
      </mesh>
      <mesh material={rubber} position={[0, 0.838, 0.035]}>
        <boxGeometry args={[0.03, 0.024, 0.12]} />
      </mesh>
    </group>
  );
}

/**
 * A wall behind the figure that never hides it (owner, 2026-10-02): lightly
 * translucent seen from the front, nearly clear once the camera swings
 * behind it. It writes no depth, and it is drawn before the figure when the
 * camera is in front (so faded muscles in front of it are not painted over)
 * and after the figure when the camera is behind (so it veils, not hides).
 */
function BackWall({ z, height }: { z: number; height: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ camera }) => {
    const d = camera.position.z - z; // > 0: the camera is on the figure's side of the wall
    if (material.current) material.current.opacity = 0.1 + 0.45 * THREE.MathUtils.smoothstep(d, -0.2, 0.4);
    if (mesh.current) mesh.current.renderOrder = d > 0 ? -1 : 10;
  });
  return (
    <mesh ref={mesh} position={[0, height / 2, z - 0.06]}>
      <boxGeometry args={[1.8, height, 0.12]} />
      <meshStandardMaterial ref={material} color="#d9d4cc" roughness={0.95} transparent opacity={0.55} depthWrite={false} />
    </mesh>
  );
}

/** The wall a climber is on, its face at `front`; ledges stand 12 cm proud of it at the heights the hands and feet land. */
function ClimbingWall({ scenery }: { scenery: Extract<NonNullable<Exercise["scenery"]>, { kind: "wall" }> }) {
  const group = useRef<THREE.Group>(null);
  const plaster = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d9d4cc", roughness: 0.95 }), []);
  useFrame(({ camera }) => {
    if (group.current) veil(group.current, camera, scenery.front, 0.1);
  });
  return (
    <group ref={group}>
      <mesh material={plaster} position={[0, scenery.height / 2, scenery.front + 0.15]}>
        <boxGeometry args={[3, scenery.height, 0.3]} />
      </mesh>
      {(scenery.ledges ?? []).map((y) => (
        <mesh key={y} material={plaster} position={[0, y - 0.02, scenery.front - 0.06]}>
          <boxGeometry args={[3, 0.04, 0.12]} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * A sit-in kayak round the figure and the water it floats in. Both are
 * translucent and write no depth, and both draw after the figure, so they
 * veil the legs and hips inside the hull and the blade under the surface but
 * never hide a muscle.
 */
function Kayak({ seat, water }: { seat: number; water: number }) {
  return (
    <group renderOrder={10}>
      <mesh position={[0, water - 0.02, 0.25]} scale={[0.32, water - seat + 0.16, 2.0]} renderOrder={10}>
        <sphereGeometry args={[1, 48, 24]} />
        <meshStandardMaterial color="#d9622b" roughness={0.6} transparent opacity={0.28} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, water + 0.12, 0.08]} rotation-x={Math.PI / 2} scale={[0.27, 0.42, 1]} renderOrder={10}>
        <torusGeometry args={[1, 0.05, 10, 48]} />
        <meshStandardMaterial color="#2b2b2b" roughness={0.7} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <mesh position={[0, water, 0]} rotation-x={-Math.PI / 2} renderOrder={11}>
        <planeGeometry args={[8, 8]} />
        <meshStandardMaterial color="#3f86b5" roughness={0.3} transparent opacity={0.22} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

type CableScenery = Extract<NonNullable<Exercise["scenery"]>, { kind: "cable" }>;

/**
 * A cable machine's frame (tools/myo/designed_clip.py's cable constants): an upright for each pulley where its
 * column stands, a beam out to a pulley that hangs away from it (a lat pulldown's, over the head), the pulley
 * wheel, and the seat, foot plate or thigh pad the exercise uses. The cable, handle and weight stack move with
 * the hands and are drawn by NativeFigure (attachCable).
 */
function CableMachine({ scenery }: { scenery: CableScenery }) {
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: "#5a5652", roughness: 0.45, metalness: 0.6 }), []);
  const pad = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2b2826", roughness: 0.85 }), []);
  const { seat, footplate, kneePad, handlebar } = scenery;
  return (
    <group>
      {scenery.pulleys.map(({ at, post }, i) => {
        const [x, y, z] = at;
        const top = Math.max(y + 0.15, 2.2);
        const away = Math.hypot(x - post[0], z - post[1]) > 0.05; // the pulley hangs from a beam, not on the upright
        return (
          <group key={i}>
            <Tube a={[post[0], 0, post[1]]} b={[post[0], top, post[1]]} r={0.035} material={steel} />
            {away ? (
              <>
                <Tube a={[post[0], top, post[1]]} b={[x, top, z]} r={0.03} material={steel} />
                <Tube a={[x, top, z]} b={[x, y + 0.05, z]} r={0.012} material={steel} />
              </>
            ) : (
              <Tube a={[post[0], y, post[1]]} b={[x, y, z]} r={0.015} material={steel} />
            )}
            <mesh material={steel} position={[x, y, z]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.045, 0.045, 0.025, 24]} />
            </mesh>
          </group>
        );
      })}
      {seat && (
        <group>
          <mesh material={pad} position={[0, seat.top - 0.04, seat.z]}>
            <boxGeometry args={[0.34, 0.08, seat.length]} />
          </mesh>
          <Tube a={[0, 0, seat.z]} b={[0, seat.top - 0.08, seat.z]} r={0.035} material={steel} />
        </group>
      )}
      {footplate && (
        <group position={[0, footplate.y, footplate.z]} rotation-x={-footplate.tilt}>
          <mesh material={steel} position={[0, 0, 0.015]}>
            <boxGeometry args={[0.46, 0.3, 0.03]} />
          </mesh>
          <Tube a={[0, -0.15, 0.03]} b={[0, -footplate.y, 0.03]} r={0.025} material={steel} />
        </group>
      )}
      {handlebar && (
        <group>
          <Tube a={[-handlebar.half, handlebar.y, handlebar.z]} b={[handlebar.half, handlebar.y, handlebar.z]} r={0.016} material={steel} />
          <Tube a={[-handlebar.half, handlebar.y, handlebar.z]} b={[-handlebar.half, handlebar.y, handlebar.z + 0.1]} r={0.016} material={steel} />
          <Tube a={[handlebar.half, handlebar.y, handlebar.z]} b={[handlebar.half, handlebar.y, handlebar.z + 0.1]} r={0.016} material={steel} />
        </group>
      )}
      {kneePad && (
        <group>
          <mesh material={pad} position={[0, kneePad.y, kneePad.z]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.05, 0.05, 0.44, 24]} />
          </mesh>
          <Tube a={[0, kneePad.y, kneePad.z]} b={[0, kneePad.y, kneePad.z + 0.25]} r={0.02} material={steel} />
          <Tube a={[0, kneePad.y, kneePad.z + 0.25]} b={[0, 0, kneePad.z + 0.25]} r={0.03} material={steel} />
        </group>
      )}
    </group>
  );
}

/** Snow under the skier, and for a classic cross-country stride the track's two grooves. */
function Snow({ tracks }: { tracks?: boolean }) {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.001, 0]}>
        <planeGeometry args={[14, 14]} />
        <meshStandardMaterial color="#f3f6f9" roughness={1} />
      </mesh>
      {tracks &&
        [-0.1, 0.1].map((x) => (
          <mesh key={x} rotation-x={-Math.PI / 2} position={[x, 0.0015, 0]}>
            <planeGeometry args={[0.07, 14]} />
            <meshStandardMaterial color="#d6dee6" roughness={1} />
          </mesh>
        ))}
    </group>
  );
}

/**
 * A staircase that comes down to meet the climber as they climb, so the figure stays in view and the cycle runs round
 * without a drop (tools/myo/loop_clip.py's `stay`). The window it is seen through stands still: a step sinks away into
 * the floor at the bottom as the next one comes in at the top, and nothing jumps when the cycle starts again.
 */
function Stairs({ scenery }: { scenery: Extract<NonNullable<Exercise["scenery"]>, { kind: "stairs" }> }) {
  const { rise, run, count, first, steps } = scenery;
  const group = useRef<THREE.Group>(null);
  const plaster = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d9d4cc", roughness: 0.95 }), []);
  useFrame(() => {
    const gone = (useViewer.getState().t * steps) % 1; // of the step now sinking
    group.current?.children.forEach((step, i) => {
      const height = rise * (i + 1 - gone);
      const front = first + run * (i - gone);
      const depth = Math.min(run, first + run * count - front);
      step.visible = height > 1e-3 && depth > 1e-3;
      step.scale.set(1.6, Math.max(height, 1e-3), Math.max(depth, 1e-3));
      step.position.set(0, height / 2, front + depth / 2);
    });
  });
  return (
    <group ref={group}>
      {Array.from({ length: count + 1 }, (_, i) => (
        <mesh key={i} material={plaster}>
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
      ))}
    </group>
  );
}

function Scenery({ scenery }: { scenery: NonNullable<Exercise["scenery"]> }) {
  const plaster = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d9d4cc", roughness: 0.95 }), []);
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: "#5a5652", roughness: 0.45, metalness: 0.6 }), []);
  if (scenery.kind === "wall") return <ClimbingWall scenery={scenery} />;
  if (scenery.kind === "bike") return <Bike />;
  if (scenery.kind === "bench") {
    const { top, length, z } = scenery;
    return (
      <group position={[scenery.x ?? 0, 0, 0]}>
        <mesh material={plaster} position={[0, top - 0.03, z]}>
          <boxGeometry args={[0.32, 0.06, length]} />
        </mesh>
        {[-length / 2 + 0.12, length / 2 - 0.12].map((dz) => (
          <mesh key={dz} material={plaster} position={[0, (top - 0.06) / 2, z + dz]}>
            <boxGeometry args={[0.26, top - 0.06, 0.06]} />
          </mesh>
        ))}
        {scenery.back && (
          <group position={[0, top, z - length / 2]} rotation-x={(scenery.back.tilt * Math.PI) / 180}>
            <mesh material={plaster} position={[0, -0.03, -scenery.back.length / 2]}>
              <boxGeometry args={[0.32, 0.06, scenery.back.length]} />
            </mesh>
          </group>
        )}
        {scenery.back && <Strut top={top} z={z - length / 2} back={scenery.back} material={steel} />}
        {scenery.handlebar && (
          <>
            <Tube a={[-scenery.handlebar.half, scenery.handlebar.y, scenery.handlebar.z]} b={[scenery.handlebar.half, scenery.handlebar.y, scenery.handlebar.z]} r={0.016} material={steel} />
            <Tube a={[0, scenery.handlebar.y, scenery.handlebar.z]} b={[0, top - 0.03, z - length / 2]} r={0.014} material={steel} />
          </>
        )}
      </group>
    );
  }
  if (scenery.kind === "leg-machine" || scenery.kind === "gym-machine" || scenery.kind === "track" || scenery.kind === "apparatus") return null; // moved by the legs: NativeFigure draws it
  if (scenery.kind === "step")
    return (
      <mesh material={plaster} position={[0, scenery.height / 2, scenery.back + scenery.depth / 2]}>
        <boxGeometry args={[2 * scenery.half, scenery.height, scenery.depth]} />
      </mesh>
    );
  if (scenery.kind === "backwall") return <BackWall z={scenery.z} height={scenery.height} />;
  if (scenery.kind === "craft") return <WaterCraft scenery={scenery} />;
  if (scenery.kind === "kayak") return <Kayak seat={scenery.seat} water={scenery.water} />;
  if (scenery.kind === "cable") return <CableMachine scenery={scenery} />;
  if (scenery.kind === "snow") return <Snow tracks={scenery.tracks} />;
  if (scenery.kind === "blocks") {
    const { height, spacing, z } = scenery;
    return (
      <group>
        {[-spacing, spacing].map((x) => (
          <mesh key={x} material={plaster} position={[x, height / 2, z]}>
            <boxGeometry args={[0.23, height, 0.1]} />
          </mesh>
        ))}
      </group>
    );
  }
  if (scenery.kind === "roller") {
    return (
      <mesh position={[0, scenery.radius, scenery.z]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[scenery.radius, scenery.radius, 0.9, 32]} />
        <meshStandardMaterial color="#3f3b38" roughness={0.9} />
      </mesh>
    );
  }
  return <Stairs scenery={scenery} />;
}

/** A translucent surface: the figure is drawn through it, which is what a swimmer at the surface looks like. */
function Water({ level }: { level: number }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, level, 0]}>
      <planeGeometry args={[10, 10]} />
      <meshStandardMaterial color="#8fc1de" transparent opacity={0.42} roughness={0.2} metalness={0.1} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

/**
 * Orbit, zoom and pan, with three.js's own OrbitControls rather than drei's. drei wraps three-stdlib's copy, whose pinch
 * zooms toward the orbit target and never the fingers, so on a phone every zoom went to the middle of the figure and
 * the head or a hand could not be brought up close (owner, 2026-11-24). This one zooms the wheel toward the cursor and
 * a pinch toward the point between the fingers, and a two-finger drag pans. Wired as drei wires it: to the element the
 * canvas's events are connected to, updated every frame (damping), at priority -1 so it never takes over rendering.
 */
function Controls({ target }: { target: readonly number[] }) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const connected = useThree((s) => s.events.connected) as HTMLElement | null | undefined;
  const controls = useRef<ThreeOrbitControls | null>(null);
  const [tx, ty, tz] = target;
  useEffect(() => {
    const c = new ThreeOrbitControls(camera, connected ?? gl.domElement);
    c.enableDamping = true;
    c.minDistance = 0.35;
    c.maxDistance = 7;
    c.enablePan = true;
    c.zoomToCursor = true;
    c.zoomSpeed = 2.5;
    c.target.set(tx, ty, tz);
    c.update();
    controls.current = c;
    return () => {
      c.dispose();
      controls.current = null;
    };
  }, [camera, gl, connected, tx, ty, tz]);
  useFrame(() => controls.current?.update(), -1);
  return null;
}

export default function Scene({ exercise }: { exercise: Exercise }) {
  // Near-side view: the sagittal chain reads best from here. Exercises can override.
  // A narrow (portrait) viewport gets the camera closer, or the figure is a
  // sliver in the top half of a phone screen. Read once: this file is
  // client-only and the Canvas takes its camera at mount.
  const target = exercise.camera?.target ?? [0, 0.85, 0];
  const base = exercise.camera?.position ?? [3.0, 1.25, 1.1];
  const narrow = typeof window !== "undefined" && window.innerWidth < 768;
  const position: [number, number, number] = narrow
    ? [target[0] + (base[0] - target[0]) * 0.8, target[1] + (base[1] - target[1]) * 0.8, target[2] + (base[2] - target[2]) * 0.8]
    : base;
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position, fov: 40 }}
      onPointerMissed={() => useViewer.getState().setSelected(null)}
    >
      <color attach="background" args={[STUDIO]} />
      {/* Soft studio light: bright sky, warm-grey bounce from the floor. */}
      <hemisphereLight args={["#ffffff", "#b9b2aa", 1.1]} />
      <directionalLight position={[3, 5, 2.5]} intensity={1.6} />
      <directionalLight position={[-3, 2, -2]} intensity={0.5} />

      <Suspense fallback={null}>{exercise.native ? <NativeFigure exercise={exercise} /> : <AnatomyFigure exercise={exercise} />}</Suspense>
      <Ticker durationMs={exercise.durationMs} />
      {exercise.anchor === "hands" && <Bar height={exercise.barHeight ?? 2.3} />}
      {exercise.anchor === "bars" && <ParallelBars height={exercise.barHeight ?? 1.0} spacing={exercise.barSpacing ?? 0.27} />}
      {exercise.scenery && <Scenery scenery={exercise.scenery} />}
      {exercise.environment === "water" ? <Water level={exercise.waterLevel ?? 0.95} /> : exercise.anchor !== "hands" && <FloorShadow />}

      {/* A full sphere: the owner wants to look up at a plank from under the floor, so nothing stops the camera at the ground. */}
      {/* Zoom goes toward the cursor and the view can be panned (right-drag, or shift-drag), so any part of the figure can be brought up close (owner, 2026-09-20). */}
      <Controls target={target} />
    </Canvas>
  );
}
