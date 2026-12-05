import { StepLayout } from "@/components/build/StepLayout";
import { PartCategoryPicker } from "@/components/build/PartCategoryPicker";

export function FrameStep() {
  return (
    <StepLayout title="Pick your frame" description="Already filtered to your chosen build size.">
      <PartCategoryPicker stepId="frame" category="frame" title="Frame" educationalTopicId="mounting_pattern" />
    </StepLayout>
  );
}
