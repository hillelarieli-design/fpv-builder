import type {
  AirUnitSheet,
  AnySheet,
  CameraSheet,
  CellRange,
  Connector,
  ContractCategory,
  FrameSheet,
  GogglesSheet,
  HolePattern,
  MotorSheet,
  PropSheet,
  RadioLink,
  RadioSheet,
  ReceiverSheet,
  StackSheet,
  VideoLink,
  VtxSheet,
  BatterySheet,
} from "@/lib/compat/contracts";
import type { FrameSizeClass } from "@/types/taxonomy";
import type { ShopProduct } from "./classify";
import {
  ampValues,
  batteryCells,
  bladeCount,
  cameraWidths,
  cellRange,
  connectorValue,
  dischargeC,
  holePatterns,
  inchValues,
  kvValues,
  mahValue,
  boardScrewThread,
  circlePattern,
  propInchNear,
  propMmToInch,
  radioLinks,
  shaftValue,
  spacings,
  videoLinks,
  type ReadPattern,
} from "./parse";
import { htmlToLines, norm } from "./text";

/**
 * SPEC SHEETS FROM SHOP PAGES. One shop product (or one version of it — "1950KV", "XT30") in, a
 * contract spec sheet out, with every fact paired with the line of the page it was read from. A
 * fact no line states is MISSING, and a sheet with a missing fact is not a part the app can offer:
 * the contract engine has no "unknown", and neither does this.
 *
 * Two kinds of fact are not word-for-word, and each is recorded as such in `assumed`:
 *   - a hole pattern's thread taken from the industry standard for that spacing (parse.ts);
 *   - a frame's class, which is read from the prop size it takes.
 */

export interface PageContext {
  product: ShopProduct;
  url: string;
  title: string;
  lines: string[];
}

export function pageContext(product: ShopProduct, host: string): PageContext {
  return {
    product,
    url: `https://${host}/products/${product.handle}`,
    title: product.title.replace(/\s+-\s+(choose|select|pick)\b.*$/i, "").trim(),
    lines: htmlToLines(product.body_html),
  };
}

/** What one version of a product changes: read from the version's own name ("2450KV / Set of 4"). */
export interface VersionFacts {
  label: string;
  kv?: number;
  cells?: number;
  mah?: number;
  connector?: Connector;
  links?: RadioLink[];
  video?: VideoLink[];
  setOf?: number;
  /** A version that is not the part at all — a spare bracket, "frame only" of a kit sold with motors… */
  notThePart?: boolean;
  /** What this version adds in the box ("+ Moonlight Kit", "with Kit V2"): a different thing to buy. */
  bundle?: string;
  /**
   * The version names itself HD or digital without naming a system this app knows — BetaFPV's
   * "VR04 HD" beside the analog "VR04". It is its own version, and its video can't be told.
   */
  unnamedDigital?: boolean;
}

export function versionFacts(label: string): VersionFacts {
  const n = norm(label);
  const kv = kvValues(label);
  const links = radioLinks(label.replace(/\belrs\b(?!.*(?:915|900|868))/i, "ELRS 2.4G"));
  const video = videoLinks(label).filter((l) => l !== "analog");
  const set = setFromText(label);
  return {
    label,
    kv: kv.length === 1 ? kv[0] : undefined,
    cells: batteryCells(label) ?? undefined,
    mah: mahValue(label) ?? undefined,
    connector: connectorValue(label) ?? undefined,
    links: /elrs|crossfire|frsky|flysky|4in1|4-in-1|cc2500|multi|futaba|s-fhss|dsm|spektrum/i.test(label) ? links : undefined,
    video: video.length ? video : undefined,
    setOf: set ?? undefined,
    notThePart: /\b(bracket only|spare|replacement|parts? only|screws?|canopy only|duct only|arms?)\b/.test(n),
    bundle: n.match(/(?:\+|\bwith\b)\s*([^/|()]*\b(?:kit|combo|camera|vtx|receiver|air unit)\b[^/|()]*)/)?.[1]?.trim(),
    unnamedDigital: video.length === 0 && /\b(hd|digital|vista|draco)\b/.test(n),
  };
}

function setFromText(s: string): number | null {
  const n = norm(s);
  if (/(set of|pack of|\bx)\s*4\b|(?<![\d.])4\s*(?:pcs|pieces|pc|-?pack|x\b|motors)|quad set|\(4\)|4\s*-?\s*set/.test(n)) return 4;
  if (/(set of|pack of)\s*2\b|(?<![\d.])2\s*(?:pcs|pieces|-?pack)\b/.test(n)) return 2;
  if (/\b(single|each|1\s*pcs?|1\s*piece|1\s*x\b|one motor|\(1\))\b/.test(n)) return 1;
  return null;
}

// ── Reading facts off the page ──────────────────────────────────────────────────────────────

export interface Fact<T> {
  value: T;
  /** The line of the page that states it, word for word. */
  quote: string;
  /** The page it is on, when not this product's own page — another shop's page of the same product. */
  url?: string;
}

interface Reader {
  facts: Record<string, Fact<unknown>>;
  missing: string[];
  assumed: string[];
}

/** A spec-table line — "Label: value", "Label | value", or short — rather than a marketing sentence. */
const isSpecLine = (l: string) => l.length <= 110 || /^[^.:|]{2,45}[:|：]/.test(l);

/**
 * The first line carrying `label` from which `parse` reads a value. The title is read first, then
 * spec-table lines, and only then sentences of prose — a number in a sales paragraph is a weaker
 * witness than the same number in the spec table.
 */
function find<T>(ctx: PageContext, label: RegExp, parse: (line: string) => T | null | undefined, opts: { not?: RegExp; title?: boolean } = {}): Fact<T> | null {
  const body = [...ctx.lines.filter(isSpecLine), ...ctx.lines.filter((l) => !isSpecLine(l))];
  const lines = opts.title === false ? body : [ctx.title, ...body];
  for (const line of lines) {
    const n = norm(line);
    if (!label.test(n) || (opts.not && opts.not.test(n))) continue;
    const value = parse(line);
    if (value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0)) return { value, quote: line };
  }
  return null;
}

function need<T>(r: Reader, field: string, fact: Fact<T> | null): T | undefined {
  if (!fact) {
    r.missing.push(field);
    return undefined;
  }
  r.facts[field] = fact;
  return fact.value;
}

