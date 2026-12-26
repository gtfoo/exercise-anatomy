import ExerciseViewer from "@/components/ExerciseViewer";
import { crunch } from "@/lib/exercises/staples";

export default function CrunchPage() {
  return <ExerciseViewer exercise={crunch} />;
}
