import listings from "@/data/verifiedListings.json";
import harvested from "@/data/harvestedParts.json";
import { includedParts } from "./bundles";
import { DIRECT_LISTINGS } from "@/data/directListings";
import { VERIFIED_SPECS } from "@/data/verifiedParts";
import type { BuildState, InvalidatedPart } from "@/types/buildState";
import type { ProductListing } from "@/types/product";
import { CATEGORY_STEP, type CellCount, type FrameSizeClass, type PartCategory } from "@/types/taxonomy";
import { deriveControllerProtocol, deriveGoggleEcosystem } from "@/lib/compatibility/derive";
import { CATEGORY_LABELS } from "@/lib/compatibility/revalidate";
import { VALID_CELL_COUNTS_BY_FRAME_SIZE } from "@/lib/compatibility/lookupTables";
import {
  categoriesFor,
  completable,
  fitsBuild,
  LINK_LABELS,
  notNeeded,
  ownedGearConflict,
  type AnySheet,
  type BuildTarget,
  type ContractCategory,
  type RadioLink,
  type VideoLink,
} from "./contracts";

/**
 * The verified parts, each with its Amazon listing attached — the only parts the app offers.
 *
 * Spec sheets (src/data/verifiedParts.ts) and listings (src/data/verifiedListings.json, generated)
 * are kept apart so a re-price never touches a checked fact. They are joined here once.
 */
const LISTINGS = listings as unknown as Record<string, ProductListing>;

/**
 * Spec sheets read from the product pages of shops that ship globally (scripts/harvest/). Each
 * fact is a parser's reading of a quoted line of the page; `origin.assumed` names any fact taken
 * from an industry standard instead. `extraOffers` are those shops' listings of parts the
 * hand-verified catalogue already has.
 */
const HARVEST = harvested as unknown as { parts: AnySheet[]; extraOffers: Record<string, ProductListing[]> };

const HAND_VERIFIED: readonly AnySheet[] = VERIFIED_SPECS.map((spec) => {
  const { asin, directListingId, ...sheet } = spec;
  // Amazon first; a direct-store listing only where no Amazon listing exists at all. See
  // src/data/directListings.ts for why this one exception exists.
  const listing = asin ? (LISTINGS[asin] ?? null) : directListingId ? (DIRECT_LISTINGS[directListingId] ?? null) : null;
  const alsoAt = HARVEST.extraOffers[spec.id];
  return { ...sheet, listing, ...(alsoAt?.length ? { alsoAt } : {}) } as AnySheet;
});

/**
 * Every part with a spec sheet: hand-verified first, then harvested — buyable now or not. Each one
 * passes the bundle filter on the way in (bundles.ts): what else comes in its box is recorded, so
 * the engine never adds a part the build already has in someone else's box.
 */
export const CATALOGUED_PARTS: readonly AnySheet[] = [...HAND_VERIFIED, ...HARVEST.parts].map((p) => {
  const includes = includedParts(p);
  return includes.length ? ({ ...p, includes } as AnySheet) : p;
});

/**
 * The radios on sale: three, by the builder's choice (2026-10-11) — the RadioMaster Pocket (cheap,
 * the one to start with), the RadioMaster TX16S MK3 (every control), and DJI's FPV Remote
 * Controller 3 (two sticks, nothing to set up; it flies through the DJI air unit, so no receiver).
 * Every other radio stays catalogued for builders who already own one, never offered to buy.
 */
const RADIO_LINEUP: Array<(p: AnySheet) => boolean> = [
  (p) => p.id === "radiomaster-pocket-elrs",
  (p) => p.id === "radiomaster-tx16s-mk3-gemini",
  (p) => p.brand === "DJI" && /fpv remote controller 3/i.test(p.model),
];

const onSale = (p: AnySheet) => Boolean(p.listing) && p.listing!.inStock !== false;
const lineup = new Set(RADIO_LINEUP.map((is) => CATALOGUED_PARTS.find((p) => p.category === "radio" && is(p) && onSale(p))).filter(Boolean));

/**
 * The parts the app sells: a full spec sheet, and a listing in stock to buy it from. Every search
 * runs over these alone, so "a complete build exists" always means one the builder can actually buy.
 */
