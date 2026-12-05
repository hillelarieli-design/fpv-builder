import type { BuildStepId, PartCategory } from "./taxonomy";
import type { PartSpec } from "./input";
import type { BuildState } from "./buildState";

export interface CompatibilityResult {
  compatible: boolean;
  reasonCode?: string;
}

export interface CompatibilityConstraint {
  id: string;
  /** A list when one rule guards parts chosen on different steps (combo units and VTXs). */
  appliesToStep: BuildStepId | readonly BuildStepId[];
  /** Restrict this rule to specific part categories within the step; omit to apply to all. */
  appliesToCategory?: PartCategory[];
  /** Given current build state, decide whether a candidate spec is valid for this step. */
  filter: (state: BuildState, candidate: PartSpec) => CompatibilityResult;
  /** Human-readable explanation of the rule, shown when an option is filtered out. */
  explain: (state: BuildState, candidate: PartSpec) => string;
}

export interface EvaluatedOption<T> {
  option: T;
  spec: PartSpec;
  compatible: boolean;
  blockedReasons: string[];
  blockedReasonCodes: string[];
}
