import type { PartCategory } from "@/types/taxonomy";
import type { ProductListing } from "@/types/product";
import { inferPackQuantity, shipsFullSet, UNITS_PER_QUAD } from "@/lib/catalog/packQuantity";
import { inferBladeCount, REQUIRED_BLADES } from "@/lib/catalog/bladeCount";
import { checkPartType, PART_KIND_LABELS, titleSubject } from "@/lib/catalog/partType";

/**
 * Categories where a quad needs one unit per arm, so a listing must ship a full set of four.
 * A single motor shown as "the" motor choice leaves a builder with a quarter of what they need
 * and a build total understated fourfold — worst of all on the recommended pick, which is the
 * one people trust without checking.
 */
const FULL_SET_CATEGORIES: ReadonlySet<PartCategory> = new Set<PartCategory>(["motor", "props"]);

/**
 * Hardware sanitization for LIVE marketplace listings.
 *
 * Why this exists: the four-stage pipeline in lib/search/ already rejects accessories well,
 * but it is wired only into curatedProvider (the fallback tier). The live Amazon provider —
 * which is what users actually see — bypassed it entirely, which is why TPU guards, mounts and
 * canopies were reaching the grid. This module applies the same class of check on the live
 * path, in a shape that works on a ProductListing rather than a curated catalogue row.
 *
 * DESIGN NOTE — why not a flat keyword blocklist. Measured against real cached Amazon data, a
 * naive blocklist rejects genuine hardware:
 *   "JeeFly Quadcopter Frame … with Battery Strap"          → a real frame, hit on "strap"
 *   "VERBANA 40A AIO Flight Controller … Replacement for …"  → a real stack, hit on "replacement"
 * So markers are per-category and exemptible, the same principle as MARKER_EXEMPTIONS in
 * lib/search/stages/confidenceGate.ts. A word only condemns a listing when it is not something
 * that category's real products routinely mention.
 */

export type SanitizeCode =
  | "ACCESSORY_TEXT"
  | "NOT_A_COMPLETE_STACK"
  | "IMAGE_UNUSABLE"
  | "SCHEMATIC_LISTING"
  | "INCOMPLETE_SET"
  | "WRONG_BLADE_COUNT"
  | "COMPLETE_AIRCRAFT"
  | "NOT_DRONE_RELATED"
  | "WRONG_PART_TYPE";

export interface SanitizeRejection {
  listing: ProductListing;
  code: SanitizeCode;
  detail: string;
}

export interface SanitizeResult {
  kept: ProductListing[];
  rejected: SanitizeRejection[];
}

