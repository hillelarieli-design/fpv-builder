import type { CameraFormFactor, PartCategory } from "@/types/taxonomy";
import type { ProductListing } from "@/types/product";
import { parseFreeText } from "@/lib/parser/freeTextSpecParser";
import { readPartType, titleSubject, type PartKind } from "@/lib/catalog/partType";
import { matchesVideoSystem, readVideoFamily, type VideoFamily } from "@/lib/catalog/videoSystem";
import { sanitizeHardware } from "@/lib/catalog/hardwareSanitizer";
import { cameraSizeGroup, type BuildProfile } from "@/lib/catalog/buildProfiles";

/**
 * Choosing a build class's parts out of listings already saved on disk, with no Gemini call and
 * no Amazon credit.
 *
 * This is the fallback picker behind the precomputed catalog. `scripts/generate_catalog.ts` is
 * the better one — Gemini names the products and checks their photos — but it needs quota the
 * free tier does not always have, and a builder staring at an empty step is worse than a list
 * chosen from real listings by the app's own rules.
 *
 * The judgement here is deliberately NOT "no compatibility rule objected". Every rule abstains
 * when a spec is missing (see compatibility/rules.ts), so a title too vague to read anything from
 * would otherwise qualify for every class at once — a 6S 5" motor landing in a 1S whoop list. So
 * each category below must find POSITIVE evidence in the title that the listing belongs to this
 * class, and is rejected on any contradiction. A listing that says nothing useful about itself is
 * not shipped.
 */

export interface ClassFit {
  /** What was actually read from the title — the receipts for putting it in this list. */
  evidence: string[];
}

export interface ClassTarget {
  profile?: BuildProfile;
  videoFamily?: VideoFamily;
  protocol?: string;
}

// ── Readers the shared free-text parser does not cover ──────────────────────────────────────
// PartSpec carries propSizeInch, statorSize and cameraFormFactor, but freeTextSpecParser has no
// extractor for any of them, so nothing populates them from an Amazon title. They are read here
// rather than by widening the shared parser, whose output also feeds the live build state.

/**
 * Propeller diameter in inches. Written as `5x4.3x3`, `5043`, `5.1"`, `3 inch` — or in
 * millimetres on whoop and toothpick props (`40mm`, `65mm`), where a 31mm prop is a 1.2", not 31".
 */