export const VERIFIED_PARTS: readonly AnySheet[] = CATALOGUED_PARTS.filter((p) => onSale(p) && (p.category !== "radio" || lineup.has(p)));

/**
 * Parts a builder may NAME but the app does not sell: every catalogued radio outside the lineup
 * (a builder who says "I have a Boxer" owns one) and the verified-but-unlisted goggles. Describe
 * mode reads names against these too; nothing here is ever offered to buy.
 */
export const NAMEABLE_PARTS: readonly AnySheet[] = [
  ...CATALOGUED_PARTS.filter((p) => p.category === "radio" && !lineup.has(p)),
  ...HAND_VERIFIED.filter((p) => !p.listing),
];

/** The hand-verified parts on sale — small enough that every build they make can be enumerated. */
export const HAND_VERIFIED_PARTS: readonly AnySheet[] = HAND_VERIFIED.filter((p) => p.listing && p.listing.inStock !== false);

/**
 * Verified to fit, but not sold new on amazon.com at a fair price (DJI's Goggles N3, 2, Integra
 * and FPV Goggles V2). Shown on their step with whether they would fit, never offered to buy.
 */
export const UNLISTED_PARTS: readonly AnySheet[] = HAND_VERIFIED.filter((p) => !p.listing);

const BY_LISTING_ID = new Map<string, AnySheet>();
for (const part of VERIFIED_PARTS) if (part.listing) BY_LISTING_ID.set(part.listing.id, part);

/** The verified part a chosen listing belongs to, or undefined if it is not a verified part. */
export function partForListing(listingId: string | undefined): AnySheet | undefined {
  return listingId ? BY_LISTING_ID.get(listingId) : undefined;
}

/** Which contract category a build step shops. Digital builds buy the air unit on the camera step. */
export function contractCategoryFor(category: string, build: Pick<BuildState, "videoSystem">): ContractCategory | null {
  switch (category) {
    case "frame":
    case "motor":
    case "props":
    case "aio_fc_esc":
    case "vtx":
    case "rx":
    case "battery":
    case "radio":
    case "goggles":
      return category;
    case "camera":
    case "vtx_cam_combo":
      return build.videoSystem === "digital" ? "vtx_cam_combo" : "camera";
    default:
      return null;
  }
}

/** The goggle ecosystems the app asks about, mapped to the video links those goggles show. */
const GOGGLE_LINKS: Record<string, VideoLink[]> = {
  analog: ["analog"],
  // "DJI Goggles 2 / Integra". DJI's O4 spec page lists "DJI Goggles 2/Goggles Integra + DJI FPV
  // Remote Controller 2" under the O4 Air Unit and the O4 Air Unit Pro; mapping them to O3 alone
  // locked every owner of them out of every digital build.
  dji_o3: ["dji_o3", "dji_o4", "dji_o4_pro"],
  dji_o4: ["dji_o4", "dji_o4_pro"],
  walksnail: ["walksnail"],
  // HDZero Goggle 2: "Built-in analog receiver" (hd-zero.com/product-page/hdzero-goggle-2).
  hdzero: ["hdzero", "analog"],
};

/**
 * Goggles whose links differ from the rest of their ecosystem, read from the gear item chosen.
 * `remotes` is left out where DJI names no pairing for those goggles, so none is assumed.
 */
const GOGGLES_BY_ITEM: Record<string, { links: VideoLink[]; remotes?: RadioLink[] }> = {
  // DJI's O4 page: "DJI Goggles N3 + DJI FPV Remote Controller 3", under the plain O4 Air Unit and
  // the Pro alike. N3 is not on the O3 page.
  "ggl-dji-n3": { links: ["dji_o4_pro", "dji_o4"], remotes: ["dji_rc3"] },
  // DJI's O3 page lists FPV Goggles V2; its O4 page does not.
  "ggl-dji-fpv-v2": { links: ["dji_o3"] },
  // The original HDZero Goggle takes analog only through an add-on module — HDZero's Goggle 2 page
  // sells its built-in receiver as "No need to buy a $50 analog expansion bay".
  "ggl-hdzero-1": { links: ["hdzero"], remotes: [] },
};

