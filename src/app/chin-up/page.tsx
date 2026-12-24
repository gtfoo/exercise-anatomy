import ExerciseViewer from "@/components/ExerciseViewer";
import { chinUp } from "@/lib/exercises/gym";

export default function ChinUpPage() {
  return <ExerciseViewer exercise={chinUp} />;
}
