"use client";

import { useBuildStore } from "@/store/buildStore";
import { StepLayout } from "@/components/build/StepLayout";
import { PartCategoryPicker } from "@/components/build/PartCategoryPicker";

/**
 * The battery, matched to the cell count chosen upstream. Batteries are size-gated like any
 * other airframe-bound part (see SIZE_DEPENDENT_CATEGORIES): a 6S pack has no business on a
 * 2" whoop.
 */
export function BatteryStep() {
  const cellCount = useBuildStore((s) => s.build.cellCount);

  return (
    <StepLayout
      title="Pick your battery"
      description={
        cellCount
          ? `Packs matched to your ${cellCount} target voltage and frame size.`
          : "Choose a cell count earlier in the build to filter these to what fits."
      }
    >
      <PartCategoryPicker stepId="battery" category="battery" title="Battery" />
    </StepLayout>
  );
}
