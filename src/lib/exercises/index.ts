import type { Exercise } from "./types";
import { squat } from "./squat";
import { pullUp } from "./pull-up";
import { freestyle } from "./freestyle";
import { lunge } from "./lunge";
import { jumpingJacks } from "./jumping-jacks";
import { pushUp } from "./push-up";
import { lSit } from "./l-sit";
import { clamshell } from "./clamshell";
import { lateralRaise } from "./lateral-raise";
import { breaststroke } from "./breaststroke";
import { backstroke } from "./backstroke";
import { overheadTricepsExtension, oneArmOverheadTricepsExtension } from "./triceps-extension";
import { flutterKicks, dragonFlag } from "./flutter-dragon";
import { atlas } from "./atlas";
import { kettlebellSwing } from "./kettlebell-swing";
import { bicycleCrunch } from "./bicycle-crunch";
import { sprint } from "./sprint";
import { stairs } from "./stairs";
import { wallClimb } from "./wall-climb";
import { backstep, campus, deadpoint, dropKnee, dyno, edging, flagging, footSwap, handMatch, heelHook, mantling, rockOver, smearing, toeHook, openHand, halfCrimp, fullCrimp, pinch, sloper, gaston, undercling, sidepull } from "./climbing";
import { plank } from "./plank";
import { cycling } from "./cycling";
import { boatPose, crowPose, sidePlank, warrior3, wheelPose } from "./yoga";
import { bicepCurl } from "./bicep-curl";
import { burpee } from "./burpee";
import { sitUp } from "./sit-up";
import { pistolSquat } from "./pistol-squat";
import { pikeWalk } from "./pike-walk";
import { cleanAndJerk } from "./clean-and-jerk";
import { snatch } from "./snatch";
import { overheadSquat } from "./overhead-squat";
import { muscleUp } from "./muscle-up";
import { handstand } from "./handstand";
import { dips } from "./dips";
import { planche } from "./planche";
import { frontLever } from "./front-lever";
import { foamRolling } from "./foam-rolling";
import { standingLegRaise } from "./standing-leg-raise";
import { warrior1, warrior2, halfMoon, scalePose, headstand, pigeonPose, downwardDog, cobraPose, childsPose } from "./yoga-more";
import { quadStretch, calfStretch, hamstringStretch, butterflyStretch, figureFourStretch, kneeToChest, supineTwist, shoulderStretch, tricepsStretch, chestStretch, sideBendStretch, neckStretch, forwardFold, straddleStretch, wristStretch } from "./stretches";
import { deadlift, romanianDeadlift, benchPress, overheadPress, barbellRow, hipThrust } from "./weights-more";
import { gluteBridge, hangingLegRaise, hollowHold } from "./core-more";
import { sunSalutation } from "./sun-salutation";
import { crabWalk } from "./crab-walk";
import { abRoller } from "./ab-roller";
import { wallAngel } from "./wall-angel";
import { copenhagenPlank } from "./copenhagen-plank";
import { catCow } from "./cat-cow";
import { tennisForehand, tennisBackhand, tennisServe, pickleballForehand, pickleballBackhand, pickleballServe } from "./racket-sports";
import { kayaking } from "./kayaking";
import { sup, canoeing, rowing, waterSkiing, wakeboarding, windsurfing, surfTurns, surfPaddling, surfPopUp, kayakBackPaddle } from "./water-sports";
import { parallelTurns, snowplough, crossCountryClassic, skiTuck } from "./skiing";
import { snowboardTurns, ollie, heelsideSlip } from "./snowboarding";
import { cableRow, latPulldown, tricepsPushdown, cableCrossover, facePull, pallofPress, cableCurl, straightArmPulldown, cableLateralRaise, gluteKickback, woodchop } from "./cable";
import { singleLegRdlKneeUp } from "./legs-more";
import { windshieldWipers, straightLegSitUp, straightLegHold, vUp, shoulderTap, doubleLegLift, straightLegRaise } from "./core-sweat";
import { pikePushUp } from "./push-more";
import { treePose, chairPose, trianglePose, bridgePose, seatedTwist, lowLunge } from "./yoga-more";
import { hammerCurl, dumbbellShrug, calfRaise, dumbbellFly, inclineDumbbellPress, rearDeltFly, oneArmDumbbellRow, backSquat, frontSquat, bulgarianSplitSquat, chinUp, legExtension, legCurl, legPress } from "./gym";
import { crunch, russianTwist, deadBug, birdDog, superman, mountainClimber, sideLunge, reverseLunge, stepUp, gobletSquat, jumpSquat, sumoDeadlift, goodMorning, wallSit, skullCrusher, dumbbellShoulderPress, frontRaise, benchDip, invertedRow, highKnees } from "./staples";
import { dumbbellBenchPress, closeGripBenchPress, arnoldPress, uprightRow, preacherCurl, pecDeck, hipAbduction, hipAdduction, seatedCalfRaise, backExtension, donkeyKick, reverseCrunch, thruster, diamondPushUp, widePushUp, inclinePushUp, declinePushUp, clappingPushUp, walking, running, farmersCarry, bearCrawl, skippingRope, boxJump, rowingMachine, upwardDog, camelPose, bowPose, eaglePose, dancerPose, happyBaby } from "./thirty";
import { skiErg, sledPush, sledPull, burpeeBroadJump, sandbagLunge, wallBall } from "./hyrox";
import { ropeClimb, monkeyBars, balanceBeam, jacobsLadder } from "./obstacles";
import { backLever, skinTheCat, toesToBar, archerPullUp, ringDip, ironCross, giantSwing, handstandPushUp, pressToHandstand, elbowLever, humanFlag, archerPushUp, pseudoPlanchePushUp, hinduPushUp, nordicCurl, shrimpSquat, cartwheel, forwardRoll, backTuck, frontSplit } from "./skills";
import { wideGripPullUp, lSitPullUp, commandoPullUp, kippingPullUp, frontLeverRow, ringPullUp, ringRow, ringMuscleUp, straightBarDip, backHipCircle, hangingKneeRaise, hangingWindshieldWipers, ringLSit, ringPushUp, ringFly } from "./bars";
import { sissySquat, tuckJump, vSit, typewriterPullUp, kip, bridgeKickover, backHandspring } from "./seven";
import { CATEGORIES } from "./types";

