import type { BuildState, InvalidatedPart } from "@/types/buildState";
import type { PartCategory } from "@/types/taxonomy";
import { CATEGORY_STEP as CATEGORY_TO_STEP } from "@/types/taxonomy";
import type { PartSpec } from "@/types/input";
import { selectionSpec } from "@/types/input";
import { evaluateSpec } from "./engine";

export const CATEGORY_LABELS: Record<PartCategory, string> = {
  frame: "Frame",
  motor: "Motors",
  fc: "Flight Controller",
  esc: "ESC",
  aio_fc_esc: "FC / ESC Stack",
  vtx: "VTX",
  camera: "Camera",
  vtx_cam_combo: "VTX / Camera Combo",
  rx: "Receiver",
  props: "Propellers",
  battery: "Battery",
  radio: "Radio Controller",
  goggles: "FPV Goggles",
  accessory: "Battery & Accessories",
};

/**
 * Evaluation order matters: a category can depend on an earlier one (props depend on the
 * chosen motor's shaft; the stack depends on the frame's mounting pattern). Revalidating in
 * build order means a cleared upstream part stops constraining everything downstream of it,
 * rather than cascading a stale value into further false rejections.
 */
const REVALIDATION_ORDER: PartCategory[] = [
  "frame",
  "motor",
  "aio_fc_esc",
  "fc",
  "esc",
  "vtx_cam_combo",
  "vtx",
  "camera",
  "rx",
  "props",
  "accessory",
];

/** Accessories are user preference (bags, tools, chargers) and carry no build constraints. */
const NEVER_INVALIDATED: ReadonlySet<PartCategory> = new Set(["accessory"]);

function effectiveSpec(state: BuildState, category: PartCategory): PartSpec | undefined {
  return selectionSpec(state.selections[category]) ?? state.resolvedListings[category]?.matchedSpec;
}

/**
 * Re-checks every already-chosen part against the current build state and drops the ones
 * that no longer fit — e.g. switching 6S → 4S invalidates a 1750KV motor.
 *
 * Returns a new state plus the list of what was removed, so the UI can tell the user rather
 * than silently emptying their build.
 */
export function revalidateBuild(state: BuildState): { state: BuildState; cleared: InvalidatedPart[] } {
  const cleared: InvalidatedPart[] = [];
  const selections = { ...state.selections };
  const resolvedListings = { ...state.resolvedListings };

  // Work against a draft so each decision sees the already-cleared upstream results.
  let draft: BuildState = { ...state, selections, resolvedListings };

  for (const category of REVALIDATION_ORDER) {
    if (NEVER_INVALIDATED.has(category)) continue;
    const spec = effectiveSpec(draft, category);
    if (!spec) continue;

    const stepId = CATEGORY_TO_STEP[category];
    const { compatible, blockedReasons } = evaluateSpec(draft, stepId, category, spec);
    if (compatible) continue;

    cleared.push({
      category,
      label: CATEGORY_LABELS[category],
      reason: blockedReasons[0] ?? "No longer compatible with your build",
    });
    delete selections[category];
    delete resolvedListings[category];
    draft = { ...draft, selections, resolvedListings };
  }

  if (cleared.length === 0) return { state, cleared };

  // A cleared part means its step is no longer satisfied — reopen it so the wizard's
  // Continue gate and progress bar reflect that there is work to redo.
  const completedSteps = new Set(draft.completedSteps);
  for (const item of cleared) {
    const stepId = CATEGORY_TO_STEP[item.category];
    const stillHasAPart = Object.keys(selections)
      .concat(Object.keys(resolvedListings))
      .some((c) => CATEGORY_TO_STEP[c as PartCategory] === stepId);
    if (!stillHasAPart) completedSteps.delete(stepId);
  }

  return {
    state: { ...draft, completedSteps, invalidatedParts: [...state.invalidatedParts, ...cleared] },
    cleared,
  };
}
