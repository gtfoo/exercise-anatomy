import holds from "@/lib/holds.json";
import type { Exercise } from "./types";

type Wall = Extract<NonNullable<Exercise["scenery"]>, { kind: "wall" }>;

/** The wall and the holds a climb's clip was made to (tools/myo/climb_clip.py; its face at designed_clip.py's CLIMB_FACE). */
export const climbingWall = (slug: keyof typeof holds, height = 3.2): Wall => ({ kind: "wall", height, front: 0.5, holds: holds[slug] as unknown as Wall["holds"] });
