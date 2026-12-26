import ExerciseViewer from "@/components/ExerciseViewer";
import { pecDeck } from "@/lib/exercises/thirty";

export default function PecDeckPage() {
  return <ExerciseViewer exercise={pecDeck} />;
}
