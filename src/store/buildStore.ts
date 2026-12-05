import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { BuildState, InvalidatedPart } from "@/types/buildState";
import { createInitialBuildState } from "@/types/buildState";
import type { BuildPriority, BuildStepId, CellCount, FlightStyle, FrameSizeClass, PartCategory, VideoArchitecture, VideoSystem } from "@/types/taxonomy";
import { BUILD_STEP_ORDER, OPTIONAL_STEPS, VIDEO_SYSTEM_LABELS } from "@/types/taxonomy";
import type { PartSelection } from "@/types/input";
import type { ProductListing } from "@/types/product";
import { normalizeLoadedBuild, syncDerivedSkips } from "@/lib/utils/stepSideEffects";
import { CATEGORY_LABELS } from "@/lib/compatibility/revalidate";
import { revalidateContracts } from "@/lib/compat/catalog";
import { VALID_CELL_COUNTS_BY_FRAME_SIZE } from "@/lib/compatibility/lookupTables";
import { SHARE_PARAM, decodeBuild } from "@/lib/build/shareLink";

interface BuildStore {
  build: BuildState;
  setPriority: (priority: BuildPriority, customText?: string) => void;
  setInitialGear: (field: "controller" | "goggles", selection: PartSelection) => void;
  setFlightStyle: (style: FlightStyle) => void;
  setFrameSizeClass: (cls: FrameSizeClass) => void;
  setCellCount: (count: CellCount) => void;
  setVideoArchitecture: (architecture: VideoArchitecture) => void;
  setVideoSystem: (system: VideoSystem) => void;
  setPartSelection: (stepId: BuildStepId, category: PartCategory, selection: PartSelection) => void;
  setResolvedListing: (stepId: BuildStepId, category: PartCategory, listing: ProductListing) => void;
  goToStep: (stepId: BuildStepId) => void;
  isStepUnlocked: (stepId: BuildStepId) => boolean;
  /** Clears the "parts were removed" notice after the user has seen it. */
  acknowledgeInvalidations: () => void;
  /** Replaces the whole build — used when importing a shared build link. */
  loadBuild: (build: BuildState) => void;
  /** Picks one of the offered listings for a necessary part (radio, goggles). */
  setNecessaryChoice: (needId: string, listingId: string) => void;
  reset: () => void;
}

function markComplete(state: BuildState, stepId: BuildStepId): BuildState {
  const completedSteps = new Set(state.completedSteps);
  completedSteps.add(stepId);
  return { ...state, completedSteps };
}

/**
 * The end of every change: re-check every chosen part against the build (dropping what no
 * longer fits), then re-derive the skipped steps from what is left — a cleared combo unit must
 * reopen the VTX step it had been covering.
 */
function settle(state: BuildState): BuildState {
  // The interface contracts alone decide what stays. The older title-reading revalidation used to
  // run first, and it overruled verified spec sheets: it read "2-6S" in a SoloGood stack's title as
  // 6S-only and removed the stack from a 4S build, though SoloGood rates it "3-6S". Every part on a
  // step now comes from the verified catalogue, so the contract checks it from real specs — against
  // the airframe, cells, goggles and radio the old pass covered, and against every other part.
  return syncDerivedSkips(revalidateContracts(state).state);
}

/** The video parts, which a switch between digital and analog strands wholesale. */
const VIDEO_CATEGORIES: PartCategory[] = ["camera", "vtx_cam_combo", "vtx"];

/** A step counts as passed once it is done, skipped, or optional. */
function isPassed(build: BuildState, stepId: BuildStepId): boolean {
  return build.completedSteps.has(stepId) || build.skippedSteps.has(stepId) || OPTIONAL_STEPS.has(stepId);
}

