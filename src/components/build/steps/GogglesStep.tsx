import { StepLayout } from "@/components/build/StepLayout";
import { PartCategoryPicker } from "@/components/build/PartCategoryPicker";

/** Shown only when the builder owns no goggles and flies FPV — skipped otherwise (see syncDerivedSkips). */
export function GogglesStep() {
  return (
    <StepLayout
      title="Pick your FPV goggles"
      description="Every pair here can show the video system on this drone."
    >
      <PartCategoryPicker stepId="goggles" category="goggles" title="FPV Goggles" />
    </StepLayout>
  );
}
