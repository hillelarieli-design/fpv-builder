import { FRAME_SIZE_LABELS, type CellCount, type FrameSizeClass } from "@/types/taxonomy";
import type { ProductListing } from "@/types/product";
import { KV_RANGE_BY_FRAME_AND_CELL } from "@/lib/compatibility/lookupTables";

/**
 * INTERFACE CONTRACTS — how this app guarantees every part fits every other part.
 *
 * Two FPV parts are compatible when their physical and electrical interfaces match: the stack's
 * hole pattern is one the frame drills, the camera is as wide as the frame's camera cage, the
 * motor shaft is the bore the prop is cut for, the battery plug is the plug the ESC lead ends in.
 * Those are facts about each product, published by its maker. So:
 *
 *   1. Every product carries a SPEC SHEET of exactly those interfaces, each read from a source
 *      page recorded with it. The types below make every interface field required: a product
 *      whose page does not publish one cannot be written down at all — the compiler refuses it.
 *      "Unknown" is not a value this module can hold.
 *
 *   2. Compatibility is a set of PAIRWISE RULES on those sheets. Exact comparisons, each with
 *      the reason it gives when it fails. No rule abstains.
 *
 *   3. A product is OFFERED at a step only if it passes every rule against every part already
 *      chosen AND a complete build can still be finished from there (`completable`). So no pick
 *      can strand the builder on a later step with nothing that fits.
 *
 * The previous system judged each part against the BUILD (its size class) rather than against
 * the other parts, and let through any listing whose title did not state a spec. No frame title
 * in the catalogue states its camera width or stack holes, so it could never actually know.
 */

// ── Interface vocabulary ────────────────────────────────────────────────────────────────────

/** Centre-to-centre mounting hole spacing, in mm. */
export type HoleSpacing = "30.5x30.5" | "26x26" | "25.5x25.5" | "20x20" | "16x16" | "19x19" | "12x12" | "9x9";

/**
 * A mounting pattern is spacing AND screw thread. The spacing alone is not enough: a 20x20 board
 * drilled for M2 cannot take the M3 screws of a frame drilled 20x20 M3. Makers publish both —
 * FlyFishRC's VD5 lists "20mm*20mm/30.5mm*30.5mm(M3)" for the stack and "20mm*20mm/25.5mm*25.5mm
 * (M2)" for the VTX — so a frame can take a 20x20 VTX and still refuse a 20x20 stack of the
 * other thread.
 */
export type HolePattern = `${HoleSpacing} ${Thread}` | WhoopMotorPattern;

/**
 * Screw threads. M1.4 is the whoop thread: BetaFPV's 1S whoop boards ship "M1.4*5 Self-tapping
 * Screws" and its whoop motors bolt on with "3*M1.4" screws.
 */
export type Thread = "M1.4" | "M2" | "M3";

/**
 * The 1S whoop motor mount, which is not a square at all: three M1.4 screws on a 6.6mm circle.
 * BetaFPV's Meteor65 Pro II frame is drilled "3-M1.4-φ6.6mm" and its 0802 motors are "3*M1.4 EQS
 * Ø6.6mm". A whoop motor cannot bolt to a square 9x9 pattern, nor a 9x9 motor to a whoop arm.
 */
export type WhoopMotorPattern = "3-hole ø6.6 M1.4";

/**
 * Motor shaft, which is the prop bore. 5" and 7" motors use a 5mm shaft with an M5 prop nut;
 * small motors use a plain 1.5mm or 2mm shaft and a T-mount or press-fit prop.
 */
export type Shaft = "M5" | "2mm" | "1.5mm" | "1mm";

export type Connector = "XT60" | "XT30" | "XT90" | "EC5" | "PH2.0" | "BT2.0";

/** A video link. Goggles and air units only work within one of these. */
export type VideoLink = "analog" | "dji_o3" | "dji_o4" | "dji_o4_pro" | "walksnail" | "hdzero";

/**
 * A radio control link. A receiver works with a radio only if both speak the same one.
 *
 * DJI's FPV remotes are their own links, one per remote, because they work differently from every
 * other radio: there is no separate receiver — the DJI air unit is the receiver — and DJI pairs
 * each remote with particular goggles. Its O4 spec page lists "DJI Goggles 3 + DJI FPV Remote
 * Controller 3", "DJI Goggles N3 + DJI FPV Remote Controller 3" and "DJI Goggles 2/ Goggles
 * Integra + DJI FPV Remote Controller 2".
 */
export type RadioLink = "elrs_2_4" | "elrs_900" | "crossfire" | "frsky_d16" | "flysky_afhds" | "dji_rc2" | "dji_rc3";

const DJI_REMOTES: ReadonlySet<RadioLink> = new Set<RadioLink>(["dji_rc2", "dji_rc3"]);

/** A DJI FPV remote: flies through a DJI air unit, with no receiver of its own. */
export const isDjiRemote = (link: RadioLink | undefined): boolean => Boolean(link && DJI_REMOTES.has(link));

/** Links as a builder reads them, for every reason shown on screen. */
export const LINK_LABELS: Record<VideoLink | RadioLink, string> = {
  analog: "analog",
  dji_o3: "DJI O3",
  dji_o4: "DJI O4",
  dji_o4_pro: "DJI O4 Pro",
  walksnail: "Walksnail",
  hdzero: "HDZero",
  elrs_2_4: "ExpressLRS 2.4GHz",
  elrs_900: "ExpressLRS 900MHz",
  crossfire: "Crossfire",
  frsky_d16: "FrSky D16",
  flysky_afhds: "FlySky AFHDS 2A",
  dji_rc2: "DJI FPV Remote Controller 2",
  dji_rc3: "DJI FPV Remote Controller 3",
};

