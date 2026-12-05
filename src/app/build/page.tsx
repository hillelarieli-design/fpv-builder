"use client";

import { useBuildStore, useHydrateBuildStore } from "@/store/buildStore";
import { BUILD_STEP_ORDER, STEP_LABELS } from "@/types/taxonomy";
import { StepLadder } from "@/components/build/StepLadder";
import { BuildHeader } from "@/components/build/BuildHeader";
import { BuildCard } from "@/components/build/BuildCard";
import { BuildSummaryBar } from "@/components/build/BuildSummaryBar";
import { InvalidationNotice } from "@/components/build/InvalidationNotice";
import { PriorityStep } from "@/components/build/steps/PriorityStep";
import { InitialGearStep } from "@/components/build/steps/InitialGearStep";
import { VideoSystemStep } from "@/components/build/steps/VideoSystemStep";
import { FrameSizeStep } from "@/components/build/steps/FrameSizeStep";
import { CellCountStep } from "@/components/build/steps/CellCountStep";
import { FrameStep } from "@/components/build/steps/FrameStep";
import { MotorsStep } from "@/components/build/steps/MotorsStep";
import { PropsStep } from "@/components/build/steps/PropsStep";
import { FcEscStackStep } from "@/components/build/steps/FcEscStackStep";
import { CameraStep } from "@/components/build/steps/CameraStep";
import { VtxStep } from "@/components/build/steps/VtxStep";
import { ReceiverStep } from "@/components/build/steps/ReceiverStep";
import { BatteryStep } from "@/components/build/steps/BatteryStep";
import { RadioStep } from "@/components/build/steps/RadioStep";
import { GogglesStep } from "@/components/build/steps/GogglesStep";
import { SummaryStep } from "@/components/build/steps/SummaryStep";
import type { BuildStepId } from "@/types/taxonomy";
import type { ComponentType } from "react";

const STEP_COMPONENTS: Record<BuildStepId, ComponentType> = {
  priority: PriorityStep,
  initial_gear: InitialGearStep,
  // The line-of-sight question was removed; an old saved step id shows the video question.
  flight_style: VideoSystemStep,
  video_system: VideoSystemStep,
  frame_size: FrameSizeStep,
  cell_count: CellCountStep,
  frame: FrameStep,
  motors: MotorsStep,
  props: PropsStep,
  fc_esc_stack: FcEscStackStep,
  camera: CameraStep,
  vtx: VtxStep,
  receiver: ReceiverStep,
  battery: BatteryStep,
  radio: RadioStep,
  goggles: GogglesStep,
  summary: SummaryStep,
};

/**
 * Field-guide layout: a sticky trail-marker top bar, the build card and route ladder in a
 * sticky sidebar, and the current step as the board. On phones the sidebar drops below the
 * board and the ladder becomes a tab strip above it, so the step you are on stays first.
 */
export default function BuildPage() {
  useHydrateBuildStore();
  const build = useBuildStore((s) => s.build);

  const StepComponent = STEP_COMPONENTS[build.currentStepId];
  const stepNumber = BUILD_STEP_ORDER.indexOf(build.currentStepId) + 1;

  return (
    // Bottom padding clears the fixed trail bar, which owns Back/Continue.
    <div className="flex min-h-full flex-col pb-[96px]">
      <BuildHeader current="steps" label={STEP_LABELS[build.currentStepId]} />

      <div className="mx-auto grid w-full max-w-[1180px] items-start gap-7 px-4 pt-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="order-last grid gap-3.5 lg:sticky lg:top-[76px] lg:order-first">
          <BuildCard />
          <StepLadder variant="ladder" />
        </aside>

        <main className="min-w-0 space-y-4">
          <StepLadder variant="tabs" />
          <p className="eyebrow">
            Step {String(stepNumber).padStart(2, "0")} / {BUILD_STEP_ORDER.length}
          </p>
          <InvalidationNotice />
          <StepComponent />
        </main>
      </div>

      <BuildSummaryBar />
    </div>
  );
}
