"use client";

import { useState, type ReactNode } from "react";
import { useBuildStore } from "@/store/buildStore";
import type { PartSelection } from "@/types/input";
import { CONTROLLER_CATALOG, GOGGLES_CATALOG } from "@/lib/taxonomy/catalogCatalog";
import { DualInputField } from "@/components/build/DualInputField";
import { StepLayout } from "@/components/build/StepLayout";
import { EducationalTab } from "@/components/build/EducationalTab";
import { createInitialBuildState } from "@/types/buildState";
import { BUILD_STEP_ORDER } from "@/types/taxonomy";
import { gearConflictFor, gearDeadEnd, isNoGear, ownedGearFor } from "@/lib/compat/catalog";

const NEUTRAL_STATE = createInitialBuildState();

export function InitialGearStep() {
  const build = useBuildStore((s) => s.build);
  const setInitialGear = useBuildStore((s) => s.setInitialGear);
  const conflict = gearConflictFor(build);
  // Only asked once there is no outright conflict: the conflict says more.
  const deadEnd = conflict ? null : gearDeadEnd(build);
  const controller = build.initialGear.controller;
  const unknownRadio =
    controller.kind === "freetext" && !ownedGearFor(build).ownedRadio ? controller.rawText : null;

  return (
    <StepLayout
      title="Do you already own a radio transmitter or goggles?"
      description="Only tell us about gear you already have. If you need to buy a radio transmitter or goggles, leave these on “Not yet” — you'll pick them in their own steps near the end, and they'll be part of your build."
    >
      <div className="grid sm:grid-cols-2 gap-6">
        <OwnedGear
          what="radio"
          value={build.initialGear.controller}
          onChange={(sel) => setInitialGear("controller", sel)}
          field={
            <DualInputField
              placeholder="Search radio transmitters or type a model…"
              value={build.initialGear.controller}
              onChange={(sel) => setInitialGear("controller", sel)}
              state={NEUTRAL_STATE}
              stepId="initial_gear"
              category="controller"
              catalogItems={CONTROLLER_CATALOG}
            />
          }
          learn={<EducationalTab topicId="protocol_elrs" />}
        />
        <OwnedGear
          what="goggles"
          value={build.initialGear.goggles}
          onChange={(sel) => setInitialGear("goggles", sel)}
          field={
            <DualInputField
              placeholder="Search goggles or type a model…"
              value={build.initialGear.goggles}
              onChange={(sel) => setInitialGear("goggles", sel)}
              state={NEUTRAL_STATE}
              stepId="initial_gear"
              category="goggles"
              catalogItems={GOGGLES_CATALOG}
            />
          }
          learn={<EducationalTab topicId="goggle_dji_o4" />}
        />
      </div>

      {/* Said here, on the step where it can be fixed, rather than three questions later when
          every answer is greyed out. */}
      {conflict && (
        <div className="banner" role="alert">
          <strong>These can&apos;t fly together.</strong> {conflict}. Change one of them, or choose &ldquo;None&rdquo; and the
          build will include one that fits.
        </div>
      )}
      {deadEnd && (
        <div className="banner" role="alert">
          <strong>No verified build for this gear yet.</strong> {deadEnd}. Choose &ldquo;None&rdquo; for it and the build
          will include one that fits.
        </div>
      )}
      {unknownRadio && (
        <div className="banner" role="status">
          We couldn&apos;t tell which radio link &ldquo;{unknownRadio}&rdquo; uses, so we can&apos;t match a receiver to it.
          Pick your radio from the list, or choose &ldquo;None&rdquo; to have one included.
        </div>
      )}
    </StepLayout>
  );
}

/**
 * One piece of gear: "Not yet" (the default — it gets its own step and goes in the build) or
 * "I already have one" (then say which, and it's left out of the parts to buy). Builders used to
 * pick the radio they WANTED here, which made the radio step vanish and the radio drop out of
 * the build; the choice is now explicit.
 */
function OwnedGear({
  what,
  value,
  onChange,
  field,
  learn,
}: {
  what: "radio" | "goggles";
  value: PartSelection;
  onChange: (sel: PartSelection) => void;
  field: ReactNode;
  learn: ReactNode;
}) {
  const [saysOwned, setSaysOwned] = useState(!isNoGear(value));
  const owned = saysOwned || !isNoGear(value);
  const label = what === "radio" ? "a drone radio transmitter" : "FPV goggles";
  return (
    <fieldset className="m-0 space-y-2 border-0 p-0">
      <legend className="mb-2 text-sm font-semibold text-ink">Do you already have {label}?</legend>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="chip"
          aria-pressed={!owned}
          onClick={() => {
            setSaysOwned(false);
            onChange({ kind: "none" });
          }}
        >
          Not yet, help me pick
        </button>
        <button type="button" className="chip" aria-pressed={owned} onClick={() => setSaysOwned(true)}>
          I already have {what === "radio" ? "one" : "them"}
        </button>
      </div>
      {owned ? (
        <>
          {field}
          <p className="m-0 text-[12px] text-muted">
            Yours: it shapes the build but isn&apos;t bought, so the {what} step is skipped.
          </p>
        </>
      ) : (
        <p className="m-0 text-[12px] text-muted">
          You&apos;ll choose {what === "radio" ? "a radio transmitter" : "goggles"} in step {BUILD_STEP_ORDER.indexOf(what) + 1}, and it goes in your
          build.
        </p>
      )}
      {learn}
    </fieldset>
  );
}
