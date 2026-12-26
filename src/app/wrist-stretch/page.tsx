import ExerciseViewer from "@/components/ExerciseViewer";
import { wristStretch } from "@/lib/exercises/stretches";

export default function WristStretchPage() {
  return <ExerciseViewer exercise={wristStretch} />;
}
