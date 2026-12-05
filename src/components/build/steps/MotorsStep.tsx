import { StepLayout } from "@/components/build/StepLayout";
import { PartCategoryPicker } from "@/components/build/PartCategoryPicker";

export function MotorsStep() {
  return (
    <StepLayout
      title="Pick your motors"
      description="Locked to your frame size and battery voltage, and sold as a full set of 4. Props come next, matched to the shaft of the motors you pick."
    >
      <PartCategoryPicker stepId="motors" category="motor" title="Motors" />
    </StepLayout>
  );
}
