# Whole-body activation with MyoFullBody (MuJoCo)

Estimates muscle activation over one exercise cycle with the MyoFullBody model
from [amathislab/musclemimic_models](https://github.com/amathislab/musclemimic_models)
(MyoSuite legs, torso and arms joined; 416 muscles; Apache-2.0). It replaces
the OpenSim pipeline in `tools/opensim` for display, because that model has no
arm or shoulder muscles and could not say anything about a pull-up. The
OpenSim pipeline stays as a cross-check for the squat.

Runs locally in WSL: MuJoCo ships aarch64 wheels, OpenSim does not.

## Setup

```bash
git clone --depth 1 https://github.com/amathislab/musclemimic_models tools/myo/vendor/musclemimic_models
python3 -m venv tools/myo/.venv
tools/myo/.venv/bin/pip install mujoco numpy scipy
```

`vendor/`, `.venv/` and `out/` are gitignored.

## Run

```bash
tools/myo/.venv/bin/python tools/myo/estimate.py src/lib/motion/bodyweight-squat-3d.json tools/myo/out/squat.json --anchor feet --duration 3.2
tools/myo/.venv/bin/python tools/myo/designed_clip.py pull-up tools/myo/out/pull-up-3d.json
tools/myo/.venv/bin/python tools/myo/estimate.py tools/myo/out/pull-up-3d.json tools/myo/out/pull-up.json --anchor hands --bar 2.3 --duration 3.6
```

`--duration` must match the exercise's `durationMs`: the accelerations, and so
the reserves, depend on the tempo. Copy the result to `src/lib/activation/`
and wrap the exercise with `withEstimatedActivation`. `--stage ik|id` stops
after that stage for checking.

## What it does, and what to check in its output

1. **IK.** `rigfk.py` poses the app's rig exactly as `AnatomyFigure.tsx` does
   (same anchoring), then per frame a bounded least squares over the trunk,
   hip, knee, ankle, shoulder and elbow coordinates makes the model's segment
   directions match the figure's. Roll-like coordinates (hip rotation, plane
   of elevation, trunk twist) are pulled gently to rest because directions do
   not fix them. Coupled joints (knee translations, patella, scapula) follow
   the model's own equalities. For `--anchor feet` the heels are planted and
   the feet held flat; for `hands` the whole body is swung about the bar until
   the centre of mass hangs under it, which two hand forces require. The
   trajectory is then low-passed at 6 Hz over the cycle.
   *Check:* the printed joint ranges. The model's knee stops at 120° and the
   ankle at 30° dorsiflexion; the captured squat wants ~134° and more, so the
   bottom of the squat is the model's deepest squat, not the figure's.
2. **Inverse dynamics.** `mj_inverse` with contacts and joint limits off gives
   the total generalised force the motion needs. The six root rows are what the
   floor or the bar must supply: for the feet, a wrench at each foot's centre
   of pressure (under the centre of mass, within the foot), moments penalised;
   for the hands, forces only, since hands turn freely on a bar. What is left
   in the root rows after that is unphysical and printed as "unmet".
   *Check:* the vertical reaction should bracket body weight (827 N).
3. **Static optimisation.** Per frame, `lsq_linear` over all 416 activations in
   [0, 1] with a small quadratic penalty, against every non-root, non-coupled
   dof. The residual per dof is the reserve torque; the six largest are printed
   and written into `conditions`.
   *Check:* reserves above ~30 N m mean the model could not do the movement as
   posed — usually a joint at its range limit, or a strength the generic model
   lacks (the pull-up saturates the elbow flexors and shoulder extensors).
4. **Mapping.** `muscle-map.json` maps atlas ids to actuator name patterns;
   sub-parts and sides are averaged, activations get a three-sample cyclic
   average (their own rise time), and the result is written in the
   `EstimatedActivation` shape with 33 points per curve. Atlas muscles with no
   actuator (trapezius, rhomboids, transversus) are listed and stay qualitative.

Naming in the model: legs and trunk carry `_r`/`_l`; the arms are bare for
the right side and `_left` for the left.