function noteStandard(r: Reader, read: ReadPattern[], what: string) {
  for (const p of read) {
    if (p.basis === "standard") r.assumed.push(`${what} ${p.pattern}: the thread is the standard for ${p.pattern.split(" ")[0]} holes; the page gives only the spacing`);
  }
}

// ── Per category ────────────────────────────────────────────────────────────────────────────

type Draft<S extends AnySheet> = Omit<S, "id" | "brand" | "model" | "sources" | "listing" | "category">;

export interface Extraction {
  category: ContractCategory;
  draft: Partial<Draft<AnySheet>> & Record<string, unknown>;
  facts: Record<string, Fact<unknown>>;
  missing: string[];
  assumed: string[];
}

const STATOR = /(?<![\d.])((?:0[6-9]|1[0-9]|2[0-9]|3[0-9]|4[0-9])(?:0[2-9]|1[0-9]|20)(?:\.5)?)(?![\d.]*\s*(?:kv|mah|mm|v\b))/;

function motor(ctx: PageContext, v: VersionFacts): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const kv = v.kv !== undefined ? { value: v.kv, quote: v.label } : (() => {
    const fromTitle = kvValues(ctx.title);
    if (fromTitle.length === 1) return { value: fromTitle[0], quote: ctx.title };
    const all = new Set(ctx.lines.flatMap((l) => (/kv/i.test(l) ? kvValues(l) : [])));
    if (fromTitle.length === 0 && all.size === 1) return find(ctx, /kv/, (l) => (kvValues(l).length === 1 ? kvValues(l)[0] : null));
    return null;
  })();
  const stator = (() => {
    const m = norm(ctx.title).replace(/\(\s*20[12]\d\s*\)/g, "").match(STATOR);
    return m ? { value: m[1], quote: ctx.title } : null;
  })();
  const mountRead =
    find(ctx, /(mount|hole|install|screw|bolt|fix|pattern|spacing)/, (l) => {
      // BetaFPV's motors: "3*M1.4 EQS ø6.6", "4-M2-φ9mm" — screws on a circle.
      const circle = circlePattern(l);
      if (circle) return [{ pattern: circle, basis: "stated" as const }];
      return holePatterns(l, "motor");
    }, {
      not: /(stack|flight controller|\bfc\b|vtx|camera|esc|frame|prop)/,
      title: false,
    }) ?? null;
  const statorDia = stator ? Number(stator.value.slice(0, 2)) : 0;
  // 22xx–25xx motors all bolt on with four M3 screws on a 16x16mm square — the pattern every 5"
  // frame is drilled for. A page that gives no mounting line still describes one of these.
  const mountStd = !mountRead && statorDia >= 22 && statorDia <= 25 ? { value: [{ pattern: "16x16 M3" as HolePattern, basis: "standard" as const }], quote: ctx.title } : null;
  const shaftRead = find(ctx, /shaft|bore/, shaftValue, { not: /(length|height|screw|nut\b|thread length)/ });
  // 20xx and larger motors all take props on an M5 shaft (solid, or hollow with an M5 thread).
  const shaft = shaftRead ?? (statorDia >= 20 ? { value: "M5" as const, quote: ctx.title } : null);
  if (!shaftRead && shaft) r.assumed.push("Shaft M5: every 20xx-and-larger FPV motor takes props on an M5 shaft; the page doesn't say");
  const cells = find(ctx, /(cell|lipo|li-?ion|volt|input|battery|rated|recommend|support|power|\d\s*s\b)/, cellRange, {
    not: /(kv|config|esc|winding|\d+n\d+p|idle|weight)/,
  });
  const peakRead = find(ctx, /(peak|max|maximum|burst|instant)/, (l) => {
    if (!/current|amp|\d\s*a\b/.test(norm(l)) || /idle|no[- ]?load|esc|power\s*\(w\)|watt/.test(norm(l))) return null;
    const a = ampValues(l);
    return a.length ? Math.max(...a) : null;
  });
  // No current given, but a maximum power at a stated cell count ("Max Power (6S): 860W"): the current
  // is that power over the pack's NOMINAL voltage (3.7V a cell), which errs high — the ESC check
  // can only get stricter for it.
  const fromPower = peakRead
    ? null
    : find(ctx, /(max|maximum|peak|burst)\.?\s*(?:continuous\s*)?power/, (l) => {
        const n = norm(l);
        const w = n.match(/(?<![\d.])(\d{2,4}(?:\.\d+)?)\s*w(?![a-z])/);
        const s = n.match(/(?<![\d.])(\d)\s*s(?![a-z\d])/);
        if (!w || !s) return null;
        return Math.round((Number(w[1]) / (Number(s[1]) * 3.7)) * 10) / 10;
      });
  if (fromPower) r.assumed.push(`Peak current ${fromPower.value}A: the page's maximum power over the pack's nominal voltage; the page gives no current`);
  const peak = peakRead ?? fromPower;
  const setText = v.setOf !== undefined ? { value: v.setOf, quote: v.label } : (() => {
    const fromTitle = setFromText(ctx.title);
    if (fromTitle !== null) return { value: fromTitle, quote: ctx.title };
    return find(ctx, /(package|include|includes|included|contents|quantity|\bqty\b|\d\s*x\s|\dx\s|pcs|pieces)/, (l) => {
      const n = norm(l);
      const m = n.match(/(?<![\d.])([1-8])\s*(?:x|pcs|pc|pieces)\s*(?:of\s*)?(?:[a-z0-9-]+\s+){0,8}?motors?/);
      if (m) return Number(m[1]);
      return null;
    });
  })();

  const draft: Record<string, unknown> = {
    kv: need(r, "kv", kv),
    stator: need(r, "stator", stator),
    mount: need(r, "mount", mountRead ? { value: mountRead.value[0].pattern, quote: mountRead.quote } : mountStd ? { value: mountStd.value[0].pattern, quote: mountStd.quote } : null),
    shaft: need(r, "shaft", shaft),
    cells: need(r, "cells", cells),
    maxCurrentA: need(r, "maxCurrentA", peak),
    setOf: need(r, "setOf", setText),
  };
  if (mountRead) noteStandard(r, mountRead.value.slice(0, 1), "Motor mount");
  if (mountStd) r.assumed.push(`Motor mount 16x16 M3: the pattern every ${stator!.value} motor uses; the page gives no mounting line`);
  return { category: "motor", draft, ...r };
}