/** The app's radio protocol names, mapped to contract radio links. */
const RADIO_LINKS: Record<string, RadioLink> = {
  elrs_2_4: "elrs_2_4",
  elrs_900: "elrs_900",
  crossfire: "crossfire",
  frsky_d16: "frsky_d16",
  flysky_afhds: "flysky_afhds",
};

/**
 * Which DJI remote an owned "DJI native" radio is. The protocol alone cannot say — the Remote
 * Controller 2 and 3 pair with different goggles — so it is read from the gear item chosen.
 */
const DJI_REMOTE_BY_ITEM: Record<string, RadioLink> = {
  "ctrl-dji-rc2": "dji_rc2",
  "ctrl-dji-rc3": "dji_rc3",
};

/** The DJI remote each owned DJI goggle ecosystem pairs with, per DJI's O4 spec page. */
const GOGGLE_REMOTES: Record<string, RadioLink[]> = {
  dji_o3: ["dji_rc2"], // Goggles 2 / Integra
  dji_o4: ["dji_rc3"], // Goggles 3
};

function digitalFamily(goggles: string): BuildTarget["video"] {
  if (goggles === "walksnail") return "walksnail";
  if (goggles === "hdzero") return "hdzero";
  return "dji";
}

/**
 * The build's answers as a contract target, or null until the answers that decide every part —
 * airframe, cells and video — have all been given.
 */
/** The radio and goggles the builder said they already own, as contract links. */
function ownedGear(build: BuildState): Pick<BuildTarget, "ownedRadio" | "ownedGoggles" | "ownedGoggleRemotes"> {
  const goggles = deriveGoggleEcosystem(build.initialGear.goggles);
  const radio = deriveControllerProtocol(build.initialGear.controller);
  const controller = build.initialGear.controller;
  const ownedRadio =
    radio === "dji_native"
      ? controller.kind === "catalog"
        ? DJI_REMOTE_BY_ITEM[controller.item.id]
        : undefined
      : RADIO_LINKS[radio];
  const gogglesItem = build.initialGear.goggles;
  const exact = gogglesItem.kind === "catalog" ? GOGGLES_BY_ITEM[gogglesItem.item.id] : undefined;
  if (exact) return { ownedRadio, ownedGoggles: exact.links, ownedGoggleRemotes: exact.remotes };
  return {
    ownedRadio,
    ownedGoggles: goggles !== "none" ? GOGGLE_LINKS[goggles] : undefined,
    ownedGoggleRemotes: goggles !== "none" ? (GOGGLE_REMOTES[goggles] ?? []) : undefined,
  };
}

/** The builder's own radio and goggles as contract links — for the questionnaire's reasons. */
export function ownedGearFor(build: BuildState) {
  return ownedGear(build);
}

/**
 * Whether the builder said they own a radio / goggles — what they said, not whether the app could
 * decode which link it speaks: someone who typed "RadioMaster Boxer" owns a radio and must not be
 * sold another. Decides whether the Radio and Goggles steps are shown.
 */
// The gear list has a "None" item (ctrl-none / ggl-none). Picking it from the list stored a
// catalog selection named "None" — which counted as OWNING a radio, so the radio step dropped
// every radio the builder then picked ("You already own a radio", again and again). None is none.
export const isNoGear = (sel: BuildState["initialGear"]["controller"]) =>
  sel.kind === "none" || (sel.kind === "catalog" && (sel.item.id === "ctrl-none" || sel.item.id === "ggl-none"));
export const ownsRadio = (build: Pick<BuildState, "initialGear">) => !isNoGear(build.initialGear.controller);
export const ownsGoggles = (build: Pick<BuildState, "initialGear">) => !isNoGear(build.initialGear.goggles);

/**
 * Whether the radio and goggles the builder owns can ever share a build, asked on the gear step
 * itself. Some pairs never can — a DJI FPV remote with analog goggles — and saying so there beats
 * letting the builder answer three more questions and find every option closed.
 */
export function gearConflictFor(build: BuildState): string | null {
  return ownedGearConflict({ ...ownedGear(build), video: "dji" });
}

