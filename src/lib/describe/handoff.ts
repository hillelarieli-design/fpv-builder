import { NAMEABLE_PARTS, VERIFIED_PARTS } from "@/lib/compat/catalog";
import type { AnySheet, GogglesSheet, RadioSheet } from "@/lib/compat/contracts";
import { CONTROLLER_CATALOG, GOGGLES_CATALOG } from "@/lib/taxonomy/catalogCatalog";
import { createInitialBuildState, type BuildState } from "@/types/buildState";
import type { PartSelection } from "@/types/input";
import { BUILD_STEP_ORDER, type BuildPriority, type PartCategory, type RadioProtocol } from "@/types/taxonomy";
import type { DescribedBuild } from "./types";

/**
 * A described build, as the step-by-step builder's state — so "Open in step by step" lands on the
 * classic summary with every part in place. The classic builder holds verified parts only (and
 * re-checks everything it loads), so only an all-verified build can go there.
 */

// Parts on sale, plus what a builder may own but the app does not sell (every other radio, DJI's other goggles).
const ALL: readonly AnySheet[] = [...VERIFIED_PARTS, ...NAMEABLE_PARTS];

/** The gear-step item each verified goggle maps to — the one whose links the builder derives. */
const GOGGLES_ITEM: Record<string, string> = {
  "dji-goggles-3": "ggl-dji-goggles3",
  "dji-goggles-3-lens-kit": "ggl-dji-goggles3",
  "dji-goggles-n3": "ggl-dji-n3",
  "dji-goggles-2": "ggl-dji-goggles2",
  "dji-goggles-integra": "ggl-dji-goggles2",
  "dji-fpv-goggles-v2": "ggl-dji-fpv-v2",
  "walksnail-goggles-l": "ggl-walksnail",
};

function gogglesSelection(g: GogglesSheet): PartSelection | null {
  const id = GOGGLES_ITEM[g.id] ?? (g.links.length === 1 && g.links[0] === "analog" ? "ggl-analog" : undefined);
  const item = GOGGLES_CATALOG.find((i) => i.id === id);
  return item ? { kind: "catalog", item } : null;
}

/** The owned radio under its own name, speaking the link the build's receiver uses. */
function radioSelection(r: RadioSheet, link: RadioProtocol): PartSelection {
  const known = CONTROLLER_CATALOG.find((i) => i.specs.protocol === link && i.displayName.startsWith(`${r.brand} ${r.model.split(" ")[0]}`));
  return {
    kind: "catalog",
    item: known ?? { id: `ctrl-owned-${r.id}`, category: "controller", displayName: `${r.brand} ${r.model}`, specs: { protocol: link } },
  };
}

const sheetOf = (id: string | undefined) => (id ? ALL.find((p) => p.id === id) : undefined);

/** Why a described build can't open in the step-by-step builder, or null when it can. */
export function handoffBlocker(build: DescribedBuild): string | null {
  if (build.status !== "built" || !build.target) return "Nothing to open yet";
  const outside = build.parts.filter((p) => !sheetOf(p.verifiedId));
  if (outside.length > 0) {
    return `The step-by-step builder only holds verified parts, and ${outside.map((p) => `${p.brand} ${p.model}`).join(", ")} ${outside.length === 1 ? "isn't" : "aren't"} one yet`;
  }
  const t = build.target;
  const ownedGoggles = build.parts.find((p) => p.owned && p.slot === "goggles");
  if ((t.video === "walksnail" || t.video === "hdzero") && !ownedGoggles) {
    return "The step-by-step builder picks the digital system from goggles you own, so it can't hold this one";
  }
  if (ownedGoggles && !gogglesSelection(sheetOf(ownedGoggles.verifiedId) as GogglesSheet)) {
    return `The step-by-step builder has no gear option for ${ownedGoggles.model}`;
  }
  return null;
}

export function toBuildState(build: DescribedBuild): BuildState | null {
  if (handoffBlocker(build) || !build.target) return null;
  const t = build.target;
  const base = createInitialBuildState();

  const resolvedListings: BuildState["resolvedListings"] = {};
  for (const p of build.parts) {
    const sheet = sheetOf(p.verifiedId);
    if (!p.owned && sheet?.listing) resolvedListings[p.slot as PartCategory] = sheet.listing;
  }

  const ownedRadio = sheetOf(build.parts.find((p) => p.owned && p.slot === "radio")?.verifiedId) as RadioSheet | undefined;
  const ownedGoggles = sheetOf(build.parts.find((p) => p.owned && p.slot === "goggles")?.verifiedId) as GogglesSheet | undefined;
  // The link the owned radio flies this build on: the receiver's, else the radio's first.
  const rx = sheetOf(build.parts.find((p) => p.slot === "rx")?.verifiedId);
  const link = ownedRadio ? (rx?.category === "rx" && ownedRadio.links.includes(rx.link) ? rx.link : ownedRadio.links[0]) : undefined;

  const resolved = build.priority ?? "neutral";
  const priority: BuildPriority = resolved === "neutral" ? "other" : resolved;

  return {
    ...base,
    priority,
    customPriorityText: resolved === "neutral" ? "" : undefined,
    initialGear: {
      controller: ownedRadio && link ? radioSelection(ownedRadio, link as RadioProtocol) : base.initialGear.controller,
      goggles: (ownedGoggles && gogglesSelection(ownedGoggles)) || base.initialGear.goggles,
    },
    flightStyle: t.video === "none" ? "LOS" : "FPV",
    videoSystem: t.video === "none" ? undefined : t.video === "analog" ? "analog" : "digital",
    videoArchitecture: t.video === "analog" ? "separate_vtx_cam" : t.video === "none" ? undefined : "aio_digital",
    frameSizeClass: t.frameClass,
    cellCount: t.cells,
    resolvedListings,
    // Every question was answered by the sentence; the loader re-derives which steps are skipped.
    completedSteps: new Set(BUILD_STEP_ORDER.filter((s) => s !== "summary")),
    currentStepId: "summary",
  };
}

/** The parts a builder would buy, as plain text — for "Copy parts list". */
export function partsListText(build: DescribedBuild): string {
  const lines = build.parts.map((p) => {
    const name = `${p.quantity > 1 ? `${p.quantity} × ` : ""}${p.brand} ${p.model}`;
    if (p.owned) return `• ${name} (you have this)`;
    if (!p.listing) return `• ${name} (no price found)`;
    return `• ${name} ($${(p.listing.price.amount * p.quantity).toFixed(2)}, seen at ${p.listing.seller.name})`;
  });
  // The canopy the frame needs for its air unit, right under the frame like on the page.
  const { mount } = build;
  if (mount) {
    const line = mount.listing
      ? `• ${mount.name} ($${mount.listing.price.amount.toFixed(2)}, seen at ${mount.listing.seller.name})`
      : `• ${mount.name} (needed — none verified yet)`;
    lines.splice(build.parts.findIndex((p) => p.slot === "frame") + 1, 0, line);
  }
  const SLOT_NAMES: Partial<Record<string, string>> = { rx: "Receiver", vtx: "Video transmitter" };
  for (const b of build.builtIn ?? []) lines.push(`• ${SLOT_NAMES[b.slot] ?? b.slot}: built in, nothing to buy. ${b.why}.`);
  return [...lines, "", `Total: $${build.totalUsd.toFixed(2)}`].join("\n");
}
