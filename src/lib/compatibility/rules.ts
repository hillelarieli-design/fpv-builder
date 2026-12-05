import type { CompatibilityConstraint } from "@/types/compatibility";
import type { PartSpec } from "@/types/input";
import type { BuildState } from "@/types/buildState";
import type { GoggleEcosystem, MountingPattern } from "@/types/taxonomy";
import {
  CAMERA_FORM_FACTORS_BY_FRAME,
  DIGITAL_ECOSYSTEMS,
  DIGITAL_VTX_MIN_BEC_VOLTS,
  KV_RANGE_BY_FRAME_AND_CELL,
  MAX_PROP_INCH_BY_FRAME,
  MIN_ESC_CURRENT_BY_FRAME_SIZE,
  STATOR_SIZES_BY_FRAME,
} from "./lookupTables";
import { deriveControllerProtocol, deriveGoggleEcosystem } from "./derive";
import { CAMERA_FORM_FACTOR_LABELS, FRAME_SIZE_LABELS, RADIO_PROTOCOL_LABELS } from "@/types/taxonomy";

const OK = { compatible: true } as const;

function isDigital(ecosystem: GoggleEcosystem | undefined): boolean {
  return !!ecosystem && (DIGITAL_ECOSYSTEMS as readonly string[]).includes(ecosystem);
}

/**
 * The mounting pattern actually in force for a category, preferring the search-box
 * selection but falling back to the product card the user picked. Most users only click
 * cards, so reading `selections` alone would report "unknown" for a fully specified build.
 */
function effectiveSpec(state: BuildState, category: keyof BuildState["selections"]): PartSpec | undefined {
  const selection = state.selections[category];
  const fromSelection =
    selection?.kind === "catalog"
      ? selection.item.specs
      : selection?.kind === "freetext"
        ? selection.parsed.extracted
        : undefined;
  return fromSelection ?? state.resolvedListings[category]?.matchedSpec;
}

function frameMounting(state: BuildState): MountingPattern | undefined {
  return effectiveSpec(state, "frame")?.mountingPattern;
}

function frameLabel(state: BuildState): string {
  return state.frameSizeClass ? FRAME_SIZE_LABELS[state.frameSizeClass] : "this build";
}

