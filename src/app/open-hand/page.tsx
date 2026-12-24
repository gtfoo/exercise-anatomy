import ExerciseViewer from "@/components/ExerciseViewer";
import { openHand } from "@/lib/exercises/climbing";

export default function OpenHandPage() {
  return <ExerciseViewer exercise={openHand} />;
}