const label = (links: readonly (VideoLink | RadioLink)[]) => links.map((l) => LINK_LABELS[l]).join(" / ");

/** A build's video answer as a builder reads it. */
const VIDEO_LABELS: Record<"analog" | "dji" | "walksnail" | "hdzero" | "none", string> = {
  analog: "analog",
  dji: "DJI digital",
  walksnail: "Walksnail digital",
  hdzero: "HDZero digital",
  none: "line of sight",
};

/** Inclusive cell-count range, e.g. [4, 6] for 4S–6S. */
export type CellRange = readonly [number, number];

/** Where a spec sheet's facts came from: the page, and what it says, word for word. */
export interface Source {
  url: string;
  says: string[];
}

// ── Spec sheets ─────────────────────────────────────────────────────────────────────────────

interface Sheet<C extends string> {
  category: C;
  id: string;
  brand: string;
  model: string;
  /** Every fact below must be traceable to one of these. */
  sources: Source[];
  /** The offer to buy it. Null when the product is verified but no listing was found. */
  listing: ProductListing | null;
  /**
   * Set when the sheet was read from a shop's product page by the catalogue harvest
   * (scripts/harvest/) rather than checked by hand: which shop, and every fact that rests on an
   * industry standard instead of the page's own words. Absent on hand-verified sheets.
   */
  origin?: { shop: string; assumed: string[] };
  /** The same product at other shops that ship globally, cheapest first. */
  alsoAt?: ProductListing[];
  /**
   * Other build parts that come in the box: a radio sold with a receiver, goggles sold with a camera
   * and VTX. A part that comes with something the build already has is refused (it would be bought
   * twice); a receiver that comes with the radio, speaking a stated link, means no receiver to buy.
   */
  includes?: Included[];
}

/** A build part that comes in the box with another. `link` is the receiver's link, when it is one. */
export interface Included {
  category: ContractCategory;
  name: string;
  link?: RadioLink;
}

export interface FrameSheet extends Sheet<"frame"> {
  frameClass: FrameSizeClass;
  /** Motor mount patterns the arms are drilled for. */
  motorMount: HolePattern[];
  /** Stack (FC/ESC) patterns the centre plate is drilled for. */
  stackMount: HolePattern[];
  /**
   * A separate mount for an analog VTX, where the frame has one. Empty when it does not — a VTX
   * then has to stack on the FC standoffs, so it must match `stackMount` instead.
   */
  vtxMount: HolePattern[];
  /** Camera widths the camera cage takes, in mm. */
  cameraWidthMm: number[];
  /**
   * Cameras the maker pairs with this frame by name, where the camera sits in a canopy rather than
   * a cage of a stated width — a 1S whoop's camera clips into a plastic canopy whose fit is given
   * as a list of cameras, not a millimetre figure. Absent for frames with an ordinary cage.
   */
  namedCameras?: string[];
  /**
   * Boards the maker builds this frame with, by part id. BetaFPV's Meteor75 Pro frame page says
   * "26*26mm" and its Matrix 1S 3IN1 HD board says "25.5mm x 25.5mm", yet BetaFPV's own Meteor75
   * Pro O4 is exactly that frame with that board — a whoop's soft standoffs take both. The maker's
   * own build is the evidence, so these fit; any other board still has to match the holes.
   */
  namedBoards?: string[];
  /** Largest prop the arms clear, in inches. */
  maxPropInch: number;
  /**
   * Digital air units this frame mounts. `included: true` means the mount ships with the frame;
   * false means it fits only with a separately sold bracket.
   */
  airUnits: Array<{ link: VideoLink; included: boolean; /** The separately sold mount, in src/data/directListings.ts, when not included. */ mountListingId?: string }>;
}

export interface MotorSheet extends Sheet<"motor"> {
  mount: HolePattern;
  shaft: Shaft;
  kv: number;
  stator: string;
  cells: CellRange;
  /** Peak current per motor, as the maker rates it. */
  maxCurrentA: number;
  /** How many motors the listing contains. A quad needs 4. */
  setOf: number;
}

export interface PropSheet extends Sheet<"props"> {
  diameterInch: number;
  hub: Shaft;
  blades: number;
}

export interface StackSheet extends Sheet<"aio_fc_esc"> {
  mount: HolePattern;
  /** Continuous ESC current per motor. */
  escContinuousA: number;
  cells: CellRange;
  /**
   * A battery lead fitted at the factory, when the maker says one is. This is the ONE optional
   * interface field, and deliberately so: a 4-in-1 ESC's battery input is a pair of solder pads,
   * and the builder fits the build's connector to them. A stack that does not ship a lead is not
   * "unknown" — it takes whatever plug the build uses. One that does ship a lead must match it.
   */
  batteryLead?: Connector;
  /**
   * Parts the board already is. A 1S whoop board is FC, ESC, receiver and analog VTX in one —
   * BetaFPV's Matrix 5IN1 II "Combines FC, ESC, OSD, Serial ELRS 2.4GHz RX, and a 5.8G 400m VTX".
   * The build then has no separate receiver or VTX to buy; buying one would be money for a part
   * with nowhere to plug in. Absent for an ordinary stack.
   */
  builtIn?: { rx?: RadioLink; vtx?: "analog" };
}