export const useBuildStore = create<BuildStore>()(
  persist(
    (set, get) => ({
      build: createInitialBuildState(),

      setPriority: (priority, customText) =>
        set((s) => ({
          build: markComplete({ ...s.build, priority, customPriorityText: priority === "other" ? customText : undefined }, "priority"),
        })),

      // Goggles drive the video ecosystem and the radio drives RX protocol, so changing
      // declared gear can invalidate an already-chosen VTX/camera/receiver.
      setInitialGear: (field, selection) =>
        set((s) => {
          const initialGear = { ...s.build.initialGear, [field]: selection };
          return { build: settle(markComplete({ ...s.build, initialGear }, "initial_gear")) };
        }),

      // Through settle(), because choosing LOS removes the video steps from the ladder and
      // choosing FPV puts them back — see syncDerivedSkips.
      setFlightStyle: (style) =>
        set((s) => ({ build: settle(markComplete({ ...s.build, flightStyle: style }, "flight_style")) })),

      // Frame size and cell count are the two upstream choices the whole build hangs off,
      // so changing either re-checks every downstream part and drops what no longer fits.
      setFrameSizeClass: (cls) =>
        set((s) => {
          // A cell count the new airframe cannot run has to go with it, or the build keeps a 6S
          // answer on a toothpick and every later step shops against a voltage that is not there.
          const keepsCells = s.build.cellCount ? VALID_CELL_COUNTS_BY_FRAME_SIZE[cls].includes(s.build.cellCount) : true;
          const completedSteps = new Set(s.build.completedSteps);
          if (!keepsCells) completedSteps.delete("cell_count");
          return {
            build: settle(
              markComplete(
                { ...s.build, frameSizeClass: cls, cellCount: keepsCells ? s.build.cellCount : undefined, completedSteps },
                "frame_size"
              )
            ),
          };
        }),

      setCellCount: (count) =>
        set((s) => ({ build: settle(markComplete({ ...s.build, cellCount: count }, "cell_count")) })),

      // Digital and analog share no video parts: an analog camera cannot feed a DJI air unit,
      // and an air unit is useless to analog goggles. Switching drops every video part already
      // picked — with a notice saying so — and reopens those steps.
      setVideoSystem: (system) =>
        set((s) => {
          const previous = s.build.videoSystem;
          let next: BuildState = markComplete({ ...s.build, videoSystem: system }, "video_system");

          if (previous && previous !== system) {
            const selections = { ...next.selections };
            const resolvedListings = { ...next.resolvedListings };
            const cleared: InvalidatedPart[] = [];
            for (const category of VIDEO_CATEGORIES) {
              if (!selections[category] && !resolvedListings[category]) continue;
              delete selections[category];
              delete resolvedListings[category];
              cleared.push({
                category,
                label: CATEGORY_LABELS[category],
                reason: `you switched to ${VIDEO_SYSTEM_LABELS[system]} video`,
              });
            }
            const completedSteps = new Set(next.completedSteps);
            completedSteps.delete("camera");
            completedSteps.delete("vtx");
            next = {
              ...next,
              selections,
              resolvedListings,
              completedSteps,
              invalidatedParts: [...next.invalidatedParts, ...cleared],
            };
          }
          return { build: settle(next) };
        }),

      // No longer asked as a question — kept so the value can be recorded when the user's pick
      // at the video step implies it (combo vs separate camera+VTX).
      setVideoArchitecture: (architecture) =>
        set((s) => ({ build: settle({ ...s.build, videoArchitecture: architecture }) })),

      // Choosing a frame or motor constrains later parts (mounting pattern, prop bore), and a
      // combo unit covers the VTX step — settle() handles both.
      setPartSelection: (stepId, category, selection) =>
        set((s) => {
          const selections = { ...s.build.selections, [category]: selection };
          return { build: settle(markComplete({ ...s.build, selections }, stepId)) };
        }),

      setResolvedListing: (stepId, category, listing) =>
        set((s) => {
          const resolvedListings = { ...s.build.resolvedListings, [category]: listing };
          // Picking a radio or goggles to buy says the builder doesn't have one to use: that pick
          // wins over the gear answer, instead of being removed as "You already own a radio".
          const initialGear = { ...s.build.initialGear };
          if (category === "radio") initialGear.controller = { kind: "none" };
          if (category === "goggles") initialGear.goggles = { kind: "none" };
          return { build: settle(markComplete({ ...s.build, initialGear, resolvedListings }, stepId)) };
        }),

      acknowledgeInvalidations: () =>
        set((s) => ({ build: { ...s.build, invalidatedParts: [] } })),

      goToStep: (stepId) => {
        if (get().isStepUnlocked(stepId)) {
          set((s) => ({ build: { ...s.build, currentStepId: stepId } }));
        }
      },

      isStepUnlocked: (stepId) => {
        const { build } = get();
        const targetIndex = BUILD_STEP_ORDER.indexOf(stepId);
        for (let i = 0; i < targetIndex; i++) {
          if (!isPassed(build, BUILD_STEP_ORDER[i])) return false;
        }
        return true;
      },

      loadBuild: (build) => set({ build: normalizeLoadedBuild(build) }),

      setNecessaryChoice: (needId, listingId) =>
        set((s) => ({
          build: { ...s.build, necessaryChoices: { ...s.build.necessaryChoices, [needId]: listingId } },
        })),

      reset: () => set({ build: createInitialBuildState() }),
    }),
    {
      name: "fpv-pcpartpicker-build",
      // Rehydration is triggered manually (see useHydrateBuildStore) so the first
      // client render matches the server's default state and Next.js doesn't flag
      // a hydration mismatch once persisted progress is applied a tick later.
      skipHydration: true,
      partialize: (s) => ({
        build: {
          ...s.build,
          completedSteps: Array.from(s.build.completedSteps),
          skippedSteps: Array.from(s.build.skippedSteps),
        },
      }),
      merge: (persisted, current) => {
        type PersistedBuild = Omit<BuildState, "completedSteps" | "skippedSteps"> & {
          completedSteps: BuildStepId[];
          skippedSteps: BuildStepId[];
        };
        const p = persisted as { build?: PersistedBuild } | undefined;
        if (!p?.build) return current;

        // Step ids change when the step list is restructured. normalizeLoadedBuild maps old ids
        // to their new homes, so a saved build resumes where that work now lives instead of on
        // a step that no longer renders.
        return {
          ...current,
          build: normalizeLoadedBuild({
            ...current.build,
            ...p.build,
            completedSteps: new Set(p.build.completedSteps ?? []),
            skippedSteps: new Set(p.build.skippedSteps ?? []),
          }),
        };
      },
    }
  )
);

/**
 * Triggers the deferred rehydration once, after the first client render, to avoid SSR
 * hydration mismatches. A build encoded in the URL (?b=) wins over persisted local
 * progress, since following a shared link should show that build, not your own.
 */
export function useHydrateBuildStore() {
  useEffect(() => {
    useBuildStore.persist.rehydrate();

    const encoded = new URLSearchParams(window.location.search).get(SHARE_PARAM);
    const shared = decodeBuild(encoded);
    if (shared) useBuildStore.getState().loadBuild(shared);
  }, []);
}
