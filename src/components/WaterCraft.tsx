"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Exercise } from "@/lib/exercises/types";
import { boardGeometry } from "./water-gear";

type CraftScenery = Extract<NonNullable<Exercise["scenery"]>, { kind: "craft" }>;

/** length, width, thickness, how square the nose, the middle's z, and whether the nose runs to +x */
const BOARDS = {
  sup: [3.1, 0.78, 0.11, 0.55, 0.15, false],
  surfboard: [2.35, 0.54, 0.065, 0.1, -0.05, false],
  windsurfer: [2.6, 0.7, 0.11, 0.35, 0.3, true],
} as const;

/** What a water sport floats on: a board with its deck at `deck`, a canoe, or a scull with its riggers and foot stretcher. */
export default function WaterCraft({ scenery }: { scenery: CraftScenery }) {
  const { craft, deck } = scenery;
  const geometry = useMemo(() => {
    if (craft === "canoe" || craft === "scull") return null;
    const [length, width, thick, square] = BOARDS[craft];
    return boardGeometry(length, width, thick, square);
  }, [craft]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (geometry && craft !== "canoe" && craft !== "scull") {
    const [, , , , middle, across] = BOARDS[craft];
    return (
      <mesh geometry={geometry} position={across ? [middle, deck, 0] : [0, deck, middle]} rotation-y={across ? Math.PI / 2 : 0}>
        <meshStandardMaterial color={craft === "sup" ? "#e9e2d2" : craft === "surfboard" ? "#f0ead8" : "#d8dfe4"} roughness={0.5} />
      </mesh>
    );
  }
  // The hulls are translucent and write no depth, like the kayak: they veil the legs inside but never hide a muscle.
  if (craft === "canoe")
    return (
      <group renderOrder={10}>
        <mesh position={[0, deck + 0.3, 0.35]} scale={[0.42, 0.34, 2.3]} rotation-x={Math.PI} renderOrder={10}>
          <sphereGeometry args={[1, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#3d7a4e" roughness={0.6} transparent opacity={0.32} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, deck + 0.3, 0.35]} rotation-x={Math.PI / 2} scale={[0.42, 2.3, 1]} renderOrder={10}>
          <torusGeometry args={[1, 0.018, 8, 96]} />
          <meshStandardMaterial color="#6b4a2f" roughness={0.7} transparent opacity={0.7} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0.7, -0.11]}>
          <boxGeometry args={[0.74, 0.02, 0.18]} />
          <meshStandardMaterial color="#6b4a2f" roughness={0.7} />
        </mesh>
      </group>
    );
  return (
    <group>
      <mesh position={[0, deck + 0.05, 0.2]} scale={[0.22, 0.14, 3.2]} renderOrder={10}>
        <sphereGeometry args={[1, 48, 24]} />
        <meshStandardMaterial color="#e9e2d2" roughness={0.5} transparent opacity={0.45} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {[-0.11, 0.11].map((x) => (
        <mesh key={x} position={[x, deck + 0.055, 0.13]}>
          <boxGeometry args={[0.02, 0.015, 0.8]} />
          <meshStandardMaterial color="#5a5652" roughness={0.45} metalness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.5, 0.74]} rotation-x={-0.78}>
        <boxGeometry args={[0.3, 0.3, 0.02]} />
        <meshStandardMaterial color="#2b2826" roughness={0.85} />
      </mesh>
      {scenery.lock &&
        [1, -1].map((m) => {
          const from = new THREE.Vector3(m * 0.18, deck + 0.1, scenery.lock![2]);
          const to = new THREE.Vector3(m * scenery.lock![0], scenery.lock![1] - 0.03, scenery.lock![2]);
          const d = to.clone().sub(from);
          return (
            <mesh key={m} position={from.clone().add(to).multiplyScalar(0.5)} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())}>
              <cylinderGeometry args={[0.014, 0.014, d.length(), 10]} />
              <meshStandardMaterial color="#5a5652" roughness={0.45} metalness={0.6} />
            </mesh>
          );
        })}
    </group>
  );
}
