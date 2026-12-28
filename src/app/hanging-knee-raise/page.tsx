import ExerciseViewer from "@/components/ExerciseViewer";
import { hangingKneeRaise } from "@/lib/exercises/bars";

export default function HangingKneeRaisePage() {
  return <ExerciseViewer exercise={hangingKneeRaise} />;
}