/**
 * Why the gear the builder owns leaves no verified build at all, or null when one exists. Asked
 * on the gear step, where the answer can still be changed: without it, owning goggles nothing here
 * can be seen through would close every later question one by one with no reason given.
 */
export function gearDeadEnd(build: BuildState): string | null {
  const conflict = gearConflictFor(build);
  if (conflict) return conflict;
  const owned = ownedGear(build);
  // Goggles are for flying FPV: owning a pair nothing here can be seen through is a dead end even
  // though a line-of-sight build would still exist.
  if (owned.ownedGoggles ? fpvBuildExists(build) : verifiedBuildExists(build, {})) return null;
  const withoutGoggles: BuildState = { ...build, initialGear: { ...build.initialGear, goggles: { kind: "none" } } };
  const withoutRadio: BuildState = { ...build, initialGear: { ...build.initialGear, controller: { kind: "none" } } };
  if (owned.ownedGoggles && fpvBuildExists(withoutGoggles)) {
    const shows = owned.ownedGoggles.map((l) => LINK_LABELS[l]).join(" / ");
    return `No verified air unit or VTX here can be seen through your goggles yet — they show ${shows}`;
  }
  if (owned.ownedRadio && verifiedBuildExists(withoutRadio, {})) {
    return `No verified receiver speaks your radio's link (${LINK_LABELS[owned.ownedRadio]}) yet`;
  }
  return "No verified build works with this radio and these goggles together yet";
}

export function targetFor(build: BuildState): BuildTarget | null {
  if (!build.frameSizeClass || !build.cellCount) return null;
  const video = videoAnswer(build);
  if (!video) return null;
  return { frameClass: build.frameSizeClass, cells: build.cellCount, video, ...ownedGear(build) };
}

/** The verified parts already chosen on this build, from the listings picked on each step. */
export function chosenParts(build: BuildState): AnySheet[] {
  const chosen: AnySheet[] = [];
  for (const listing of Object.values(build.resolvedListings)) {
    const part = partForListing(listing?.id);
    if (part) chosen.push(part);
  }
  return chosen;
}

const VIDEO_OPTIONS: BuildTarget["video"][] = ["dji", "walksnail", "hdzero", "analog", "none"];

/**
 * Is there at least one complete verified build for these answers, whatever the builder goes on
 * to answer for the ones still open?
 *
 * The questionnaire asks this before offering an airframe, a cell count or a video system: the
 * catalogue covers some combinations and not others, and an answer with no verified build behind
 * it would lead straight to a step with nothing on it.
 */
export function verifiedBuildExists(
  build: BuildState,
  answers: { frameClass?: FrameSizeClass; cells?: CellCount; video?: BuildTarget["video"] }
): boolean {
  const frameClasses = answers.frameClass ? [answers.frameClass] : (Object.keys(VALID_CELL_COUNTS_BY_FRAME_SIZE) as FrameSizeClass[]);
  const owned = ownedGear(build);
  for (const frameClass of frameClasses) {
    const cellOptions = answers.cells ? [answers.cells] : VALID_CELL_COUNTS_BY_FRAME_SIZE[frameClass];
    for (const cells of cellOptions) {
      for (const video of answers.video ? [answers.video] : VIDEO_OPTIONS) {
        const t: BuildTarget = { frameClass, cells, video, ...owned };
        if (completable([], categoriesFor(t), VERIFIED_PARTS, t)) return true;
      }
    }
  }
  return false;
}

/** Is there a complete verified build flown through goggles — any video link but line of sight? */
export function fpvBuildExists(build: BuildState, answers: { frameClass?: FrameSizeClass; cells?: CellCount } = {}): boolean {
  return VIDEO_OPTIONS.some((video) => video !== "none" && verifiedBuildExists(build, { ...answers, video }));
}

/** The video answer as a contract family, or undefined while it is still open. */
export function videoAnswer(build: BuildState): BuildTarget["video"] | undefined {
  if (build.flightStyle === "LOS") return "none";
  if (build.videoSystem === "analog") return "analog";
  if (build.videoSystem === "digital") return digitalFamily(deriveGoggleEcosystem(build.initialGear.goggles));
  return undefined;
}

