import type { CellCount, FrameSizeClass, GoggleEcosystem, PartCategory, RadioProtocol, VideoSystem } from "@/types/taxonomy";
import { FRAME_SIZE_LABELS } from "@/types/taxonomy";
import {
  CAMERA_FORM_FACTORS_BY_FRAME,
  KV_RANGE_BY_FRAME_AND_CELL,
  MAX_PROP_INCH_BY_FRAME,
  MIN_ESC_CURRENT_BY_FRAME_SIZE,
  STATOR_SIZES_BY_FRAME,
  TYPICAL_MOUNTING_BY_FRAME_SIZE,
  TYPICAL_SHAFT_MM_BY_FRAME_SIZE,
  VALID_CELL_COUNTS_BY_FRAME_SIZE,
} from "@/lib/compatibility/lookupTables";
import { digitalFamilyFor, type VideoFamily } from "@/lib/catalog/videoSystem";

/**
 * An airframe class's interface profile — the numbers every part of that build must fit.
 *
 * This is what makes a precomputed catalog possible. Parts do not have to be checked against
 * each other N×N: if every frame, motor, stack, prop and battery in a class was chosen against
 * the SAME profile, then any one of them works with any other by construction. The numbers are
 * not invented here; they come from the tables the compatibility rules already judge parts by
 * (lib/compatibility/lookupTables.ts), so the catalog and the rules cannot drift apart.
 */
export interface BuildProfile {
  frameClass: FrameSizeClass;
  cells: CellCount;
  frameLabel: string;
  maxPropInch: number;
  statorSizes: string[];
  kvRange: { min: number; max: number } | null;
  mountingPatterns: string[];
  shaftMm: number[];
  minEscCurrentA: number;
  cameraFormFactors: string[];
}

/** Every (frame class, cell count) pair that is a real build — 9 of them, not 5 × 4. */
export function everyBuildClass(): Array<{ frameClass: FrameSizeClass; cells: CellCount }> {
  const classes: Array<{ frameClass: FrameSizeClass; cells: CellCount }> = [];
  for (const [frameClass, cellCounts] of Object.entries(VALID_CELL_COUNTS_BY_FRAME_SIZE)) {
    for (const cells of cellCounts) classes.push({ frameClass: frameClass as FrameSizeClass, cells });
  }
  return classes;
}

export function profileFor(frameClass: FrameSizeClass, cells: CellCount): BuildProfile {
  return {
    frameClass,
    cells,
    frameLabel: FRAME_SIZE_LABELS[frameClass],
    maxPropInch: MAX_PROP_INCH_BY_FRAME[frameClass],
    statorSizes: STATOR_SIZES_BY_FRAME[frameClass],
    kvRange: KV_RANGE_BY_FRAME_AND_CELL[frameClass]?.[cells] ?? null,
    mountingPatterns: TYPICAL_MOUNTING_BY_FRAME_SIZE[frameClass],
    shaftMm: TYPICAL_SHAFT_MM_BY_FRAME_SIZE[frameClass],
    minEscCurrentA: MIN_ESC_CURRENT_BY_FRAME_SIZE[frameClass],
    cameraFormFactors: CAMERA_FORM_FACTORS_BY_FRAME[frameClass],
  };
}

/** The profile as the lines Gemini is given — the same values the rules will judge its picks by. */
export function describeProfile(profile: BuildProfile, category: PartCategory): string[] {
  const lines = [`Airframe: ${profile.frameLabel}`, `Battery: ${profile.cells}`];
  if (category === "motor") {
    if (profile.kvRange) lines.push(`Motor KV: ${profile.kvRange.min}–${profile.kvRange.max}KV for ${profile.cells}`);
    lines.push(`Motor stator sizes: ${profile.statorSizes.join(", ")}`);
    lines.push("Sold as a set of 4");
  }
  if (category === "props") {
    lines.push(`Propeller size: up to ${profile.maxPropInch}" — tri-blade`);
    lines.push(`Motor shaft / prop bore: ${profile.shaftMm.join("mm or ")}mm`);
  }
  if (category === "frame") {
    lines.push(`Takes props up to ${profile.maxPropInch}"`);
    lines.push(`Stack mounting: ${profile.mountingPatterns.join(" or ")}mm`);
    lines.push(`Camera mount: ${profile.cameraFormFactors.join(" or ")}`);
  }
  if (category === "aio_fc_esc" || category === "fc" || category === "esc") {
    lines.push(`Stack mounting: ${profile.mountingPatterns.join(" or ")}mm`);
    lines.push(`ESC current: at least ${profile.minEscCurrentA}A continuous`);
    lines.push(`Must support ${profile.cells}`);
  }
  if (category === "battery") lines.push(`Pack: ${profile.cells}, sized for a ${profile.frameLabel}`);
  if (category === "camera" || category === "vtx" || category === "vtx_cam_combo") {
    lines.push(`Camera size: ${profile.cameraFormFactors.join(" or ")}`);
  }
  return lines;
}

/**
 * Camera and VTX depend on how much room the airframe has, not on its exact class — a 3" and a
 * 5" take the same nano/micro cameras. Grouping the five classes into three keeps the catalog
 * small without mixing a whoop's nano-only bay with a 7"'s full-size one.
 */
export function cameraSizeGroup(frameClass: FrameSizeClass): "nano" | "micro" | "full" {
  const fits = CAMERA_FORM_FACTORS_BY_FRAME[frameClass];
  if (fits.includes("full_28mm")) return "full";
  if (fits.includes("micro_19mm")) return "micro";
  return "nano";
}

/** The video system a list belongs to: one analog, one per digital brand. */
export function videoFamilyFor(videoSystem: VideoSystem, goggles: GoggleEcosystem | undefined): VideoFamily {
  return videoSystem === "analog" ? "analog" : digitalFamilyFor(goggles);
}

/**
 * The file a part list is stored under. Keyed by ONLY what changes the parts, so the catalog is
 * ~54 lists rather than one per questionnaire combination: frames do not vary by cell count,
 * receivers vary only by radio protocol, and the build priority re-ranks a list rather than
 * needing its own.
 */
export function listKeyFor(
  category: PartCategory,
  options: { profile?: BuildProfile; videoFamily?: VideoFamily; protocol?: RadioProtocol }
): string | null {
  const { profile, videoFamily, protocol } = options;
  switch (category) {
    case "frame":
    case "props":
      return profile ? profile.frameClass : null;
    case "motor":
    case "aio_fc_esc":
    case "battery":
      return profile ? `${profile.frameClass}_${profile.cells}` : null;
    case "camera":
    case "vtx_cam_combo":
      return profile && videoFamily ? `${cameraSizeGroup(profile.frameClass)}_${videoFamily}` : null;
    case "vtx":
      // Digital builds get their transmitter inside the air unit, so only analog needs a list.
      return profile && videoFamily === "analog" ? `${cameraSizeGroup(profile.frameClass)}_analog` : null;
    case "rx":
      return protocol && protocol !== "none" && protocol !== "unknown" ? protocol : "elrs_2_4";
    default:
      return null;
  }
}

/** Radio protocols worth generating receiver lists for (the ones a builder actually buys for). */
export const CATALOGUED_PROTOCOLS: RadioProtocol[] = ["elrs_2_4", "elrs_900", "crossfire", "frsky_d16", "flysky_afhds"];