## Arms: real bends

`settle_arms.py` turns a clip's arm bones about their own length so the elbow
is a hinge and the shoulder and forearm stay in range; elbows, wrists and
planted or gripping hands stay where the clip put them. `designed_clip.py`
calls it on any clip out of range. Its tables say what else a clip needs:
`EASED` (the hands leave the floor or hold nothing, so they relax there),
`FLARE` (the elbows carried out, for an overhand grip) and `ONTO_HANDLE` (the
site turns the hand further onto its handle). A capture is done by hand:

```
tools/myo/.venv/bin/python tools/myo/settle_arms.py --straighten src/lib/motion/{freestyle,backstroke}-3d.json
```

and converted with the options its hips and head were made with: freestyle `--anchor free --root-offset 0 0.216 0
--head follow --loop-blend 6`; backstroke `--anchor free --loop-blend 6`.
Mixamo captures are left as captured.

## Planted poses

A pose that bears weight on the floor is drawn with `planted()` (hands, knees
and feet given as places on the floor, the hips moving over them) or `wide()`
(standing wide, seen from the front), not by blending two whole poses: blended,
everything slides under hips that never move, and no one moves like that. A
foot goes somewhere by a stage that lifts it, one foot at a time, and the
stages follow the order a person does them in. To find a clip that skates,
measure how far each hand and foot travels while it is on the floor.

## Captures already on the site's skeleton

`settle_clip.py <slug>` does the same for a Mixamo capture after
`convert_clip.py` (clean-and-jerk, snatch, overhead-squat, kettlebell-swing,
sprint, wall-climb, pistol-squat). On a barbell it first makes the hold the
page makes (`src/components/grip.ts`; keep `BAR_LIE` and `WRIST_BEND` the same
in both), locks the elbows under a bar held overhead, and brings a sprinter's
elbows in from too far behind. The capture is kept as `<slug>.captured.glb`.

Then, last of all, `upright_clip.py <slug>` for the snatch, the overhead squat and the clean
and jerk: they were captured with the bar held up to 65 degrees behind the line of the trunk,
more than a shoulder allows. The trunk sits up and the arms come forward until it is within 35.
Wherever the bar is overhead it is also levelled, and pushed up until both elbows lock.

## Hands and feet that skate

`plant_clip.py <slug>` goes after `floor_clip.py`, on a capture whose hands or
feet slide while they are down (plank, burpee, pike-walk, overhead-squat,
kettlebell-swing, snatch, and the hand of side-plank). `PLANTS` in it says
when each one is down; there it is held still, and between two places it is
lifted over the floor. Running `floor_clip.py` again afterwards is not needed;
to start over, convert and floor the clip again first.

## Captures that do not end where they began

The page plays every clip as a loop. `loop_clip.py <slug>` closes one that
jumps when it starts again: `LOOPS` in it says which frames to keep, what to
play backwards on the way out, where to walk the feet back, and how many frames
to ease together (overhead-squat, clean-and-jerk, plank, wall-climb). A climb
is held in place and the page moves the staircase instead (stairs; `rise` and
`run` in `src/lib/exercises/stairs.ts` are a quarter of what it prints). It goes
before `floor_clip.py` and `plant_clip.py`, and drops the tracks the page does
not play: one left on the old, longer clock makes a cut clip stand still.

## On the wall

`src/lib/holds.json` says, for every climbing page, where on one flat wall each
hand and foot holds and from when to when. The page draws those holds and closes
the hands on them, and `climb_clip.py <slug>` puts the limbs on them: there a
limb does not move, in between it travels as it did, and the body leans in only
as far as an arm or a leg needs. wall-climb is two captured clips and goes
through `loop_clip.py` first. The others are designed (`CLIMBS` in
`designed_clip.py`): solve, convert, then `climb_clip.py`, never
`floor_clip.py`. A move is given as its stages one way; the way back is the same
in the time that is left, so a hold that ends at t on the way out begins again
at `release + (1 - release) * (1 - t / enter)`.

