import type { BuildState } from "@/types/buildState";
import type { CellCount, FlightStyle, FrameSizeClass, VideoSystem } from "@/types/taxonomy";
import { FRAME_SIZE_LABELS } from "@/types/taxonomy";
import { VALID_CELL_COUNTS_BY_FRAME_SIZE } from "@/lib/compatibility/lookupTables";
import { fpvBuildExists, ownedGearFor, verifiedBuildExists, videoAnswer } from "@/lib/compat/catalog";
import { isDjiRemote } from "@/lib/compat/contracts";
import { digitalFamilyFor } from "@/lib/catalog/videoSystem";
import { deriveGoggleEcosystem } from "@/lib/compatibility/derive";
import type { BuildTarget } from "@/lib/compat/contracts";

/**
 * Whether a complete verified build exists for a set of answers. Injected so the gating rules
 * below can be tested on their own; the app always uses the real catalogue.
 */
export type Coverage = (answers: { frameClass?: FrameSizeClass; cells?: CellCount; video?: BuildTarget["video"] }) => boolean;

const NO_VERIFIED_BUILD = "No verified parts for this combination yet";

/**
 * Which answers are still open, given the answers already given.
 *
 * The questionnaire's early steps constrain each other in both directions — a 7" airframe is a 6S
 * airframe, and choosing 6S first rules out a toothpick just as surely. Until now only the cell
 * step knew that, and only forwards: every other step offered all of its options and let the
 * builder walk into a combination with no parts behind it.
 *
 * An unavailable option is shown DISABLED with its reason rather than hidden. Hiding makes a
 * choice the builder saw a moment ago vanish with no explanation; "7\" long range is built around
 * 6S" teaches the constraint instead, which is the whole point of the questionnaire.
 *
 * The numbers all come from VALID_CELL_COUNTS_BY_FRAME_SIZE, so this and the compatibility rules
 * cannot drift apart. The one rule not in the tables is that a 7" is flown through goggles: it is
 * a long-range airframe, and flying it line-of-sight is not a build this app should assemble.
 */

export interface Choice<T> {
  value: T;
  available: boolean;
  /** Why it is closed — shown next to the disabled option. Absent when available. */
  reason?: string;
}

/** Airframes that only make sense flown through goggles. */
const FPV_ONLY: ReadonlySet<FrameSizeClass> = new Set<FrameSizeClass>(["long_range_7"]);

const LOS_REASON = 'A 7" long range quad flies beyond line of sight — it needs FPV';

function cellsFor(frameClass: FrameSizeClass): CellCount[] {
  return VALID_CELL_COUNTS_BY_FRAME_SIZE[frameClass];
}

export function frameSizeChoices(
  build: BuildState,
  covered: Coverage = (a) => verifiedBuildExists(build, a)
): Choice<FrameSizeClass>[] {
  return (Object.keys(FRAME_SIZE_LABELS) as FrameSizeClass[]).map((value) => {
    if (build.flightStyle === "LOS" && FPV_ONLY.has(value)) {
      return { value, available: false, reason: LOS_REASON };
    }
    if (build.cellCount && !cellsFor(value).includes(build.cellCount)) {
      return {
        value,
        available: false,
        reason: `${FRAME_SIZE_LABELS[value]} does not run ${build.cellCount} — it takes ${cellsFor(value).join(" or ")}`,
      };
    }
    if (!covered({ frameClass: value, cells: build.cellCount, video: videoAnswer(build) })) {
      return { value, available: false, reason: otherVideoReason(build, value, covered) ?? NO_VERIFIED_BUILD };
    }
    return { value, available: true };
  });
}

/**
 * When an airframe is closed only because of the video answer, say which answer opens it. The
 * video question comes first, so "No verified parts" there would leave a builder who picked Digital
 * believing whoops are not offered at all, when they are — on analog.
 */
function otherVideoReason(build: BuildState, frameClass: FrameSizeClass, covered: Coverage): string | null {
  if (build.flightStyle === "LOS" || !build.videoSystem) return null;
  const other: VideoSystem = build.videoSystem === "digital" ? "analog" : "digital";
  const video: BuildTarget["video"] =
    other === "analog" ? "analog" : (digitalFamilyFor(deriveGoggleEcosystem(build.initialGear.goggles)) as BuildTarget["video"]);
  if (!covered({ frameClass, cells: build.cellCount, video })) return null;
  return `Verified with ${other === "analog" ? "analog" : "digital"} video only — change Video Type to build this`;
}

const ALL_CELLS: CellCount[] = ["1S", "2S", "4S", "6S"];

export function cellCountChoices(
  build: BuildState,
  covered: Coverage = (a) => verifiedBuildExists(build, a)
): Choice<CellCount>[] {
  return ALL_CELLS.map((value) => {
    const frameClass = build.frameSizeClass;
    if (frameClass && !cellsFor(frameClass).includes(value)) {
      return {
        value,
        available: false,
        reason: `A ${FRAME_SIZE_LABELS[frameClass]} runs ${cellsFor(frameClass).join(" or ")}`,
      };
    }
    if (!covered({ frameClass, cells: value, video: videoAnswer(build) })) {
      return { value, available: false, reason: NO_VERIFIED_BUILD };
    }
    return { value, available: true };
  });
}

/** A DJI FPV remote flies only through a DJI air unit — so not line of sight, and not analog. */
const DJI_REMOTE_REASON = "Your DJI FPV remote only flies through a DJI air unit";

const ownsDjiRemote = (build: BuildState) => isDjiRemote(ownedGearFor(build).ownedRadio);

export function flightStyleChoices(
  build: BuildState,
  fpvCovered: (b: BuildState) => boolean = (b) => fpvBuildExists(b, { frameClass: b.frameSizeClass, cells: b.cellCount })
): Choice<FlightStyle>[] {
  return (["FPV", "LOS"] as FlightStyle[]).map((value) => {
    if (value === "LOS" && build.frameSizeClass && FPV_ONLY.has(build.frameSizeClass)) {
      return { value, available: false, reason: LOS_REASON };
    }
    if (value === "LOS" && ownsDjiRemote(build)) return { value, available: false, reason: DJI_REMOTE_REASON };
    if (value === "FPV" && !fpvCovered(build)) return { value, available: false, reason: NO_VERIFIED_BUILD };
    return { value, available: true };
  });
}

/**
 * Line-of-sight flying needs no camera and no transmitter, so on an LOS build there is no video
 * system to choose and the video steps are skipped outright (see stepSideEffects).
 */
export function videoSystemChoices(
  build: BuildState,
  covered: Coverage = (a) => verifiedBuildExists(build, a)
): Choice<VideoSystem>[] {
  return (["digital", "analog"] as VideoSystem[]).map((value) => {
    if (build.flightStyle === "LOS") return { value, available: false, reason: "Flying line-of-sight needs no video link" };
    if (value === "analog" && ownsDjiRemote(build)) return { value, available: false, reason: DJI_REMOTE_REASON };
    const video: BuildTarget["video"] =
      value === "analog" ? "analog" : (digitalFamilyFor(deriveGoggleEcosystem(build.initialGear.goggles)) as BuildTarget["video"]);
    if (!covered({ frameClass: build.frameSizeClass, cells: build.cellCount, video })) {
      return { value, available: false, reason: NO_VERIFIED_BUILD };
    }
    return { value, available: true };
  });
}

/** True when the build's answers so far leave this step nothing to decide. */
export function videoStepIsMoot(build: Pick<BuildState, "flightStyle">): boolean {
  return build.flightStyle === "LOS";
}
