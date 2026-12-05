"use client";

import { useBuildStore } from "@/store/buildStore";
import { StepLayout } from "@/components/build/StepLayout";
import { PartCategoryPicker } from "@/components/build/PartCategoryPicker";
import { isVtxStepCovered } from "@/lib/utils/stepSideEffects";

/**
 * The video transmitter — analog builds only. On a digital build the air unit picked at the
 * camera step already is the transmitter, so Continue skips this step; it can still be opened
 * from the route, and then says why there is nothing to pick.
 */
export function VtxStep() {
  const build = useBuildStore((s) => s.build);

  if (isVtxStepCovered(build)) {
    return (
      <StepLayout title="Video transmitter" description="Nothing to pick here.">
        <p className="banner">
          ✓ Covered by the air unit you picked at the camera step — it is the camera and the video transmitter in one.
        </p>
      </StepLayout>
    );
  }

  return (
    <StepLayout title="Pick your video transmitter" description="Analog VTXs only, to pair with the analog camera you picked.">
      <PartCategoryPicker stepId="vtx" category="vtx" title="Analog Video Transmitter" />
    </StepLayout>
  );
}
