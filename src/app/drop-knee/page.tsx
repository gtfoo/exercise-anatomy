import ExerciseViewer from "@/components/ExerciseViewer";
import { dropKnee } from "@/lib/exercises/climbing";

export default function DropKneePage() {
  return <ExerciseViewer exercise={dropKnee} />;
}
