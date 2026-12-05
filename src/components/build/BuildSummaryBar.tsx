"use client";

import { useMemo } from "react";
import { useBuildStore } from "@/store/buildStore";
import { BUILD_STEP_ORDER, OPTIONAL_STEPS } from "@/types/taxonomy";
import type { BuildStepId } from "@/types/taxonomy";
import type { BuildState } from "@/types/buildState";
import { buildSummaryFromState } from "@/lib/build/buildSummary";

/**
 * The next step in `direction` that the build has not skipped — Continue from the camera on a
 * digital build lands on the receiver, because the air unit already covered the VTX.
 */
function neighbourStep(build: BuildState, from: number, direction: 1 | -1): BuildStepId | null {
  for (let i = from + direction; i >= 0 && i < BUILD_STEP_ORDER.length; i += direction) {
    if (!build.skippedSteps.has(BUILD_STEP_ORDER[i])) return BUILD_STEP_ORDER[i];
  }
  return null;
}

/**
 * The trail bar pinned to the bottom of the screen: running total on the left, the way forward
 * on the right. The full build figures live on the build card in the sidebar; this bar only
 * carries what has to stay in reach while scrolling a long parts list — the total and the two
 * buttons that move you between steps.
 */
export function BuildSummaryBar() {
  const build = useBuildStore((s) => s.build);
  const goToStep = useBuildStore((s) => s.goToStep);

  const summary = useMemo(() => buildSummaryFromState(build), [build]);

  const currentIndex = BUILD_STEP_ORDER.indexOf(build.currentStepId);
  const previous = neighbourStep(build, currentIndex, -1);
  const next = neighbourStep(build, currentIndex, 1);
  const canContinue =
    build.completedSteps.has(build.currentStepId) ||
    build.skippedSteps.has(build.currentStepId) ||
    OPTIONAL_STEPS.has(build.currentStepId);

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t-[1.5px] border-ink bg-card px-4 pb-[calc(10px+env(safe-area-inset-bottom,0px))] pt-2.5">
      <div className="mx-auto flex max-w-[1180px] items-center gap-4">
        <div className="min-w-0">
          <p className="eyebrow">Running total</p>
          <p className="display text-[26px] font-black leading-none text-flag">
            ${summary.totalCost.toFixed(2)}
            {summary.totalIsPartial && "+"}
          </p>
        </div>

        <p className="num hidden text-[12px] text-muted sm:block">
          Step {currentIndex + 1} / {BUILD_STEP_ORDER.length}
        </p>

        <div className="ml-auto flex gap-2">
          <button
            type="button"
            disabled={!previous}
            onClick={() => previous && goToStep(previous)}
            className="btn btn-ghost"
          >
            Back
          </button>
          {next && (
            <button
              type="button"
              disabled={!canContinue}
              onClick={() => goToStep(next)}
              className="btn btn-go"
            >
              {OPTIONAL_STEPS.has(build.currentStepId) && !build.completedSteps.has(build.currentStepId)
                ? "Skip →"
                : "Continue →"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
