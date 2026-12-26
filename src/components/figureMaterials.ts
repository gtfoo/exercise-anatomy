import * as THREE from "three";
import type { Exercise } from "@/lib/exercises/types";
import { levelAt } from "@/lib/exercises/types";
import { BONE, COLD, HOT, HIGHLIGHT, LIGAMENT, NERVE, NERVE_LIT, TENDON, muscleRgb } from "@/lib/palette";

/**
 * The exporter's node name a mesh belongs to, minus numeric suffixes: a muscle
 * id with its side ("gluteus-medius_L"), a bone group ("bone-femur_L",
 * "bone-sacrum"), "context-muscles" or "skeleton".
 */
export function ownerName(mesh: THREE.Object3D): string {
  let top: THREE.Object3D = mesh;
  for (let o: THREE.Object3D | null = mesh; o && !(o as THREE.Bone).isBone && o.type !== "Scene"; o = o.parent) {
    if (o.name && !/^(Armature|Scene)(\.\d+)?$/.test(o.name)) top = o;
  }
  let n = top.name;
  while (/[._]?\d+$/.test(n)) n = n.replace(/[._]?\d+$/, "");
  return n;
}

/** "gluteus-medius_L" -> { id: "gluteus-medius", side: "L" }; an unsided name is its own id with side "L". */
export function splitSide(owner: string): { id: string; side: "L" | "R" } {
  const m = /^(.*)_(L|R)$/.exec(owner);
  return m ? { id: m[1], side: m[2] as "L" | "R" } : { id: owner, side: "L" };
}

export type FigureMaterials = Record<string, THREE.MeshStandardMaterial>;

const key = (id: string, side: "L" | "R") => `${id}_${side}`;
const isBone = (id: string) => id.startsWith("bone-") || id === "skeleton";
const isLigament = (id: string) => id.startsWith("lig-") || id === "ligaments";
const isTendon = (id: string) => id.startsWith("tendon-");
const isNerve = (id: string) => id.startsWith("nerve-") || id === "nerves";
export type PartView = "muscles" | "bones" | "ligaments" | "tendons" | "nerves";

/** The tab a page shows: the one asked for when the page has that list, else the muscles. */
export function viewFor(exercise: Exercise, tab: PartView): PartView {
  const has =
    tab === "bones" ? !!exercise.bones : tab === "ligaments" ? !!exercise.ligaments : tab === "tendons" ? !!exercise.tendons : tab === "nerves" ? !!exercise.nerves : true;
  return has ? tab : "muscles";
}

/** Which tab of the atlas a part belongs to: its bones, ligaments, tendons or nerves, or (everything else) its muscles. */
export function partView(id: string): PartView {
  return isBone(id) ? "bones" : isLigament(id) ? "ligaments" : isTendon(id) ? "tendons" : isNerve(id) ? "nerves" : "muscles";
}

/**
 * One material per muscle side this exercise names, one per bone group it
 * lists, plus the resting context and the rest of the skeleton, assigned to
 * every skinned mesh by its owner name. Muscles the exercise does not name
 * render as resting and are not clickable; bones it does not list render as
 * plain skeleton and are not clickable either.
 */