/** The categories a chosen part already covers, so the build has no separate one to buy. */
export function coveredCategories(chosen: readonly AnySheet[]): Set<ContractCategory> {
  return new Set(notNeeded(chosen).map((n) => n.category));
}

/** A part the build does not buy, the part that makes it unnecessary, and why — said beside the build. */
export interface NotNeeded {
  category: ContractCategory;
  by: AnySheet;
  reason: string;
}

/**
 * What the chosen parts already are or already include, so nothing is bought twice:
 *   - a whoop board with a receiver or analog VTX built in;
 *   - a DJI FPV remote, which flies through the DJI air unit — the air unit is its receiver;
 *   - a radio that comes with a receiver speaking one of its links.
 */
export function notNeeded(chosen: readonly AnySheet[]): NotNeeded[] {
  const out: NotNeeded[] = [];
  const add = (category: ContractCategory, by: AnySheet, reason: string) => {
    if (!out.some((n) => n.category === category)) out.push({ category, by, reason });
  };
  const a = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");
  // The radio first: with a DJI remote, a board's own ELRS receiver goes unused — the remote is why.
  const ordered = [...chosen.filter((p) => p.category === "radio"), ...chosen.filter((p) => p.category !== "radio")];
  for (const p of ordered) {
    if (p.category === "aio_fc_esc" && p.builtIn?.rx) add("rx", p, `${p.model} has ${a(LINK_LABELS[p.builtIn.rx])} ${LINK_LABELS[p.builtIn.rx]} receiver built in`);
    if (p.category === "aio_fc_esc" && p.builtIn?.vtx) add("vtx", p, `${p.model} has an analog VTX built in`);
    if (p.category === "vtx_cam_combo") add("vtx", p, `${p.model} is the camera and the video transmitter in one`);
    if (p.category === "radio" && p.links.some((l) => isDjiRemote(l))) add("rx", p, `${p.model} flies through the DJI air unit, which is its receiver`);
    if (p.category === "radio") {
      const rx = p.includes?.find((i) => i.category === "rx" && i.link && p.links.includes(i.link));
      if (rx) add("rx", p, `${p.model} comes with a ${rx.name}`);
    }
  }
  return out;
}

export interface CameraSheet extends Sheet<"camera"> {
  link: "analog";
  widthMm: number;
}

export interface VtxSheet extends Sheet<"vtx"> {
  link: "analog";
  /**
   * Every pattern it can be mounted on. Small VTXs ship with adapter plates: HGLRC's Zeus nano
   * lists "16X16/25.5X25.5mm.M2 20X20mm.M3" — three patterns, and the thread differs between them.
   */
  mounts: HolePattern[];
}

export interface AirUnitSheet extends Sheet<"vtx_cam_combo"> {
  link: Exclude<VideoLink, "analog">;
  cells: CellRange;
  /** Camera module width, in mm — it has to fit the frame's camera cage. */
  cameraWidthMm: number;
  /**
   * Patterns the transmitter board screws onto, where the maker publishes them. Empty when they do
   * not — DJI gives the O4 Pro's module size but not its hole pattern — and then the air unit fits
   * only a frame that names it.
   */
  boardMounts: HolePattern[];
  /** DJI remotes this air unit acts as the receiver for. Empty for systems with no remote of their own. */
  controlLinks: RadioLink[];
}

export interface ReceiverSheet extends Sheet<"rx"> {
  link: RadioLink;
}

export interface BatterySheet extends Sheet<"battery"> {
  cells: number;
  connector: Connector;
  mah: number;
  /** Continuous discharge rating, as printed on the pack. Not a fit rule — it ranks packs for performance. */
  dischargeC: number;
}

export interface RadioSheet extends Sheet<"radio"> {
  links: RadioLink[];
}

export interface GogglesSheet extends Sheet<"goggles"> {
  links: VideoLink[];
  /** The DJI remotes DJI pairs these goggles with. Empty for goggles outside DJI's system. */
  remotes: RadioLink[];
}

export type AnySheet =
  | FrameSheet
  | MotorSheet
  | PropSheet
  | StackSheet
  | CameraSheet
  | VtxSheet
  | AirUnitSheet
  | ReceiverSheet
  | BatterySheet
  | RadioSheet
  | GogglesSheet;

export type ContractCategory = AnySheet["category"];

// ── The build's own answers ─────────────────────────────────────────────────────────────────

export interface BuildTarget {
  frameClass: FrameSizeClass;
  cells: CellCount;
  /** "analog" takes a camera + VTX; a digital family takes one air unit; "none" is line of sight. */
  video: "analog" | "dji" | "walksnail" | "hdzero" | "none";
  /** The radio link the builder already owns, if any. */
  ownedRadio?: RadioLink;
  /** The video links the builder's own goggles show, if they own goggles. */
  ownedGoggles?: VideoLink[];
  /** The DJI remotes the builder's own goggles pair with, when they own DJI goggles. */
  ownedGoggleRemotes?: RadioLink[];
}

const cellsOf = (c: CellCount) => Number(c.replace("S", ""));

/**
 * The battery plug each airframe class is built around. A 4-in-1 ESC has solder pads, so the
 * plug is a build standard rather than a property of the stack: 5" and 7" frames are cut for
 * an XT60 (FlyFishRC's VD5: "XT60 plug cutout on the top plate"), small quads use XT30, and 1S
 * whoops use the BT2.0 plug their AIO boards are fitted with.
 */