/** A propeller's diameter from its name: "5x4.3x3", "5.1x2.9x3", Gemfan's "51466"/"4935", HQ's "T3X2X3". */
function propNameInch(title: string): number | null {
  const n = norm(title);
  const x = n.match(/(?<![\d.])t?(\d(?:\.\d{1,2})?)\s*x\s*\d(?:\.\d{1,2})?(?:\s*x\s*\d)?/);
  if (x) return Number(x[1]);
  const code = n.match(/(?<![\d.a-z])([1-9]\d)(\d{2,3})(?:\.\d)?(?:-\d)?(?![\d.]*\s*(?:mm|kv|mah|v\b|s\b))/);
  if (code) return Number(code[1]) / 10;
  return null;
}

function props(ctx: PageContext): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const fromLine =
    find(ctx, /(diameter|prop size|propeller size|size|length|span)/, (l) => {
      const n = norm(l);
      if (/(hub|hole|center|centre|shaft|thick|width|pitch|weight|motor|frame|wheelbase|recommend)/.test(n)) return null;
      const inch = inchValues(l);
      if (inch.length === 1) return inch[0];
      return /mm/.test(n) ? propMmToInch(l) : null;
    }, { title: false }) ?? null;
  const fromName = (() => {
    const v = propNameInch(ctx.title);
    return v ? { value: v, quote: ctx.title } : null;
  })();
  const fromTitleInch = (() => {
    const inch = inchValues(ctx.title).filter((i) => i <= 10);
    return inch.length === 1 ? { value: inch[0], quote: ctx.title } : null;
  })();
  const diameter = fromLine ?? fromName ?? fromTitleInch;
  // Two readings that disagree by more than a tenth of an inch: the page contradicts itself.
  const disagree = [fromLine, fromName, fromTitleInch].filter(Boolean).some((f) => diameter && Math.abs(f!.value - diameter.value) > 0.15);
  const hub = find(ctx, /(hub|center|centre|hole|bore|shaft|mount|install)/, shaftValue, { not: /(screw|t-?mount|3-?hole|three hole)/ });
  const tmount = [ctx.title, ...ctx.lines].some((l) => /t-?mount|3-?hole|three[- ]hole/i.test(l));
  const blades = find(ctx, /(blade|\dx\d|-\d\b|\d\s*x\s*\d)/, bladeCount) ?? (() => {
    const g = norm(ctx.title).match(/(?<![\d.])\d{4,5}(?:\.\d)?-([2-6])(?!\d)/);
    return g ? { value: Number(g[1]), quote: ctx.title } : null;
  })();
  const draft: Record<string, unknown> = {
    diameterInch: need(r, "diameterInch", disagree ? null : diameter),
    hub: need(r, "hub", tmount ? null : hub),
    blades: need(r, "blades", blades),
  };
  if (tmount) r.missing.push("hub (T-mount props fit only T-mount motor bells, which no motor sheet records)");
  if (disagree) r.missing.push("diameter (the page gives two different sizes)");
  return { category: "props", draft, ...r };
}

function battery(ctx: PageContext, v: VersionFacts): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const cells = v.cells !== undefined ? { value: v.cells, quote: v.label } : find(ctx, /(\ds\b|cell|voltage|\dv\b|v\b)/, batteryCells, { not: /(charge|max|full|per cell|storage|cutoff|cut-off|balance)/ });
  const mah = v.mah !== undefined ? { value: v.mah, quote: v.label } : find(ctx, /mah|capacity/, mahValue);
  const c = find(ctx, /(\dc\b|discharge|c rating|c-rating|rate)/, dischargeC, { not: /((?<!dis)charge rate|charging|°c|temperature|burst)/ });
  const plug = v.connector !== undefined ? { value: v.connector, quote: v.label } : find(ctx, /(xt|ec5|bt\s?2|ph\s?2|connector|plug|output|discharge)/, connectorValue, { not: /(balance|jst-xh|charge lead)/ });
  const draft: Record<string, unknown> = {
    cells: need(r, "cells", cells),
    mah: need(r, "mah", mah),
    dischargeC: need(r, "dischargeC", c),
    connector: need(r, "connector", plug),
  };
  return { category: "battery", draft, ...r };
}

