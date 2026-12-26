import ExerciseViewer from "@/components/ExerciseViewer";
import { chestStretch } from "@/lib/exercises/stretches";

export default function ChestStretchPage() {
  return <ExerciseViewer exercise={chestStretch} />;
}