export const BATTERY_CONNECTOR_BY_CLASS: Record<FrameSizeClass, Connector> = {
  freestyle_5: "XT60",
  long_range_7: "XT60",
  toothpick_3: "XT30",
  cinewhoop: "XT30",
  whoop: "BT2.0",
};

/**
 * The battery capacity each airframe carries. A plug and a cell count are not enough once the
 * catalogue holds every pack a shop sells: a 6S XT60 8000mAh Li-ion fits a 5" stack's plug and
 * cells, and no 5" can lift it. Every hand-verified build sits inside these (whoop 480mAh, 3" and
 * cinewhoop 650–850, 5" 1300–1550, 7" 1300–1500); 7" runs to 6000 for 21700 Li-ion long-range packs.
 */
export const BATTERY_MAH_BY_CLASS: Record<FrameSizeClass, readonly [number, number]> = {
  whoop: [250, 700],
  toothpick_3: [300, 900],
  cinewhoop: [300, 1300],
  freestyle_5: [850, 1800],
  long_range_7: [1300, 6000],
};

/**
 * Motor size by airframe, as the first two digits of the stator (a 2207 is 22mm across). A 2207
 * bolts onto a 7" arm's 16x16 holes and can sit inside the 7" KV band, and still cannot swing 7"
 * props; an 0802 cannot lift a cinewhoop. Every hand-verified motor sits inside these.
 */
export const MOTOR_STATOR_BY_CLASS: Record<FrameSizeClass, readonly [number, number]> = {
  whoop: [6, 12],
  toothpick_3: [11, 16],
  cinewhoop: [11, 20],
  freestyle_5: [21, 25],
  long_range_7: [25, 30],
};

const inRange = (n: number, [lo, hi]: CellRange) => n >= lo && n <= hi;

const DJI_LINKS: ReadonlySet<VideoLink> = new Set<VideoLink>(["dji_o3", "dji_o4", "dji_o4_pro"]);

export function linkFamily(link: VideoLink): BuildTarget["video"] {
  if (link === "analog") return "analog";
  if (DJI_LINKS.has(link)) return "dji";
  return link === "walksnail" ? "walksnail" : "hdzero";
}

// ── Verdicts ────────────────────────────────────────────────────────────────────────────────

export type Verdict = { ok: true } | { ok: false; reason: string };

const OK: Verdict = { ok: true };
const no = (reason: string): Verdict => ({ ok: false, reason });

// ── Unary rules: a product against the build's own answers ──────────────────────────────────

/**
 * Whether the gear the builder already owns can share a build at all, before any part is chosen.
 * A DJI FPV remote flies only through a DJI air unit, and DJI pairs each remote with particular
 * goggles — so a DJI remote with any other goggles, or on an analog or line-of-sight build, has no
 * build to be part of.
 */
export function ownedGearConflict(t: Pick<BuildTarget, "ownedRadio" | "ownedGoggles" | "ownedGoggleRemotes" | "video">): string | null {
  if (!isDjiRemote(t.ownedRadio)) return null;
  if (t.ownedGoggles && !t.ownedGoggles.some((l) => DJI_LINKS.has(l))) {
    return "A DJI FPV remote only flies through a DJI air unit, and only DJI goggles can show one";
  }
  if (t.ownedGoggleRemotes && !t.ownedGoggleRemotes.includes(t.ownedRadio!)) {
    return "DJI pairs the FPV Remote Controller 2 with Goggles 2 / Integra, and the Remote Controller 3 with Goggles 3 / N3";
  }
  if (t.video !== "dji") return "A DJI FPV remote only flies through a DJI air unit, so this build needs DJI digital video";
  return null;
}

