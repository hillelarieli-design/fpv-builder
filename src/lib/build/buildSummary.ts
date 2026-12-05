import type { BuildState } from "@/types/buildState";
import type { BuildStepId, CellCount, FrameSizeClass, GoggleEcosystem, PartCategory } from "@/types/taxonomy";
import { CATEGORY_STEP as CATEGORY_TO_STEP, FRAME_SIZE_LABELS, GOGGLE_ECOSYSTEM_LABELS, RADIO_PROTOCOL_LABELS } from "@/types/taxonomy";
import type { PartSpec } from "@/types/input";
import { selectionSpec, selectionDisplayName } from "@/types/input";
import type { ProductListing } from "@/types/product";
import { deriveGoggleEcosystem } from "@/lib/compatibility/derive";
import { chosenParts, targetFor, videoAnswer } from "@/lib/compat/catalog";
import { categoriesFor, notNeeded, pairVerdict } from "@/lib/compat/contracts";
import { separateMount } from "@/lib/build/necessaryParts";

/** Nominal pack voltage per cell count (3.7V nominal per LiPo cell). */
const NOMINAL_VOLTS_PER_CELL = 3.7;

/**
 * Rough dry-weight estimates (grams, airframe only — no battery) by frame class.
 * These are order-of-magnitude figures from typical builds in each class, used to give the
 * user a ballpark. They are NOT computed from the selected parts, because this project's
 * catalogue carries no per-part weights — see `weightConfidence` on the returned summary.
 */
const ESTIMATED_DRY_WEIGHT_G: Record<FrameSizeClass, { min: number; max: number }> = {
  whoop: { min: 20, max: 40 },
  toothpick_3: { min: 60, max: 120 },
  freestyle_5: { min: 280, max: 400 },
  long_range_7: { min: 450, max: 650 },
  cinewhoop: { min: 180, max: 320 },
};

/** Propeller sizes that physically fit each frame class. */
const PROP_SIZE_BY_FRAME: Record<FrameSizeClass, string> = {
  whoop: '31–40mm (1.2–1.6")',
  toothpick_3: '3"',
  freestyle_5: '5"',
  long_range_7: '7"',
  cinewhoop: '2.5–3" ducted',
};


export const CATEGORY_LABELS: Record<PartCategory, string> = {
  frame: "Frame",
  motor: "Motors",
  fc: "Flight Controller",
  esc: "ESC",
  aio_fc_esc: "FC / ESC Stack",
  vtx: "VTX",
  camera: "Camera",
  vtx_cam_combo: "Camera + VTX (air unit)",
  rx: "Receiver",
  props: "Propellers",
  battery: "Battery",
  radio: "Radio Controller",
  goggles: "FPV Goggles",
  accessory: "Battery & Accessories",
};

/** Display order for the parts overview, so the list reads like a build sheet. */
const CATEGORY_DISPLAY_ORDER: PartCategory[] = [
  "frame",
  "motor",
  "aio_fc_esc",
  "fc",
  "esc",
  "vtx_cam_combo",
  "vtx",
  "camera",
  "rx",
  "props",
  "battery",
  "radio",
  "goggles",
  "accessory",
];

export interface SummaryPart {
  category: PartCategory;
  label: string;
  /** Step to jump to when the user hits "Modify". */
  stepId: BuildStepId;
  name: string;
  /** Human-readable spec chips, e.g. ["1750KV", "30.5x30.5", "6S"]. */
  specs: string[];
  price: number | null;
  imageUrl: string | null;
  purchaseUrl: string | null;
  /** The shop the price was seen at. Shown as words: the site has no buy links. */
  soldBy: string | null;
  /** Set when another part already is this one (a board's built-in receiver): why. Nothing to buy. */
  builtIn?: string;
}

export type CompatibilityStatus = "verified" | "unverified" | "conflict";

export interface MountingVerification {
  status: CompatibilityStatus;
  label: string;
  detail: string;
}

