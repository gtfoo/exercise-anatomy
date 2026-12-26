import ExerciseViewer from "@/components/ExerciseViewer";
import { jacobsLadder } from "@/lib/exercises/obstacles";

export default function JacobsLadderPage() {
  return <ExerciseViewer exercise={jacobsLadder} />;
}
