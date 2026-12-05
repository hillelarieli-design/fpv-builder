import type { GoggleEcosystem, RadioProtocol } from "@/types/taxonomy";
import type { PartSelection } from "@/types/input";
import { selectionSpec } from "@/types/input";
import type { BuildState } from "@/types/buildState";

export function deriveGoggleEcosystem(selection: PartSelection | undefined): GoggleEcosystem {
  return selectionSpec(selection)?.goggleEcosystem ?? "none";
}

export function deriveControllerProtocol(selection: PartSelection | undefined): RadioProtocol {
  return selectionSpec(selection)?.protocol ?? "none";
}

export function deriveFrameSpec(state: BuildState) {
  return selectionSpec(state.selections.frame);
}

export function deriveMotorSpec(state: BuildState) {
  return selectionSpec(state.selections.motor);
}