/** Display order within a category. Routes are `/` for the atlas and `/<slug>` for the rest. */
export const exercises: readonly Exercise[] = [
  atlas,
  // Legs and hips
  squat,
  lunge,
  pistolSquat,
  stairs,
  clamshell,
  foamRolling,
  // Push and pull
  pushUp,
  pullUp,
  dips,
  muscleUp,
  handstand,
  planche,
  frontLever,
  pikeWalk,
  // Climbing
  wallClimb,
  footSwap,
  flagging,
  backstep,
  dropKnee,
  rockOver,
  heelHook,
  edging,
  smearing,
  toeHook,
  deadpoint,
  dyno,
  campus,
  mantling,
  handMatch,
  openHand,
  halfCrimp,
  fullCrimp,
  pinch,
  sloper,
  gaston,
  undercling,
  sidepull,
  // Weights
  bicepCurl,
  lateralRaise,
  kettlebellSwing,
  overheadSquat,
  snatch,
  cleanAndJerk,
  // Core
  plank,
  sitUp,
  lSit,
  bicycleCrunch,
  // Cardio
  burpee,
  sprint,
  jumpingJacks,
  cycling,
  // Swimming
  freestyle,
  breaststroke,
  backstroke,
  overheadTricepsExtension,
  oneArmOverheadTricepsExtension,
  flutterKicks,
  dragonFlag,
  // Yoga
  boatPose,
  warrior1,
  warrior2,
  warrior3,
  halfMoon,
  standingLegRaise,
  pigeonPose,
  scalePose,
  headstand,
  downwardDog,
  cobraPose,
  childsPose,
  wheelPose,
  crowPose,
  sidePlank,
  // Stretches
  lowLunge,
  quadStretch,
  calfStretch,
  hamstringStretch,
  butterflyStretch,
  figureFourStretch,
  kneeToChest,
  supineTwist,
  shoulderStretch,
  tricepsStretch,
  chestStretch,
  sideBendStretch,
  neckStretch,
  forwardFold,
  straddleStretch,
  wristStretch,
  // Later additions; the switcher sorts by name
  deadlift,
  romanianDeadlift,
  benchPress,
  overheadPress,
  barbellRow,
  hipThrust,
  gluteBridge,
  hangingLegRaise,
  hollowHold,
  sunSalutation,
  treePose,
  chairPose,
  trianglePose,
  bridgePose,
  seatedTwist,
  crabWalk,
  abRoller,
  wallAngel,
  copenhagenPlank,
  catCow,
  tennisForehand,
  tennisBackhand,
  tennisServe,
  pickleballForehand,
  pickleballBackhand,
  pickleballServe,
  kayaking,
  sup,
  canoeing,
  rowing,
  waterSkiing,
  wakeboarding,
  windsurfing,
  surfTurns,
  surfPaddling,
  surfPopUp,
  kayakBackPaddle,
  cableRow,
  latPulldown,
  tricepsPushdown,
  cableCrossover,
  facePull,
  pallofPress,
  cableCurl,
  straightArmPulldown,
  cableLateralRaise,
  gluteKickback,
  woodchop,
  parallelTurns,
  snowplough,
  crossCountryClassic,
  skiTuck,
  snowboardTurns,
  ollie,
  heelsideSlip,
  singleLegRdlKneeUp,
  windshieldWipers,
  straightLegSitUp,
  straightLegHold,
  vUp,
  pikePushUp,
  shoulderTap,
  doubleLegLift,
  straightLegRaise,
  hammerCurl,
  dumbbellShrug,
  calfRaise,
  dumbbellFly,
  inclineDumbbellPress,
  rearDeltFly,
  oneArmDumbbellRow,
  backSquat,
  frontSquat,
  bulgarianSplitSquat,
  chinUp,
  legExtension,
  legCurl,
  legPress,
  crunch,
  russianTwist,
  deadBug,
  birdDog,
  superman,
  mountainClimber,
  sideLunge,
  reverseLunge,
  stepUp,
  gobletSquat,
  jumpSquat,
  sumoDeadlift,
  goodMorning,
  wallSit,
  skullCrusher,
  dumbbellShoulderPress,
  frontRaise,
  benchDip,
  invertedRow,
  highKnees,
  dumbbellBenchPress,
  closeGripBenchPress,
  arnoldPress,
  uprightRow,
  preacherCurl,
  pecDeck,
  hipAbduction,
  hipAdduction,
  seatedCalfRaise,
  backExtension,
  donkeyKick,
  reverseCrunch,
  thruster,
  diamondPushUp,
  widePushUp,
  inclinePushUp,
  declinePushUp,
  clappingPushUp,
  walking,
  running,
  farmersCarry,
  bearCrawl,
  skippingRope,
  boxJump,
  rowingMachine,
  upwardDog,
  camelPose,
  bowPose,
  eaglePose,
  dancerPose,
  happyBaby,
  skiErg,
  sledPush,
  sledPull,
  burpeeBroadJump,
  sandbagLunge,
  wallBall,
  ropeClimb,
  monkeyBars,
  balanceBeam,
  jacobsLadder,
  backLever,
  skinTheCat,
  toesToBar,
  archerPullUp,
  ringDip,
  ironCross,
  giantSwing,
  handstandPushUp,
  pressToHandstand,
  elbowLever,
  humanFlag,
  archerPushUp,
  pseudoPlanchePushUp,
  hinduPushUp,
  nordicCurl,
  shrimpSquat,
  cartwheel,
  forwardRoll,
  backTuck,
  frontSplit,
  wideGripPullUp,
  lSitPullUp,
  commandoPullUp,
  kippingPullUp,
  frontLeverRow,
  ringPullUp,
  ringRow,
  ringMuscleUp,
  straightBarDip,
  backHipCircle,
  hangingKneeRaise,
  hangingWindshieldWipers,
  ringLSit,
  ringPushUp,
  ringFly,
  sissySquat,
  tuckJump,
  vSit,
  typewriterPullUp,
  kip,
  bridgeKickover,
  backHandspring,
];

/** The switcher's groups, categories and exercises both in alphabetical order (owner, 2026-09-13). */
const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });
export const grouped: readonly { category: string; items: readonly Exercise[] }[] = [...CATEGORIES]
  .sort(byName)
  .map((category) => ({
    category,
    items: exercises.filter((e) => e.category === category).sort((a, b) => byName(a.name, b.name)),
  }))
  .filter((g) => g.items.length > 0);

export const routeFor = (e: Exercise) => (e === exercises[0] ? "/" : `/${e.slug}`);
