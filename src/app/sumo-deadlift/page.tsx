import ExerciseViewer from "@/components/ExerciseViewer";
import { sumoDeadlift } from "@/lib/exercises/staples";

export default function SumoDeadliftPage() {
  return <ExerciseViewer exercise={sumoDeadlift} />;
}