function stack(ctx: PageContext, v: VersionFacts): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const all = [ctx.title, ...ctx.lines].map(norm);
  // Hole spacing comes from mounting lines and the title — never from a size line: a 30x30mm board
  // has 25.5x25.5 holes, and "Size: 30*30mm" says nothing about where they are.
  const mountLines = [ctx.title, ...ctx.lines].filter((l, i) => {
    const n = norm(l);
    if (/(motor|camera|vtx|antenna|prop|wheelbase|weight)/.test(n)) return false;
    if (/(dimension|board size|pcb size|^size|\bsize\s*[:|])/.test(n) && !/(mount|hole|install|pattern|spacing)/.test(n)) return false;
    return i === 0 || /(mount|hole|install|pattern|spacing|fixing)/.test(n);
  });
  const patterns = new Map<HolePattern, { quote: string; basis: ReadPattern["basis"] }>();
  let twoThreads = false;
  for (const l of mountLines) {
    const read = holePatterns(l, "board");
    // "20*20mm M2/M3", "Φ3mm hole with Φ2mm grommets": one board, two threads — which one a frame
    // needs is not something the line settles.
    if (new Set(read.map((p) => p.pattern.split(" ")[0])).size < read.length) twoThreads = true;
    for (const p of read) if (!patterns.has(p.pattern)) patterns.set(p.pattern, { quote: l, basis: p.basis });
  }
  // "Mounting hole size: 26mm x 26mm" and, elsewhere, "4 * M1.4*5 Self-tapping Screws": the board's
  // own screws name its thread. Only when the page names exactly one spacing and one thread.
  if (patterns.size === 0) {
    const sp = new Set(mountLines.flatMap((l) => spacings(l)));
    const screw = sp.size === 1 ? boardScrewThread(ctx.lines) : null;
    const line = mountLines.find((l) => spacings(l).length > 0);
    if (screw && line) {
      patterns.set(`${[...sp][0]} ${screw.thread}` as HolePattern, { quote: line, basis: "stated" });
      r.facts.mountThread = { value: screw.thread, quote: screw.quote };
    }
  }
  // An FC and ESC of one stack share one pattern. A page naming two (a shop's "also fits" text, or a
  // family page) is settled only by the product's own title naming one spacing of them.
  const titleSpacing = spacings(ctx.title);
  const byTitle = [...patterns.keys()].filter((p) => titleSpacing.length === 1 && p.startsWith(`${titleSpacing[0]} `));
  let chosen = patterns.size === 1 ? [...patterns.keys()][0] : byTitle.length === 1 ? byTitle[0] : null;
  // The title names the board's spacing ("… - 20x20mm"): a page pattern of any other spacing is
  // another product's text, not this board.
  if (chosen && titleSpacing.length === 1 && !chosen.startsWith(`${titleSpacing[0]} `)) {
    r.missing.push(`mount (the title says ${titleSpacing[0]}, the page says ${chosen})`);
    chosen = null;
  }
  if (twoThreads) {
    r.missing.push("mount (the page gives two threads for one hole pattern)");
    chosen = null;
  }
  const mount = chosen ? { value: chosen, quote: patterns.get(chosen)!.quote } : null;
  if (patterns.size > 1 && !chosen && !twoThreads) r.missing.push(`mount (the page names ${[...patterns.keys()].join(" and ")})`);
  if (mount && patterns.get(mount.value)!.basis === "standard") r.assumed.push(`Mount ${mount.value}: the thread is the standard for 30.5x30.5 boards; the page gives only the spacing`);

  const continuous =
    find(ctx, /(continuous|constant|cont\.|rated current|current\s*\(cont)/, (l) => {
      const n = norm(l);
      if (/bec|burst|peak|instant|vtx|camera/.test(n)) return null;
      const a = ampValues(l);
      return a.length === 1 ? a[0] : null;
    }, { title: false }) ??
    (() => {
      const a = ampValues(ctx.title).filter((x) => x >= 4);
      return a.length === 1 ? { value: a[0], quote: ctx.title } : null;
    })() ??
    find(ctx, /(esc|current)/, (l) => {
      const n = norm(l);
      if (/bec|burst|peak|instant|max|vtx|camera|motor/.test(n)) return null;
      const a = ampValues(l).filter((x) => x >= 4);
      return a.length === 1 ? a[0] : null;
    }, { title: false });
  const cells = find(ctx, /(input|voltage|lipo|cell|battery|power|support|\ds\b)/, cellRange, { not: /(bec|output|vtx|camera|receiver|motor|led|buzzer|gps)/ });
  // "MK4 F405MINI 30A/40A/Reactor 44A … Stack": a title naming several ESC ratings, with no version
  // choosing one, is a flight controller for any of those ESCs — or a page for several products.
  // Either way no single ESC rating is THIS listing's, and overstating one is the unsafe direction.
  const titleAmps = new Set(ampValues(ctx.title).filter((a) => a >= 4));
  const versionAmps = ampValues(v.label).filter((a) => a >= 4);
  const severalEscs = titleAmps.size > 1 && versionAmps.length !== 1;
  // The title says "KM55A 55A" and a line further down says 70A: the page disagrees with itself.
  // The lower figure is the one the ESC check can trust — it only ever makes the check stricter.
  const escFact =
    continuous && titleAmps.size === 1 && [...titleAmps][0] < continuous.value
      ? { value: [...titleAmps][0], quote: ctx.title }
      : continuous;

  // A receiver the board IS ("built-in ELRS 2.4G receiver", "onboard serial ELRS"), not one it
  // supports ("supports serial receivers", "UART for ELRS").
  const NOT_BUILT_IN = /(support|compatible|connect|port|pad|uart|external|separate|optional|for (?:an? )?(?:external )?(?:receiver|rx|elrs))/;
  const rxLine = all.find(
    (l) =>
      /(built[- ]?in|integrated|on-?board|internal|comes with an?)\s*(?:\w+[\s.,]*){0,3}(elrs|expresslrs|frsky|flysky|crossfire|receiver|\brx\b)/.test(l) &&
      !NOT_BUILT_IN.test(l.replace(/(built[- ]?in|integrated|on-?board)[^,;]*$/, ""))
  ) ??
    // BetaFPV's spec tables: "RX: Serial ELRS 2.4GHz" — a receiver ON the board, named by its bus.
    // "Receiver: ELRS(CRSF).TBS(CRSF).SBUS…" is a list of receivers it can be wired to: not this.
    all.find((l) => /^(?:rx|receiver)\s*[:|]\s*(?:serial|spi)\s*(?:elrs|expresslrs|frsky|flysky)/.test(l) && radioLinks(l.replace(/elrs(?!.*(?:915|900|868))/, "elrs 2.4g")).length === 1);
  const rxLinks = v.links ?? (rxLine ? radioLinks(rxLine.replace(/elrs(?!.*(?:915|900|868))/, "elrs 2.4g")) : []);
  // A transmitter the board IS: it has a power in mW, a 5.8GHz band or channels — not a VTX
  // switch, a BEC for a VTX, or a VTX port.
  const vtxLine =
    all.find(
      (l) =>
        /(built[- ]?in|integrated|on-?board|on board)\s*(?:[\w.]+\s*){0,4}(vtx|video transmitter)|^vtx\s*[:|]/.test(l) &&
        /(\d+\s*mw|5\.8\s*g|channels?|48ch|40ch|raceband)/.test(l) &&
        !/(switch|bec|power supply|pad|port|uart|smartaudio|tramp|connector|plug|socket|for (?:the )?vtx|to (?:the )?vtx|vtx control)/.test(l)
    ) ?? all.find((l) => /\b5\s*-?\s*in\s*-?\s*1\b/.test(l) && /(vtx|video)/.test(l));
  const digitalVtx = all.some((l) => /(walksnail|avatar|hdzero|dji|o3|o4|vista|digital vtx|hd vtx)/.test(l) && /(built[- ]?in|integrated|on-?board)\s*(?:\w+\s*){0,3}(vtx|video)/.test(l));

  const builtIn: StackSheet["builtIn"] = {};
  if (rxLinks.length === 1) builtIn.rx = rxLinks[0];
  if (rxLinks.length > 1) r.missing.push("built-in receiver (the page names more than one link)");
  if (vtxLine && !digitalVtx) builtIn.vtx = "analog";
  if (digitalVtx) r.missing.push("built-in VTX is digital, which no build here models");

  const draft: Record<string, unknown> = {
    mount: need(r, "mount", mount),
    escContinuousA: severalEscs ? undefined : need(r, "escContinuousA", escFact),
    cells: need(r, "cells", cells),
  };
  if (severalEscs) r.missing.push(`escContinuousA (the title names ${[...titleAmps].join("A/")}A and no version picks one)`);
  if (builtIn.rx || builtIn.vtx) draft.builtIn = builtIn;
  if (builtIn.rx && rxLine) r.facts.builtInRx = { value: builtIn.rx, quote: [ctx.title, ...ctx.lines].find((l) => norm(l) === rxLine) ?? rxLine };
  if (builtIn.vtx && vtxLine) r.facts.builtInVtx = { value: "analog", quote: [ctx.title, ...ctx.lines].find((l) => norm(l) === vtxLine) ?? vtxLine };
  // A 1S board's battery plug is soldered on at the factory, and has to match the pack.
  const range = draft.cells as CellRange | undefined;
  if (range && range[1] <= 2) {
    const lead = find(ctx, /(pre-?soldered|pre-?installed|equipped|comes with|with a|fitted|connector|plug|lead|pigtail)/, connectorValue);
    if (lead && (lead.value === "BT2.0" || lead.value === "PH2.0")) {
      draft.batteryLead = lead.value;
      r.facts.batteryLead = lead;
    } else r.missing.push("battery lead (a 1S board ships with one; the page doesn't say which)");
  }
  return { category: "aio_fc_esc", draft, ...r };
}

