import ExerciseViewer from "@/components/ExerciseViewer";
import { hammerCurl } from "@/lib/exercises/gym";

export default function HammerCurlPage() {
  return <ExerciseViewer exercise={hammerCurl} />;
}
