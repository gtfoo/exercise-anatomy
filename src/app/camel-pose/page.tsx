import ExerciseViewer from "@/components/ExerciseViewer";
import { camelPose } from "@/lib/exercises/thirty";

export default function CamelPosePage() {
  return <ExerciseViewer exercise={camelPose} />;
}
