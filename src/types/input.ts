import type {
  CameraFormFactor,
  CellCount,
  FrameSizeClass,
  GoggleEcosystem,
  MountingPattern,
  PartCategory,
  RadioProtocol,
} from "./taxonomy";

/** Structured spec shape shared by catalog items AND parsed free text. */
export interface PartSpec {
  protocol?: RadioProtocol;
  mountingPattern?: MountingPattern;
  cellCounts?: CellCount[];
  kv?: number;
  currentRatingA?: number;
  shaftDiameterMm?: number;
  goggleEcosystem?: GoggleEcosystem;
  hasIntegratedCamera?: boolean;
  frameSizeClass?: FrameSizeClass;
  /** Motor stator code as printed on the product, e.g. "2207", "1404", "0802". */
  statorSize?: string;
  /** Propeller diameter in inches; on a frame, the LARGEST prop it accepts. */
  propSizeInch?: number;
  cameraFormFactor?: CameraFormFactor;
  /**
   * Regulated BEC rails a flight controller / stack provides, in volts (e.g. [5, 9]).
   * Optional and currently unpopulated — the catalogue has no per-board BEC data, so the
   * rule that consumes this abstains rather than guessing. See compatibility/rules.ts.
   */
  becVoltages?: number[];
  /**
   * Editorial assessment of how approachable a part is to assemble/wire (roomy pad
   * spacing, guided setup, etc.) — NOT a measured lab metric. This catalogue has no
   * objective build-difficulty data source, so this is populated only where genuine,
   * well-documented product reputation supports it (e.g. SpeedyBee's guided app setup
   * is widely and consistently reported). Left unset rather than guessed everywhere else
   * — see lib/build/recommendation.ts for how an absent value is handled.
   */
  buildComplexity?: "beginner" | "standard" | "advanced";
  /**
   * Editorial assessment of crash resilience (reinforced arms/hardware vs standard) —
   * also not a measured metric, for the same reason as `buildComplexity` above.
   */
  durabilityTier?: "standard" | "reinforced";
  raw?: string;
}

/** A single selectable catalog entry shown in the autocomplete combobox. */
export interface CatalogItem {
  id: string;
  category: PartCategory | "controller" | "goggles";
  displayName: string;
  specs: PartSpec;
  aliases?: string[];
}

export interface ParsedFieldMatch {
  field: keyof PartSpec;
  value: unknown;
  matchedText: string;
  confidence: "high" | "medium" | "low";
}

export interface ParsedFreeTextSpec {
  input: string;
  extracted: PartSpec;
  matches: ParsedFieldMatch[];
  confidence: "high" | "medium" | "low";
}

/** Either the user picked a catalog item, or typed free text, or made no selection. */
export type PartSelection =
  | { kind: "catalog"; item: CatalogItem }
  | { kind: "freetext"; rawText: string; parsed: ParsedFreeTextSpec }
  | { kind: "none" };

export function selectionSpec(selection: PartSelection | undefined): PartSpec | undefined {
  if (!selection) return undefined;
  if (selection.kind === "catalog") return selection.item.specs;
  if (selection.kind === "freetext") return selection.parsed.extracted;
  return undefined;
}

export function selectionDisplayName(selection: PartSelection | undefined): string {
  if (!selection) return "Not selected";
  if (selection.kind === "catalog") return selection.item.displayName;
  if (selection.kind === "freetext") return selection.rawText;
  return "None";
}
