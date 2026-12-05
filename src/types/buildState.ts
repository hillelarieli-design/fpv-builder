import type {
  BuildPriority,
  BuildStepId,
  CellCount,
  FlightStyle,
  FrameSizeClass,
  PartCategory,
  VideoArchitecture,
  VideoSystem,
} from "./taxonomy";
import type { PartSelection } from "./input";
import type { ProductListing } from "./product";

export interface InitialGear {
  controller: PartSelection;
  goggles: PartSelection;
}

/** A part auto-removed because an upstream change made it incompatible. */
export interface InvalidatedPart {
  category: PartCategory;
  label: string;
  reason: string;
}

export interface BuildState {
  priority?: BuildPriority;
  /** Free text entered when priority is "other". */
  customPriorityText?: string;
  initialGear: InitialGear;
  /**
   * Which listing the builder picked for each necessary part (need id -> listing id).
   *
   * The radio and the goggles are personal kit that outlives the quad — the price range is wide
   * and the choice is the pilot's, so the summary offers the candidates instead of deciding. An
   * absent entry means "whichever was best rated", which is what the summary shows by default.
   */
  necessaryChoices?: Partial<Record<string, string>>;
  flightStyle?: FlightStyle;
  /** Digital or analog, asked in the questionnaire — decides which video parts exist at all. */
  videoSystem?: VideoSystem;
  frameSizeClass?: FrameSizeClass;
  cellCount?: CellCount;
  /** Chosen at the video step; decides whether it shops combo units or VTX + camera separately. */
  videoArchitecture?: VideoArchitecture;
  selections: Partial<Record<PartCategory, PartSelection>>;
  /** The specific shop listing (price/image/link) the user picked to fulfil a category, if any. */
  resolvedListings: Partial<Record<PartCategory, ProductListing>>;
  skippedSteps: Set<BuildStepId>;
  completedSteps: Set<BuildStepId>;
  currentStepId: BuildStepId;
  /** Parts dropped by revalidation, pending acknowledgement by the user. */
  invalidatedParts: InvalidatedPart[];
}

export function createInitialBuildState(): BuildState {
  return {
    initialGear: {
      controller: { kind: "none" },
      goggles: { kind: "none" },
    },
    selections: {},
    resolvedListings: {},
    skippedSteps: new Set(),
    completedSteps: new Set(),
    currentStepId: "priority",
    invalidatedParts: [],
  };
}
