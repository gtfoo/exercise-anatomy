import ExerciseViewer from "@/components/ExerciseViewer";
import { forwardRoll } from "@/lib/exercises/skills";

export default function ForwardRollPage() {
  return <ExerciseViewer exercise={forwardRoll} />;
}
