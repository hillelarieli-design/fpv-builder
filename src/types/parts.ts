import type { CellCount, FrameSizeClass, MountingPattern, PartCategory } from "./taxonomy";

/**
 * Catalog size-class schema and the physical lookup tables that back size isolation.
 *
 * Why this exists alongside the older `FrameSizeClass`: `FrameSizeClass` names a *build
 * archetype* ("cinewhoop", "toothpick_3") and only ever described frames. `SizeClass` names
 * the *airframe size* every part in a build has to agree on, and applies across categories.
 * The two are kept in sync by SIZE_CLASS_BY_FRAME_CLASS below rather than merged, because
 * the archetype still drives copy/education elsewhere in the app.
 */

export const SIZE_CLASSES = ["1.5-2inch", "3inch", "3.5inch", "5inch", "7inch"] as const;
export type SizeClass = (typeof SIZE_CLASSES)[number];

/**
 * The size class stored on a part.
 *
 * NOTE — deliberate addition of "universal" beyond the five airframe sizes: a TBS Unify
 * Nano VTX, an ELRS nano receiver and a 19mm camera physically fit a 3" and a 7" build
 * alike. Forcing one of the five sizes onto them would be factually false and would hide
 * every receiver from four builds out of five, which is plainly not the intent of size
 * isolation ("no 2-inch props on a 5-inch build", not "no receivers on a 5-inch build").
 * The field is still REQUIRED on every part — "universal" is an explicit, auditable value,
 * not an opt-out, and SIZE_DEPENDENT_CATEGORIES below controls where it is even allowed.
 */
export type PartSizeClass = SizeClass | "universal";

export const SIZE_CLASS_LABELS: Record<SizeClass, string> = {
  "1.5-2inch": '1.5-2" Whoop / Micro',
  "3inch": '3" Toothpick',
  "3.5inch": '3.5" Cinewhoop',
  "5inch": '5" Freestyle',
  "7inch": '7" Long Range',
};

/**
 * Bridges the existing build-archetype enum to the new size axis. cinewhoop → 3.5inch is
 * the one judgement call here: ducted cinewhoops run 3-3.5" props, and it is the only
 * archetype that maps to that slot.
 */
export const SIZE_CLASS_BY_FRAME_CLASS: Record<FrameSizeClass, SizeClass> = {
  whoop: "1.5-2inch",
  toothpick_3: "3inch",
  cinewhoop: "3.5inch",
  freestyle_5: "5inch",
  long_range_7: "7inch",
};

/**
 * Categories whose parts are physically bound to one airframe size. Everything else
 * (VTX, camera, receiver) is size-agnostic and is never size-filtered — see filters.ts.
 */
export const SIZE_DEPENDENT_CATEGORIES: PartCategory[] = [
  "frame",
  "motor",
  "props",
  "fc",
  "esc",
  "aio_fc_esc",
  // A battery is bound to the airframe through its cell count and physical bulk — a 6S
  // 1300mAh pack does not belong on a 2" whoop. See CELL_COUNTS_BY_SIZE_CLASS below.
  "battery",
];

/** Propeller diameter (inches) that belongs to each class. Ranges, because a "5-inch"
 * prop is really anything from a 4.8x3.5 to a 5.1x3.6 to a 5.5x4.3. */
export const PROP_DIAMETER_RANGE: Record<SizeClass, { min: number; max: number }> = {
  "1.5-2inch": { min: 1.2, max: 2.5 },
  "3inch": { min: 2.8, max: 3.4 },
  "3.5inch": { min: 3.4, max: 4.2 },
  "5inch": { min: 4.7, max: 5.6 },
  // Lower bound is 6.5, not 6.0, deliberately: a great many 5"-class motors are advertised
  // "for 5-6 inch", and a 6.0 floor pulled every one of them into the 7" class — putting
  // 2207 freestyle motors in front of someone building a 7" long-range quad. 6" sits between
  // the two supported classes and belongs to neither.
  "7inch": { min: 6.5, max: 7.9 },
};

/**
 * Motor stator codes per class, as the first two digits (stator diameter in mm) of the
 * printed code — 2207 → 22, 1404 → 14. Diameter alone separates the classes cleanly;
 * height (the last two digits) varies within a class and is not a size signal.
 */
export const STATOR_DIAMETER_RANGE: Record<SizeClass, { min: number; max: number }> = {
  "1.5-2inch": { min: 6, max: 13 },
  "3inch": { min: 13, max: 16 },
  "3.5inch": { min: 14, max: 18 },
  "5inch": { min: 19, max: 24 },
  "7inch": { min: 25, max: 30 },
};

/** Stack/FC mounting footprints that physically bolt into each class of frame. */
export const MOUNTING_PATTERNS_BY_SIZE_CLASS: Record<SizeClass, MountingPattern[]> = {
  "1.5-2inch": ["16x16", "AIO"],
  "3inch": ["16x16", "20x20", "AIO"],
  "3.5inch": ["20x20", "25.5x25.5", "AIO"],
  "5inch": ["20x20", "25.5x25.5", "30.5x30.5", "AIO"],
  "7inch": ["25.5x25.5", "30.5x30.5", "AIO"],
};

/** Battery cell counts normally flown on each class. */
export const CELL_COUNTS_BY_SIZE_CLASS: Record<SizeClass, CellCount[]> = {
  "1.5-2inch": ["1S", "2S"],
  "3inch": ["2S", "4S"],
  "3.5inch": ["4S", "6S"],
  "5inch": ["4S", "6S"],
  "7inch": ["6S"],
};

/** Category-specific specs, per the catalog schema. All optional at the type level: a real
 * listing may genuinely not publish its stator size, and inventing one would be worse than
 * recording its absence. `sizeClass` is the one field that is always required. */
export interface MotorSpecs {
  /** Stator code exactly as printed on the product, e.g. "2207", "1404". */
  statorSize?: string;
  kv?: number;
}

export interface PropellerSpecs {
  /** Diameter in inches, e.g. 2.0, 5.1. */
  diameterInch?: number;
}

export interface StackSpecs {
  mountingPattern?: MountingPattern;
  /**
   * Whether the board carries a flight controller and/or ESCs. The Flight Stack step requires
   * BOTH, which is what excludes a standalone 4-in-1 ESC sold on its own. Inferred from the
   * title for live listings — see inferStackCapability() in lib/catalog/hardwareSanitizer.ts.
   */
  hasFC?: boolean;
  hasESC?: boolean;
}

export interface BatterySpecs {
  cellCount?: CellCount;
  capacityMah?: number;
}

/** A curated catalog entry (src/data/parts.json) after size tagging. */
export interface CatalogPart {
  id: string;
  name: string;
  category: string;
  price: number;
  /** Required on every part. "universal" for genuinely size-agnostic components. */
  sizeClass: PartSizeClass;
  specs: Record<string, unknown> & MotorSpecs & PropellerSpecs & StackSpecs & BatterySpecs;
  imageUrl: string;
  url: string;
  backupUrls?: string[];
}

export function isSizeClass(value: unknown): value is SizeClass {
  return typeof value === "string" && (SIZE_CLASSES as readonly string[]).includes(value);
}