/** The airframe class a frame's largest prop puts it in. Sizes the app has no class for return null. */
export function frameClassFor(maxPropInch: number, ducted: boolean): FrameSizeClass | null {
  if (ducted) {
    if (maxPropInch <= 1.8) return "whoop";
    if (maxPropInch <= 3.6) return "cinewhoop";
    return null;
  }
  if (maxPropInch >= 2.5 && maxPropInch <= 3.2) return "toothpick_3";
  if (maxPropInch >= 4.8 && maxPropInch <= 5.3) return "freestyle_5";
  if (maxPropInch >= 6.8 && maxPropInch <= 7.6) return "long_range_7";
  return null;
}

function frame(ctx: PageContext, v: VersionFacts): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const lines = [ctx.title, ...ctx.lines];
  const motorRead = find(ctx, /motor/, (l) => {
    const n = norm(l);
    if (!/(mount|hole|pattern|spacing|install|screw|base|\d\s*x\s*\d)/.test(n)) return null;
    const circle = circlePattern(l);
    if (circle) return [{ pattern: circle, basis: "stated" as const }];
    const p = holePatterns(l, "motor");
    return p.length ? p : null;
  }, { title: false });
  const FC_LINE = /(stack|\bfc\b|flight controller|board|electronics|\baio\b|\besc\b)/;
  const stackRead = find(ctx, FC_LINE, (l) => {
    const n = norm(l);
    if (!/(mount|hole|pattern|spacing|install|size|\d\s*x\s*\d)/.test(n) || /(motor|camera|vtx\b(?!\/)|gopro)/.test(n.replace(/vtx\s*\/\s*(fc|aio)|(fc|aio)\s*\/\s*vtx/g, ""))) return null;
    const p = holePatterns(l, "board");
    if (p.length) return p;
    // "Flight Controller Mounting Hole: 25.5×25.5mm" with the thread elsewhere on the page — "enlarged
    // 1.2mm FC holes allow 1.4mm screws to fit" — read together.
    const sp = spacings(l);
    const screw = sp.length === 1 ? boardScrewThread(ctx.lines) : null;
    return screw ? [{ pattern: `${sp[0]} ${screw.thread}` as HolePattern, basis: "stated" as const }] : null;
  }, { title: false });
  // The motors the maker builds this frame with ("Motors: 1102 Freestyle Brushless Motors (2026)") —
  // their own pages' mounts become this frame's when the frame page gives none (buildCatalogue.ts).
  const motorNames = ctx.lines
    .filter((l) => /^motors?\s*[:：|]/i.test(l.trim()))
    .flatMap((l) => l.replace(/^[^:：|]+[:：|]/, "").split(/\s*,\s*/))
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
  // The boards the maker builds this frame with ("FC: Matrix 1S 3IN1/4IN1 , Matrix 1S 5IN1 II") —
  // resolved to catalogue ids after every sheet is read (buildCatalogue.ts → namedBoards).
  const fcNames = ctx.lines
    .filter((l) => /^(fc|flight controllers?|aio|aio fc)\s*[:：|]/i.test(l.trim()))
    .flatMap((l) => l.replace(/^[^:：|]+[:：|]/, "").split(/\s*,\s*/))
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
  const vtxRead = find(ctx, /(vtx|video transmitter)/, (l) => {
    const n = norm(l);
    if (!/(mount|hole|pattern|spacing|install|\d\s*x\s*\d)/.test(n)) return null;
    const p = holePatterns(l, "board");
    return p.length ? p : null;
  }, { title: false });
  const camera = find(ctx, /(camera|\bcam\b)/, (l) => {
    const n = norm(l);
    if (!/(width|size|spacing|mount|compat|support|fit|plate|cage|spac|side|bracket|holder|\d\s*mm)/.test(n) || /(gopro|action cam|tilt|angle|lens|insta360|naked|weight)/.test(n)) return null;
    const w = cameraWidths(l);
    return w.length ? w : null;
  });
  const propLine = find(ctx, /prop/, (l) => (/(stator|kv|pitch|guard|nut)/.test(norm(l)) ? null : propInchNear(l)), { title: false });
  const fromTitle = (() => {
    const inch = inchValues(ctx.title).filter((i) => i <= 13);
    return inch.length === 1 ? { value: inch[0], quote: ctx.title } : null;
  })();
  // The page's prop line and the title's size have to tell the same story: a "5"" frame whose page
  // says 5.1" props is a 5" frame; one whose page says 6" is not settled by either.
  const conflict = propLine && fromTitle && (propLine.value < fromTitle.value - 0.15 || propLine.value > fromTitle.value + 0.6);
  const maxProp = conflict ? null : (propLine ?? fromTitle);
  if (conflict) r.missing.push(`prop size (title says ${fromTitle!.value}", the page says ${propLine!.value}")`);

  const ducted = /cinewhoop|ducted|\bducts?\b|whoop|cine ?whoop|guard/.test(norm(lines.slice(0, 3).join(" ")));
  const cls = maxProp ? frameClassFor(maxProp.value, ducted) : null;

  // Digital air units the frame names as fitting — from the version chosen, its title, or a page line
  // that says so outright ("compatible with DJI O4", "O3 mount", "Walksnail version"). A list of
  // camera BRANDS ("Foxeer, HDZero, RunCam") is not a statement that a video system mounts.
  const SYS = "(?:dji\\s*)?(?:o3|o4(?:\\s*pro)?|walksnail|avatar|hd\\s?zero)";
  const says = new RegExp(`(?:compatible with|supports?|fits?|designed for|mount(?:ing)? for|ready for|built for|made for)\\s*(?:the\\s*)?${SYS}|${SYS}\\s*(?:air unit|vtx|mount|ready|version|compatible|edition|bracket|cam(?:era)? mount|kit)`);
  const unitLines = lines.filter((l, i) => {
    const n = norm(l);
    if (!videoLinks(l).some((x) => x !== "analog") || /(not compatible|incompatible|does not|doesn't|not support|isn't|is not)/.test(n)) return false;
    return i === 0 || says.test(n);
  });
  const named = new Set<VideoLink>(v.video ?? unitLines.flatMap((l) => videoLinks(l).filter((x) => x !== "analog")));
  // Whether the mount comes WITH the frame. A frame named for the air unit ("Pavo20 Pro II … (O4
  // Air Unit Pro Frame)") does. A line listing canopies that fit — BetaFPV's Air75 II page says
  // "Canopy: Air Canopy, Canopy for Micro Camera 2022, Micro Canopy Lite, Canopy for O4 Air Unit" —
  // names parts sold separately: read as "included", a whoop was built with no housing for its O4.
  const lineFor = (link: VideoLink) => unitLines.find((l) => videoLinks(l).includes(link)) ?? ctx.title;
  const separate = (line: string) => {
    const n = norm(line);
    return !v.video && /\bcanop(?:y|ies)\b|sold separately|not included|optional|purchase separately|separate(?:ly)?\b/.test(n) && !/\b(?:includ(?:es|ed)|comes with|with (?:a |the )?(?:canopy|mount|bracket))\b/.test(n);
  };
  const airUnits = [...named].map((link) => {
    const line = lineFor(link);
    if (!separate(line)) return { link, included: true };
    // BetaFPV sells its O4 canopy as its own product (src/data/directListings.ts), so the build can buy it.
    const mountListingId = /canopy for o4 air unit/.test(norm(line)) && link === "dji_o4" ? "betafpv-canopy-o4-air-unit" : undefined;
    return { link, included: false, ...(mountListingId ? { mountListingId } : {}) };
  });
  if (airUnits.length) r.facts.airUnits = { value: airUnits, quote: v.video ? v.label : unitLines[0] };

  // Every 5" frame takes 22xx–24xx motors, which all bolt on at 16x16mm with M3 screws.
  const motorStd = !motorRead && cls === "freestyle_5" ? { value: ["16x16 M3" as HolePattern], quote: maxProp!.quote } : null;
  if (motorStd) r.assumed.push('Motor mount 16x16 M3: the pattern every 5" frame is drilled for; the page gives no motor mounting line');
  // No board pattern the page settles, but the maker names the boards it builds this frame with:
  // the frame takes exactly those (namedBoards), and no other board is assumed to fit.
  const fcLine = fcNames.length ? ctx.lines.find((l) => /^(fc|flight controllers?|aio|aio fc)\s*[:：|]/i.test(l.trim())) : undefined;
  const stackFact = stackRead
    ? { value: stackRead.value.map((p) => p.pattern), quote: stackRead.quote }
    : fcNames.length && fcLine
      ? { value: [] as HolePattern[], quote: fcLine }
      : null;
  const motorLine = motorNames.length ? ctx.lines.find((l) => /^motors?\s*[:：|]/i.test(l.trim())) : undefined;
  // Mount still unknown here; resolved from the named motors' own sheets, or the frame is dropped.
  const motorFact = motorRead
    ? { value: motorRead.value.map((p) => p.pattern), quote: motorRead.quote }
    : (motorStd ?? (motorLine ? { value: [] as HolePattern[], quote: motorLine } : null));
  const draft: Record<string, unknown> = {
    frameClass: need(r, "frameClass", cls && maxProp ? { value: cls, quote: maxProp.quote } : null),
    motorMount: need(r, "motorMount", motorFact),
    ...(!motorRead && !motorStd && motorNames.length ? { namedMotorNames: motorNames } : {}),
    stackMount: need(r, "stackMount", stackFact),
    ...(fcNames.length ? { namedBoardNames: fcNames } : {}),
    vtxMount: vtxRead ? vtxRead.value.map((p) => p.pattern) : [],
    cameraWidthMm: camera ? camera.value : [],
    maxPropInch: need(r, "maxPropInch", maxProp),
    airUnits,
  };
  if (vtxRead) r.facts.vtxMount = { value: draft.vtxMount, quote: vtxRead.quote };
  if (camera) r.facts.cameraWidthMm = camera;
  // A frame with neither a camera width nor a named digital unit has nowhere a camera is known to fit.
  if (!camera && airUnits.length === 0) r.missing.push("camera width (and no digital air unit named)");
  if (maxProp && !cls) r.missing.push(`class (${maxProp.value}" props${ducted ? ", ducted" : ""} — no airframe class for that size yet)`);
  if (cls) r.assumed.push(`Class: ${maxProp!.value}" props${ducted ? " in ducts" : ""}`);
  if (motorRead) noteStandard(r, motorRead.value, "Motor mount");
  if (stackRead) noteStandard(r, stackRead.value, "Stack mount");
  return { category: "frame", draft, ...r };
}

