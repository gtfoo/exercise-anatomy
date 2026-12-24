import ExerciseViewer from "@/components/ExerciseViewer";
import { gaston } from "@/lib/exercises/climbing";

export default function GastonPage() {
  return <ExerciseViewer exercise={gaston} />;
}