export function fitsTarget(p: AnySheet, t: BuildTarget): Verdict {
  const conflict = ownedGearConflict(t);
  if (conflict) return no(conflict);
  const cells = cellsOf(t.cells);
  switch (p.category) {
    case "frame":
      return p.frameClass === t.frameClass ? OK : no(`${p.model} is a ${FRAME_SIZE_LABELS[p.frameClass]} frame, the build is ${FRAME_SIZE_LABELS[t.frameClass]}`);
    case "motor": {
      if (p.setOf !== 4) return no(`${p.model} is sold as ${p.setOf}, a quad needs a set of 4`);
      if (!inRange(cells, p.cells)) return no(`${p.model} is rated ${p.cells[0]}–${p.cells[1]}S, the build is ${t.cells}`);
      // Electrically a 6S motor runs on 4S; it just spins far too slowly to fly the airframe
      // properly. The KV band is what makes a motor right for the voltage, not merely survivable.
      const band = KV_RANGE_BY_FRAME_AND_CELL[t.frameClass]?.[t.cells];
      if (band && (p.kv < band.min || p.kv > band.max)) {
        return no(`${p.model} is ${p.kv}KV, a ${FRAME_SIZE_LABELS[t.frameClass]} on ${t.cells} needs ${band.min}–${band.max}KV`);
      }
      const [smin, smax] = MOTOR_STATOR_BY_CLASS[t.frameClass];
      const stator = Number(p.stator.slice(0, 2));
      if (!(stator >= smin && stator <= smax)) {
        return no(`${p.model} is a ${p.stator} motor; a ${FRAME_SIZE_LABELS[t.frameClass]} takes ${String(smin).padStart(2, "0")}xx–${smax}xx motors`);
      }
      return OK;
    }
    case "aio_fc_esc": {
      if (!inRange(cells, p.cells)) return no(`${p.model} is rated ${p.cells[0]}–${p.cells[1]}S, the build is ${t.cells}`);
      const rx = p.builtIn?.rx;
      if (rx && t.ownedRadio && !isDjiRemote(t.ownedRadio) && t.ownedRadio !== rx) {
        return no(`${p.model} has a ${LINK_LABELS[rx]} receiver built in, your radio is ${LINK_LABELS[t.ownedRadio]}`);
      }
      if (p.builtIn?.vtx) {
        // A board with an analog VTX built in has no use on a digital build — the VTX is the one
        // already soldered to it, not an air unit.
        if (t.video !== "analog" && t.video !== "none") {
          return no(`${p.model} has an analog VTX built in, the build is ${VIDEO_LABELS[t.video]}`);
        }
        if (t.video === "analog" && t.ownedGoggles && !t.ownedGoggles.includes("analog")) {
          return no("your goggles cannot show analog");
        }
      }
      return OK;
    }
    case "battery": {
      if (p.cells !== cells) return no(`${p.model} is ${p.cells}S, the build is ${t.cells}`);
      const [lo, hi] = BATTERY_MAH_BY_CLASS[t.frameClass];
      if (p.mah < lo || p.mah > hi) return no(`${p.model} is ${p.mah}mAh; a ${FRAME_SIZE_LABELS[t.frameClass]} carries ${lo}–${hi}mAh`);
      const plug = BATTERY_CONNECTOR_BY_CLASS[t.frameClass];
      return p.connector === plug ? OK : no(`${p.model} has an ${p.connector} plug, a ${FRAME_SIZE_LABELS[t.frameClass]} build uses ${plug}`);
    }
    case "vtx_cam_combo":
      if (t.video === "analog" || t.video === "none") return no("this build has no digital video");
      if (linkFamily(p.link) !== t.video) return no(`${p.model} is ${LINK_LABELS[p.link]}, the build is ${VIDEO_LABELS[t.video]}`);
      if (!inRange(cells, p.cells)) return no(`${p.model} takes ${p.cells[0]}–${p.cells[1]}S, the build is ${t.cells}`);
      if (t.ownedGoggles && !t.ownedGoggles.includes(p.link)) return no(`your goggles cannot show ${LINK_LABELS[p.link]}`);
      if (isDjiRemote(t.ownedRadio) && !p.controlLinks.includes(t.ownedRadio!)) {
        return no(`${p.model} does not work with your DJI remote`);
      }
      return OK;
    case "camera":
    case "vtx":
      if (t.video !== "analog") return no("this build has no analog video");
      if (t.ownedGoggles && !t.ownedGoggles.includes("analog")) return no("your goggles cannot show analog");
      return OK;
    case "rx":
      if (isDjiRemote(t.ownedRadio)) return no("Your DJI remote uses the air unit as its receiver");
      return !t.ownedRadio || t.ownedRadio === p.link
        ? OK
        : no(`${p.model} is ${LINK_LABELS[p.link]}, your radio is ${LINK_LABELS[t.ownedRadio]}`);
    case "radio":
    case "goggles":
    case "props":
      return OK;
  }
}

// ── Pairwise rules: one product against another ─────────────────────────────────────────────

type Pair = [AnySheet, AnySheet];

/** Finds the pair in either order, so each rule is written once. */
function as<A extends AnySheet, B extends AnySheet>(
  [x, y]: Pair,
  a: A["category"],
  b: B["category"]
): [A, B] | null {
  if (x.category === a && y.category === b) return [x as A, y as B];
  if (x.category === b && y.category === a) return [y as A, x as B];
  return null;
}

/**
 * Every interface two parts share, checked. Parts that share none are compatible by definition —
 * a receiver and a propeller have nothing to agree on.
 */
