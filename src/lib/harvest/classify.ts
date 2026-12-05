import type { ContractCategory } from "@/lib/compat/contracts";
import { norm } from "./text";

/**
 * Which contract category a shop product is — or why it is none. Most of a shop's catalogue is not
 * a part a build chooses: replacement arms, screws, straps, whole drones, chargers. Those must never
 * reach a step dressed as the part they belong to ("Replacement Arm for Source One 5" Frame" is not a
 * frame; "Motor screws M3x6" is not a motor), so every category has a pattern for what the product
 * IS and a pattern for what merely mentions it.
 */

export interface ShopProduct {
  id: number;
  title: string;
  handle: string;
  body_html: string | null;
  vendor: string;
  product_type: string;
  tags: string[] | string;
  variants: Array<{ id: number; title: string; price: string; available: boolean; sku?: string; option1?: string | null; option2?: string | null; option3?: string | null }>;
  images: Array<{ src: string }>;
  options?: Array<{ name: string; values: string[] }>;
  /** The product page, when it isn't Shopify's `/products/<handle>` (a WooCommerce shop's permalink). */
  url?: string;
}

export type Classified = { category: ContractCategory } | { category: null; why: string };

/** A whole aircraft, a bundle, or something for another hobby — never a single build part. */
const NOT_A_PART =
  /\b(bnf|pnp|rtf|arf|ready[- ]to[- ]fly|bind[- ]?n[- ]?fly|plug[- ]?n[- ]?play|quadcopter|helicopter|heli|airplane|plane|wing|fixed[- ]wing|rc car|crawler|boat|surface|bundle|combo pack|gift card|t-?shirt|hoodie|hat|sticker|backpack|apparel|subscription|simulator|software|e-?book|course|shipping protection)\b/;

