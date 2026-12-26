import ExerciseViewer from "@/components/ExerciseViewer";
import { neckStretch } from "@/lib/exercises/stretches";

export default function NeckStretchPage() {
  return <ExerciseViewer exercise={neckStretch} />;
}