export function pairVerdict(x: AnySheet, y: AnySheet): Verdict {
  const pair: Pair = [x, y];

  // A part that comes with one of the other's kind in its box: the build would pay for it twice.
  for (const [a, b] of [[x, y], [y, x]] as const) {
    const dup = a.includes?.find((i) => i.category === b.category);
    if (dup) return no(`${a.model} comes with its own ${dup.name} — the build already has ${b.model}`);
  }

  const fm = as<FrameSheet, MotorSheet>(pair, "frame", "motor");
  if (fm) {
    const [f, mo] = fm;
    return f.motorMount.includes(mo.mount)
      ? OK
      : no(`${mo.model} mounts ${mo.mount}, ${f.model}'s arms take ${f.motorMount.join(" / ")}`);
  }
  const fp = as<FrameSheet, PropSheet>(pair, "frame", "props");
  if (fp) {
    const [f, pr] = fp;
    if (pr.diameterInch > f.maxPropInch) return no(`${pr.diameterInch}" props hit ${f.model}'s arms (max ${f.maxPropInch}")`);
    if (pr.diameterInch < f.maxPropInch * 0.85) {
      return no(`${pr.diameterInch}" props are too small for ${f.model} (built for ${f.maxPropInch}")`);
    }
    return OK;
  }
  const mp = as<MotorSheet, PropSheet>(pair, "motor", "props");
  if (mp) {
    const [mo, pr] = mp;
    return mo.shaft === pr.hub ? OK : no(`${pr.model} has a ${pr.hub} hub, ${mo.model} has a ${mo.shaft} shaft`);
  }
  const fs = as<FrameSheet, StackSheet>(pair, "frame", "aio_fc_esc");
  if (fs) {
    const [f, s] = fs;
    if (f.namedBoards?.includes(s.id)) return OK;
    return f.stackMount.includes(s.mount) ? OK : no(`${s.model} is ${s.mount}, ${f.model} is drilled ${f.stackMount.join(" / ")}`);
  }
  const sm = as<StackSheet, MotorSheet>(pair, "aio_fc_esc", "motor");
  if (sm) {
    const [s, mo] = sm;
    return s.escContinuousA >= mo.maxCurrentA
      ? OK
      : no(`${s.model}'s ${s.escContinuousA}A ESC is below ${mo.model}'s ${mo.maxCurrentA}A peak`);
  }
  const sb = as<StackSheet, BatterySheet>(pair, "aio_fc_esc", "battery");
  if (sb) {
    const [s, b] = sb;
    if (!inRange(b.cells, s.cells)) return no(`${s.model} is rated ${s.cells[0]}–${s.cells[1]}S, ${b.model} is ${b.cells}S`);
    if (s.batteryLead && s.batteryLead !== b.connector) {
      return no(`${b.model} has an ${b.connector} plug, ${s.model} ships with an ${s.batteryLead} lead`);
    }
    return OK;
  }
  const mb = as<MotorSheet, BatterySheet>(pair, "motor", "battery");
  if (mb) {
    const [mo, b] = mb;
    return inRange(b.cells, mo.cells) ? OK : no(`${mo.model} is rated ${mo.cells[0]}–${mo.cells[1]}S, ${b.model} is ${b.cells}S`);
  }
  const fc = as<FrameSheet, CameraSheet>(pair, "frame", "camera");
  if (fc) {
    const [f, c] = fc;
    if (f.namedCameras) {
      return f.namedCameras.includes(c.id) ? OK : no(`${f.model}'s canopy takes only the cameras its maker names, not ${c.model}`);
    }
    return f.cameraWidthMm.includes(c.widthMm)
      ? OK
      : no(`${c.model} is ${c.widthMm}mm wide, ${f.model}'s cage takes ${f.cameraWidthMm.join(" / ")}mm`);
  }
  // A board that is already the receiver or the VTX: there is nothing for a second one to plug into.
  const sr = as<StackSheet, ReceiverSheet>(pair, "aio_fc_esc", "rx");
  if (sr) {
    const [s] = sr;
    return s.builtIn?.rx ? no(`${s.model} has a ${LINK_LABELS[s.builtIn.rx]} receiver built in — no separate receiver needed`) : OK;
  }
  const sv = as<StackSheet, VtxSheet>(pair, "aio_fc_esc", "vtx");
  if (sv) {
    const [s] = sv;
    return s.builtIn?.vtx ? no(`${s.model} has an analog VTX built in — no separate VTX needed`) : OK;
  }
  const rs = as<RadioSheet, StackSheet>(pair, "radio", "aio_fc_esc");
  if (rs) {
    const [r, s] = rs;
    const rx = s.builtIn?.rx;
    if (!rx || r.links.some((l) => isDjiRemote(l))) return OK;
    return r.links.includes(rx) ? OK : no(`${s.model}'s built-in receiver speaks ${LINK_LABELS[rx]}, ${r.model} speaks ${label(r.links)}`);
  }
  const gs = as<GogglesSheet, StackSheet>(pair, "goggles", "aio_fc_esc");
  if (gs) {
    const [g, s] = gs;
    if (!s.builtIn?.vtx) return OK;
    return g.links.includes("analog") ? OK : no(`${g.model} cannot show the analog feed from ${s.model}'s built-in VTX`);
  }
  const fv = as<FrameSheet, VtxSheet>(pair, "frame", "vtx");
  if (fv) {
    const [f, v] = fv;
    // On the frame's own VTX mount if it has one, otherwise stacked on the FC standoffs.
    const fits = [...f.vtxMount, ...f.stackMount];
    return v.mounts.some((m) => fits.includes(m))
      ? OK
      : no(`${v.model} mounts ${v.mounts.join(" / ")}, ${f.model} takes ${fits.join(" / ")}`);
  }
  const fa = as<FrameSheet, AirUnitSheet>(pair, "frame", "vtx_cam_combo");
  if (fa) {
    const [f, a] = fa;
    // Either the frame names this air unit, or its interfaces fit: the camera in the cage, and the
    // transmitter board on holes the frame has (its VTX mount or its stack).
    if (f.airUnits.some((u) => u.link === a.link)) return OK;
    if (a.boardMounts.length === 0) return no(`${f.model} has no mount for ${a.model}`);
    if (!f.cameraWidthMm.includes(a.cameraWidthMm)) {
      return no(`${a.model}'s camera is ${a.cameraWidthMm}mm wide, ${f.model}'s cage takes ${f.cameraWidthMm.join(" / ")}mm`);
    }
    const holes = [...f.vtxMount, ...f.stackMount];
    return a.boardMounts.some((m) => holes.includes(m))
      ? OK
      : no(`${a.model} mounts ${a.boardMounts.join(" / ")}, ${f.model} takes ${holes.join(" / ")}`);
  }
  const ra = as<RadioSheet, AirUnitSheet>(pair, "radio", "vtx_cam_combo");
  if (ra) {
    const [r, a] = ra;
    const remote = r.links.find((l) => isDjiRemote(l));
    if (!remote) return OK;
    return a.controlLinks.includes(remote) ? OK : no(`${r.model} only flies through an air unit made for it, ${a.model} is not`);
  }
  const rg = as<RadioSheet, GogglesSheet>(pair, "radio", "goggles");
  if (rg) {
    const [r, g] = rg;
    const remote = r.links.find((l) => isDjiRemote(l));
    if (!remote) return OK;
    return g.remotes.includes(remote) ? OK : no(`DJI does not pair ${r.model} with ${g.model}`);
  }
  const ab = as<AirUnitSheet, BatterySheet>(pair, "vtx_cam_combo", "battery");
  if (ab) {
    const [a, b] = ab;
    return inRange(b.cells, a.cells) ? OK : no(`${a.model} takes ${a.cells[0]}–${a.cells[1]}S, ${b.model} is ${b.cells}S`);
  }
  const rr = as<RadioSheet, ReceiverSheet>(pair, "radio", "rx");
  if (rr) {
    const [r, rx] = rr;
    if (r.links.some((l) => isDjiRemote(l))) {
      return no(`${r.model} uses the DJI air unit as its receiver, so it cannot drive the ${rx.model} on this build`);
    }
    return r.links.includes(rx.link) ? OK : no(`${rx.model} speaks ${LINK_LABELS[rx.link]}, ${r.model} speaks ${label(r.links)}`);
  }
  const ga = as<GogglesSheet, AirUnitSheet>(pair, "goggles", "vtx_cam_combo");
  if (ga) {
    const [g, a] = ga;
    return g.links.includes(a.link) ? OK : no(`${g.model} cannot show ${a.model}'s ${LINK_LABELS[a.link]} feed`);
  }
  const gv = as<GogglesSheet, VtxSheet>(pair, "goggles", "vtx") ?? as<GogglesSheet, CameraSheet>(pair, "goggles", "camera");
  if (gv) {
    const [g] = gv;
    return g.links.includes("analog") ? OK : no(`${g.model} cannot show an analog feed`);
  }
  return OK;
}

