"use client";

import { BUILD_STEP_ORDER, STEP_LABELS } from "@/types/taxonomy";
import type { BuildStepId } from "@/types/taxonomy";
import { useBuildStore } from "@/store/buildStore";

/** Short names for the phone tab strip, where the full labels will not fit. */
const SHORT_LABELS: Record<BuildStepId, string> = {
  priority: "Priority",
  initial_gear: "Gear",
  flight_style: "Style",
  video_system: "Video Type",
  frame_size: "Size",
  cell_count: "Cells",
  frame: "Frame",
  motors: "Motors",
  props: "Props",
  fc_esc_stack: "Stack",
  camera: "Camera",
  vtx: "VTX",
  receiver: "Receiver",
  battery: "Battery",
  radio: "Radio",
  goggles: "Goggles",
  summary: "Summary",
};

/**
 * The route up the mountain — the field-guide theme's rank ladder, one rung per build step.
 *
 * Desktop gets the vertical ladder in the sidebar (current rung in flag orange, cleared rungs
 * ticked, locked rungs greyed). Phones get the same steps as a scrolling uppercase tab strip
 * with the flag underline, since a sidebar ladder has nowhere to live at that width.
 */
export function StepLadder({ variant }: { variant: "ladder" | "tabs" }) {
  const build = useBuildStore((s) => s.build);
  const goToStep = useBuildStore((s) => s.goToStep);
  const isStepUnlocked = useBuildStore((s) => s.isStepUnlocked);

  const currentIndex = BUILD_STEP_ORDER.indexOf(build.currentStepId);

  const rungs = BUILD_STEP_ORDER.map((stepId, i) => ({
    stepId,
    i,
    unlocked: isStepUnlocked(stepId),
    done: build.completedSteps.has(stepId) || build.skippedSteps.has(stepId),
    skipped: build.skippedSteps.has(stepId) && !build.completedSteps.has(stepId),
    current: i === currentIndex,
  }));

  if (variant === "ladder") {
    return (
      <nav aria-label="Build steps" className="card hidden lg:block">
        <p className="eyebrow mb-2">The route</p>
        <ol className="m-0 grid list-none p-0">
          {rungs.map(({ stepId, i, unlocked, done, skipped, current }) => (
            <li key={stepId} className={i === 0 ? "" : "border-t border-line"}>
              <button
                type="button"
                disabled={!unlocked}
                onClick={() => goToStep(stepId)}
                aria-current={current ? "step" : undefined}
                className="grid w-full grid-cols-[22px_1fr_auto] items-center gap-2.5 py-2 text-left disabled:cursor-not-allowed"
              >
                <span
                  className={`num text-center text-[12px] ${
                    current ? "text-flag" : done ? "text-good" : "text-muted"
                  }`}
                  aria-hidden="true"
                >
                  {done && !current ? "✓" : String(i + 1).padStart(2, "0")}
                </span>
                <b
                  className={`display text-[17px] font-extrabold leading-none ${
                    current ? "text-flag" : unlocked ? "text-ink" : "text-locked"
                  }`}
                >
                  {STEP_LABELS[stepId]}
                </b>
                <span className="num text-[11px] uppercase tracking-[0.06em] text-muted">
                  {/* "Skipped" read as a part left out. A step is only ever passed over because the
                      build already has that part: inside another part, or the builder owns it. */}
                  {current ? "Now" : skipped ? (stepId === "radio" || stepId === "goggles" ? "You have it" : "Built in") : !unlocked ? "Locked" : ""}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
    );
  }

  // Phones and tablets: a scrolling tab strip with the flag underline.
  return (
    <nav
      aria-label="Build steps"
      className="-mx-4 flex gap-1 overflow-x-auto border-b-[1.5px] border-ink px-4 [scrollbar-width:none] lg:hidden"
    >
        {rungs.map(({ stepId, i, unlocked, done, current }) => (
          <button
            key={stepId}
            type="button"
            disabled={!unlocked}
            onClick={() => goToStep(stepId)}
            aria-current={current ? "step" : undefined}
            className={`display -mb-[1.5px] whitespace-nowrap border-b-4 px-3 pb-2 pt-2.5 text-[17px] font-extrabold leading-none disabled:cursor-not-allowed ${
              current
                ? "border-flag text-ink"
                : `border-transparent ${unlocked ? (done ? "text-ink-2" : "text-muted") : "text-locked"}`
            }`}
          >
            <span className="num mr-1 text-[11px] font-semibold text-muted">{i + 1}</span>
            {SHORT_LABELS[stepId]}
          </button>
        ))}
    </nav>
  );
}