export function readPropInch(title: string): number | null {
  const subject = titleSubject(title);

  // "5x4.3x3" / "5.1x3.6x3" — diameter is the first number of a prop's pitch triplet.
  const triplet = subject.match(/\b(\d{1,2}(?:\.\d)?)\s*[x×]\s*\d{1,2}(?:\.\d+)?\s*[x×]\s*\d\b/i);
  if (triplet) return Number(triplet[1]);

  const inches = subject.match(/\b(\d{1,2}(?:\.\d)?)\s*(?:"|''|inch(?:es)?|in)\b/i);
  if (inches) {
    const value = Number(inches[1]);
    if (value >= 0.6 && value <= 10) return value;
  }

  // Whoop and toothpick props are advertised in millimetres: 31mm, 40mm, 65mm, 75mm.
  const mm = subject.match(/\b(\d{2,3})\s*mm\b/i);
  if (mm) {
    const value = Number(mm[1]);
    if (value >= 25 && value <= 260) return Math.round((value / 25.4) * 10) / 10;
  }

  /**
   * A bare prop code: the first TWO digits are the diameter in tenths of an inch, the rest is
   * pitch. 5043 = 5.0x4.3, 3016 = 3.0x1.6, 3520 = 3.5x2.0, 51466 = 5.1x4.66, 7040 = 7.0x4.0.
   * Reading only the leading digit made every 35xx prop a 3.0" and dropped 3.5" props into the
   * 3" toothpick and cinewhoop lists, where they foul the ducts.
   */
  const code = subject.match(/\b([1-9]\d)(\d{2,3})\b/);
  if (code) return Number(code[1]) / 10;

  return null;
}

/** Motor stator code as printed on the can: 2207, 1404, 0802, 2207.5. */
export function readStatorSize(title: string): string | null {
  const m = titleSubject(title).match(/\b(0[678]0[23]|1[0-5]0[2-9]|2[0-8]0[0-9](?:\.5)?)\b/);
  return m ? m[1] : null;
}

/** Camera body size, from the words listings use for it. */
export function readCameraFormFactor(title: string): CameraFormFactor | null {
  const t = title.toLowerCase();
  if (/\bnano\b|14\s*mm|14x14/.test(t)) return "nano_14mm";
  if (/\bmicro\b|19\s*mm|19x19/.test(t)) return "micro_19mm";
  if (/\bfull[\s-]?size(?:d)?\b|\bstandard\s+size\b|26\s*mm|28\s*mm/.test(t)) return "full_28mm";
  return null;
}

/**
 * What the title must actually read AS, for the listing to be this part.
 *
 * `checkPartType` is the right gate for the live pipeline: it rejects a title that reads as some
 * OTHER part, and abstains when a title names no part at all — which is correct there, because
 * Gemini already named the product and the search was for that name.
 *
 * Here nothing named anything. Abstaining let every accessory that merely mentions the right brand
 * into the list: "LKTOP DJI RC 2 Joystick Control Sticks", a $12 strobe light and an O4 cooling kit
 * all ranked above the actual $239 DJI O4 Air Unit, because they say "DJI" and have more ratings.
 * The classifier reads all three as `kind: null` and the air unit as `video_combo`, so requiring a
 * positive kind is what separates them.
 */
const REQUIRED_KIND: Partial<Record<PartCategory, PartKind[]>> = {
  frame: ["frame"],
  props: ["props"],
  motor: ["motor"],
  aio_fc_esc: ["flight_stack"],
  battery: ["battery"],
  camera: ["camera"],
  vtx: ["vtx"],
  // An air unit is one device that is both camera and transmitter; listings title it either way.
  vtx_cam_combo: ["video_combo", "vtx", "camera"],
  rx: ["receiver"],
};

/**
 * Does the title say what the thing IS, once you remove what it FITS?
 *
 * Marketplace listings exist whose entire title is a compatibility clause — "for DJI O3 Air Unit
 * for Compatibility for", $50, no ratings — and there is no way to tell what is in the box. Strip
 * the clause and nothing is left, which is the test: a product the catalog can stand behind has a
 * subject of its own. This also drops the "Advanced for O4 Air Unit …" style of reseller title,
 * which strips to the single word "Advanced".
 */
function namesItself(title: string): boolean {
  const subject = titleSubject(title, { keepLeadingClause: false });
  const words = subject.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w));
  if (words.length < 2 || subject.replace(/[^a-z0-9]/gi, "").length < 8) return false;
  // A subject that trails off into fitment — "O3 Air Unit Compatibility" — is still describing
  // what the item goes with rather than what it is.
  return !/\b(compatibility|compatible|replacement|accessor(?:y|ies))\s*$/i.test(subject.trim());
}

/**
 * The inch band a class's props sit in — a 5" frame takes a 5", not any prop up to 5".
 *
 * The floor is 85% of the maximum, which is one prop size down: a 7" quad flies 6" props, and a
 * 5" flies 4.5". At 78% a 5.5" prop qualified for the 7" list, which is two sizes under and would
 * leave it badly under-propped.
 */
function propBandFor(profile: BuildProfile): { min: number; max: number } {
  const max = profile.maxPropInch;
  return { min: max * 0.85, max: max * 1.06 };
}

// ── Per-category fit ────────────────────────────────────────────────────────────────────────

function fitFrame(title: string, profile: BuildProfile): ClassFit | null {
  const spec = parseFreeText(title).extracted;
  if (spec.frameSizeClass !== profile.frameClass) return null;
  return { evidence: [`Airframe: reads as a ${profile.frameLabel} frame`] };
}

