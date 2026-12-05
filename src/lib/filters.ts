import type { PartCategory } from "@/types/taxonomy";
import type { ProductListing } from "@/types/product";
import type { PartSizeClass, SizeClass } from "@/types/parts";
import {
  MOUNTING_PATTERNS_BY_SIZE_CLASS,
  PROP_DIAMETER_RANGE,
  SIZE_CLASSES,
  SIZE_DEPENDENT_CATEGORIES,
  STATOR_DIAMETER_RANGE,
  isSizeClass,
} from "@/types/parts";

/**
 * Category-wide size-class isolation.
 *
 * The problem this solves, measured against real live Amazon results for a 5" build before
 * this existed: 14 of 60 frames (23%) and 19 of 58 motors (33%) were out-of-class — 7" and
 * 8" motors, a 3.5" frame, and a 2" frame that the recommendation engine was actually
 * crowning as the top pick. Curated catalog parts carry an explicit `sizeClass`; live
 * listings carry nothing but a title, so their class is INFERRED here from the physical
 * signals a real product title reliably contains (stated inch size, stator code, prop
 * diameter). Both paths converge on the same gate.
 */

export interface SizeClassInference {
  sizeClass: PartSizeClass | null;
  /** Every class the listing plausibly belongs to. Multi-variant listings ("5/7/8inch")
   * legitimately have more than one; a listing with no size signal at all has none. */
  candidates: SizeClass[];
  signal: "explicit-inch" | "stator" | "wheelbase" | "prop-diameter" | "mounting" | "tagged" | "none";
}

