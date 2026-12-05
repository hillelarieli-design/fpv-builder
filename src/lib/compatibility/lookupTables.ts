import type { CameraFormFactor, CellCount, FrameSizeClass, MountingPattern } from "@/types/taxonomy";

/**
 * KV guidance ranges keyed by (frame class, cell count).
 *
 * KV depends on BOTH airframe size and pack voltage — a 5" 6S build wants ~1750KV while a
 * 5" 4S build wants ~2500KV for comparable tip speed. A single cell-count-only table cannot
 * express that, which is why this is a two-level map.
 *
 * A missing (frame, cell) entry means the combination is not a normal build; the cell-count
 * step already prevents most of those, and the KV rule abstains rather than false-rejecting.
 */
export const KV_RANGE_BY_FRAME_AND_CELL: Partial<
  Record<FrameSizeClass, Partial<Record<CellCount, { min: number; max: number }>>>
> = {
  whoop: {
    "1S": { min: 15000, max: 30000 },
    "2S": { min: 8000, max: 20000 },
  },
  toothpick_3: {
    "2S": { min: 3500, max: 8000 },
    "4S": { min: 2800, max: 4200 },
  },
  freestyle_5: {
    // 2800, not 2750: iFlight rates its XING2 2207 2755KV at "Input Volts: 16V" — a 4S motor by
    // the maker's own spec, which an edge set 5KV lower would have refused.
    "4S": { min: 2400, max: 2800 },
    "6S": { min: 1700, max: 1950 },
  },
  long_range_7: {
    "6S": { min: 1100, max: 1700 },
  },
  cinewhoop: {
    "2S": { min: 3500, max: 8000 },
    // 5600, not 4600: BETAFPV's LAVA 1104 — the motor it pairs its own DJI-O4-compatible
    // Pavo20 Pro II cinewhoop with — is rated 5500KV for 4S (betafpv.com). A small, heavily
    // ducted 2.2" cinewhoop spins much faster than a 3" one; the band has to cover both.
    "4S": { min: 2800, max: 5600 },
    "6S": { min: 1700, max: 2100 },
  },
};

/** Largest propeller (inches) each airframe class physically accepts. */
export const MAX_PROP_INCH_BY_FRAME: Record<FrameSizeClass, number> = {
  whoop: 1.6,
  toothpick_3: 3,
  freestyle_5: 5,
  long_range_7: 7,
  cinewhoop: 3,
};

/** Motor stator codes normally fitted to each airframe class. */
export const STATOR_SIZES_BY_FRAME: Record<FrameSizeClass, string[]> = {
  whoop: ["0702", "0802", "0803", "1102", "1103"],
  toothpick_3: ["1103", "1303", "1404", "1408", "1505"],
  freestyle_5: ["2004", "2205", "2206", "2207", "2207.5", "2306", "2306.5"],
  long_range_7: ["2806", "2806.5", "2807", "2808", "2812"],
  cinewhoop: ["1404", "1408", "1505", "2004", "2205", "2207"],
};

/** Camera form factors that fit each airframe class's camera mount. */
export const CAMERA_FORM_FACTORS_BY_FRAME: Record<FrameSizeClass, CameraFormFactor[]> = {
  whoop: ["nano_14mm"],
  toothpick_3: ["nano_14mm", "micro_19mm"],
  freestyle_5: ["nano_14mm", "micro_19mm"],
  long_range_7: ["nano_14mm", "micro_19mm", "full_28mm"],
  cinewhoop: ["nano_14mm", "micro_19mm"],
};

/** Stack mounting footprints normally found on each airframe class. */
export const TYPICAL_MOUNTING_BY_FRAME_SIZE: Record<FrameSizeClass, MountingPattern[]> = {
  whoop: ["AIO", "16x16"],
  toothpick_3: ["16x16", "20x20", "25.5x25.5"],
  freestyle_5: ["20x20", "30.5x30.5"],
  long_range_7: ["30.5x30.5"],
  cinewhoop: ["16x16", "20x20", "AIO"],
};

/** Minimum sensible ESC continuous current per airframe class. */
export const MIN_ESC_CURRENT_BY_FRAME_SIZE: Record<FrameSizeClass, number> = {
  whoop: 5,
  toothpick_3: 20,
  freestyle_5: 35,
  long_range_7: 35,
  cinewhoop: 20,
};

export const VALID_CELL_COUNTS_BY_FRAME_SIZE: Record<FrameSizeClass, CellCount[]> = {
  whoop: ["1S", "2S"],
  toothpick_3: ["2S", "4S"],
  freestyle_5: ["4S", "6S"],
  long_range_7: ["6S"],
  cinewhoop: ["2S", "4S"],
};

export const TYPICAL_SHAFT_MM_BY_FRAME_SIZE: Record<FrameSizeClass, number[]> = {
  whoop: [0.8, 1.0],
  toothpick_3: [1.5],
  freestyle_5: [1.5],
  long_range_7: [1.5, 2.0],
  cinewhoop: [1.5],
};

/** Digital HD video ecosystems — these ship as a physical air unit needing bay space. */
export const DIGITAL_ECOSYSTEMS = ["dji_o3", "dji_o4", "walksnail", "hdzero"] as const;

/** Digital air units commonly require a 9V (or higher) regulated rail from the stack. */
export const DIGITAL_VTX_MIN_BEC_VOLTS = 9;
