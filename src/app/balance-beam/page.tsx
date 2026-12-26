import ExerciseViewer from "@/components/ExerciseViewer";
import { balanceBeam } from "@/lib/exercises/obstacles";

export default function BalanceBeamPage() {
  return <ExerciseViewer exercise={balanceBeam} />;
}
