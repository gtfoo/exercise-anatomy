import ExerciseViewer from "@/components/ExerciseViewer";
import { running } from "@/lib/exercises/thirty";

export default function RunningPage() {
  return <ExerciseViewer exercise={running} />;
}
