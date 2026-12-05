"use client";

import { useBuildStore } from "@/store/buildStore";
import { StepLayout } from "@/components/build/StepLayout";
import { EducationalTab } from "@/components/build/EducationalTab";
import { FRAME_SIZE_LABELS, type FrameSizeClass } from "@/types/taxonomy";
import { frameSizeChoices } from "@/lib/build/optionAvailability";

const SIZE_TOPIC_ID: Record<FrameSizeClass, string> = {
  whoop: "frame_whoop",
  toothpick_3: "frame_toothpick_3",
  freestyle_5: "frame_freestyle_5",
  long_range_7: "frame_long_range_7",
  cinewhoop: "frame_cinewhoop",
};

const SIZE_ICON: Record<FrameSizeClass, string> = {
  whoop: "🐝",
  toothpick_3: "🪶",
  freestyle_5: "🚁",
  long_range_7: "🛰️",
  cinewhoop: "🎥",
};

export function FrameSizeStep() {
  const build = useBuildStore((s) => s.build);
  const setFrameSizeClass = useBuildStore((s) => s.setFrameSizeClass);
  const activeTopic = SIZE_TOPIC_ID[build.frameSizeClass ?? "freestyle_5"];

  return (
    <StepLayout title="What size do you want to build?">
      <div className="grid sm:grid-cols-2 gap-3">
        {frameSizeChoices(build).map(({ value: cls, available, reason }) => (
          <button
            key={cls}
            type="button"
            disabled={!available}
            title={reason}
            onClick={() => setFrameSizeClass(cls)}
            className={`text-left rounded-md border p-4 transition-colors ${
              !available
                ? "cursor-not-allowed border-line bg-card opacity-55"
                : build.frameSizeClass === cls
                  ? "border-flag bg-card shadow-[inset_3px_0_0_var(--flag)]"
                  : "border-line bg-card hover:border-ink"
            }`}
          >
            <p className="text-xl">{SIZE_ICON[cls]}</p>
            <p className="mt-1 font-semibold text-ink">{FRAME_SIZE_LABELS[cls]}</p>
            {reason && <p className="mt-1 text-[12px] leading-snug text-muted">{reason}</p>}
          </button>
        ))}
      </div>
      <EducationalTab topicId={activeTopic} />
    </StepLayout>
  );
}