/** Words that mark a listing as something sold *for* the product rather than the product. */
const ACCESSORY_MARKERS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bmounts?\b|\bbrackets?\b|\bholders?\b/i, label: "mount/bracket" },
  { pattern: /\bguards?\b|\bprotectors?\b|\bbumpers?\b/i, label: "guard/protector" },
  { pattern: /\btpu\b/i, label: "tpu" },
  { pattern: /\bcanopy\b|\bcanopies\b/i, label: "canopy" },
  { pattern: /\bcases?\b|\bcovers?\b|\bshells?\b|\bhousings?\b/i, label: "case/cover" },
  { pattern: /\bantennas?\b/i, label: "antenna" },
  { pattern: /\bcables?\b|\bwires?\b|\bharness\b|\bpigtail\b/i, label: "cable/wire" },
  { pattern: /\bscrews?\b|\bbolts?\b|\bnuts?\b|\bwashers?\b|\bstandoffs?\b/i, label: "fastener" },
  { pattern: /\bstickers?\b|\bdecals?\b|\bskins?\b/i, label: "sticker/decal" },
  { pattern: /\bstraps?\b|\bpads?\b|\bbags?\b|\bbackpacks?\b/i, label: "strap/pad/bag" },
  { pattern: /\btools?\b|\bwrench\b|\bscrewdrivers?\b/i, label: "tool" },
  { pattern: /\blanding gear\b|\bskids?\b/i, label: "landing gear" },
  // Thermal accessories sold for air units — caught in a live walkthrough of the video step,
  // where a heatsink and a cooling-fan kit were sitting among the combo units.
  {
    pattern: /\bheat ?sinks?\b|\bcooling (fan|plate|kit)\b|\bheat dissipation\b|\bfan kit\b|\bcoolers?\b/i,
    label: "cooling/heatsink",
  },
  // The pilot's own kit, not a part of the aircraft. "DJI FPV Remote Controller 3" and
  // "DJI Goggles 3" were both sitting in the video step: the radio and goggles are collected
  // in the Existing Gear question at the start, and are never something to fit to the build.
  {
    pattern: /\bremote controllers?\b|\bradio controllers?\b|\btransmitters? (?:radio|remote)\b|\bcontroller \d\b/i,
    label: "remote controller",
  },
  { pattern: /\bgoggles?\b|\bheadsets?\b|\bfpv glasses\b/i, label: "goggles" },
  // A spare sold for an existing airframe, not a part to build with.
  { pattern: /\brepair parts?\b|\bspare parts?\b|\bdrone accessor(y|ies)\b/i, label: "repair/spare part" },
  // A bare lens is a camera component, not a camera. "Usmile M12 4MP 2.1mm Replacement Lens
  // for DJI Digital FPV" was leading the camera list — buying it gets you glass, no sensor.
  { pattern: /\breplacement lens\b|\blens (?:kit|set|only|replacement)\b|\bm12 lens\b|\blenses\b/i, label: "lens" },
  // Consumer action cams and 360 cameras are not FPV cameras — they do not feed a video
  // transmitter. Four DJI Osmo variants were filling the camera step.
  {
    // Body/head-mounted and vlog cams came up in the analog camera search as well.
    pattern:
      /\baction cameras?\b|\bosmo\b|\bgopro\b|\b360 cameras?\b|\bvlog(?:ging)?\b|\bwaterproof camera\b|\bbody cam(?:era)?s?\b|\bhead[\s-]?mounted\b|\bdash ?cams?\b/i,
    label: "action camera",
  },
];

/**
 * Categories where a listing must visibly relate to drones/FPV.
 *
 * "Camera" and "transmitter" are generic words with enormous non-drone markets attached; without
 * this, a security camera or an audio transmitter is one loose keyword match away from the
 * video step.
 */
const REQUIRE_DRONE_CONTEXT: ReadonlySet<PartCategory> = new Set<PartCategory>([
  "vtx",
  "camera",
  "vtx_cam_combo",
  // "Frame" is the same kind of word: picture frames, bike frames, glasses frames. A "Creative
  // Picture Frames 5 Opening Glass Face Black Picture Frame Collage" ranked FIRST on the 7" frame
  // step — it reads as a frame, it is a frame, it is just not this kind of frame.
  "frame",
  // And "propeller": craft shops sell model fan blades by the bag. "30 Pc Propeller Props, Small
  // Three-Blade Propeller Blade Transparent Soft Fan Blade Model Creative Production Process
  // Material Model 2.6in axis" is three-bladed, propeller-shaped, and will not fly a quad.
  "props",
]);

const DRONE_CONTEXT = /\bfpv\b|\bdrones?\b|\bquadcopters?\b|\bquads?\b|\bmultirotors?\b|\bair units?\b|\bvtx\b|\brc\b/i;

/**
 * "VTX" is also a Honda motorcycle line, and a search for "vtx" returns a page of crash bars,
 * sissy bars and ignition coils "for Honda VTX 1300" — each of which passes DRONE_CONTEXT on
 * that word alone. Vehicle words overrule it.
 */
const NON_DRONE_VEHICLE = /\bmotorcycles?\b|\bhonda\b|\bharley\b|\bsissy ?bar\b|\bcrash bar\b/i;

