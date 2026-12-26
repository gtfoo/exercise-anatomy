import ExerciseViewer from "@/components/ExerciseViewer";
import { kneeToChest } from "@/lib/exercises/stretches";

export default function KneeToChestPage() {
  return <ExerciseViewer exercise={kneeToChest} />;
}
