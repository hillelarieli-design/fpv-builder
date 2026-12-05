import { StepLayout } from "@/components/build/StepLayout";
import { PartCategoryPicker } from "@/components/build/PartCategoryPicker";

export function FcEscStackStep() {
  return (
    <StepLayout title="Pick your flight controller & ESC" description="Already sized to your frame's mounting holes and power needs.">
      <PartCategoryPicker
        stepId="fc_esc_stack"
        category="aio_fc_esc"
        title="All-in-One FC/ESC Stack"
        educationalTopicId="mounting_pattern"
      />
    </StepLayout>
  );
}