export interface BuildSummary {
  parts: SummaryPart[];
  totalCost: number;
  /** True when at least one selected part has no resolved price, so the total understates. */
  totalIsPartial: boolean;
  cellCount: CellCount | null;
  nominalVoltage: number | null;
  videoEcosystem: GoggleEcosystem;
  videoEcosystemLabel: string;
  frameSizeClass: FrameSizeClass | null;
  frameSizeLabel: string | null;
  estimatedDryWeightG: { min: number; max: number } | null;
  /** Always "class-estimate" today — no per-part weights exist in the catalogue. */
  weightConfidence: "class-estimate";
  propSizeLabel: string | null;
  mounting: MountingVerification;
}

/**
 * The specs actually in force for a category.
 *
 * A user can arrive at a part two ways: typing/picking in the search box (which populates
 * `selections`) or clicking "Select Part" on a product card (which populates
 * `resolvedListings`). Most people only do the latter, so anything reading specs must fall
 * back to the chosen listing or it will wrongly report "unknown" for a fully-specified build.
 */
function effectiveSpec(state: BuildState, category: PartCategory): PartSpec | undefined {
  return selectionSpec(state.selections[category]) ?? state.resolvedListings[category]?.matchedSpec;
}

function specChips(spec: PartSpec | undefined, listing: ProductListing | undefined, category: PartCategory): string[] {
  const source: PartSpec | undefined = spec ?? listing?.matchedSpec;
  if (!source) return [];
  const chips: string[] = [];
  if (source.kv != null) chips.push(`${source.kv}KV`);
  if (source.mountingPattern && source.mountingPattern !== "unknown") chips.push(source.mountingPattern);
  if (source.cellCounts?.length) chips.push(source.cellCounts.join("/"));
  if (source.currentRatingA != null) chips.push(`${source.currentRatingA}A`);
  if (source.shaftDiameterMm != null) chips.push(`${source.shaftDiameterMm}mm shaft`);
  // The size is the frame's fact. On any other part it is a guess from the listing's title:
  // analog goggles whose listing mentions toothpicks were tagged '3" Toothpick' on a whoop build.
  if (source.frameSizeClass && category === "frame") chips.push(FRAME_SIZE_LABELS[source.frameSizeClass]);
  if (source.protocol && source.protocol !== "none" && source.protocol !== "unknown") {
    chips.push(RADIO_PROTOCOL_LABELS[source.protocol]);
  }
  if (source.goggleEcosystem && source.goggleEcosystem !== "none") {
    chips.push(GOGGLE_ECOSYSTEM_LABELS[source.goggleEcosystem]);
  }
  if (source.hasIntegratedCamera) chips.push("Integrated camera");
  return chips;
}

/**
 * Verifies the FC/ESC stack's mounting pattern against the frame's.
 *
 * Reports `unverified` rather than `verified` whenever either side's pattern is unknown —
 * claiming "100% compatible" on absent data would be a false guarantee, which is the one
 * thing a compatibility badge must never do.
 */
function verifyMounting(state: BuildState): MountingVerification {
  // Every chosen part from the verified catalogue: the spec sheets settle it, pair by pair. This
  // is the case that matters — the title-reading fallback below can never see a frame's stack
  // holes, because no frame title in the catalogue states them.
  const listings = Object.values(state.resolvedListings).filter((l): l is ProductListing => Boolean(l));
  const verified = chosenParts(state);
  if (listings.length > 0 && verified.length === listings.length) {
    for (let i = 0; i < verified.length; i++) {
      for (let j = i + 1; j < verified.length; j++) {
        const v = pairVerdict(verified[i], verified[j]);
        if (!v.ok) return { status: "conflict", label: "Mismatch", detail: v.reason };
      }
    }
    return {
      status: "verified",
      label: "100% Compatible",
      detail: `All ${verified.length} parts checked against each other's spec sheets — mounting holes and thread, motor shaft and prop bore, camera width, voltage and video link.`,
    };
  }

  const framePattern = effectiveSpec(state, "frame")?.mountingPattern;
  const stackSpec =
    effectiveSpec(state, "aio_fc_esc") ?? effectiveSpec(state, "fc") ?? effectiveSpec(state, "esc");
  const stackPattern = stackSpec?.mountingPattern;

  if (!framePattern || framePattern === "unknown" || !stackPattern || stackPattern === "unknown") {
    return {
      status: "unverified",
      label: "Not verified",
      detail: "Mounting pattern unknown for the frame or stack — check the listing before ordering.",
    };
  }
  if (framePattern === stackPattern || framePattern === "AIO" || stackPattern === "AIO") {
    return {
      status: "verified",
      label: "100% Compatible",
      detail: `Frame and stack both use ${framePattern === "AIO" || stackPattern === "AIO" ? "an AIO-compatible" : framePattern} mounting.`,
    };
  }
  return {
    status: "conflict",
    label: "Mismatch",
    detail: `Frame is ${framePattern} but the stack is ${stackPattern} — these will not bolt together.`,
  };
}