function camera(ctx: PageContext): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const text = norm([ctx.title, ...ctx.lines].join(" "));
  const analog = /tvl|analog|cvbs|ntsc|pal\b|1200tvl|1000tvl|1500tvl|1800tvl/.test(text) && !/(1080p|720p|4k|hd camera|digital)/.test(norm(ctx.title));
  const width =
    find(ctx, /(size|dimension|width|form factor|body|camera)/, (l) => {
      const n = norm(l);
      if (/(lens|weight|fov|bracket|adapter|board|tvl|resolution|voltage|current)/.test(n) && !/size|dimension|width/.test(n)) return null;
      const m = n.match(/(?<![\d.])(14|19|20|21|21\.8|22|28)\s*(?:mm)?\s*x\s*(\d{1,2}(?:\.\d)?)/);
      return m ? Number(m[1]) : null;
    }) ??
    (() => {
      const t = norm(ctx.title);
      if (/\bnano\b/.test(t)) return { value: 14, quote: ctx.title };
      if (/\bmicro\b/.test(t)) return { value: 19, quote: ctx.title };
      return null;
    })();
  const draft: Record<string, unknown> = { link: "analog", widthMm: need(r, "widthMm", width) };
  if (!analog) r.missing.push("analog (the page doesn't say it is an analog camera)");
  if (width && width.quote === ctx.title) r.assumed.push(`Width ${width.value}mm: the standard ${width.value === 14 ? "nano" : "micro"} camera size`);
  return { category: "camera", draft, ...r };
}

