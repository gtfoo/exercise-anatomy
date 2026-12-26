import ExerciseViewer from "@/components/ExerciseViewer";
import { sandbagLunge } from "@/lib/exercises/hyrox";

export default function SandbagLungePage() {
  return <ExerciseViewer exercise={sandbagLunge} />;
}