/**
 * An RC car or truck, read on the title's SUBJECT only: real FPV cameras say "for RC Car Plane
 * Racing Drone", and that is a compatibility clause, not what they are. "DEERC 1:16 Scale RC Cars
 * with 1080P FPV Camera" is a car.
 */
const RC_VEHICLE = /\brc (?:cars?|trucks?|boats?|crawlers?)\b|\bremote control (?:cars?|trucks?|boats?)\b|\b1:\d{1,2} scale\b/i;

/**
 * A servo receiver, not a quad receiver.
 *
 * A quadcopter's flight controller takes ONE serial link (CRSF over a UART) and reads every
 * channel off it. A PWM receiver instead breaks the channels out to individual servo pins, which
 * is what a plane's ailerons and rudder need and what a quad has no use for. RadioMaster's ER6 and
 * ER8 are exactly this — "ELRS PWM Receiver: 2.4GHz 6Ch … for Fixed Wing RC Vehicles" — and they
 * are the "weird radio receivers, not for drones" that turned up in the receiver step.
 *
 * Condemned only when no serial output is offered: several receivers do both, and say so.
 */
const SERVO_RECEIVER = /\bpwm\b|\bfixed[\s-]?wing\b/i;
const SERIAL_RECEIVER = /\bcrsf\b|\bserial\b|\bsbus\b/i;

/**
 * Markers a category's genuine products legitimately mention, so they must not condemn.
 * Each entry is a deliberate, evidence-backed exemption — not a blanket loosening.
 */
const MARKER_EXEMPTIONS: Partial<Record<PartCategory, string[]>> = {
  // Frames ship as bolt-together kits: their titles list the fasteners and battery strap in
  // the box. Both were observed on real frame listings in the cached Amazon data.
  frame: ["fastener", "strap/pad/bag", "mount/bracket"],
  // Stacks are sold with mounting hardware and rubber grommets named in the title.
  aio_fc_esc: ["fastener", "mount/bracket"],
  fc: ["fastener", "mount/bracket"],
  esc: ["fastener", "mount/bracket"],
  // Video gear exempts ONLY "antenna": a VTX or air unit genuinely ships with one and says so.
  // "mount/bracket" and "case/cover" were exempted here at first and it was too generous — a
  // live walkthrough found a "Camera Gimbal Holder … Fixed Bracket" and an O4 heatsink sitting
  // among real combo units, because the exemption waved them through. A pure mount is an
  // accessory in every one of these categories, so nothing exempts it.
  camera: [],
  vtx: ["antenna"],
  vtx_cam_combo: ["antenna"],
  // Batteries are sold with straps, and "protector" appears on real pack descriptions.
  battery: ["strap/pad/bag", "guard/protector"],
  // Props ship in bags/sets.
  props: ["strap/pad/bag"],
};

/** Categories the sanitizer polices. Accessory steps intentionally allow accessories. */
const SANITIZED_CATEGORIES: ReadonlySet<PartCategory> = new Set<PartCategory>([
  "frame",
  "motor",
  "props",
  "fc",
  "esc",
  "aio_fc_esc",
  "vtx",
  "camera",
  "vtx_cam_combo",
  "battery",
]);

/**
 * Titles advertising a printable FILE or a dimensional drawing rather than a physical unit.
 *
 * Deliberately narrow. A bare "3D print" match is wrong: real carbon-fibre frames ship with
 * printed extras and say so — "JeeFly 225mm FPV Drone Frame … (Drone Frame with 3D prints)" is
 * a genuine frame, and rejecting it would lose real hardware. So a print reference only
 * condemns when it is the SUBJECT of the listing: a file format, a download, or a printed
 * accessory part.
 */
const SCHEMATIC_MARKERS =
  /\bstl\b|\bprint files?\b|\bdigital downloads?\b|\bschematics?\b|\bblueprints?\b|\bdimension(al)? drawings?\b|\b3d[\s-]?printed?\s+(canopy|canopies|mounts?|guards?|cases?|covers?|brackets?|holders?)\b/i;

