import type { BuildState } from "@/types/buildState";
import type { BuildStepId, PartCategory } from "@/types/taxonomy";
import { CATEGORY_STEP, migrateStepId } from "@/types/taxonomy";
import { chosenParts, ownedGearFor, ownsGoggles, ownsRadio } from "@/lib/compat/catalog";
import { coveredCategories, isDjiRemote } from "@/lib/compat/contracts";

/**
 * Is the VTX step already covered?
 *
 * On a digital build the camera step sells air units — camera and transmitter in one, since DJI
 * does not sell the camera separately — so there is never a separate VTX to pick. On an analog
 * build it is covered only if a combo unit was chosen.
 */
export function isVtxStepCovered(state: BuildState): boolean {
  return (
    state.videoSystem === "digital" ||
    Boolean(state.selections.vtx_cam_combo || state.resolvedListings.vtx_cam_combo) ||
    coveredCategories(chosenParts(state)).has("vtx")
  );
}

/**
 * Is the receiver step already covered? A 1S whoop board has its receiver built in, and a DJI
 * FPV remote uses the air unit as its receiver — either way there is no receiver to buy.
 */
export function isReceiverStepCovered(state: BuildState): boolean {
  return coveredCategories(chosenParts(state)).has("rx") || isDjiRemote(ownedGearFor(state).ownedRadio);
}

/**
 * Re-derives the steps the build skips from what has been chosen. Run after every change, not
 * only when a pick is typed in: a pick made from a product card arrives through a different
 * setter, and a skip that only one of them applied left the VTX step demanding a pick on a
 * build that already had its transmitter.
 */
export function syncDerivedSkips(state: BuildState): BuildState {
  const skippedSteps = new Set(state.skippedSteps);
  if (isVtxStepCovered(state)) skippedSteps.add("vtx");
  else skippedSteps.delete("vtx");
  if (isReceiverStepCovered(state)) skippedSteps.add("receiver");
  else skippedSteps.delete("receiver");

  /**
   * Line-of-sight flying has no video link at all: no camera, no transmitter, and nothing to
   * decide on the video-system step either. Leaving those three in the ladder asked an LOS
   * builder to shop for parts their build does not contain.
   */
  for (const stepId of ["video_system", "camera"] as const) {
    if (state.flightStyle === "LOS") skippedSteps.add(stepId);
    else skippedSteps.delete(stepId);
  }
  if (state.flightStyle === "LOS") skippedSteps.add("vtx");

  // Radio and goggles are shopped only when the builder does not already own them.
  if (ownsRadio(state)) skippedSteps.add("radio");
  else skippedSteps.delete("radio");
  if (ownsGoggles(state) || state.flightStyle === "LOS") skippedSteps.add("goggles");
  else skippedSteps.delete("goggles");

  return { ...state, skippedSteps };
}

/**
 * Brings a build loaded from storage or a share link up to the current step list: old step ids
 * are mapped to their new homes, and every step whose part is already chosen counts as done.
 * The second half matters for builds from before the split — "motors" used to cover props too,
 * so a saved build has props picked but no "props" step marked, and would otherwise stall there.
 */
export function normalizeLoadedBuild(state: BuildState): BuildState {
  const migrate = (ids: Iterable<string>) =>
    new Set([...ids].map(migrateStepId).filter((id): id is BuildStepId => id !== null));

  const completedSteps = migrate(state.completedSteps);
  const picked = Object.entries(state.selections)
    .filter(([, selection]) => selection && selection.kind !== "none")
    .map(([category]) => category);
  for (const category of [...picked, ...Object.keys(state.resolvedListings)] as PartCategory[]) {
    completedSteps.add(CATEGORY_STEP[category]);
  }

  // Line of sight was removed: a build saved as one becomes an FPV build with its video still to choose.
  const wasLos = state.flightStyle === "LOS";
  if (wasLos) completedSteps.delete("video_system");

  return syncDerivedSkips({
    ...state,
    flightStyle: wasLos ? undefined : state.flightStyle,
    currentStepId: wasLos ? "video_system" : (migrateStepId(state.currentStepId) ?? "priority"),
    completedSteps,
    skippedSteps: migrate(state.skippedSteps),
    // Each removal notice once. Builds saved before notices were de-duplicated carried the same line
    // many times over ("You already own a radio" ×14), and nothing new arriving never cleaned them.
    invalidatedParts: (state.invalidatedParts ?? []).filter(
      (p, i, all) => all.findIndex((q) => q.category === p.category && q.reason === p.reason) === i
    ),
  });
}