function fitProps(title: string, profile: BuildProfile): ClassFit | null {
  const inch = readPropInch(title);
  if (inch == null) return null;
  const band = propBandFor(profile);
  if (inch < band.min || inch > band.max) return null;
  return { evidence: [`Propeller size: ${inch}" — fits a ${profile.frameLabel} (max ${profile.maxPropInch}")`] };
}

function fitMotor(title: string, profile: BuildProfile): ClassFit | null {
  const spec = parseFreeText(title).extracted;

  // KV is the one number that actually separates a whoop motor from a 7" motor, so it is
  // required rather than merely un-contradicted.
  if (spec.kv == null || !profile.kvRange) return null;
  if (spec.kv < profile.kvRange.min || spec.kv > profile.kvRange.max) return null;
  const evidence = [`Motor KV: ${spec.kv}KV, inside ${profile.kvRange.min}–${profile.kvRange.max}KV for ${profile.cells}`];

  const stator = readStatorSize(title);
  if (stator) {
    if (!profile.statorSizes.includes(stator)) return null;
    evidence.push(`Stator: ${stator}, normal for a ${profile.frameLabel}`);
  }
  if (spec.cellCounts?.length && !spec.cellCounts.includes(profile.cells)) return null;
  if (spec.frameSizeClass && spec.frameSizeClass !== profile.frameClass) return null;

  return { evidence };
}

/**
 * The biggest stack that still belongs on each airframe.
 *
 * The compatibility rule only sets a FLOOR ("at least 35A for a 5\""), which is right for it —
 * an over-specced ESC is not incompatible, just heavy. But a catalog list has to choose, and with
 * only a floor a 50A 30x30 6S stack qualified for the 1S whoop list, where the board is a 5A AIO
 * a fifth of its size. Too big is the wrong part here even though it is not an unsafe one.
 */
const MAX_ESC_CURRENT_BY_FRAME: Record<string, number> = {
  whoop: 15,
  toothpick_3: 45,
  cinewhoop: 45,
  freestyle_5: 80,
  long_range_7: 80,
};

function fitStack(title: string, profile: BuildProfile): ClassFit | null {
  const spec = parseFreeText(title).extracted;
  const evidence: string[] = [];

  if (spec.cellCounts?.length) {
    if (!spec.cellCounts.includes(profile.cells)) return null;
    evidence.push(`Battery: rated for ${spec.cellCounts.join("/")}, covers ${profile.cells}`);
  }
  if (spec.mountingPattern && spec.mountingPattern !== "unknown") {
    const fits = profile.mountingPatterns.includes(spec.mountingPattern) || spec.mountingPattern === "AIO";
    if (!fits) return null;
    evidence.push(`Mounting: ${spec.mountingPattern}, fits a ${profile.frameLabel}`);
  }
  if (spec.currentRatingA != null) {
    if (spec.currentRatingA < profile.minEscCurrentA) return null;
    if (spec.currentRatingA > MAX_ESC_CURRENT_BY_FRAME[profile.frameClass]) return null;
    evidence.push(`ESC: ${spec.currentRatingA}A, sized for a ${profile.frameLabel}`);
  }
  // At least one of the three had to be readable; "a flight controller, unspecified" fits no class.
  return evidence.length > 0 ? { evidence } : null;
}

/**
 * Quad packs, not RC-car packs.
 *
 * "6S Lipo" is the same phrase on a 1300mAh XT60 quad pack and a 6000mAh EC5 brick for a 1/8 buggy,
 * and the bricks win on ratings — a $150 4000mAh "Compatible with RC Plane" pack was ranking above
 * every real FPV battery. The cell count alone therefore cannot place a battery in a build class;
 * the listing also has to be selling it for a quad, and a pack far too big for the airframe is out
 * whatever it says.
 */
const QUAD_BATTERY_CONTEXT = /\bfpv\b|\bdrones?\b|\bquadcopters?\b|\bquads?\b|\bmultirotors?\b/i;

