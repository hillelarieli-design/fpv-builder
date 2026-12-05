import { StepLayout } from "@/components/build/StepLayout";
import { PartCategoryPicker } from "@/components/build/PartCategoryPicker";

/** Shown only when the builder owns no radio — skipped otherwise (see syncDerivedSkips). */
export function RadioStep() {
  return (
    <StepLayout
      title="Pick your radio controller"
      description="Every radio here speaks the link of the receiver you chose, so it binds to this drone."
    >
      <PartCategoryPicker stepId="radio" category="radio" title="Radio Controller" />
    </StepLayout>
  );
}
