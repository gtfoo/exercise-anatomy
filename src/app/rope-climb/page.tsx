import ExerciseViewer from "@/components/ExerciseViewer";
import { ropeClimb } from "@/lib/exercises/obstacles";

export default function RopeClimbPage() {
  return <ExerciseViewer exercise={ropeClimb} />;
}