/** Roughly the largest pack that belongs on each airframe, in mAh. */
const MAX_PACK_MAH: Record<string, number> = {
  whoop: 650,
  toothpick_3: 1000,
  cinewhoop: 1800,
  freestyle_5: 2200,
  long_range_7: 6500,
};

function fitBattery(title: string, profile: BuildProfile): ClassFit | null {
  const spec = parseFreeText(title).extracted;
  if (!spec.cellCounts?.includes(profile.cells)) return null;
  if (!QUAD_BATTERY_CONTEXT.test(title)) return null;

  const evidence = [`Pack: ${profile.cells}, matching the build`];
  const mah = title.match(/\b(\d{3,5})\s*mah\b/i);
  if (mah) {
    const capacity = Number(mah[1]);
    if (capacity > MAX_PACK_MAH[profile.frameClass]) return null;
    evidence.push(`Capacity: ${capacity}mAh, carryable by a ${profile.frameLabel}`);
  }
  return { evidence };
}

function fitCamera(title: string, profile: BuildProfile): ClassFit | null {
  if (!matchesVideoSystem(title, "analog")) return null;
  const evidence = ["Video: analog"];
  const form = readCameraFormFactor(title);
  if (form) {
    if (!profile.cameraFormFactors.includes(form)) return null;
    evidence.push(`Camera size: ${form.replace("_", " ")}, fits a ${profile.frameLabel}`);
  }
  return { evidence };
}

function fitAnalogVtx(title: string, profile: BuildProfile): ClassFit | null {
  if (!matchesVideoSystem(title, "analog")) return null;
  return { evidence: ["Video: analog", `Sized for a ${profile.frameLabel}`] };
}

function fitCombo(title: string, profile: BuildProfile, videoFamily: VideoFamily): ClassFit | null {
  if (readVideoFamily(title) !== videoFamily) return null;
  return {
    evidence: [`Video: ${videoFamily.toUpperCase()} digital`, `Bay: ${cameraSizeGroup(profile.frameClass)}-class`],
  };
}

/**
 * The handheld radio, not the receiver that goes in the quad.
 *
 * A transmitter listing says "receiver" too, because it bundles one: "Flysky FS-i6X 6-10CH 2.4GHz
 * AFHDS RC Transmitter with FS-iA6B Receiver" reads as a receiver and filled the receiver step
 * with a £50 radio. The build already asked which radio the pilot owns; this step buys the RX.
 */
const HANDHELD_RADIO = /\b(?:rc )?transmitter\b|\bradio controller\b|\bremote control(?:ler)?\b|\bch\b.*\bradio\b/i;

function fitReceiver(title: string, protocol: string): ClassFit | null {
  const spec = parseFreeText(title).extracted;
  if (!spec.protocol || spec.protocol !== protocol) return null;
  if (HANDHELD_RADIO.test(titleSubject(title))) return null;
  return { evidence: [`Radio protocol: ${protocol.replace(/_/g, " ")}`] };
}

/**
 * Does this listing belong in this class's list for this category? Returns the evidence read
 * from the title, or null when the title does not positively place it here.
 */