// ── The build as a sequence of decisions ────────────────────────────────────────────────────

/**
 * Which categories a complete build of this target contains, in the order the builder picks them.
 * Radio and goggles come last: they are bought on the summary when not already owned, but they
 * still have to fit, so the search below proves a compatible one exists before any earlier pick
 * is allowed to rule them all out.
 */
export function categoriesFor(t: BuildTarget): ContractCategory[] {
  const video: ContractCategory[] =
    t.video === "analog" ? ["camera", "vtx"] : t.video === "none" ? [] : ["vtx_cam_combo"];
  // The radio before the receiver: a DJI remote (or a radio that comes with a receiver) leaves no
  // receiver to choose, and the receiver has to speak the radio's link anyway.
  const radio: ContractCategory[] = t.ownedRadio ? [] : ["radio"];
  // A DJI remote's receiver is the air unit, so there is no receiver to choose.
  const rx: ContractCategory[] = isDjiRemote(t.ownedRadio) ? [] : ["rx"];
  const goggles: ContractCategory[] = !t.ownedGoggles && t.video !== "none" ? ["goggles"] : [];
  return ["frame", "motor", "props", "aio_fc_esc", ...video, "battery", ...radio, ...rx, ...goggles];
}

/** Does this product fit the target and every part already chosen? The first failure wins. */
export function fitsBuild(p: AnySheet, chosen: readonly AnySheet[], t: BuildTarget): Verdict {
  const own = fitsTarget(p, t);
  if (!own.ok) return own;
  for (const c of chosen) {
    const v = pairVerdict(p, c);
    if (!v.ok) return v;
  }
  return OK;
}

// ── Interchangeable parts ───────────────────────────────────────────────────────────────────

/**
 * Two parts with the same interface facts get the same verdict from every rule above: the rules read
 * hole patterns, threads, amps, cells and links — never a name, a price or a shop. So for the
 * question "can this build still be finished?" a hundred 6S XT60 1300mAh packs are one pack. The
 * one exception is a part a frame names by id (`namedBoards`, `namedCameras`): its id is a fact.
 */
const NOT_INTERFACE = new Set(["id", "brand", "model", "sources", "listing", "origin", "alsoAt"]);

interface PartIndex {
  /** One representative per distinct interface, per category. */
  reps: Map<ContractCategory, AnySheet[]>;
  /** The interface signature of every part in the catalogue. */
  sig: Map<AnySheet, string>;
  /** Per target: the representatives that fit the target on their own. */
  forTarget: Map<string, Map<ContractCategory, AnySheet[]>>;
}

const INDEXES = new WeakMap<readonly AnySheet[], PartIndex>();

function indexOf(db: readonly AnySheet[]): PartIndex {
  const known = INDEXES.get(db);
  if (known) return known;
  const named = new Set<string>();
  for (const p of db) if (p.category === "frame") for (const id of [...(p.namedBoards ?? []), ...(p.namedCameras ?? [])]) named.add(id);
  const sig = new Map<AnySheet, string>();
  const reps = new Map<ContractCategory, AnySheet[]>();
  const seen = new Set<string>();
  for (const p of db) {
    const facts = Object.entries(p)
      .filter(([k]) => !NOT_INTERFACE.has(k))
      .sort(([a], [b]) => a.localeCompare(b));
    const s = `${JSON.stringify(facts)}${named.has(p.id) ? `#${p.id}` : ""}`;
    sig.set(p, s);
    if (seen.has(s)) continue;
    seen.add(s);
    reps.set(p.category, [...(reps.get(p.category) ?? []), p]);
  }
  const index: PartIndex = { reps, sig, forTarget: new Map() };
  INDEXES.set(db, index);
  return index;
}

function signatureOf(index: PartIndex, p: AnySheet): string {
  const known = index.sig.get(p);
  if (known) return known;
  const facts = Object.entries(p).filter(([k]) => !NOT_INTERFACE.has(k)).sort(([a], [b]) => a.localeCompare(b));
  return `${JSON.stringify(facts)}#${p.id}`;
}