/** Pieces of, or things for, a part: never the part itself. */
const PIECE_OF =
  /\b(replacement|spare|repair|part(?:s)? for|(?:top|bottom|middle|mid|upper|lower|side|front|rear|battery|camera|antenna|arm|base|main)\s*plates?|arms?\s*(?:\(|-|for|only|set|pack|x\d|\d\s*pc)|single arm|canopy|hood|tpu|3d[- ]print(?:ed)?|bumpers?|landing (?:gear|pad)|skids?|standoffs?|screws?|bolts?|nuts?|washers?|grommets?|dampers?|bearings?|bells?|shafts?|circlips?|magnets?|stators?|cables?|wires?|leads?|pigtails?|adapters?|connectors?|extension|harness|straps?|cases?|bags?|holders?|covers?|caps?|protectors?|guards?|ducts?|stands?|mounts?|brackets?|clips?|tools?|wrench|drivers?|stickers?|decals?|filters?|lens(?:es)?|antennas?|chargers?|charging|checker|tester|heaters?|heating|fans?|cooling|buzzers?|leds?|lights?|gps|bec|pdb|capacitors?|heat ?shrink|foam|pads?|face ?plates?|sun ?hood|gimbals?|sticks? ends?|ends?|lanyard|neck strap)\b/;

const t = (p: ShopProduct) => norm(p.title.replace(/\s+-\s+(choose|select|pick)\b.*$/i, ""));

export function classify(p: ShopProduct): Classified {
  const title = t(p);
  const type = norm(p.product_type ?? "");
  if (NOT_A_PART.test(title) && !/frame/.test(title)) return { category: null, why: "whole aircraft, bundle or not a drone part" };
  if (/\b(bnf|pnp|rtf|quadcopter)\b/.test(title)) return { category: null, why: "whole aircraft" };

  // ── Goggles ──
  if (/goggles?\b|headset/.test(title) && !/\bfor\b.*goggles?|goggles?\s*(battery|strap|case|bag|lens|foam|fan|module|antenna|cable|cover|faceplate|screen|receiver module|adapter|mount|holder|stand|kit for)/.test(title)) {
    // Something worn on the goggles, named after the model it fits: "DJI Goggles 2 - Integra Sponge
    // Foam Padding" was filed as goggles, because a model name below lets pieces through.
    if (/\b(foam|padding|sponge|cushions?|face ?plates?|head ?straps?|straps?)\b/.test(title)) return { category: null, why: "goggle accessory" };
    // "Goggles X Extension Board", "Avatar Goggles L Top Cover", "TBS Fusion Goggle VRx Video
    // Receiver Module": a board, a cover or a receiver module for goggles, named before any "with".
    if (/\b(extension board|top cover|covers?|vrx|receiver module|modules?|patch antenna)\b/.test(title.split(/\bwith\b|\bw\/|\+/)[0])) {
      return { category: null, why: "goggle accessory" };
    }
    if (PIECE_OF.test(title.replace(/goggles?/g, "")) && !/goggles? (2|3|n3|integra|x|l|hd|v2|pro|lite)/.test(title)) {
      return { category: null, why: "goggle accessory" };
    }
    return { category: "goggles" };
  }

  // ── Radios (transmitters) ──
  if (
    (/\b(radio|transmitter|remote controller)\b/.test(title) || /^(rc tx|radios?|rc radio transmitter)$/.test(type)) &&
    !/\b(module|receiver|rx|gimbal|battery|case|bag|strap|stick|lanyard|cable|adapter|antenna|charger|neck|stand|holder|mount|switch|spare|replacement|sim|dongle|vtx|video|board|pcb|shell|cover)\b/.test(title)
  ) {
    return { category: "radio" };
  }

  // ── Digital air units: camera and transmitter sold together ──
  if (
    /\bo4 (pro )?air unit|\bo3 air unit|avatar.*(kit|vtx)|walksnail.*(kit|vtx)|moonlight kit|hd ?zero.*(kit|vtx)/.test(title) &&
    !/\b(frame|antenna|cable|mount|bracket|case|cover|lens|fan|replacement|spare|filter|goggles?|vrx|receiver|module only|camera only|board only|canopy|canopies|protect\w*|guard|holder|cage|heat ?sink|for (?:the )?(?:dji )?o[34])\b/.test(title)
  ) {
    // An air unit is camera AND transmitter: "Moonlight Camera + Video Board (Without VTX)" is not
    // one, nor is a Walksnail or HDZero VTX sold with no camera ("Avatar GT VTX").
    if (/without vtx|no vtx|vtx only|camera only|camera module|module only|camera board/.test(title)) return { category: null, why: "air unit part without its transmitter or camera" };
    if (/(walksnail|avatar|hd ?zero)/.test(title) && /\bvtx\b/.test(title) && !/\b(kit|camera|cam)\b/.test(title)) {
      return { category: null, why: "digital VTX sold without a camera" };
    }
    return { category: "vtx_cam_combo" };
  }

  // ── Frames ──
  if (/\bframe\b/.test(title)) {
    // "Stiffener Brace … for Beta85X Frame", "Battery Pad for Source One Frame": for a frame, not one.
    if (/\bfor\b[^,]*\bframes?\b/.test(title) && !/^[^,]*\bframe\b[^,]*\bfor\b/.test(title)) return { category: null, why: "frame part, not a frame" };
    if (/\b(almost[- ]ready|development kit|dev kit|with motors|w\/ motors|motors included)\b/.test(title)) return { category: null, why: "frame sold with electronics" };
    if (PIECE_OF.test(title.replace(/\bframe kit\b|\bframe\b/g, "")) && !/frame kit/.test(title) && !/(o4|o3|hd|vtx|cam(era)?) mount included|mount included/.test(title)) {
      return { category: null, why: "frame part, not a frame" };
    }
    if (/replacement|spare|frame part|\bpart\b|\barms?\b\s*(?:\(|-|for|only|pack)|plate/.test(title)) return { category: null, why: "frame part, not a frame" };
    if (/helicopter|plane|wing/.test(title)) return { category: null, why: "not a quad frame" };
    return { category: "frame" };
  }

  // ── Stacks and AIO boards: flight controller and ESC together ──
  const isBoard = /flight controller|\bfc\b|\baio\b|all[- ]in[- ]one|\b[2-5] ?in ?1\b|stack/.test(title);
  const hasEsc = /\besc\b|\bstack\b|\baio\b|all[- ]in[- ]one|\d{1,3}a\b|[2-5] ?in ?1/.test(title);
  if (isBoard && hasEsc && !/\b(esc only|fc only|replacement|spare|cable|capacitor|mount|standoff|grommet|screw|case|protector|gps|pdb|bec)\b/.test(title)) {
    if (/\b(plane|wing|fixed[- ]wing|ardupilot|inav wing|mini wing)\b/.test(title)) return { category: null, why: "fixed-wing controller" };
    // A brushed board drives brushed (coreless) motors only; every motor here is brushless.
    if (/\bbrushed\b/.test(title)) return { category: null, why: "brushed flight controller" };
    // A 4-in-1 ESC on its own, with no flight controller.
    if (/\besc\b/.test(title) && !/flight controller|\bfc\b|\baio\b|stack|all[- ]in[- ]one|5 ?in ?1|3 ?in ?1/.test(title)) return { category: null, why: "ESC without a flight controller" };
    return { category: "aio_fc_esc" };
  }

  // ── Motors ──
  if (/\bmotors?\b/.test(title) && /\b\d{4}(\.\d)?\b/.test(title)) {
    if (/\b(esc|combo|screws?|bells?|shafts?|bearings?|covers?|guards?|protectors?|mounts?|bases?|soft mount|wires?|cables?|replacement|spare|magnets?|circlips?|tool)\b/.test(title)) {
      return { category: null, why: "motor part or combo" };
    }
    if (/brushed|coreless|\b(7|8)\d{2}0?\b motor|\bcar\b|\bboat\b|servo/.test(title)) return { category: null, why: "brushed or non-quad motor" };
    return { category: "motor" };
  }

  // ── Propellers ──
  if (/\b(props?|propellers?)\b/.test(title)) {
    if (/\b(nuts?|guards?|adapters?|tools?|wrench|bags?|cases?|holders?|screws?|balancer|protectors?|ducts?|savers?|washers?|motor|frame|drone|kit with|stickers?)\b/.test(title)) {
      return { category: null, why: "prop accessory" };
    }
    if (/\b(plane|wing|heli|helicopter|car|boat|folding|cw only|ccw only)\b/.test(title)) return { category: null, why: "not a quad prop set" };
    if (/\b(replacement|spare)\b.*\b(for|set)\b/.test(title) && !/\b(hq|gemfan|azure|ethix|dal|hqprop)\b/.test(title)) return { category: null, why: "spare props for a particular drone" };
    return { category: "props" };
  }

  // ── Batteries ──
  if (/\b(lipo|lihv|li-?ion|battery|batteries)\b/.test(title) && /mah/.test(title)) {
    if (/\b(charger|strap|bag|case|checker|tester|lead|cable|adapter|heater|heating|pad|holder|box|alarm|discharger|balance board|parallel)\b/.test(title)) {
      return { category: null, why: "battery accessory" };
    }
    if (/\b(radio|transmitter|tx16s|boxer|zorro|pocket|goggles?|headset|monitor|gopro|camera|car|truck|heli|airplane|receiver pack)\b/.test(title)) {
      return { category: null, why: "battery for something other than a quad" };
    }
    return { category: "battery" };
  }

  // ── Receivers (radio, not video) ──
  if (/\b(receiver|rx)\b/.test(title) && !/\b(vrx|video|5\.8\s*g|fpv receiver|goggle|module for goggles|antenna|cable|case|mount|plate|adapter|tx module|transmitter module|pwm|plane|car|boat|surface|servo|tester|gps)\b/.test(title)) {
    return { category: "rx" };
  }

  // ── Analog cameras and VTXs ──
  if (/\b(camera|cam)\b/.test(title) && !/\b(mount|lens|cable|case|cover|filter|bracket|protector|holder|gimbal|board|action|gopro|insta360|4k|hd|digital|o3|o4|avatar|walksnail|hdzero|vista|link|thumb|split|recorder|dvr|nd)\b/.test(title)) {
    return { category: "camera" };
  }
  if (/\bvtx\b|video transmitter/.test(title) && !/\b(antenna|mount|plate|adapter|cable|case|cover|bracket|fan|heatsink|digital|o3|o4|avatar|walksnail|hdzero|vista|link|hd|receiver|vrx|goggles?)\b/.test(title)) {
    return { category: "vtx" };
  }

  return { category: null, why: "not a build part" };
}
