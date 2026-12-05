import { StepLayout } from "@/components/build/StepLayout";
import { PartCategoryPicker } from "@/components/build/PartCategoryPicker";

export function ReceiverStep() {
  return (
    <StepLayout title="Pick your receiver" description="Matched to the radio protocol of the controller you declared at the start.">
      <PartCategoryPicker stepId="receiver" category="rx" title="Radio Receiver" />
    </StepLayout>
  );
}