export function fitsClass(listing: ProductListing, category: PartCategory, target: ClassTarget): ClassFit | null {
  const title = listing.title ?? "";
  if (!title || !namesItself(title)) return null;

  /**
   * A cache-built list is ranked on ratings and says so on the card — "Best rated of the parts
   * that fit". An unrated listing cannot support that sentence, and with no photo check behind it
   * there is nothing else vouching for it either. They are also where the junk concentrates:
   * every remaining frame-kit-sold-as-an-air-unit in this pool had no ratings at all.
   */
  if ((listing.ratingsCount ?? 0) < 1 || listing.rating == null) return null;

  // The same accessory and part-type gates the live pipeline applies — a propeller in the frame
  // list is wrong however well its size matches.
  if (sanitizeHardware([listing], category).kept.length === 0) return null;

  // Then the stricter question only an unnamed pool has to ask: does this title read as the part
  // at all? See REQUIRED_KIND.
  const allowed = REQUIRED_KIND[category];
  // Read on the clause-stripped subject. "Compatible For DJI O3 Air Unit FPV, O3 O4 Freestyle
  // Frame Kit" leads with what it FITS, so reading the raw title makes an air unit of a frame kit;
  // strip the clause and the head noun is "Frame", which is what it is.
  const { kind, head } = readPartType(titleSubject(title, { keepLeadingClause: false }));
  if (allowed && (kind === null || !allowed.includes(kind))) return null;
  // The head noun decides ties the overall reading gets wrong: "Bee25 Frame KIT, Compatible with
  // SpeedyBee, O3 Air Unit/Link/Vista" reads overall as an air unit because it names one, but the
  // noun it LEADS with is "Frame" — it is a frame that an air unit bolts into, sold as a frame.
  if (allowed && head !== null && !allowed.includes(head)) return null;

  const { profile, videoFamily, protocol } = target;
  switch (category) {
    case "frame":
      return profile ? fitFrame(title, profile) : null;
    case "props":
      return profile ? fitProps(title, profile) : null;
    case "motor":
      return profile ? fitMotor(title, profile) : null;
    case "aio_fc_esc":
      return profile ? fitStack(title, profile) : null;
    case "battery":
      return profile ? fitBattery(title, profile) : null;
    case "camera":
      return profile && videoFamily === "analog" ? fitCamera(title, profile) : null;
    case "vtx":
      return profile && videoFamily === "analog" ? fitAnalogVtx(title, profile) : null;
    case "vtx_cam_combo":
      return profile && videoFamily && videoFamily !== "analog" ? fitCombo(title, profile, videoFamily) : null;
    case "rx":
      return protocol ? fitReceiver(title, protocol) : null;
    default:
      return null;
  }
}

/** Stars weighed by how many people gave them — the same measure the rest of the app ranks by. */
export function trustedRating(l: ProductListing): number {
  const n = l.ratingsCount ?? 0;
  return ((l.rating ?? 0) * n + 4.0 * 10) / (n + 10);
}

/**
 * The product a listing is of, roughly, so a list holds five DIFFERENT products rather than five
 * listings of one. Brand plus the first model-looking token: "iFlight XING2 2207 1855KV 4pcs" and
 * "iFlight XING2 2207 Unibell" both collapse to "iflight xing2".
 */
export function productKey(title: string): string {
  const tokens = titleSubject(title)
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .filter(Boolean);
  const brand = tokens[0] ?? "";
  const identifier = tokens.slice(1).find((t) => /\d/.test(t) && !/^\d{1,2}$/.test(t)) ?? tokens[1] ?? "";
  return `${brand} ${identifier}`.trim();
}

/**
 * The best listings for a class, one per distinct product, best-rated first.
 *
 * Ranked by rating rather than price because the stored order is what a non-price build sees;
 * `catalogPicksFor` re-sorts the same list cheapest-first for a budget build.
 */
export function pickForClass(
  listings: ProductListing[],
  category: PartCategory,
  target: ClassTarget,
  limit = 5
): Array<{ listing: ProductListing; fit: ClassFit }> {
  const fitted: Array<{ listing: ProductListing; fit: ClassFit }> = [];
  for (const listing of listings) {
    const fit = fitsClass(listing, category, target);
    if (fit) fitted.push({ listing, fit });
  }
  // In stock first: a catalog entry nobody can buy is not a recommendation.
  fitted.sort(
    (a, b) =>
      Number(b.listing.inStock) - Number(a.listing.inStock) ||
      trustedRating(b.listing) - trustedRating(a.listing) ||
      a.listing.price.amount - b.listing.price.amount
  );

  const chosen: Array<{ listing: ProductListing; fit: ClassFit }> = [];
  const seen = new Set<string>();
  for (const candidate of fitted) {
    const key = productKey(candidate.listing.title ?? "");
    if (key && seen.has(key)) continue;
    seen.add(key);
    chosen.push(candidate);
    if (chosen.length === limit) break;
  }
  return chosen;
}
