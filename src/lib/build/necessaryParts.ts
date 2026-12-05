import type { BuildState } from "@/types/buildState";
import type { ProductListing } from "@/types/product";
import type { AnySheet } from "@/lib/compat/contracts";
import { chosenParts } from "@/lib/compat/catalog";
import { DIRECT_LISTINGS } from "@/data/directListings";

/**
 * What the build still needs that no step shopped for — today, only a bracket for the air unit,
 * and only when the frame does not include one.
 *
 * Radio and goggles used to be offered here, on the summary. They are steps of their own now
 * (src/components/build/steps/RadioStep.tsx, GogglesStep.tsx), checked against the build like
 * every other part, so they appear on the parts list with the rest of the drone.
 *
 * Every need is reported whether or not a product was found, so a gap travels with the build
 * instead of being discovered at the bench.
 */

export type NecessaryNeedId = "video_mount";

export interface GearOption {
  model: string;
  listing: ProductListing;
}

export interface NecessaryPart {
  id: NecessaryNeedId;
  label: string;
  /** Why this build needs it — shown under the heading. */
  why: string;
  /** Every verified product that meets the need. */
  options: GearOption[];
  /** The one counted in the total. */
  chosen: GearOption | null;
  /** The builder picks among the options rather than having one added. */
  choosable: boolean;
  /** Set when the build already meets this need, e.g. a frame that ships with the mount. */
  coveredBy?: string;
}

/**
 * The mount a frame needs for its air unit when the mount isn't in the frame's box — for every way of
 * building, step by step or described. Null when there is no air unit, or the frame ships with it.
 * `mount` is the maker's separately sold mount when one is known, else null (still needed).
 */
export function separateMount(parts: readonly AnySheet[]): { frame: string; airUnit: string; mount: ProductListing | null } | null {
  const frame = parts.find((p): p is Extract<AnySheet, { category: "frame" }> => p.category === "frame");
  const airUnit = parts.find((p): p is Extract<AnySheet, { category: "vtx_cam_combo" }> => p.category === "vtx_cam_combo");
  if (!frame || !airUnit) return null;
  const fit = frame.airUnits.find((u) => u.link === airUnit.link);
  if (!fit || fit.included) return null;
  return { frame: frame.model, airUnit: airUnit.model, mount: fit.mountListingId ? (DIRECT_LISTINGS[fit.mountListingId] ?? null) : null };
}

/** A described build's note for the mount, and what it adds to the total. */
export function separateMountNote(parts: readonly AnySheet[]): { note: string; usd: number } | null {
  const need = separateMount(parts);
  if (!need) return null;
  return need.mount
    ? {
        note: `Also buy the air unit's mount: your ${need.frame} holds the ${need.airUnit} only with a separately sold ${need.mount.title} — $${need.mount.price.amount.toFixed(2)}, added to the total.`,
        usd: need.mount.price.amount,
      }
    : { note: `Also needed: your ${need.frame} holds the ${need.airUnit} only with a separately sold mount, and none is verified yet.`, usd: 0 };
}

export function necessaryParts(build: BuildState): NecessaryPart[] {
  const needs: NecessaryPart[] = [];

  // A digital air unit needs a mount in the frame. A verified frame states whether it ships with
  // one; only when it does not is there anything to buy.
  const chosen = chosenParts(build);
  const frame = chosen.find((p): p is Extract<AnySheet, { category: "frame" }> => p.category === "frame");
  const airUnit = chosen.find((p): p is Extract<AnySheet, { category: "vtx_cam_combo" }> => p.category === "vtx_cam_combo");
  if (frame && airUnit) {
    const fit = frame.airUnits.find((u) => u.link === airUnit.link);
    if (fit?.included) {
      needs.push({
        id: "video_mount",
        label: "Air unit mount",
        why: `Your ${frame.brand} ${frame.model} is built for the ${airUnit.brand} ${airUnit.model} and ships with its mount.`,
        options: [],
        chosen: null,
        choosable: false,
        coveredBy: "Included with your frame",
      });
    } else if (fit) {
      // The frame's maker names the mount (BetaFPV's "Canopy for O4 Air Unit" for the Meteor75
      // Pro): it's bought with the build and counted in the total.
      const mount = fit.mountListingId ? DIRECT_LISTINGS[fit.mountListingId] : undefined;
      const option = mount ? { model: mount.title, listing: mount } : null;
      needs.push({
        id: "video_mount",
        label: "Air unit mount",
        why: `Your ${frame.model} takes the ${airUnit.model} only with a separately sold mount${option ? ", made by the frame's maker for it" : ""}.`,
        options: option ? [option] : [],
        chosen: option,
        choosable: false,
      });
    }
  }

  return needs;
}

/** What the necessary parts add to the build's total — only the ones with a real listing. */
export function necessaryPartsCost(parts: NecessaryPart[]): number {
  return parts.reduce((sum, p) => sum + (p.chosen?.listing.price.amount ?? 0), 0);
}

/**
 * The necessary parts as plain text, appended to the copied parts list. Under its own heading,
 * and a need with no product still gets a line, so the gap travels with the list.
 */
export function formatNecessaryPartsText(parts: NecessaryPart[]): string {
  if (parts.length === 0) return "";
  const lines = parts.map((p) => {
    if (p.coveredBy) return `- ${p.label}: ${p.coveredBy}`;
    const price = p.chosen ? ` — $${p.chosen.listing.price.amount.toFixed(2)}` : "";
    const name = p.chosen?.model ?? "(nothing verified fits yet — you still need this)";
    return `- ${p.label}: ${name}${price}`;
  });
  const total = necessaryPartsCost(parts);
  return ["", "NECESSARY PARTS (not shopped for in the steps)", ...lines, `Subtotal: $${total.toFixed(2)}`].join("\n");
}