/** Inch sizes stated in a title: `5inch`, `5-inch`, `5 in`, `5"`, `3.5"`, `5/7/8inch`. */
function explicitInchSizes(title: string): number[] {
  const found: number[] = [];

  // Multi-variant listings, e.g. "5/7/8inch" or "for 7,8Inch FPV Drone". Sellers use both
  // slashes and commas to list the sizes one part covers.
  for (const m of title.matchAll(/(\d+(?:\.\d+)?(?:\s*[/,]\s*\d+(?:\.\d+)?)+)\s*-?\s*(?:inch|in\b|")/gi)) {
    for (const piece of m[1].split(/[/,]/)) {
      const n = parseFloat(piece.trim());
      if (Number.isFinite(n)) found.push(n);
    }
  }

  // Single sizes, including ranges like "3-3.5Inch" (both ends count as candidates).
  for (const m of title.matchAll(/(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*-?\s*(?:inch|in\b|")/gi)) {
    const a = parseFloat(m[1]);
    if (Number.isFinite(a)) found.push(a);
    if (m[2]) {
      const b = parseFloat(m[2]);
      if (Number.isFinite(b)) found.push(b);
    }
  }

  // Plausible propeller/airframe sizes only — filters out "5mm arms", "6S", voltages etc.
  return [...new Set(found)].filter((n) => n >= 1 && n <= 10);
}

/**
 * Motor stator codes: a bare 4-digit code (2207, 1404) or a decimal height variant
 * (2207.5). Guarded against matching wheelbase/millimetre numbers by requiring exactly
 * four leading digits with a plausible stator diameter.
 */
function statorDiameters(title: string): number[] {
  const found: number[] = [];
  // Digit-boundary rather than word-boundary: real listings prefix and suffix the code with
  // letters ("X2807", "B2807", "2207E", "SPEEDX2 2207E"), and a \b would reject all of those
  // — they were being dropped as "unknown" and hidden from builds they genuinely fit.
  // Guarding on digits only still rejects longer numbers ("51466", "1005001884237035").
  for (const m of title.matchAll(/(?<!\d)(\d{2})(\d{2})(?:\.\d)?(?!\d)/g)) {
    const diameter = parseInt(m[1], 10);
    const height = parseInt(m[2], 10);

    // Reject 4-digit numbers that are plainly a different quantity. This matters much more
    // now that the boundary is looser: "1960KV" would otherwise read as a 19mm stator.
    const trailing = title.slice(m.index + m[0].length, m.index + m[0].length + 4);
    if (/^\s*(kv|mm|mah|g\b|w\b)/i.test(trailing)) continue;

    // Stator heights are realistically 02-99 but diameters cluster 06-30; anything outside
    // that is a wheelbase, a KV figure or a model number, not a stator.
    if (diameter >= 6 && diameter <= 30 && height >= 1) found.push(diameter);
  }
  return [...new Set(found)];
}

/**
 * Frame wheelbase in mm, e.g. "225mm Wheelbase", "206mm". A real signal for frames whose
 * model name encodes the size instead of stating it ("HGLRC Rekon 5 Lite ... 206mm"), which
 * would otherwise be dropped as unknown despite being an obvious 5" frame.
 */
const WHEELBASE_RANGE: Record<SizeClass, { min: number; max: number }> = {
  "1.5-2inch": { min: 60, max: 115 },
  "3inch": { min: 130, max: 165 },
  "3.5inch": { min: 145, max: 195 },
  "5inch": { min: 200, max: 245 },
  "7inch": { min: 280, max: 320 },
};

function classesForWheelbase(title: string): SizeClass[] {
  const out = new Set<SizeClass>();
  for (const m of title.matchAll(/(?<!\d)(\d{2,3})\s*mm/gi)) {
    const mm = parseInt(m[1], 10);
    for (const cls of SIZE_CLASSES) {
      const { min, max } = WHEELBASE_RANGE[cls];
      if (mm >= min && mm <= max) out.add(cls);
    }
  }
  return [...out];
}

function classesForInch(sizes: number[]): SizeClass[] {
  const out = new Set<SizeClass>();
  for (const n of sizes) {
    for (const cls of SIZE_CLASSES) {
      const { min, max } = PROP_DIAMETER_RANGE[cls];
      if (n >= min && n <= max) out.add(cls);
    }
  }
  return [...out];
}

function classesForStator(diameters: number[]): SizeClass[] {
  const out = new Set<SizeClass>();
  for (const d of diameters) {
    for (const cls of SIZE_CLASSES) {
      const { min, max } = STATOR_DIAMETER_RANGE[cls];
      if (d >= min && d <= max) out.add(cls);
    }
  }
  return [...out];
}

/**
 * Works out which size class(es) a live listing belongs to, from its title and any specs
 * already parsed off it. Returns no candidates rather than guessing when the title carries
 * no size signal — the caller decides what to do with an unknown (see filterParts).
 */
export function inferSizeClass(listing: ProductListing, category: PartCategory): SizeClassInference {
  // A curated part that was tagged at the source always wins over inference.
  const tagged = (listing.matchedSpec as { sizeClass?: unknown } | undefined)?.sizeClass;
  if (isSizeClass(tagged)) return { sizeClass: tagged, candidates: [tagged], signal: "tagged" };
  if (tagged === "universal") return { sizeClass: "universal", candidates: [], signal: "tagged" };

  const title = listing.title ?? "";

  const inchClasses = classesForInch(explicitInchSizes(title));

  // Motors: the stator code is hard physics; a stated inch range is a marketing claim about
  // breadth of fit. When the two DISAGREE, physics wins. Caught by an independent audit on
  // real data: "F90 2806.5 ... Compatible with ... 5/6/7inch" is a 28mm-stator 7" motor that
  // the inch list alone would have placed in front of someone building a 5" quad.
  if (category === "motor") {
    const statorClasses = classesForStator(statorDiameters(title));
    if (statorClasses.length > 0) {
      if (inchClasses.length === 0) {
        return { sizeClass: statorClasses[0], candidates: statorClasses, signal: "stator" };
      }
      // Both signals present: intersect. The F90 case resolves here — stator [7inch] ∩ inch
      // [5inch,7inch] = [7inch], so it stays out of 5" builds.
      const agreed = statorClasses.filter((c) => inchClasses.includes(c));
      if (agreed.length > 0) {
        return { sizeClass: agreed[0], candidates: agreed, signal: "stator" };
      }
      // Flat contradiction between the two signals — which means one of them is a
      // misreading (a prop model number like "2015" scans as a 20mm stator). Claim nothing
      // rather than pick a side: no candidates means the part must prove membership
      // elsewhere or stay hidden, which is the whole principle of this gate.
      return { sizeClass: null, candidates: [], signal: "none" };
    }
  }

  // No competing physical signal — an explicitly stated inch size is what the seller is
  // actually selling the part as.
  if (inchClasses.length > 0) {
    return { sizeClass: inchClasses[0], candidates: inchClasses, signal: "explicit-inch" };
  }

  // Frames often encode size in the model name only; the wheelbase is then the one honest
  // numeric signal on the listing.
  if (category === "frame") {
    const wheelbaseClasses = classesForWheelbase(title);
    if (wheelbaseClasses.length > 0) {
      return { sizeClass: wheelbaseClasses[0], candidates: wheelbaseClasses, signal: "wheelbase" };
    }
  }

  if (category === "props") {
    const diameter = listing.matchedSpec?.propSizeInch;
    if (typeof diameter === "number") {
      const classes = classesForInch([diameter]);
      if (classes.length > 0) return { sizeClass: classes[0], candidates: classes, signal: "prop-diameter" };
    }
  }

  if (category === "fc" || category === "esc" || category === "aio_fc_esc") {
    const pattern = listing.matchedSpec?.mountingPattern;
    if (pattern) {
      const classes = SIZE_CLASSES.filter((c) => MOUNTING_PATTERNS_BY_SIZE_CLASS[c].includes(pattern));
      if (classes.length > 0) return { sizeClass: classes[0], candidates: classes, signal: "mounting" };
    }
  }

  return { sizeClass: null, candidates: [], signal: "none" };
}

export interface FilterPartsOptions {
  /** The build's locked size class. When absent, no size filtering is applied at all. */
  sizeClass?: SizeClass | null;
  category: PartCategory;
  /**
   * What to do with a size-dependent listing whose class cannot be determined.
   * "hide" guarantees zero leaks but discards genuinely-fine parts whose titles omit a
   * size; "keep" is permissive. Defaults to "hide", because the whole point of the gate is
   * that an out-of-class part must never reach the grid, and an unknown may be one.
   */
  unknownPolicy?: "hide" | "keep";
}

/**
 * THE size gate. Every listing shown for a size-dependent category must POSITIVELY match
 * the locked class — an item is included only if it proves it belongs, never merely because
 * it failed to prove it doesn't.
 */
export function filterParts(listings: ProductListing[], options: FilterPartsOptions): ProductListing[] {
  const { sizeClass, category, unknownPolicy = "hide" } = options;

  // No frame size chosen yet (or a size-agnostic category): nothing to isolate against.
  if (!sizeClass) return listings;
  if (!SIZE_DEPENDENT_CATEGORIES.includes(category)) return listings;

  return listings.filter((listing) => {
    const inference = inferSizeClass(listing, category);

    // Explicitly size-agnostic parts belong in every build.
    if (inference.sizeClass === "universal") return true;

    if (inference.candidates.length === 0) return unknownPolicy === "keep";

    // Multi-variant listings ("5/7/8inch frame") genuinely include the selected size as a
    // purchasable option, so they match if the locked class is among their candidates.
    return inference.candidates.includes(sizeClass);
  });
}

/** Convenience wrapper mirroring how the wizard locks downstream steps to the frame's class. */
export function filterPartsForBuild(
  listings: ProductListing[],
  sizeClass: SizeClass | null | undefined,
  category: PartCategory
): ProductListing[] {
  return filterParts(listings, { sizeClass, category });
}
