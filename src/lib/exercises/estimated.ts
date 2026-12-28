import type { CurvePoint, Exercise } from "./types";

/** Shape of tools/opensim/out/squat-activation.json, as pushed to src/lib/activation by the workflow. */
export type EstimatedActivation = {
  method: string;
  model: string;
  motion: string;
  conditions: string;
  measure: "estimated-activation";
  durationS: number;
  muscles: Record<string, { curve: CurvePoint[]; peak: number; parts: string[] }>;
};

/**
 * Not used by any page now: the squat's estimate was the last one shown (until 2026-12-28; squat.ts says why).
 *
 * Replace the qualitative curve of every muscle the estimate covers, and mark
 * it as estimated. Muscles the model has no actuator for (the trunk) keep their
 * role-based curve and stay "qualitative" in the UI, and so do those named in
 * `but`: ones the estimate covers but cannot answer for.
 */
export function withEstimatedActivation(exercise: Exercise, est: EstimatedActivation, but: readonly string[] = []): Exercise {
  return {
    ...exercise,
    muscles: exercise.muscles.map((m) => {
      const e = est.muscles[m.id];
      if (!e || but.includes(m.id)) return m;
      return {
        ...m,
        curve: e.curve,
        source: { citation: `${est.method}; ${est.model}`, measure: "estimated-activation", conditions: est.conditions },
      };
    }),
  };
}
