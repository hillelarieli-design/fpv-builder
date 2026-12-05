import type { BuildStepId, PartCategory } from "@/types/taxonomy";
import { FRAME_SIZE_LABELS } from "@/types/taxonomy";
import type { BuildState } from "@/types/buildState";
import type { PartSpec } from "@/types/input";
import type { ProductQuery } from "@/types/product";
import { deriveControllerProtocol, deriveGoggleEcosystem } from "@/lib/compatibility/derive";

function composeSearchString(state: BuildState, category: PartCategory): string {
  const parts: string[] = [];
  if (state.frameSizeClass && ["frame", "motor", "props"].includes(category)) {
    parts.push(FRAME_SIZE_LABELS[state.frameSizeClass]);
  }
  if (state.cellCount && ["motor", "aio_fc_esc"].includes(category)) {
    parts.push(state.cellCount);
  }
  if (category === "rx") {
    const protocol = deriveControllerProtocol(state.initialGear.controller);
    if (protocol !== "none" && protocol !== "unknown") parts.push(protocol.replace(/_/g, " "));
    parts.push("receiver");
  }
  if (category === "vtx" || category === "vtx_cam_combo" || category === "camera") {
    // The explicit digital/analog answer leads the query — it is the hard constraint, and an
    // analog camera genuinely cannot feed a digital air unit. The goggle ecosystem then narrows
    // a digital build to the right brand.
    if (state.videoSystem === "analog") parts.push("analog");
    if (state.videoSystem === "digital") parts.push("digital HD");

    const ecosystem = deriveGoggleEcosystem(state.initialGear.goggles);
    if (ecosystem !== "none" && ecosystem !== "analog") parts.push(ecosystem.replace(/_/g, " "));
    // A digital build with no brand-specific goggles shops DJI — the system the build offers
    // by default (see CameraStep). Without a brand, "digital HD air unit" pulls in everything.
    else if (state.videoSystem === "digital") parts.push("dji o4");

    if (category === "camera") parts.push("fpv camera");
    else if (category === "vtx_cam_combo") parts.push("air unit camera vtx combo");
    else parts.push("vtx video transmitter");
  }
  if (category === "frame") parts.push("fpv drone frame");
  if (category === "motor") parts.push("fpv brushless motor");
  if (category === "aio_fc_esc") parts.push("flight controller ESC AIO stack");
  if (category === "props") parts.push("propellers");
  if (category === "battery") {
    // Cell count is the defining spec of a pack, so lead with it when known.
    if (state.cellCount) parts.push(state.cellCount);
    parts.push("lipo battery fpv drone");
  }
  if (category === "accessory") parts.push("fpv drone accessory");

  return parts.filter(Boolean).join(" ");
}

function extractRelevantSpec(state: BuildState, category: PartCategory): PartSpec {
  const spec: PartSpec = {};
  // frameSizeClass is what the size-isolation gate keys off (see providers/index.ts), so it
  // must be present for EVERY size-dependent category — stacks included, since a 16x16 board
  // has no business appearing in a 5" build.
  if (["frame", "motor", "props", "fc", "esc", "aio_fc_esc", "battery"].includes(category)) {
    spec.frameSizeClass = state.frameSizeClass;
  }
  if (["motor", "aio_fc_esc", "battery"].includes(category)) {
    spec.cellCounts = state.cellCount ? [state.cellCount] : undefined;
  }
  if (category === "aio_fc_esc") {
    spec.mountingPattern = state.selections.frame
      ? (state.selections.frame.kind === "catalog"
          ? state.selections.frame.item.specs.mountingPattern
          : state.selections.frame.kind === "freetext"
            ? state.selections.frame.parsed.extracted.mountingPattern
            : undefined)
      : undefined;
  }
  if (category === "rx") spec.protocol = deriveControllerProtocol(state.initialGear.controller);
  if (category === "vtx" || category === "vtx_cam_combo" || category === "camera") {
    spec.goggleEcosystem = deriveGoggleEcosystem(state.initialGear.goggles);
    // Not for size filtering (video parts are not in SIZE_DEPENDENT_CATEGORIES) — it tells the
    // catalog which camera bay this build has, nano vs micro vs full.
    spec.frameSizeClass = state.frameSizeClass;
  }
  if (category === "props") {
    spec.shaftDiameterMm = state.selections.motor
      ? (state.selections.motor.kind === "catalog"
          ? state.selections.motor.item.specs.shaftDiameterMm
          : state.selections.motor.kind === "freetext"
            ? state.selections.motor.parsed.extracted.shaftDiameterMm
            : undefined)
      : undefined;
  }
  return spec;
}

export function buildProductQuery(state: BuildState, _stepId: BuildStepId, category: PartCategory): ProductQuery {
  const isVideo = category === "camera" || category === "vtx" || category === "vtx_cam_combo";
  return {
    category,
    freeTextQuery: composeSearchString(state, category),
    constraints: extractRelevantSpec(state, category),
    ...(isVideo && state.videoSystem ? { videoSystem: state.videoSystem } : {}),
  };
}
