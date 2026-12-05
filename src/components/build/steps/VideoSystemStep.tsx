"use client";

import { useBuildStore } from "@/store/buildStore";
import { videoStepIsMoot } from "@/lib/build/optionAvailability";
import { StepLayout } from "@/components/build/StepLayout";
import { EducationalTab } from "@/components/build/EducationalTab";
import { VIDEO_SYSTEM_LABELS } from "@/types/taxonomy";
import type { VideoSystem } from "@/types/taxonomy";

const OPTIONS: Array<{ id: VideoSystem; icon: string; blurb: string }> = [
  {
    id: "digital",
    icon: "📶",
    blurb:
      "An HD video link — DJI O3/O4, Walksnail or HDZero. A sharp, clean picture and the modern default, but the air units cost more and are matched to one goggle brand.",
  },
  {
    id: "analog",
    icon: "📺",
    blurb:
      "A 5.8GHz analog link. Lower resolution and a noisier picture, but far cheaper, near-zero latency, and any analog camera works with any analog VTX.",
  },
];

/**
 * Digital or analog, asked with the other "what kind of drone" questions.
 *
 * It belongs here rather than at the video step because it decides which parts exist for the
 * build at all: an analog camera cannot feed a digital air unit, so leaving it until the parts
 * are on screen means showing a mix that can never go together.
 */
export function VideoSystemStep() {
  const build = useBuildStore((s) => s.build);
  const setVideoSystem = useBuildStore((s) => s.setVideoSystem);

  // An LOS build has no video link, so there is nothing to pick here. The step is skipped in the
  // ladder too (syncDerivedSkips); this covers landing on it directly, from a link or the back button.
  if (videoStepIsMoot(build)) {
    return (
      <StepLayout title="No video system needed" description="You chose to fly line of sight.">
        <p className="card text-[14px] text-ink-2">
          Flying by watching the aircraft means no camera and no video transmitter — those steps are
          skipped. Change your answer on the Flight Style step if you want to fly through goggles.
        </p>
      </StepLayout>
    );
  }

  return (
    <StepLayout
      title="Digital or analog video?"
      description="This decides which cameras and video transmitters your build can use — they aren't interchangeable."
    >
      <div className="grid gap-s3 sm:grid-cols-2">
        {OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setVideoSystem(option.id)}
            aria-pressed={build.videoSystem === option.id}
            className={`rounded-md border p-s4 text-left transition-colors ${
              build.videoSystem === option.id ? "border-flag bg-card shadow-[inset_3px_0_0_var(--flag)]" : "border-line bg-card hover:border-ink"
            }`}
          >
            <span className="block text-2xl">{option.icon}</span>
            <span className="mt-1 block font-semibold text-ink">{VIDEO_SYSTEM_LABELS[option.id]}</span>
            <span className="mt-1 block text-[0.82rem] leading-snug text-muted">{option.blurb}</span>
          </button>
        ))}
      </div>
      <EducationalTab topicId={build.videoSystem === "analog" ? "standalone_camera" : "goggle_dji_o4"} />
    </StepLayout>
  );
}