A hold's `part` is what of the limb is on it: `heel`, `top` (of the forefoot, a toe
hook, drawn as a horn beside it), `smear` (the sole on bare wall) or `palm` (flat
on the wall's top, placed by the wrist, with the push-up's fingers). Without one it is
the ball of the foot or the grip; `size: "edge"` draws a thin foothold.

A hand hold with a `grip` is taken with one of `fit_grip.py`'s climbing hands: `into`
is the way the fingertips point, `press` the way they press (down on an edge, inward
on a sidepull, outward on a gaston, up on an undercling), and the page draws the hold
square to that. Without one it is a jug. `take()` in `designed_clip.py` is the whole
movement: off the jug, onto the hold, the weight onto it, and back.

What to look for in a new one: a knee that turns in passes between the hips and
the wall, never out and round behind, so the hips come out and up for it; the shoulders turn about half as
far as the hips, or the reaching arm ends up behind the back; an elbow's
direction must not run along the arm, or the arm spins.

## Palms

The stretches (`STRETCHES`) and the water sports (`WATER_SPORTS`) are stages of the
gym's poser. A stretch's arms swing from stage to stage by their joints, not by
straight lines between the hands' places, which cut past the shoulder. A paddle, oar,
tow handle or boom is given by its own place and way and the hands by theirs on it, so
they never slide; `src/components/water-gear.ts` draws it from the hands, and its
numbers are the design's (`WATER`, `DECK`, `SUP_PADDLE`, `CANOE_PADDLE`, `OAR_LOCK`).

`palm_clip.py <slug>` runs last on a designed clip whose hands press on the floor (or
on something in its `TOP`): the fingers flat, the hand level, the wrist down until the
palm touches. Without it the fingers keep the droop they were modelled in and prop the
hand up. A clip solved and converted again needs it again.

## Toes

`toe_clip.py <slug>` runs last of all on a clip that stands on its toes: burpee,
calf-raise, calf-stretch, clean-and-jerk, crow-pose, downward-dog, handstand, headstand,
jumping-jacks, low-lunge, lunge, pike-push-up, pike-walk, planche, plank, push-up,
shoulder-tap, snatch, sprint and sun-salutation. It brings the ball of the foot to the
floor (or the step, `FLOOR`) and turns each toe up until it lies there; a foot tipped past
what toes allow is let down, and one leaning on an edge is levelled. A straight leg takes
the body down with it (`BEARS`), and in a plank the feet stand a little further in
(`PLANK`). A clip converted again needs it again; one that has it is left alone.

## Gym lifts

`gym` in `designed_clip.py` poses the free weights and the leg machines: hips, trunk,
feet, and each arm by the way its bones point or by the handle it holds. After
`convert_clip.py` and `floor_clip.py`, the shrug, back squat and good morning need
`gym_clip.py <slug>` (it lifts the collarbones or draws them back, which a design cannot;
its angles and `BLADES` in the design are the same) and the one-arm row needs `palm_clip.py`. The seats,
grips and slopes of the leg machines are written twice, there and in
`src/lib/exercises/gym.ts`; keep them the same.

`SKILLS` there holds the calisthenics and gymnastics. `bar_pull` hangs a body from
the shoulders down, `on_hands` stands it on its palms, `ring_at` says how high a ring
hangs once it is drawn aside. A ring turns freely, so the ring muscle-up lays it
square across the forearm each frame; keep the shoulders 14 cm or more from the ring
as they pass it, or the elbow flips. `RINGS`, `FLAG_POLE` and `NORDIC_BAR` are also
in `src/lib/exercises/skills.ts` and `bars.ts`: change both.

`over_backward` there goes from the feet to the hands to the feet (bridge kickover, back
handspring), and `thrown` is a body's flight (back tuck, tuck jump). How far the two
backward ones have gone (`KICKOVER_GONE`, `SPRING_GONE`) is also in
`src/lib/exercises/seven.ts`, sampled, and less than nothing: change both. A hand leaving
the floor turns its forearm evenly; blending joints or hands from one pose to the next
spins the wrist or drives the elbow through the floor.

