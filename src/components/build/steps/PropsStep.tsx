import { StepLayout } from "@/components/build/StepLayout";
import { PartCategoryPicker } from "@/components/build/PartCategoryPicker";

export function PropsStep() {
  return (
    <StepLayout
      title="Pick your propellers"
      description="Tri-blade, sized to your frame, and matched to the shaft of the motors you just picked."
    >
      <PartCategoryPicker stepId="props" category="props" title="Propellers" />
    </StepLayout>
  );
}
