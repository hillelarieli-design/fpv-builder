import type { BuildStepId, PartCategory } from "@/types/taxonomy";
import type { BuildState } from "@/types/buildState";
import type { CatalogItem, PartSpec } from "@/types/input";
import type { EvaluatedOption } from "@/types/compatibility";
import { COMPATIBILITY_RULES } from "./rules";

export function rulesFor(stepId: BuildStepId, category: PartCategory) {
  return COMPATIBILITY_RULES.filter((rule) => {
    const steps = typeof rule.appliesToStep === "string" ? [rule.appliesToStep] : rule.appliesToStep;
    return steps.includes(stepId) && (!rule.appliesToCategory || rule.appliesToCategory.includes(category));
  });
}

/** Evaluate a single spec (from a catalog item or parsed free text) against the active rules for a step/category. */
export function evaluateSpec(
  state: BuildState,
  stepId: BuildStepId,
  category: PartCategory,
  spec: PartSpec
): { compatible: boolean; blockedReasons: string[]; blockedReasonCodes: string[] } {
  const blockedReasons: string[] = [];
  const blockedReasonCodes: string[] = [];
  for (const rule of rulesFor(stepId, category)) {
    const result = rule.filter(state, spec);
    if (!result.compatible) {
      blockedReasons.push(rule.explain(state, spec));
      if (result.reasonCode) blockedReasonCodes.push(result.reasonCode);
    }
  }
  return { compatible: blockedReasons.length === 0, blockedReasons, blockedReasonCodes };
}

/** Evaluate a pool of catalog items for a step/category against the current build state. */
export function getAvailableOptions(
  state: BuildState,
  stepId: BuildStepId,
  category: PartCategory,
  candidatePool: CatalogItem[]
): EvaluatedOption<CatalogItem>[] {
  return candidatePool.map((item) => ({ option: item, spec: item.specs, ...evaluateSpec(state, stepId, category, item.specs) }));
}

/** Human-readable list of active constraints for a step/category — feeds Module 2's query builder. */
export function deriveConstraintsSummary(state: BuildState, stepId: BuildStepId, _category: PartCategory): string[] {
  const summary: string[] = [];
  if ((stepId === "motors" || stepId === "fc_esc_stack") && state.cellCount) summary.push(state.cellCount);
  if (state.frameSizeClass) summary.push(state.frameSizeClass.replace(/_/g, " "));
  return summary;
}