export function bindMaterials(
  scene: THREE.Group,
  ids: Set<string>,
  boneIds: Set<string> = new Set(),
  ligamentIds: Set<string> = new Set(),
  tendonIds: Set<string> = new Set(),
  nerveIds: Set<string> = new Set(),
): FigureMaterials {
  const materials: FigureMaterials = {};
  for (const id of ids) for (const side of ["L", "R"] as const) materials[key(id, side)] = new THREE.MeshStandardMaterial({ color: COLD, roughness: 0.62, transparent: true });
  materials["context-muscles"] = new THREE.MeshStandardMaterial({ color: COLD, roughness: 0.62, transparent: true });
  // Opaque on purpose: in focus mode bone is the one thing allowed to hide a
  // selected muscle (the owner's rule, 2026-09-11); other muscles never do.
  materials.skeleton = new THREE.MeshStandardMaterial({ color: BONE, roughness: 0.8 });
  for (const id of boneIds) for (const side of ["L", "R"] as const) materials[key(id, side)] = new THREE.MeshStandardMaterial({ color: BONE, roughness: 0.8 });
  // Ligaments: one shared material on pages that do not list them, one per side on the atlas. Transparent, because
  // they fade (and stop writing depth) whenever a muscle is selected: only bone may hide it.
  materials.ligaments = new THREE.MeshStandardMaterial({ color: LIGAMENT, roughness: 0.55, transparent: true });
  for (const id of ligamentIds) for (const side of ["L", "R"] as const) materials[key(id, side)] = new THREE.MeshStandardMaterial({ color: LIGAMENT, roughness: 0.55, transparent: true });
  // Tendons the same way: they sit on the muscles they belong to, so they fade with them.
  materials.tendons = new THREE.MeshStandardMaterial({ color: TENDON, roughness: 0.4, transparent: true });
  for (const id of tendonIds) for (const side of ["L", "R"] as const) materials[key(id, side)] = new THREE.MeshStandardMaterial({ color: TENDON, roughness: 0.4, transparent: true });
  // Nerves: drawn only on the nerves tab (they run through and over the muscles), one shared material elsewhere.
  materials.nerves = new THREE.MeshStandardMaterial({ color: NERVE, roughness: 0.5, transparent: true, visible: false });
  for (const id of nerveIds) for (const side of ["L", "R"] as const) materials[key(id, side)] = new THREE.MeshStandardMaterial({ color: NERVE, roughness: 0.5, transparent: true });
  scene.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const owner = ownerName(mesh);
    const { id, side } = splitSide(owner);
    mesh.frustumCulled = false; // rest-pose bounds do not follow the skin
    if (isBone(id)) {
      const named = boneIds.has(id);
      mesh.userData.partId = named ? id : null;
      mesh.material = named ? materials[key(id, side)] : materials.skeleton;
    } else if (isLigament(id)) {
      const named = ligamentIds.has(id);
      mesh.userData.partId = named ? id : null;
      mesh.material = named ? materials[key(id, side)] : materials.ligaments;
    } else if (isTendon(id)) {
      const named = tendonIds.has(id);
      mesh.userData.partId = named ? id : null;
      mesh.material = named ? materials[key(id, side)] : materials.tendons;
    } else if (isNerve(id)) {
      const named = nerveIds.has(id);
      mesh.userData.partId = named ? id : null;
      mesh.material = named ? materials[key(id, side)] : materials.nerves;
    } else if (ids.has(id)) {
      mesh.userData.partId = id;
      mesh.material = materials[key(id, side)];
    } else {
      mesh.userData.partId = null;
      mesh.material = materials["context-muscles"];
    }
    // Pointer picking transforms every vertex of a skinned mesh in JS; only this page's named parts are clickable.
    if (!mesh.userData.partId) mesh.raycast = () => {};
  });
  return materials;
}

const hot = new THREE.Color(HOT);
const cold = new THREE.Color(COLD);
const highlight = new THREE.Color(HIGHLIGHT);
const bone = new THREE.Color(BONE);
const ligament = new THREE.Color(LIGAMENT);
const tendon = new THREE.Color(TENDON);
const nerveColour = new THREE.Color(NERVE);
const nerveLit = new THREE.Color(NERVE_LIT);