/** The step categories, in the order a builder picks them. */
const STEP_CATEGORIES: PartCategory[] = [
  "frame",
  "motor",
  "props",
  "aio_fc_esc",
  "camera",
  "vtx_cam_combo",
  "vtx",
  "battery",
  // Step order: the radio is chosen before the receiver, so on a change the radio is kept and a
  // receiver it no longer needs (a DJI remote's) is the one let go.
  "radio",
  "rx",
  "goggles",
];

/**
 * Re-checks every chosen part after a change, keeping earlier picks and dropping later ones that
 * no longer fit them.
 *
 * Picking forward through the steps can only ever offer parts that fit — but a builder can go
 * BACK. Swap the frame after choosing motors, and the motors stay chosen whether or not the new
 * arms are drilled for them. Without this, the guarantee would hold for every path through the
 * offers and still break the moment someone changed their mind. Earlier steps win because they
 * are what the later parts were chosen to fit.
 *
 * A chosen listing that is not a verified part at all — from a build saved before the verified
 * catalogue existed — is dropped too: nothing can vouch for it.
 */
export function revalidateContracts(state: BuildState): { state: BuildState; cleared: InvalidatedPart[] } {
  const target = targetFor(state);
  if (!target) return { state, cleared: [] };

  const resolvedListings = { ...state.resolvedListings };
  const selections = { ...state.selections };
  const cleared: InvalidatedPart[] = [];
  const kept: AnySheet[] = [];

  // A part typed in by hand, from a build saved before part steps showed only verified parts. It
  // has no spec sheet, so nothing can vouch for its fit.
  for (const category of STEP_CATEGORIES) {
    const typed = selections[category];
    if (!typed || typed.kind === "none" || resolvedListings[category]) continue;
    cleared.push({ category, label: CATEGORY_LABELS[category], reason: "A typed-in part has no verified spec sheet, so its fit cannot be checked" });
    delete selections[category];
  }

  // A radio or goggles bought on an earlier pass, before the builder said they own one (or chose
  // line of sight): the build no longer includes it, so it is not left on the parts list.
  const drop: Partial<Record<"radio" | "goggles", string>> = {};
  if (ownsRadio(state)) drop.radio = "You already own a radio";
  if (target.video === "none") drop.goggles = "Line of sight needs no goggles";
  else if (ownsGoggles(state)) drop.goggles = "You already own goggles";
  for (const category of ["radio", "goggles"] as const) {
    const reason = drop[category];
    if (!resolvedListings[category] || !reason) continue;
    cleared.push({ category, label: CATEGORY_LABELS[category], reason });
    delete resolvedListings[category];
  }

  for (const category of STEP_CATEGORIES) {
    const listing = resolvedListings[category];
    if (!listing) continue;
    const part = partForListing(listing.id);
    let reason = "Its specs have not been verified, so its fit cannot be checked";
    // A receiver the chosen DJI remote makes unnecessary (or a VTX a board has built in): not
    // incompatible — just not needed, and said so.
    const covering = notNeeded(kept).find((n) => n.category === category);
    if (covering) {
      cleared.push({ category, label: CATEGORY_LABELS[category], reason: `Not needed: ${covering.reason}` });
      delete resolvedListings[category];
      continue;
    }
    if (part) {
      const verdict = fitsBuild(part, kept, target);
      if (verdict.ok) {
        kept.push(part);
        continue;
      }
      reason = verdict.reason;
    }
    cleared.push({ category, label: CATEGORY_LABELS[category], reason });
    delete resolvedListings[category];
  }

  if (cleared.length === 0) return { state, cleared };

  const completedSteps = new Set(state.completedSteps);
  for (const item of cleared) completedSteps.delete(CATEGORY_STEP[item.category]);
  return {
    // Each notice once: the same removal repeated (one line per click) told the builder nothing new.
    state: {
      ...state,
      resolvedListings,
      selections,
      completedSteps,
      invalidatedParts: [...state.invalidatedParts, ...cleared].filter(
        (p, i, all) => all.findIndex((q) => q.category === p.category && q.reason === p.reason) === i
      ),
    },
    cleared,
  };
}
