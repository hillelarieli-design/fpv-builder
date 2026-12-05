import type { GoggleEcosystem, PartCategory, VideoSystem } from "@/types/taxonomy";
import { titleSubject } from "@/lib/catalog/partType";

/**
 * Digital or analog — which video system does a listing belong to?
 *
 * The build asks this up front, and the two share no video parts: an analog camera cannot feed
 * a DJI air unit, and an air unit is useless to analog goggles. Search results are not strict
 * about it ("fpv camera" returns both), so camera, VTX and combo listings are read here and
 * kept only when they belong to the build's system.
 */

/** "other_digital": digital, but no system the build shops — ArtLynk, OpenIPC, unbranded HD kits. */
export type VideoFamily = "dji" | "walksnail" | "hdzero" | "other_digital" | "analog";

/** The categories this applies to — the parts that carry the video signal. */
export const VIDEO_CATEGORIES: ReadonlySet<PartCategory> = new Set<PartCategory>(["camera", "vtx", "vtx_cam_combo"]);

/**
 * A named digital system. Walksnail and HDZero are checked before DJI because Walksnail also
 * calls its units "air units". RunCam Link and Caddx Vista run on DJI's system.
 */
const NAMED_DIGITAL: Array<[VideoFamily, RegExp]> = [
  ["walksnail", /\bwalksnail\b|\bavatar\b|\bmoonlight\b/i],
  ["hdzero", /\bhd\s?zero\b/i],
  ["dji", /\bdji\b|\bo[34]\b|\bvista\b|\brunca?m link\b|\blink (?:wasp|phoenix|night)\b/i],
];

/** Digital, but not a system the build shops. "Air unit" alone says digital, not DJI. */
const OTHER_DIGITAL = /\bartlynk\b|\bp1\b.*\b(?:air unit|hd|vtx)\b|\bascent\b|\bopenipc\b|\bwifilink\b|\bdigital (?:fpv|hd|vtx|video|image|transmission|system|air)\b|\bair units?\b/i;

/** Things only analog gear states: TVL resolution, PAL/NTSC, raceband channel counts. */
const ANALOG_STRONG = /\banalog(?:ue)?\b|\b\d{3,4}\s?tvl\b|\bcvbs\b|\bpal\b|\bntsc\b|\b\d{2}\s?ch\b|\braceband\b|\bsmart\s?audio\b|\btramp\b|\bccd\b/i;

/**
 * Weaker hints, consulted only when nothing above spoke. HD resolutions lean digital — but an
 * analog camera with "800TVL HD" in its title has already been read as analog by then. 5.8GHz
 * and mW lean analog — but every named digital system has already been ruled out by then.
 */
const DIGITAL_WEAK = /\bhd\b|\b(?:720|1080|1440|2160)p\b|\b\d(?:\.\d)?k\b/i;
const ANALOG_WEAK = /\b5\.8\s?g(?:hz)?\b|\b1\.2\s?g(?:hz)?\b|\b\d{2,4}\s?mw\b/i;

function namedDigitalIn(text: string): VideoFamily | null {
  for (const [family, pattern] of NAMED_DIGITAL) {
    if (pattern.test(text)) return family;
  }
  return null;
}

function familyIn(text: string): VideoFamily | null {
  const named = namedDigitalIn(text);
  if (named) return named;
  if (OTHER_DIGITAL.test(text)) return "other_digital";
  if (ANALOG_STRONG.test(text)) return "analog";
  if (DIGITAL_WEAK.test(text)) return "other_digital";
  if (ANALOG_WEAK.test(text)) return "analog";
  return null;
}

/**
 * Reads the title's subject first, so "Foxeer Razer 1200TVL camera for DJI goggles" is judged by
 * what it is, not what it mentions. When the subject names no system — or only says "digital"
 * — the whole title is searched for a named one: sellers put the brand inside the clause
 * ("[Drone Parts] For DJI O3 Air Unit", "Air Unit Night … Compatible with RunCam Link").
 */
export function readVideoFamily(title: string): VideoFamily | null {
  const fromSubject = familyIn(titleSubject(title));
  if (fromSubject === null || fromSubject === "other_digital") {
    const named = namedDigitalIn(title);
    if (named) return named;
  }
  return fromSubject ?? familyIn(title);
}

/**
 * The digital system a digital build shops: DJI, unless the goggles declared at the start are
 * Walksnail or HDZero — a DJI unit would not talk to them.
 */
export function digitalFamilyFor(goggles: GoggleEcosystem | undefined): VideoFamily {
  if (goggles === "walksnail") return "walksnail";
  if (goggles === "hdzero") return "hdzero";
  return "dji";
}

/**
 * Does this listing belong on a build with this video system?
 *
 * Digital is strict: the listing must name the build's digital system. Analog turns away
 * anything naming a digital system and keeps the rest — plain analog cameras often state
 * nothing beyond a model name, and nothing digital is ever sold without saying so.
 */
export function matchesVideoSystem(title: string, videoSystem: VideoSystem, goggles?: GoggleEcosystem): boolean {
  const family = readVideoFamily(title);
  if (videoSystem === "analog") return family === null || family === "analog";
  return family === digitalFamilyFor(goggles);
}