function vtx(ctx: PageContext): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const text = norm([ctx.title, ...ctx.lines].join(" "));
  const analog = /5\.8\s*g|5\.8ghz|analog|\bmw\b|\d+\s*mw/.test(text) && !/(walksnail|hdzero|dji|digital|1080p|720p)/.test(norm(ctx.title));
  const patterns = new Map<HolePattern, string>();
  for (const l of [ctx.title, ...ctx.lines]) {
    if (!/(mount|hole|install|size|pattern|spacing|\d\s*x\s*\d)/.test(norm(l)) || /(antenna|camera|motor|weight|dimension)/.test(norm(l))) continue;
    for (const p of holePatterns(l, "board")) if (!patterns.has(p.pattern)) patterns.set(p.pattern, l);
  }
  const mounts = [...patterns.keys()];
  const draft: Record<string, unknown> = { link: "analog", mounts: need(r, "mounts", mounts.length ? { value: mounts, quote: patterns.get(mounts[0])! } : null) };
  if (!analog) r.missing.push("analog (the page doesn't say it is a 5.8GHz analog VTX)");
  return { category: "vtx", draft, ...r };
}

function receiver(ctx: PageContext, v: VersionFacts): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const text = norm([ctx.title, ...ctx.lines].join(" "));
  let links = v.links ?? radioLinks(ctx.title);
  // "ELRS receiver" with no band: the band the page names.
  if (links.length === 0 && /elrs|expresslrs/.test(norm(ctx.title))) {
    const two = /2\.4\s*g|2\.4ghz|2400/.test(text);
    const nine = /915|868|900\s*mhz/.test(text);
    if (two && !nine) links = ["elrs_2_4"];
    if (nine && !two) links = ["elrs_900"];
    if (two && nine && /dual[- ]?band|gemini/.test(text)) links = ["elrs_2_4"];
  }
  if (links.length === 0) {
    const fromBody = find(ctx, /(protocol|compatible|frequency|elrs|expresslrs|crossfire|frsky|flysky|afhds|d16|accst)/, (l) => {
      const ls = radioLinks(l);
      return ls.length === 1 ? ls : null;
    }, { title: false });
    if (fromBody) links = fromBody.value;
  }
  const draft: Record<string, unknown> = {
    link: need(r, "link", links.length === 1 ? { value: links[0], quote: v.links ? v.label : ctx.title } : null),
  };
  if (links.length > 1) r.missing.push("link (the receiver names more than one)");
  if (/\b(access|archer)\b/.test(text) && !/d16|accst/.test(text)) r.missing.push("link (FrSky ACCESS receivers don't bind to D16)");
  return { category: "rx", draft, ...r };
}

function radio(ctx: PageContext, v: VersionFacts): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const t = norm(ctx.title);
  let links: RadioLink[] = [];
  let quote = ctx.title;
  if (/fpv remote controller 3/.test(t)) links = ["dji_rc3"];
  else if (/fpv remote controller 2/.test(t)) links = ["dji_rc2"];
  else if (v.links) {
    // The version names its own radio system ("CC2500", "ExpressLRS 2.4G", "Frsky"): that is the
    // one sold, and text further down about the other version never overrules it.
    links = v.links;
    quote = v.label;
  } else {
    links = radioLinks(ctx.title.replace(/\belrs\b(?!.*(?:915|900|868))/i, "ELRS 2.4G"));
    if (links.length === 0) {
      const fromBody = find(ctx, /(internal|built-?in|protocol|rf module|module|elrs|expresslrs|crossfire|4-in-1|4 in 1|multi)/, (l) => {
        const ls = radioLinks(l.replace(/\belrs\b(?!.*(?:915|900|868))/i, "ELRS 2.4G"));
        return ls.length ? ls : null;
      }, { title: false });
      if (fromBody) {
        links = fromBody.value;
        quote = fromBody.quote;
      }
    }
  }
  const draft: Record<string, unknown> = { links: need(r, "links", links.length ? { value: links, quote } : null) };
  return { category: "radio", draft, ...r };
}

/** Goggles by name: the video systems each model shows, and the DJI remotes DJI pairs it with. */
const GOGGLE_MODELS: Array<{ name: RegExp; links: VideoLink[]; remotes: RadioLink[] }> = [
  // DJI's O4 page lists N3 under the plain O4 Air Unit and the Pro alike (dji.com/o4-air-unit/specs).
  { name: /goggles\s*n3/, links: ["dji_o4", "dji_o4_pro"], remotes: ["dji_rc3"] },
  { name: /goggles\s*3(?!\d)/, links: ["dji_o4", "dji_o4_pro"], remotes: ["dji_rc3"] },
  { name: /goggles\s*2(?!\d)|integra/, links: ["dji_o3", "dji_o4", "dji_o4_pro"], remotes: ["dji_rc2"] },
  { name: /fpv goggles v2/, links: ["dji_o3"], remotes: [] },
  { name: /hd ?zero goggles?\s*2|hd ?zero goggle 2/, links: ["hdzero", "analog"], remotes: [] },
  { name: /hd ?zero goggles?(?!\s*2)/, links: ["hdzero"], remotes: [] },
  // "Dominator HD" is Fat Shark's Avatar goggles; "Dominator HDO+" is their analog pair.
  { name: /walksnail|avatar|dominator hd(?!o)/, links: ["walksnail"], remotes: [] },
];

