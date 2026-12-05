import type { BuildStepId, PartCategory } from "@/types/taxonomy";
import type { BuildState } from "@/types/buildState";

/**
 * Which product category a step shops, given current build state. One part per step — the
 * camera step is the only one that depends on state: a digital build's camera comes as an air
 * unit (camera + VTX in one), an analog build's as a bare camera.
 */
export function getCategoriesForStep(state: BuildState, stepId: BuildStepId): PartCategory[] {
  switch (stepId) {
    case "frame":
      return ["frame"];
    case "motors":
      return ["motor"];
    case "props":
      return ["props"];
    case "fc_esc_stack":
      return ["aio_fc_esc"];
    case "camera":
      return state.videoSystem === "digital" ? ["vtx_cam_combo"] : ["camera"];
    case "vtx":
      return ["vtx"];
    case "receiver":
      return ["rx"];
    case "battery":
      return ["battery"];
    default:
      return [];
  }
}

const PART_SELECTION_STEPS: ReadonlySet<BuildStepId> = new Set<BuildStepId>([
  "frame",
  "motors",
  "props",
  "fc_esc_stack",
  "camera",
  "vtx",
  "receiver",
  "battery",
]);

export function isPartSelectionStep(stepId: BuildStepId): boolean {
  return PART_SELECTION_STEPS.has(stepId);
}
