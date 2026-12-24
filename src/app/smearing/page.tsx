import ExerciseViewer from "@/components/ExerciseViewer";
import { smearing } from "@/lib/exercises/climbing";

export default function SmearingPage() {
  return <ExerciseViewer exercise={smearing} />;
}