/**
 * Does this title describe a board with a flight controller / with ESCs?
 *
 * The Flight Stack step requires both, which is precisely what excludes a standalone 4-in-1
 * ESC. Signals are drawn from how real listings are actually written (MCU family codes are the
 * strongest FC tell; amperage plus a firmware name is the strongest ESC tell).
 */
export function inferStackCapability(title: string): { hasFC: boolean; hasESC: boolean } {
  const hasFC =
    /\bflight controllers?\b/i.test(title) ||
    /\bfc\b/i.test(title) ||
    /\b[fh][0-9]{3}\b/i.test(title) || // F405, F722, H743
    /\b[fh][47]\b/i.test(title); // F4, F7

  // Naming ESC technology outright is the strongest evidence.
  const escTech = /\bescs?\b|\bblheli\b|\bam32\b|\b4[\s-]?in[\s-]?1\b/i.test(title);
  // An AIO/stack label plus a current rating means integrated ESCs — that is what those words
  // mean in this market ("F405 AIO 40A", "GEPRC TAKER F722 BLS 60A V2 STACK").
  const integratedLabel = /\bstacks?\b|\baio\b|\ball[\s-]?in[\s-]?one\b/i.test(title);
  const amperage = /\b\d{1,3}\s?a\b/i.test(title);

  // Amperage ALONE is not enough. A standalone flight controller advertises its BEC as "5V 2A",
  // and reading that as an ESC let bare FCs pass as stacks — the exact thing the stack step is
  // supposed to exclude. It only counts alongside an AIO/stack label.
  const hasESC = escTech || (integratedLabel && amperage);

  return { hasFC, hasESC };
}

/**
 * A complete, flyable aircraft rather than a component.
 *
 * These turn up throughout component searches — "BETAFPV Pavo Femto … Pocket Drone",
 * "DJI Avata 2 Fly More Combo" — and they are never the right answer on a parts step: someone
 * building a quad from components should not be sold a finished quad as their "flight stack".
 */
const COMPLETE_AIRCRAFT =
  /\bpnp\b|\bbnf\b|\brtf\b|\bready[\s-]?to[\s-]?fly\b|\bfly more combo\b|\bpocket drones?\b|\bwhoop drones?\b|\bdrones? for kids\b|\bwith remote control\b|\brc drone with camera\b/i;

/**
 * Structural check on the product image. Rainforest's search endpoint returns only a URL —
 * there is no alt-text or image metadata at that tier (verified against real responses) — so
 * this reasons about the URL's shape plus the title, and makes no claim to inspect pixels.
 */
export function auditImage(listing: ProductListing): { ok: boolean; reason?: string } {
  const url = listing.imageUrl;
  if (!url) return { ok: false, reason: "no image URL" };

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: "image URL is not a valid URL" };
  }

  if (parsed.protocol !== "https:") return { ok: false, reason: "image URL is not https" };

  // Known placeholder generators — a stand-in, not product photography.
  if (/placehold|placeholder|via\.placeholder|dummyimage|no[-_]?image/i.test(url)) {
    return { ok: false, reason: "placeholder image" };
  }

  if (!/\.(jpe?g|png|webp|gif)(\?|$)/i.test(parsed.pathname)) {
    return { ok: false, reason: "image URL has no image file extension" };
  }

  return { ok: true };
}

function isExempt(category: PartCategory, label: string): boolean {
  return (MARKER_EXEMPTIONS[category] ?? []).includes(label);
}

/**
 * Runs the text, capability and visual audits over one category's listings.
 * Returns survivors plus every rejection with its reason, so a run is fully explainable
 * (and so the verification script can assert on *why* something was dropped).
 */
