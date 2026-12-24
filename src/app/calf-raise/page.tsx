import ExerciseViewer from "@/components/ExerciseViewer";
import { calfRaise } from "@/lib/exercises/gym";

export default function CalfRaisePage() {
  return <ExerciseViewer exercise={calfRaise} />;
}