/**
 * The video system the build flies on. Read from the goggles the builder owns when they own a
 * pair; otherwise from the air unit or VTX on the build — a builder who bought their goggles on
 * the goggles step still has a video system, and the summary said "None" for them.
 */
function buildVideoEcosystem(state: BuildState): GoggleEcosystem {
  const owned = deriveGoggleEcosystem(state.initialGear.goggles);
  if (owned !== "none") return owned;
  const airUnit = chosenParts(state).find((p) => p.category === "vtx_cam_combo");
  if (airUnit?.category === "vtx_cam_combo") {
    if (airUnit.link === "walksnail" || airUnit.link === "hdzero") return airUnit.link;
    return airUnit.link === "dji_o3" ? "dji_o3" : "dji_o4";
  }
  const video = videoAnswer(state);
  if (video === "analog" || video === "walksnail" || video === "hdzero") return video;
  return video === "dji" ? "dji_o4" : "none";
}

export function buildSummaryFromState(state: BuildState): BuildSummary {
  const categories = new Set<PartCategory>([
    ...(Object.keys(state.selections) as PartCategory[]),
    ...(Object.keys(state.resolvedListings) as PartCategory[]),
  ]);

  const parts: SummaryPart[] = CATEGORY_DISPLAY_ORDER.filter((c) => categories.has(c))
    .map((category) => {
      const selection = state.selections[category];
      const listing = state.resolvedListings[category];
      if (!selection && !listing) return null;
      return {
        category,
        label: CATEGORY_LABELS[category],
        stepId: CATEGORY_TO_STEP[category],
        name: listing?.title ?? selectionDisplayName(selection),
        specs: specChips(effectiveSpec(state, category), listing, category),
        price: listing?.price.amount ?? null,
        imageUrl: listing?.imageUrl ?? null,
        purchaseUrl: listing?.purchaseUrl ?? null,
        soldBy: listing?.seller.name ?? null,
      };
    })
    .filter((p): p is SummaryPart => p !== null);

  // What holds the air unit is part of the build like any other: a canopy the frame doesn't ship
  // with is listed under the frame, priced, and in the total. Shown in a box of its own below
  // everything else, it was missed — a mini whoop looked like it had nothing on top.
  const chosen = chosenParts(state);
  const mount = separateMount(chosen);
  const frameRow = parts.findIndex((p) => p.category === "frame");
  if (mount) {
    parts.splice(frameRow + 1, 0, {
      category: "accessory",
      label: "Canopy (holds the air unit)",
      stepId: CATEGORY_TO_STEP.vtx_cam_combo,
      name: mount.mount?.title ?? `A mount for the ${mount.airUnit}: none is verified yet, but the build still needs one`,
      specs: [`Your ${mount.frame} holds the ${mount.airUnit} only with this`],
      price: mount.mount?.price.amount ?? null,
      imageUrl: mount.mount?.imageUrl ?? null,
      purchaseUrl: mount.mount?.purchaseUrl ?? null,
      soldBy: mount.mount?.seller.name ?? null,
    });
  } else {
    const frame = chosen.find((p) => p.category === "frame");
    const airUnit = chosen.find((p) => p.category === "vtx_cam_combo");
    if (frame?.category === "frame" && airUnit?.category === "vtx_cam_combo" && frame.airUnits.some((u) => u.link === airUnit.link && u.included)) {
      parts[frameRow]?.specs.push("Air unit mount included");
    }
  }

  // A part the build needs and another part already is (the receiver inside a whoop board, the VTX
  // on it) is a row too. Said only in a box under the list, the build read as missing parts.
  const target = targetFor(state);
  const needed = target ? categoriesFor(target) : [];
  for (const n of notNeeded(chosen)) {
    if (!needed.includes(n.category) || parts.some((p) => p.category === n.category)) continue;
    const order = CATEGORY_DISPLAY_ORDER.indexOf(n.category);
    const at = parts.findIndex((p) => p.category !== "accessory" && CATEGORY_DISPLAY_ORDER.indexOf(p.category) > order);
    parts.splice(at < 0 ? parts.length : at, 0, {
      category: n.category,
      label: CATEGORY_LABELS[n.category],
      stepId: CATEGORY_TO_STEP[n.by.category],
      name: "Built in: nothing to buy",
      specs: [n.reason],
      price: 0,
      imageUrl: null,
      purchaseUrl: null,
      soldBy: null,
      builtIn: n.reason,
    });
  }

  const totalCost = parts.reduce((sum, p) => sum + (p.price ?? 0), 0);
  const totalIsPartial = parts.some((p) => p.price === null);

  const cellCount = state.cellCount ?? null;
  const videoEcosystem = buildVideoEcosystem(state);
  const frameSizeClass = state.frameSizeClass ?? null;

  return {
    parts,
    totalCost,
    totalIsPartial,
    cellCount,
    // Rounded to 1dp: 6 * 3.7 is 22.200000000000003 in IEEE-754 floats.
    nominalVoltage: cellCount ? Math.round(parseInt(cellCount, 10) * NOMINAL_VOLTS_PER_CELL * 10) / 10 : null,
    videoEcosystem,
    videoEcosystemLabel: GOGGLE_ECOSYSTEM_LABELS[videoEcosystem],
    frameSizeClass,
    frameSizeLabel: frameSizeClass ? FRAME_SIZE_LABELS[frameSizeClass] : null,
    estimatedDryWeightG: frameSizeClass ? ESTIMATED_DRY_WEIGHT_G[frameSizeClass] : null,
    weightConfidence: "class-estimate",
    propSizeLabel: frameSizeClass ? PROP_SIZE_BY_FRAME[frameSizeClass] : null,
    mounting: verifyMounting(state),
  };
}