function repsFor(index: PartIndex, category: ContractCategory, t: BuildTarget): AnySheet[] {
  const key = JSON.stringify(t);
  let byCat = index.forTarget.get(key);
  if (!byCat) {
    byCat = new Map();
    index.forTarget.set(key, byCat);
  }
  let list = byCat.get(category);
  if (!list) {
    list = (index.reps.get(category) ?? []).filter((p) => fitsTarget(p, t).ok);
    byCat.set(category, list);
  }
  return list;
}

/** The categories a chosen board can make unnecessary — decided only once the board is. */
const COVERABLE: ReadonlySet<ContractCategory> = new Set<ContractCategory>(["rx", "vtx"]);

/**
 * Can the remaining categories all be filled, each with a part that fits everything else chosen?
 *
 * A depth-first search, which is what makes the guarantee whole. Checking each remaining step on
 * its own would let through a frame that has SOME camera and SOME VTX that fit it, but no camera
 * and VTX that fit it together.
 *
 * With hundreds of parts per category it searches over interfaces, not products (see PartIndex),
 * fills the most constrained category first, and gives up on a branch the moment any remaining
 * category has nothing left that fits. None of that changes the answer: the rules are pairwise, so
 * the order categories are filled in cannot change which complete builds exist — except that a
 * receiver or VTX is only decided after the board, which may already be one.
 */
export function completable(
  chosen: readonly AnySheet[],
  remaining: readonly ContractCategory[],
  db: readonly AnySheet[],
  t: BuildTarget,
  memo: Map<string, boolean> = new Map()
): boolean {
  const index = indexOf(db);
  const search = (picked: readonly AnySheet[], left: readonly ContractCategory[]): boolean => {
    const covered = coveredCategories(picked);
    const open = left.filter((c) => !covered.has(c));
    if (open.length === 0) return true;
    const key = `${picked.map((p) => signatureOf(index, p)).sort().join("|")}§${[...open].sort().join(",")}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;

    const boardOpen = open.includes("aio_fc_esc");
    const radioOpen = open.includes("radio");
    let next: ContractCategory | null = null;
    let options: AnySheet[] = [];
    for (const c of open) {
      const fits = repsFor(index, c, t).filter((p) => fitsBuild(p, picked, t).ok);
      // A receiver or VTX with nothing fitting is no dead end while the board is still open: the
      // board may be the receiver or VTX itself. Likewise the receiver while the radio is open — a
      // DJI remote, or a radio sold with a receiver, is the reason there is none to buy.
      if (boardOpen && COVERABLE.has(c)) continue;
      if (radioOpen && c === "rx") continue;
      if (fits.length === 0) {
        memo.set(key, false);
        return false;
      }
      if (next === null || fits.length < options.length) {
        next = c;
        options = fits;
      }
    }
    const rest = open.filter((c) => c !== next);
    let found = false;
    for (const p of options) {
      if (search([...picked, p], rest)) {
        found = true;
        break;
      }
    }
    memo.set(key, found);
    return found;
  };
  return search(chosen, remaining);
}

export interface Offer<P extends AnySheet = AnySheet> {
  product: P;
  /** Null when it can be picked; otherwise why not, in words the builder can act on. */
  blocked: string | null;
}

/**
 * Everything in `category`, each marked whether it can be picked now.
 *
 * Pickable only when it fits the build and every chosen part, AND a complete build still exists
 * with it in. The second condition is what stops a dead end: a frame that nothing on the camera
 * step fits is never offered on the frame step.
 */
export function offersFor(
  category: ContractCategory,
  chosen: readonly AnySheet[],
  db: readonly AnySheet[],
  t: BuildTarget
): Offer[] {
  const order = categoriesFor(t);
  const others = chosen.filter((p) => p.category !== category);
  const remaining = order.filter((c) => c !== category && !others.some((p) => p.category === c));
  const memo = new Map<string, boolean>();
  return db
    .filter((p) => p.category === category)
    .map((product) => {
      // A part that makes another unnecessary — a DJI remote and the receiver already chosen — is
      // judged without it: choosing it lets that part go (revalidateContracts says so), it doesn't
      // collide with it.
      const freed = new Set(notNeeded([product]).map((n) => n.category));
      const mine = freed.size ? others.filter((p) => !freed.has(p.category)) : others;
      const left = freed.size ? order.filter((c) => c !== category && !mine.some((p) => p.category === c)) : remaining;
      const fit = fitsBuild(product, mine, t);
      if (!fit.ok) return { product, blocked: fit.reason };
      if (!completable([...mine, product], left, db, t, memo)) {
        return { product, blocked: "Nothing on a later step fits this together with what you already chose" };
      }
      return { product, blocked: null };
    });
}

/** Every complete build the catalogue can produce for this target — for the proof, not the UI. */
export function* everyBuild(db: readonly AnySheet[], t: BuildTarget): Generator<AnySheet[]> {
  const order = categoriesFor(t);
  function* walk(chosen: AnySheet[], i: number): Generator<AnySheet[]> {
    if (i === order.length) {
      yield chosen;
      return;
    }
    if (coveredCategories(chosen).has(order[i])) {
      yield* walk(chosen, i + 1);
      return;
    }
    for (const p of db) {
      if (p.category === order[i] && fitsBuild(p, chosen, t).ok) yield* walk([...chosen, p], i + 1);
    }
  }
  yield* walk([], 0);
}
