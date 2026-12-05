import { chosenParts, targetFor, VERIFIED_PARTS } from "@/lib/compat/catalog";
import { categoriesFor, coveredCategories, offersFor, type AnySheet } from "@/lib/compat/contracts";
import { rankForPriority } from "@/lib/compat/ranking";
import { resolveEffectivePriority } from "@/lib/build/recommendation";
import type { BuildState } from "@/types/buildState";
import { CATEGORY_STEP, type PartCategory } from "@/types/taxonomy";

/**
 * "Pick all parts for me": once the questions are answered, every part not yet picked is filled
 * with the best-ranked part for the builder's priority — through `offersFor`, the same check every
 * step uses, so each pick fits everything before it and a full build is always still reachable.
 * Parts already picked stay. The builder lands on the summary and changes any part from there.
 */
export function autoPick(build: BuildState): { state: BuildState } | { error: string } {
  const t = targetFor(build);
  if (!t) return { error: "Answer the size, battery and video questions first." };
  const priority = resolveEffectivePriority(build.priority, build.customPriorityText).resolved;

  const chosen: AnySheet[] = [...chosenParts(build)];
  const added: AnySheet[] = [];
  for (const category of categoriesFor(t)) {
    if (chosen.some((p) => p.category === category) || coveredCategories(chosen).has(category)) continue;
    const open = offersFor(category, chosen, VERIFIED_PARTS, t)
      .filter((o) => o.blocked === null)
      .map((o) => o.product);
    if (open.length === 0) return { error: "No checked part fits here with what you've picked. Change an earlier pick and try again." };
    const pick = rankForPriority(open, priority)[0]?.part ?? open[0];
    chosen.push(pick);
    added.push(pick);
  }

  const resolvedListings = { ...build.resolvedListings };
  const completedSteps = new Set(build.completedSteps);
  for (const p of added) {
    if (!p.listing) continue;
    resolvedListings[p.category as PartCategory] = p.listing;
    completedSteps.add(CATEGORY_STEP[p.category as PartCategory]);
  }
  return { state: { ...build, resolvedListings, completedSteps, currentStepId: "summary" } };
}
