"use client";

import { useMemo, useState } from "react";
import type { BuildStepId, PartCategory } from "@/types/taxonomy";
import { useBuildStore } from "@/store/buildStore";
import { resolveEffectivePriority } from "@/lib/build/recommendation";
import { autoPick } from "@/lib/build/autoPick";
import { chosenParts, contractCategoryFor, targetFor } from "@/lib/compat/catalog";
import { separateMount } from "@/lib/build/necessaryParts";
import { EducationalTab } from "./EducationalTab";
import { VerifiedPartsList } from "@/components/products/VerifiedPartsList";

/**
 * The shortcut on every part step: fill every part still open with the best fit for the
 * builder's priority, then go to the summary to look through them and change any.
 */
function PickAllCard() {
  const build = useBuildStore((s) => s.build);
  const loadBuild = useBuildStore((s) => s.loadBuild);
  const [error, setError] = useState<string | null>(null);
  const picked = chosenParts(build).length;
  const pickAll = () => {
    const result = autoPick(build);
    if ("error" in result) return setError(result.error);
    setError(null);
    loadBuild(result.state);
  };
  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
      <p className="m-0 max-w-[48ch] text-[14px] text-ink-2">
        {picked > 0 ? "Keep what you picked and fill in every other part" : "Skip ahead: every part picked"} to fit the rest, ranked for your priority. You can change any of them on the summary.
      </p>
      <button type="button" className="btn btn-go min-h-[42px]" onClick={pickAll}>
        {picked > 0 ? "Pick the rest for me" : "Pick all parts for me"}
      </button>
      {error && (
        <p className="m-0 w-full text-[13px] text-flag" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * One part step: the verified parts for it, each checked against everything already chosen.
 *
 * This used to show parts from Amazon search, Gemini picks or a cache-derived catalogue, and let
 * any part whose title stated no spec through unblocked — "A listing with no published specs
 * cannot be judged; do not block it." That one line is how incompatible parts reached builds.
 * Now every part comes from the verified catalogue, where a missing spec is a compile error, and
 * is offered only if it fits every other part and leaves the build finishable.
 *
 * The free-text box that let a builder type in any part is gone for the same reason: a typed-in
 * part has no spec sheet, so nothing could vouch for its fit.
 */
export function PartCategoryPicker({
  stepId,
  category,
  title,
  educationalTopicId,
}: {
  stepId: BuildStepId;
  category: PartCategory;
  title: string;
  educationalTopicId?: string;
}) {
  const build = useBuildStore((s) => s.build);
  const setResolvedListing = useBuildStore((s) => s.setResolvedListing);

  const target = useMemo(() => targetFor(build), [build]);
  const chosen = useMemo(() => chosenParts(build), [build]);
  const contractCategory = contractCategoryFor(category, build);
  const priority = resolveEffectivePriority(build.priority, build.customPriorityText).resolved;
  // Said where the pair is picked, not only on the summary: this frame needs a canopy for this air unit.
  const mount = useMemo(() => separateMount(chosen), [chosen]);

  return (
    <div className="space-y-3">
      {/* Not on the radio and goggles steps: there it jumped builders straight past their own choice. */}
      {target && contractCategory && !["accessory", "radio", "goggles"].includes(category) && <PickAllCard />}
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {educationalTopicId && <EducationalTab topicId={educationalTopicId} />}
      {mount && (contractCategory === "frame" || contractCategory === "vtx_cam_combo") && (
        <p className="banner m-0" role="note">
          Your {mount.frame} holds the {mount.airUnit} only with a separately sold canopy
          {mount.mount
            ? `: the ${mount.mount.title} ($${mount.mount.price.amount.toFixed(2)}). It's added to your build and your total.`
            : ". None is verified yet, so your summary lists it as still needed."}
        </p>
      )}
      {target && contractCategory ? (
        <VerifiedPartsList
          category={contractCategory}
          chosen={chosen}
          target={target}
          selectedListingId={build.resolvedListings[category]?.id}
          onSelect={(listing) => setResolvedListing(stepId, category, listing)}
          priority={priority}
        />
      ) : (
        <div className="banner" role="status">
          Answer the airframe size, battery and video questions first — every part here is checked against them.
        </div>
      )}
    </div>
  );
}
