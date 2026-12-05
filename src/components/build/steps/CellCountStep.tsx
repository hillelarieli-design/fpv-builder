"use client";

import { useBuildStore } from "@/store/buildStore";
import { StepLayout } from "@/components/build/StepLayout";
import { EducationalTab } from "@/components/build/EducationalTab";
import type { CellCount } from "@/types/taxonomy";
import { cellCountChoices } from "@/lib/build/optionAvailability";

const ALL_CELL_COUNTS: CellCount[] = ["1S", "2S", "4S", "6S"];
const TOPIC_ID: Record<CellCount, string> = { "1S": "cell_1s", "2S": "cell_2s", "4S": "cell_4s", "6S": "cell_6s" };

export function CellCountStep() {
  const build = useBuildStore((s) => s.build);
  const setCellCount = useBuildStore((s) => s.setCellCount);

  const choices = cellCountChoices(build);
  const activeTopic = TOPIC_ID[build.cellCount ?? choices.find((c) => c.available)?.value ?? ALL_CELL_COUNTS[0]];

  return (
    <StepLayout title="Choose your battery power" description="Only the packs your frame size can run are selectable.">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {choices.map(({ value: count, available, reason }) => (
          <button
            key={count}
            type="button"
            disabled={!available}
            title={reason}
            onClick={() => setCellCount(count)}
            className={`rounded-md border py-5 text-center font-semibold transition-colors ${
              !available
                ? "cursor-not-allowed border-line bg-card text-muted opacity-55"
                : build.cellCount === count
                  ? "border-flag bg-card text-ink shadow-[inset_3px_0_0_var(--flag)]"
                  : "border-line bg-card text-ink-2 hover:border-ink"
            }`}
          >
            {count}
          </button>
        ))}
      </div>
      <EducationalTab topicId={activeTopic} />
    </StepLayout>
  );
}
