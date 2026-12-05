"use client";

import { useBuildStore } from "@/store/buildStore";
import { StepLayout } from "@/components/build/StepLayout";
import type { BuildPriority } from "@/types/taxonomy";

const OPTIONS: { value: BuildPriority; label: string; blurb: string; icon: string }[] = [
  {
    value: "ease_of_build",
    label: "Ease of Build",
    blurb: "Beginner-friendly layout, large solder pads, spacious frames.",
    icon: "🧩",
  },
  {
    value: "budget",
    label: "Best Price / Budget",
    blurb: "Lowest cost while maintaining safe quality.",
    icon: "💵",
  },
  {
    value: "performance",
    label: "Maximum Performance",
    blurb: "Top-tier motors, high-current ESC stacks, flight agility.",
    icon: "⚡",
  },
  {
    value: "durability",
    label: "Durability & Crash Resilience",
    blurb: "Thick carbon frames, rugged hardware.",
    icon: "🛡️",
  },
];

export function PriorityStep() {
  const build = useBuildStore((s) => s.build);
  const setPriority = useBuildStore((s) => s.setPriority);

  return (
    <StepLayout
      title="What matters most to you in this build?"
      description="We'll use this to recommend one standout pick per part — you can always pick something else."
    >
      <div className="grid sm:grid-cols-2 gap-3">
        {OPTIONS.map((opt) => {
          const active = build.priority === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPriority(opt.value)}
              className={`text-left rounded-md border p-5 transition-colors ${
                active ? "border-flag bg-card shadow-[inset_3px_0_0_var(--flag)]" : "border-line bg-card hover:border-ink"
              }`}
            >
              <p className="text-2xl">{opt.icon}</p>
              <p className="mt-2 font-semibold text-ink">{opt.label}</p>
              <p className="text-sm text-muted mt-1">{opt.blurb}</p>
            </button>
          );
        })}
      </div>

    </StepLayout>
  );
}