/** Per-frame colours: activation ramp per side, hover/selection glow, and the focus fade, for the part selected or, before it, the one pointed at in the list. */
export function paintMaterials(materials: FigureMaterials, exercise: Exercise, t: number, hovered: string | null, selected: string | null, view: PartView = "muscles", previewed: string | null = null) {
  const focus = previewed ?? selected; // what the rest is faded for
  const boneView = view === "bones" || view === "ligaments" || view === "tendons"; // those tabs ghost the muscles alike
  // On the nerves tab the muscles ghost so the nerves read; a picked nerve tints the muscles it supplies, red in full,
  // paler in part, still see-through so the nerve shows inside them.
  const nerveView = view === "nerves";
  const nerve = nerveView ? exercise.nerves?.find((n) => n.id === selected) : undefined;
  const hoverNerve = nerveView ? exercise.nerves?.find((n) => n.id === hovered) : undefined;
  const supply = (n: typeof nerve, id: string) => (!n ? 0 : n.muscles.includes(id) ? 1 : n.partly?.includes(id) ? 0.5 : 0);
  for (const m of exercise.muscles) {
    if (nerveView) {
      const s = supply(nerve, m.id);
      for (const side of ["L", "R"] as const) {
        const mat = materials[key(m.id, side)];
        if (!mat) continue;
        mat.color.copy(cold).lerp(hot, s);
        if (supply(hoverNerve, m.id) > 0) mat.emissive.copy(highlight).multiplyScalar(0.35);
        else mat.emissive.copy(hot).multiplyScalar(s * 0.3);
        mat.opacity = s > 0 ? 0.55 : 0.1;
        mat.depthWrite = false;
      }
      continue;
    }
    for (const side of ["L", "R"] as const) {
      const mat = materials[key(m.id, side)];
      if (!mat) continue;
      const level = levelAt(side === "R" && m.right ? m.right : m.curve, t);
      const stretchCurve = side === "R" && m.stretchRight ? m.stretchRight : m.stretch;
      const stretch = stretchCurve ? levelAt(stretchCurve, t) : 0;
      const [r, g, b] = muscleRgb(level, stretch);
      mat.color.setRGB(r, g, b, THREE.SRGBColorSpace);
      const lit = hovered === m.id || selected === m.id;
      // A selected muscle keeps its activation colour (the owner wants to read it in focus mode, 2026-09-11): it only
      // glows a little in its own colour. The orange tint is for hovering, a passing cue.
      // On the atlas nothing is working, so a selected muscle would stay off-white against off-white bone: paint it
      // the working red instead (owner, 2026-09-11), and glow a little so it reads through the skeleton's shading.
      if (selected === m.id && exercise.static) {
        mat.color.copy(hot);
        mat.emissive.copy(hot).multiplyScalar(0.3);
      } else if (selected === m.id) mat.emissive.copy(mat.color).multiplyScalar(0.2);
      else if (lit) mat.emissive.copy(highlight).multiplyScalar(0.35);
      else mat.emissive.copy(hot).multiplyScalar(level * 0.25);
      // A selected bone or ligament fades the muscles too, so it can be seen through them; those tabs fade them all.
      const faded = (focus !== null && (previewed !== null ? previewed !== m.id : !lit)) || boneView;
      mat.opacity = faded ? 0.12 : 1;
      // A faded muscle must not write depth: drawn before the selected one it
      // would still hide it (a clamshell's bent thigh over the abdomen did
      // exactly that). With depth off, a selected muscle is visible from every
      // angle through every other muscle; only the opaque skeleton can hide it.
      mat.depthWrite = !faded;
    }
  }
  // On the bones and nerves tabs every muscle is ghosted the whole time, so the skeleton and nerves read.
  const ghost = focus !== null || boneView || nerveView;
  materials["context-muscles"].opacity = ghost ? 0.12 : 1;
  materials["context-muscles"].depthWrite = !ghost;
  // Bones stay opaque and bone-coloured whatever is selected; a selected bone is painted the working red, a hovered one
  // glows orange, so a rib cage or a femur reads against the rest of the skeleton.
  for (const b of exercise.bones ?? []) {
    for (const side of ["L", "R"] as const) {
      const mat = materials[key(b.id, side)];
      if (!mat) continue;
      if (selected === b.id) {
        mat.color.copy(hot);
        mat.emissive.copy(hot).multiplyScalar(0.3);
      } else {
        mat.color.copy(bone);
        mat.emissive.copy(highlight).multiplyScalar(hovered === b.id ? 0.35 : 0);
      }
    }
  }
  // Ligaments sit on the bones, inside the muscles; tendons on the muscles they belong to. On its own tab each kind is
  // solid and the selected one red. Elsewhere they fade and stop writing depth whenever something else is the subject
  // (a selected muscle: only bone may hide it; the bones tab; the other's tab), so they never hide it.
  const subject = focus !== null ? partView(focus) : null;
  const connective = [
    { kind: "ligaments" as const, base: materials.ligaments, colour: ligament, list: exercise.ligaments ?? [] },
    { kind: "tendons" as const, base: materials.tendons, colour: tendon, list: exercise.tendons ?? [] },
  ];
  for (const c of connective) {
    const faded = (view !== "muscles" && view !== c.kind) || (subject !== null && subject !== c.kind);
    for (const mat of [c.base, ...c.list.flatMap((g) => [materials[key(g.id, "L")], materials[key(g.id, "R")]])]) {
      if (!mat) continue;
      mat.color.copy(c.colour);
      mat.emissive.setRGB(0, 0, 0);
      mat.opacity = faded ? 0.2 : 1;
      mat.depthWrite = !faded;
    }
    for (const g of c.list) {
      for (const side of ["L", "R"] as const) {
        const mat = materials[key(g.id, side)];
        if (!mat) continue;
        if (selected === g.id) {
          mat.color.copy(hot);
          mat.emissive.copy(hot).multiplyScalar(0.3);
        } else if (hovered === g.id) mat.emissive.copy(highlight).multiplyScalar(0.35);
      }
    }
  }
  // Nerves show on their own tab only. There a picked nerve glows bright yellow (red would vanish into the red of the
  // muscles it supplies) and the others fade, and stop writing depth, so it reads through them; a hovered one glows.
  const nerveMats = [materials.nerves, ...(exercise.nerves ?? []).flatMap((n) => [materials[key(n.id, "L")], materials[key(n.id, "R")]])];
  for (const mat of nerveMats) {
    if (!mat) continue;
    mat.visible = nerveView;
    mat.color.copy(nerveColour);
    mat.emissive.setRGB(0, 0, 0);
    mat.opacity = nerve ? 0.25 : 1;
    mat.depthWrite = !nerve;
  }
  for (const n of exercise.nerves ?? []) {
    for (const side of ["L", "R"] as const) {
      const mat = materials[key(n.id, side)];
      if (!mat) continue;
      if (selected === n.id) {
        mat.color.copy(nerveLit);
        mat.emissive.copy(nerveLit).multiplyScalar(0.6);
        mat.opacity = 1;
        mat.depthWrite = true;
      } else if (hovered === n.id) mat.emissive.copy(highlight).multiplyScalar(0.5);
    }
  }
}