export const COMPATIBILITY_RULES: CompatibilityConstraint[] = [
  // ───────────────────────── Motors ─────────────────────────
  {
    id: "motor-kv-by-frame-and-cell",
    appliesToStep: "motors",
    filter: (state, c) => {
      if (!state.frameSizeClass || !state.cellCount || c.kv == null) return OK;
      const range = KV_RANGE_BY_FRAME_AND_CELL[state.frameSizeClass]?.[state.cellCount];
      if (!range) return OK;
      const ok = c.kv >= range.min && c.kv <= range.max;
      return { compatible: ok, reasonCode: ok ? undefined : "KV_OUT_OF_RANGE" };
    },
    explain: (state, c) => {
      const range = state.frameSizeClass && state.cellCount ? KV_RANGE_BY_FRAME_AND_CELL[state.frameSizeClass]?.[state.cellCount] : undefined;
      return `Incompatible: ${frameLabel(state)} on ${state.cellCount} needs roughly ${range?.min}KV–${range?.max}KV, this motor is ${c.kv}KV`;
    },
  },
  {
    id: "motor-stator-by-frame",
    appliesToStep: "motors",
    filter: (state, c) => {
      if (!state.frameSizeClass || !c.statorSize) return OK;
      const ok = STATOR_SIZES_BY_FRAME[state.frameSizeClass].includes(c.statorSize);
      return { compatible: ok, reasonCode: ok ? undefined : "STATOR_OUT_OF_RANGE" };
    },
    explain: (state, c) =>
      `Incompatible: ${c.statorSize} stator is not used on ${frameLabel(state)} builds (expected ${state.frameSizeClass ? STATOR_SIZES_BY_FRAME[state.frameSizeClass].join(", ") : "a different size"})`,
  },
  {
    id: "motor-cell-rating",
    appliesToStep: "motors",
    filter: (state, c) => {
      if (!state.cellCount || !c.cellCounts?.length) return OK;
      const ok = c.cellCounts.includes(state.cellCount);
      return { compatible: ok, reasonCode: ok ? undefined : "CELL_COUNT_MISMATCH" };
    },
    explain: (state, c) =>
      `Incompatible: rated for ${c.cellCounts?.join("/")} but your build is ${state.cellCount}`,
  },
  {
    id: "motor-frame-size-match",
    appliesToStep: "motors",
    filter: (state, c) => {
      if (!state.frameSizeClass || !c.frameSizeClass) return OK;
      const ok = c.frameSizeClass === state.frameSizeClass;
      return { compatible: ok, reasonCode: ok ? undefined : "FRAME_SIZE_MISMATCH" };
    },
    explain: (state, c) =>
      `Incompatible: intended for ${c.frameSizeClass ? FRAME_SIZE_LABELS[c.frameSizeClass] : "another"} builds, yours is ${frameLabel(state)}`,
  },

  // ─────────────────────── FC / ESC stack ───────────────────────
  {
    id: "stack-mounting-by-frame",
    appliesToStep: "fc_esc_stack",
    filter: (state, c) => {
      const framePattern = frameMounting(state);
      if (!framePattern || framePattern === "unknown" || !c.mountingPattern || c.mountingPattern === "unknown") return OK;
      const ok = c.mountingPattern === framePattern || c.mountingPattern === "AIO" || framePattern === "AIO";
      return { compatible: ok, reasonCode: ok ? undefined : "MOUNT_MISMATCH" };
    },
    explain: (state, c) =>
      `Incompatible: requires ${c.mountingPattern} mounting pattern, your frame uses ${frameMounting(state)}`,
  },
  {
    id: "stack-cell-rating",
    appliesToStep: "fc_esc_stack",
    filter: (state, c) => {
      if (!state.cellCount || !c.cellCounts?.length) return OK;
      const ok = c.cellCounts.includes(state.cellCount);
      return { compatible: ok, reasonCode: ok ? undefined : "CELL_COUNT_MISMATCH" };
    },
    explain: (state, c) =>
      `Incompatible: rated for ${c.cellCounts?.join("/")} only, your build is ${state.cellCount}`,
  },
  {
    id: "stack-current-by-frame-size",
    appliesToStep: "fc_esc_stack",
    filter: (state, c) => {
      if (!state.frameSizeClass || c.currentRatingA == null) return OK;
      const min = MIN_ESC_CURRENT_BY_FRAME_SIZE[state.frameSizeClass];
      const ok = c.currentRatingA >= min;
      return { compatible: ok, reasonCode: ok ? undefined : "CURRENT_TOO_LOW" };
    },
    explain: (state, c) =>
      `Incompatible: ${c.currentRatingA}A ESC is below the ~${state.frameSizeClass ? MIN_ESC_CURRENT_BY_FRAME_SIZE[state.frameSizeClass] : ""}A a ${frameLabel(state)} build needs`,
  },

  // ─────────────────────── Video & camera ───────────────────────
  {
    id: "video-system-by-goggle-ecosystem",
    appliesToStep: ["camera", "vtx"],
    appliesToCategory: ["vtx", "vtx_cam_combo"],
    filter: (state, c) => {
      const ecosystem = deriveGoggleEcosystem(state.initialGear.goggles);
      if (ecosystem === "none" || !c.goggleEcosystem) return OK;
      const ok = c.goggleEcosystem === ecosystem;
      return { compatible: ok, reasonCode: ok ? undefined : "GOGGLE_ECOSYSTEM_MISMATCH" };
    },
    explain: (state, c) =>
      `Incompatible: this is a ${c.goggleEcosystem} system but your goggles are ${deriveGoggleEcosystem(state.initialGear.goggles)}`,
  },
  {
    id: "digital-vtx-frame-bay",
    appliesToStep: ["camera", "vtx"],
    appliesToCategory: ["vtx", "vtx_cam_combo"],
    filter: (state, c) => {
      if (!isDigital(c.goggleEcosystem) || !state.frameSizeClass) return OK;
      // A unit that names its own airframe class (e.g. an O3 Nano for whoops) must match it.
      if (c.frameSizeClass) {
        const ok = c.frameSizeClass === state.frameSizeClass;
        return { compatible: ok, reasonCode: ok ? undefined : "VTX_BAY_TOO_SMALL" };
      }
      // Otherwise it is a full-size air unit, which will not fit a whoop bay.
      const ok = state.frameSizeClass !== "whoop";
      return { compatible: ok, reasonCode: ok ? undefined : "VTX_BAY_TOO_SMALL" };
    },
    explain: (state, c) =>
      c.frameSizeClass
        ? `Incompatible: this air unit is built for ${FRAME_SIZE_LABELS[c.frameSizeClass]} frames, yours is ${frameLabel(state)}`
        : `Incompatible: a full-size digital air unit will not fit a ${frameLabel(state)} bay — use a Nano version`,
  },
  {
    id: "digital-vtx-requires-bec",
    appliesToStep: ["camera", "vtx"],
    appliesToCategory: ["vtx", "vtx_cam_combo"],
    filter: (state, c) => {
      if (!isDigital(c.goggleEcosystem)) return OK;
      const stackBec = (effectiveSpec(state, "aio_fc_esc") ?? effectiveSpec(state, "fc"))?.becVoltages;
      // Abstain when the stack does not publish its BEC rails — the catalogue carries no
      // per-board BEC data today, so this must never reject on absent information.
      if (!stackBec?.length) return OK;
      const ok = stackBec.some((v) => v >= DIGITAL_VTX_MIN_BEC_VOLTS);
      return { compatible: ok, reasonCode: ok ? undefined : "BEC_VOLTAGE_TOO_LOW" };
    },
    explain: () =>
      `Incompatible: digital air units need a ${DIGITAL_VTX_MIN_BEC_VOLTS}V+ BEC rail, your stack only supplies 5V`,
  },
  {
    id: "camera-by-goggle-ecosystem",
    appliesToStep: "camera",
    appliesToCategory: ["camera"],
    filter: (state, c) => {
      const ecosystem = deriveGoggleEcosystem(state.initialGear.goggles);
      if (ecosystem === "none" || !c.goggleEcosystem) return OK;
      const ok = c.goggleEcosystem === ecosystem || (ecosystem === "hdzero" && c.goggleEcosystem === "analog");
      return { compatible: ok, reasonCode: ok ? undefined : "GOGGLE_ECOSYSTEM_MISMATCH" };
    },
    explain: () => `Incompatible: standalone analog-style cameras only pair with Analog or HDZero video`,
  },
  {
    id: "camera-form-factor-by-frame",
    appliesToStep: "camera",
    appliesToCategory: ["camera"],
    filter: (state, c) => {
      if (!state.frameSizeClass || !c.cameraFormFactor) return OK;
      const ok = CAMERA_FORM_FACTORS_BY_FRAME[state.frameSizeClass].includes(c.cameraFormFactor);
      return { compatible: ok, reasonCode: ok ? undefined : "CAMERA_FORM_FACTOR_MISMATCH" };
    },
    explain: (state, c) =>
      `Incompatible: ${c.cameraFormFactor ? CAMERA_FORM_FACTOR_LABELS[c.cameraFormFactor] : "this"} camera does not fit a ${frameLabel(state)} camera mount`,
  },

  // ───────────────────────── Receiver ─────────────────────────
  {
    id: "rx-by-controller-protocol",
    appliesToStep: "receiver",
    appliesToCategory: ["rx"],
    filter: (state, c) => {
      const protocol = deriveControllerProtocol(state.initialGear.controller);
      if (protocol === "none" || protocol === "unknown" || !c.protocol) return OK;
      const ok = c.protocol === protocol;
      return { compatible: ok, reasonCode: ok ? undefined : "PROTOCOL_MISMATCH" };
    },
    explain: (state, c) =>
      `Incompatible: this is a ${c.protocol ? RADIO_PROTOCOL_LABELS[c.protocol] : ""} receiver, your radio is ${RADIO_PROTOCOL_LABELS[deriveControllerProtocol(state.initialGear.controller)]}`,
  },

  // ────────────────────────── Propellers ──────────────────────────
  {
    id: "props-max-size-by-frame",
    appliesToStep: "props",
    appliesToCategory: ["props"],
    filter: (state, c) => {
      if (!state.frameSizeClass || c.propSizeInch == null) return OK;
      const max = MAX_PROP_INCH_BY_FRAME[state.frameSizeClass];
      const ok = c.propSizeInch <= max;
      return { compatible: ok, reasonCode: ok ? undefined : "PROP_TOO_LARGE" };
    },
    explain: (state, c) =>
      `Incompatible: ${c.propSizeInch}" props exceed the ${state.frameSizeClass ? MAX_PROP_INCH_BY_FRAME[state.frameSizeClass] : ""}" maximum for a ${frameLabel(state)} frame`,
  },
  {
    id: "props-by-frame-size",
    appliesToStep: "props",
    appliesToCategory: ["props"],
    filter: (state, c) => {
      if (!state.frameSizeClass || !c.frameSizeClass) return OK;
      const ok = c.frameSizeClass === state.frameSizeClass;
      return { compatible: ok, reasonCode: ok ? undefined : "FRAME_SIZE_MISMATCH" };
    },
    explain: (state) => `Incompatible: not sized for a ${frameLabel(state)} build`,
  },
  {
    id: "props-by-motor-shaft",
    appliesToStep: "props",
    appliesToCategory: ["props"],
    filter: (state, c) => {
      const motorShaft = effectiveSpec(state, "motor")?.shaftDiameterMm;
      if (motorShaft == null || c.shaftDiameterMm == null) return OK;
      const ok = c.shaftDiameterMm === motorShaft;
      return { compatible: ok, reasonCode: ok ? undefined : "SHAFT_MISMATCH" };
    },
    explain: (state, c) =>
      `Incompatible: ${c.shaftDiameterMm}mm prop bore does not fit your ${effectiveSpec(state, "motor")?.shaftDiameterMm}mm motor shaft`,
  },
];