export function sanitizeHardware(listings: ProductListing[], category: PartCategory): SanitizeResult {
  const kept: ProductListing[] = [];
  const rejected: SanitizeRejection[] = [];

  for (const listing of listings) {
    const title = listing.title ?? "";

    // First question for every shop category, receivers included: is this even the part
    // being shopped for? A propeller does not belong in the frame list however good it is.
    const partType = checkPartType(title, category);
    if (!partType.ok && partType.readAs) {
      rejected.push({ listing, code: "WRONG_PART_TYPE", detail: `title reads as a ${PART_KIND_LABELS[partType.readAs]}` });
      continue;
    }

    // Asked before the early return below, because "rx" is not a sanitized category and this is
    // still the wrong part for a quad — not an accessory, a receiver of the wrong kind.
    if (category === "rx" && SERVO_RECEIVER.test(title) && !SERIAL_RECEIVER.test(title)) {
      rejected.push({ listing, code: "NOT_DRONE_RELATED", detail: "a PWM servo receiver for fixed wing, not a quad receiver" });
      continue;
    }

    if (!SANITIZED_CATEGORIES.has(category)) {
      kept.push(listing);
      continue;
    }

    const marker = ACCESSORY_MARKERS.find((m) => m.pattern.test(title) && !isExempt(category, m.label));
    if (marker) {
      rejected.push({ listing, code: "ACCESSORY_TEXT", detail: `title reads as ${marker.label}` });
      continue;
    }

    if (SCHEMATIC_MARKERS.test(title)) {
      rejected.push({ listing, code: "SCHEMATIC_LISTING", detail: "title describes a print/diagram, not a unit" });
      continue;
    }

    if (COMPLETE_AIRCRAFT.test(title)) {
      rejected.push({ listing, code: "COMPLETE_AIRCRAFT", detail: "a finished drone, not a component" });
      continue;
    }

    if (RC_VEHICLE.test(titleSubject(title))) {
      rejected.push({ listing, code: "NOT_DRONE_RELATED", detail: "an RC car or truck, not a drone part" });
      continue;
    }


    if (REQUIRE_DRONE_CONTEXT.has(category) && (!DRONE_CONTEXT.test(title) || NON_DRONE_VEHICLE.test(title))) {
      rejected.push({ listing, code: "NOT_DRONE_RELATED", detail: "nothing in the title ties it to a drone build" });
      continue;
    }

    if (FULL_SET_CATEGORIES.has(category)) {
      const { quantity, evidence, hasSingleVariant } = inferPackQuantity(title);
      if (!shipsFullSet(title)) {
        rejected.push({
          listing,
          code: "INCOMPLETE_SET",
          detail: hasSingleVariant
            ? `also sold as a single unit, so the listed price is not a set price`
            : quantity === null
              ? `does not state a pack quantity; a quad needs ${UNITS_PER_QUAD}`
              : `ships ${quantity} (${evidence}); a quad needs ${UNITS_PER_QUAD}`,
        });
        continue;
      }
    }

    if (category === "props") {
      const { blades, evidence } = inferBladeCount(title);
      if (blades !== REQUIRED_BLADES) {
        rejected.push({
          listing,
          code: "WRONG_BLADE_COUNT",
          detail:
            blades === null
              ? `blade count not stated; freestyle needs ${REQUIRED_BLADES}-blade`
              : `${blades}-blade (${evidence}); freestyle needs ${REQUIRED_BLADES}-blade`,
        });
        continue;
      }
    }

    if (category === "aio_fc_esc") {
      const { hasFC, hasESC } = inferStackCapability(title);
      if (!hasFC || !hasESC) {
        rejected.push({
          listing,
          code: "NOT_A_COMPLETE_STACK",
          detail: `needs FC+ESC; found ${hasFC ? "FC" : "no FC"}, ${hasESC ? "ESC" : "no ESC"}`,
        });
        continue;
      }
    }

    const image = auditImage(listing);
    if (!image.ok) {
      rejected.push({ listing, code: "IMAGE_UNUSABLE", detail: image.reason ?? "image failed audit" });
      continue;
    }

    kept.push(listing);
  }

  return { kept, rejected };
}