function goggles(ctx: PageContext): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const t = norm(ctx.title);
  // Caddx's Ascent line is its own system: its pages name only Ascent VTXs ("Pairs with Ascent VTX
  // systems"), never an Avatar kit, so nothing here says the two can see each other.
  if (/\bascent\b/.test(t)) return { category: "goggles", draft: {}, facts: {}, missing: ["links (Ascent is its own video system)"], assumed: [] };
  const known = GOGGLE_MODELS.find((g) => g.name.test(t));
  let links: VideoLink[] | null = known?.links ?? null;
  let quote = ctx.title;
  if (!known) {
    // Analog goggles: only when the page itself says it shows analog 5.8GHz video.
    // Not a sentence that only compares against analog: BetaFPV's digital-only VR04 HD page says
    // "superior stability and range over traditional analog VTX", and was read as analog goggles.
    const analog = find(ctx, /(analog|5\.8\s*g|5\.8ghz|48ch|channels|rapidfire|fusion|steadyview)/, (l) => {
      const n = norm(l);
      if (/\b(traditional|than|over|versus|vs\.?|unlike|compared to)\s+(?:\w+\s+)?analog/.test(n)) return null;
      return /(analog|5\.8\s*g|5\.8ghz|48ch|rapidfire|fusion|steadyview)/.test(n) ? (["analog"] as VideoLink[]) : null;
    });
    if (analog) {
      links = analog.value;
      quote = analog.quote;
    }
  }
  const draft: Record<string, unknown> = {
    links: need(r, "links", links ? { value: links, quote } : null),
    remotes: known?.remotes ?? [],
  };
  return { category: "goggles", draft, ...r };
}

function airUnit(ctx: PageContext): Extraction {
  const r: Reader = { facts: {}, missing: [], assumed: [] };
  const digital = /\bascent\b/i.test(ctx.title) ? [] : videoLinks(ctx.title).filter((l) => l !== "analog");
  const cells = find(ctx, /(input|voltage|power|supply|\ds\b)/, cellRange, { not: /(camera|output|goggle|fan)/ });
  const widthOf = (l: string) => {
    const m = norm(l).match(/(?<![\d.])(14|19|20|21|22|28)\s*(?:mm)?\s*x\s*(\d{1,2}(?:\.\d)?)/);
    return m ? Number(m[1]) : null;
  };
  const width =
    find(ctx, /camera/, (l) => {
      const n = norm(l);
      if (!/(size|dimension|width|mm)/.test(n) || /(lens|weight|fov|sensor|cable)/.test(n)) return null;
      return widthOf(l);
    }) ??
    // Spec tables split into sections — "Camera |" then "Dimensions | 19*19*24mm" — so a size line
    // under the camera heading, before the next heading, is the camera's.
    (() => {
      let inCamera = false;
      for (const l of ctx.lines) {
        const n = norm(l);
        if (/^(camera|vtx|transmitter|air unit|antenna|video transmitter|goggles?)\b[^:]{0,20}(\||:)?\s*$/.test(n) || /^(camera|vtx|transmitter)\s*\|?\s*$/.test(n)) {
          inCamera = /^camera/.test(n);
          continue;
        }
        if (inCamera && /^(dimension|size)/.test(n) && !/(lens|weight|cable)/.test(n)) {
          const w = widthOf(l);
          if (w) return { value: w, quote: l };
        }
      }
      return null;
    })();
  const patterns = new Map<HolePattern, string>();
  for (const l of ctx.lines) {
    if (!/(mount|hole|install|pattern|spacing)/.test(norm(l)) || /(camera|antenna)/.test(norm(l))) continue;
    for (const p of holePatterns(l, "board")) if (!patterns.has(p.pattern)) patterns.set(p.pattern, l);
  }
  const link = digital.length === 1 ? digital[0] : null;
  const controlLinks: RadioLink[] = link === "dji_o3" ? ["dji_rc2"] : link === "dji_o4" || link === "dji_o4_pro" ? ["dji_rc2", "dji_rc3"] : [];
  const draft: Record<string, unknown> = {
    link: need(r, "link", link ? { value: link, quote: ctx.title } : null),
    cells: need(r, "cells", cells),
    cameraWidthMm: need(r, "cameraWidthMm", width),
    boardMounts: [...patterns.keys()],
    controlLinks,
  };
  if (patterns.size) r.facts.boardMounts = { value: [...patterns.keys()], quote: [...patterns.values()][0] };
  return { category: "vtx_cam_combo", draft, ...r };
}

/**
 * Does this name a video band other than 5.8GHz? true: it names another band and not 5.8; false:
 * it names 5.8 (or a range that covers it, "4.9G-6G"); null: it names no band at all.
 */
function otherBand(text: string): boolean | null {
  const n = text.toLowerCase();
  if (/5\.8\s*g|4\.9\s*g?(?:hz)?\s*(?:-|~|–|to)\s*6/.test(n)) return false;
  if (/(?<![\d.])(?:1\.[2358]|3\.3|4\.5|4\.9|5\.0|6\.0|7\.2)\s*g(?:hz)?\b|(?<![\d.])[4568]\s*ghz\b|\b500\s*mhz\b/.test(n)) return true;
  // A whole option that is just a band: "4G / 5W / None". ("8g" inside a title is a weight.)
  if (n.split(/[/|,()]/).some((s) => /^[4568]\s*g$/.test(s.trim()))) return true;
  return null;
}

export function extract(category: ContractCategory, ctx: PageContext, v: VersionFacts): Extraction {
  // An HD/digital version of video gear whose system the page doesn't name is not the analog part
  // the rest of the page describes: "VR04 HD" was listed as the analog VR04 goggles' 48 channels.
  if (v.unnamedDigital && (category === "goggles" || category === "camera" || category === "vtx" || category === "vtx_cam_combo")) {
    return { category, draft: {}, facts: {}, missing: [`video system (the "${v.label}" version is HD/digital, and its system isn't named)`], assumed: [] };
  }
  // Analog video here is 5.8GHz: every analog camera, VTX and pair of goggles is matched on that
  // one word. A 3.3GHz VTX, or the 4.9GHz version of a pair of goggles, shows nothing on the rest.
  if ((category === "goggles" || category === "vtx") && otherBand(v.label) !== false && (otherBand(v.label) || otherBand(ctx.title))) {
    return { category, draft: {}, facts: {}, missing: ["5.8GHz (this one is for another video band)"], assumed: [] };
  }
  switch (category) {
    case "motor":
      return motor(ctx, v);
    case "props":
      return props(ctx);
    case "battery":
      return battery(ctx, v);
    case "aio_fc_esc":
      return stack(ctx, v);
    case "frame":
      return frame(ctx, v);
    case "camera":
      return camera(ctx);
    case "vtx":
      return vtx(ctx);
    case "rx":
      return receiver(ctx, v);
    case "radio":
      return radio(ctx, v);
    case "goggles":
      return goggles(ctx);
    case "vtx_cam_combo":
      return airUnit(ctx);
  }
}

export type { CameraSheet, FrameSheet, GogglesSheet, MotorSheet, PropSheet, RadioSheet, ReceiverSheet, StackSheet, VtxSheet, AirUnitSheet, BatterySheet };