The twenty of 2026-12-26 (`src/lib/exercises/staples.ts`) use it too. After
`floor_clip.py`: the bird dog, mountain climber and bench dip need
`palm_clip.py`; then the mountain climber, reverse lunge, jump squat and high
knees `toe_clip.py`. A side-to-side one is designed for the right and mirrored
(`both_ways`); `mirror_sample` alone turns arms over that move about more than
the world's x.

## Kneecaps

The figure's kneecap sits in the groove at the end of the thigh bone at every
bend, and the quadriceps slide down the thigh and over its end with it. No clip
has this: `tools/blender/knee_bones.py` gives each knee three helper bones and
the page moves them from the knee's bend (`src/components/kneecap.ts`, whose
path was fitted to these bones: 40 to 140 degrees of bend, the patella never
nearer the femur than 1.6 mm, 12.6 mm away on average as with the leg straight).
The tools here leave the helper bones at rest.

## Equipment

A body part inside a bench, a block or a bar is easy to miss from one side.
Measure it on the page, where the equipment is: every skin point against every
box, cylinder and sphere drawn, through the cycle (2026-12-24: thirteen pages of
fifty-five had more than a light touch). A back or a thigh pressed on a pad
settles where its skin is, so the pads are drawn there (0.405 for `BENCH_TOP`).

## On the floor

`floor_clip.py <slug>` goes last, on the converted GLB: it measures the figure's
skin, lays the bearing palms flat, and raises hands, feet, knees and body out
of the floor, straight arms and legs staying straight. It marks the clip and
will not do it twice; convert again to start over. Run on: half-moon plank burpee push-up low-lunge
childs-pose downward-dog side-plank pigeon-pose sun-salutation handstand
double-leg-lift cobra-pose headstand seated-twist pike-push-up cat-cow planche
crow-pose wheel-pose quad-stretch copenhagen-plank pike-walk chair-pose
triangle-pose straight-leg-raise flutter-kicks sit-up glute-bridge
bicycle-crunch hollow-hold v-up straight-leg-sit-up hamstring-stretch
foam-rolling warrior-1 calf-stretch tree-pose overhead-squat clean-and-jerk. A new floor exercise needs it too: the page draws the floor only
as a shadow, so a hand 20 cm through it is easy to miss. `--check` only measures.

## Lifts: where the bar goes

A held bar travels straight up and down over the middle of the foot, and
lifter plus bar must balance over the feet. `bar_lift` keeps the wrists on
`BAR_LINE` and angles the straight arms to it; the hips have to go back far
enough for that. The press goes straight up past the face, then in over the
shoulders (`PRESS_LINE`); the bench press from the lower chest to over the
shoulders.

## Known limits

- Generic 84 kg model, unscaled to the figure; leg lengths differ by ~2 cm.
- Direction-only IK: forearm pronation and hand orientation are not matched.
- A designed clip (`designed_clip.py`) has no dynamics of its own; the swing
  correction makes it hang honestly but the bar-axis moment it cannot balance
  is reported, not resolved.
- The 3D retargeter pitches the squat's foot ~20° toes-down; the flat-foot
  rule here hides that, the viewer does not (see `TASKS.md`).

## Grips

A closed hand is one constant pose relative to the hand bone, the same on every
page. `fit_grip.py` finds it, curling each finger of the skinned hand round a
bar until its skin touches, and writes `src/lib/grips.json`: the finger
rotations, and the point and axis of what is held. Two things read that file,
and must agree:

- `designed_clip.py` places the hands of a designed clip by the grip's point
  and axis (`_grip_point`, `_racket_local`), not by the wrist.
- `src/components/grip.ts` holds the equipment at run time: each frame it lays
  the grip's axis along the bar, shaft, rope or handle and moves the arm by
  what that takes, so a captured clip's hands stay on the bar too. Which way
  round a hand holds is settled once per clip; deciding it per frame flipped
  hands over wherever two lines crossed.

Re-run `fit_grip.py` after rebuilding the figure, then re-solve the designed
clips that hold something. `EA_POOL` sets the solver's worker processes.