/** Plain-text parts list formatted for forum / Discord pasting. */
export function formatPartsListText(summary: BuildSummary): string {
  const lines: string[] = ["**FPV Build**", ""];

  if (summary.frameSizeLabel) lines.push(`Class: ${summary.frameSizeLabel}`);
  if (summary.cellCount) lines.push(`Power: ${summary.cellCount} (${summary.nominalVoltage?.toFixed(1)}V nominal)`);
  if (summary.videoEcosystem !== "none") lines.push(`Video: ${summary.videoEcosystemLabel}`);
  if (summary.propSizeLabel) lines.push(`Props: ${summary.propSizeLabel}`);
  lines.push("");

  for (const part of summary.parts) {
    const seen = part.soldBy ? ` (seen at ${part.soldBy})` : "";
    const price = part.builtIn ? "" : part.price != null ? ` — $${part.price.toFixed(2)}${seen}` : "";
    const specs = part.specs.length ? ` (${part.specs.join(", ")})` : "";
    lines.push(`- ${part.label}: ${part.name}${specs}${price}`);
  }

  lines.push("");
  lines.push(`Total: $${summary.totalCost.toFixed(2)}${summary.totalIsPartial ? " (partial — some parts have no price)" : ""}`);
  lines.push(`Mounting check: ${summary.mounting.label}`);
  return lines.join("\n");
}
