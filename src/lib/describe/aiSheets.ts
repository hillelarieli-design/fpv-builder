import {
  BATTERY_CONNECTOR_BY_CLASS,
  LINK_LABELS,
  linkFamily,
  pairVerdict,
  type AnySheet,
  type BuildTarget,
  type Connector,
  type ContractCategory,
  type RadioLink,
  type Shaft,
  type VideoLink,
} from "@/lib/compat/contracts";
import { KV_RANGE_BY_FRAME_AND_CELL } from "@/lib/compatibility/lookupTables";
import { FRAME_SIZE_LABELS, type FrameSizeClass } from "@/types/taxonomy";
import type { Fact } from "./types";

/**
 * Interface facts for any part — one from the verified catalogue, or one Gemini found — and the
 * same fit rules the verified engine applies (contracts.ts `pairVerdict`), run on whatever facts
 * are known. Where both parts are verified, `pairVerdict` itself decides. Where a fact is missing,
 * the pair is reported as unconfirmed, never as fitting.
 */

export interface PartSpecs {
  // Frame
  frameClass?: FrameSizeClass;
  motorMounts?: string[];
  stackMounts?: string[];
  vtxMounts?: string[];
  cameraWidthsMm?: number[];
  maxPropInch?: number;
  airUnits?: VideoLink[];
  // Motor
  mount?: string;
  shaft?: Shaft;
  kv?: number;
  stator?: string;
  setOf?: number;
  // Motor, stack, air unit
  cellsMin?: number;
  cellsMax?: number;
  // Props
  diameterInch?: number;
  hub?: Shaft;
  blades?: number;
  // Stack
  escContinuousA?: number;
  builtInRx?: RadioLink;
  builtInAnalogVtx?: boolean;
  // Camera, air unit
  cameraWidthMm?: number;
  videoLink?: VideoLink;
  // Receiver, radio, goggles
  radioLink?: RadioLink;
  radioLinks?: RadioLink[];
  videoLinks?: VideoLink[];
  // Battery
  cells?: number;
  connector?: Connector;
  mah?: number;
  dischargeC?: number;
}

export interface CheckedPart {
  slot: ContractCategory;
  name: string;
  specs: PartSpecs;
  /** The verified sheet, when the part is in the catalogue. */
  sheet?: AnySheet;
}

/** A verified sheet in the same terms as a Gemini-described part. */
export function specsOfSheet(p: AnySheet): PartSpecs {
  switch (p.category) {
    case "frame":
      return {
        frameClass: p.frameClass,
        motorMounts: p.motorMount,
        stackMounts: p.stackMount,
        vtxMounts: p.vtxMount,
        cameraWidthsMm: p.cameraWidthMm,
        maxPropInch: p.maxPropInch,
        airUnits: p.airUnits.map((a) => a.link),
      };
    case "motor":
      return { mount: p.mount, shaft: p.shaft, kv: p.kv, stator: p.stator, setOf: p.setOf, cellsMin: p.cells[0], cellsMax: p.cells[1] };
    case "props":
      return { diameterInch: p.diameterInch, hub: p.hub, blades: p.blades };
    case "aio_fc_esc":
      return {
        mount: p.mount,
        escContinuousA: p.escContinuousA,
        cellsMin: p.cells[0],
        cellsMax: p.cells[1],
        builtInRx: p.builtIn?.rx,
        builtInAnalogVtx: Boolean(p.builtIn?.vtx),
      };
    case "camera":
      return { cameraWidthMm: p.widthMm, videoLink: "analog" };
    case "vtx":
      return { vtxMounts: p.mounts, videoLink: "analog" };
    case "vtx_cam_combo":
      return { videoLink: p.link, cameraWidthMm: p.cameraWidthMm, cellsMin: p.cells[0], cellsMax: p.cells[1] };
    case "rx":
      return { radioLink: p.link };
    case "battery":
      return { cells: p.cells, connector: p.connector, mah: p.mah, dischargeC: p.dischargeC };
    case "radio":
      return { radioLinks: p.links };
    case "goggles":
      return { videoLinks: p.links };
  }
}

// ── Hole patterns ───────────────────────────────────────────────────────────────────────────

interface Pattern {
  spacing: string;
  thread?: string;
}

/** "30.5 x 30.5mm M3" → { spacing: "30.5x30.5", thread: "M3" }; "3-hole ø6.6 M1.4" kept whole. */
export function readPattern(text: string): Pattern | null {
  const t = text.replace(/×/g, "x");
  const thread = t.match(/\bM\s*(1\.4|2|3|4)\b/i)?.[0].replace(/\s+/g, "").toUpperCase();
  if (/3-hole/i.test(t)) return { spacing: "3-hole ø6.6", thread };
  const m = t.match(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*x\s*(\d+(?:\.\d+)?)/i);
  return m ? { spacing: `${Number(m[1])}x${Number(m[2])}`, thread } : null;
}

type Outcome = { kind: "ok" } | { kind: "clash"; reason: string } | { kind: "unknown"; what: string };
const OK: Outcome = { kind: "ok" };
const unknown = (what: string): Outcome => ({ kind: "unknown", what });
const clash = (reason: string): Outcome => ({ kind: "clash", reason });

/** Does a part's pattern match one of the patterns a plate is drilled for? */
function patternFits(part: string | undefined, plate: string[] | undefined, partName: string, plateName: string, what: string): Outcome {
  if (!part || !plate?.length) return unknown(what);
  const p = readPattern(part);
  const holes = plate.map(readPattern).filter((x): x is Pattern => x !== null);
  if (!p || holes.length === 0) return unknown(what);
  const sameSpacing = holes.filter((h) => h.spacing === p.spacing);
  if (sameSpacing.length === 0) {
    return clash(`${partName} mounts ${part}, ${plateName} takes ${plate.join(" / ")}`);
  }
  if (!p.thread || sameSpacing.every((h) => !h.thread)) return unknown(`${what} screw thread`);
  if (sameSpacing.some((h) => !h.thread || h.thread === p.thread)) return OK;
  return clash(`${partName} uses ${p.thread} screws on ${p.spacing}, ${plateName} is ${sameSpacing.map((h) => h.thread).join("/")} there`);
}

function cellsFit(range: PartSpecs, cells: number | undefined, partName: string, packName: string): Outcome {
  if (cells === undefined || range.cellsMin === undefined || range.cellsMax === undefined) return unknown("battery voltage");
  return cells >= range.cellsMin && cells <= range.cellsMax
    ? OK
    : clash(`${partName} is rated ${range.cellsMin}–${range.cellsMax}S, ${packName} is ${cells}S`);
}

/** The interfaces two parts share, checked on facts. Parts that share none are compatible. */
function factPair(x: CheckedPart, y: CheckedPart): Outcome[] {
  const pair = (a: ContractCategory, b: ContractCategory): [CheckedPart, CheckedPart] | null =>
    x.slot === a && y.slot === b ? [x, y] : x.slot === b && y.slot === a ? [y, x] : null;
  const out: Outcome[] = [];
  let p;

  if ((p = pair("frame", "motor"))) out.push(patternFits(p[1].specs.mount, p[0].specs.motorMounts, p[1].name, `${p[0].name}'s arms`, "motor mount"));
  if ((p = pair("frame", "aio_fc_esc"))) out.push(patternFits(p[1].specs.mount, p[0].specs.stackMounts, p[1].name, p[0].name, "stack mount"));
  if ((p = pair("frame", "props"))) {
    const [f, pr] = p;
    if (f.specs.maxPropInch === undefined || pr.specs.diameterInch === undefined) out.push(unknown("prop clearance"));
    else if (pr.specs.diameterInch > f.specs.maxPropInch + 0.05) out.push(clash(`${pr.name} are ${pr.specs.diameterInch}", ${f.name} clears ${f.specs.maxPropInch}"`));
  }
  if ((p = pair("motor", "props"))) {
    const [m, pr] = p;
    if (!m.specs.shaft || !pr.specs.hub) out.push(unknown("prop hub vs motor shaft"));
    else if (m.specs.shaft !== pr.specs.hub) out.push(clash(`${pr.name} have a ${pr.specs.hub} hub, ${m.name} have a ${m.specs.shaft} shaft`));
  }
  if ((p = pair("frame", "camera"))) {
    const [f, c] = p;
    if (c.specs.cameraWidthMm === undefined || !f.specs.cameraWidthsMm?.length) out.push(unknown("camera width"));
    else if (!f.specs.cameraWidthsMm.includes(c.specs.cameraWidthMm)) {
      out.push(clash(`${c.name} is ${c.specs.cameraWidthMm}mm wide, ${f.name}'s cage takes ${f.specs.cameraWidthsMm.join("/")}mm`));
    }
  }
  if ((p = pair("frame", "vtx_cam_combo"))) {
    const [f, a] = p;
    if (a.specs.videoLink && f.specs.airUnits?.includes(a.specs.videoLink)) out.push(OK);
    else if (a.specs.cameraWidthMm !== undefined && f.specs.cameraWidthsMm?.length) {
      if (!f.specs.cameraWidthsMm.includes(a.specs.cameraWidthMm)) {
        out.push(clash(`${a.name}'s camera is ${a.specs.cameraWidthMm}mm wide, ${f.name}'s cage takes ${f.specs.cameraWidthsMm.join("/")}mm`));
      } else out.push(unknown("air unit board mount"));
    } else out.push(unknown("air unit mount"));
  }
  if ((p = pair("frame", "vtx"))) {
    const [f, v] = p;
    const plate = f.specs.vtxMounts?.length ? f.specs.vtxMounts : f.specs.stackMounts;
    const fits = (v.specs.vtxMounts ?? []).map((m) => patternFits(m, plate, v.name, f.name, "VTX mount"));
    out.push(fits.find((o) => o.kind === "ok") ?? fits.find((o) => o.kind === "unknown") ?? fits[0] ?? unknown("VTX mount"));
  }
  for (const other of ["motor", "aio_fc_esc", "vtx_cam_combo"] as const) {
    if ((p = pair("battery", other))) out.push(cellsFit(p[1].specs, p[0].specs.cells, p[1].name, p[0].name));
  }
  if ((p = pair("radio", "rx"))) {
    const [r, rx] = p;
    if (!r.specs.radioLinks?.length || !rx.specs.radioLink) out.push(unknown("radio link"));
    else if (!r.specs.radioLinks.includes(rx.specs.radioLink)) {
      out.push(clash(`${rx.name} is ${LINK_LABELS[rx.specs.radioLink]}, ${r.name} speaks ${r.specs.radioLinks.map((l) => LINK_LABELS[l]).join(" / ")}`));
    }
  }
  if ((p = pair("radio", "aio_fc_esc")) && p[1].specs.builtInRx) {
    const [r, s] = p;
    if (!r.specs.radioLinks?.length) out.push(unknown("radio link"));
    else if (!r.specs.radioLinks.includes(s.specs.builtInRx!)) {
      out.push(clash(`${s.name} has a ${LINK_LABELS[s.specs.builtInRx!]} receiver built in, ${r.name} doesn't speak it`));
    }
  }
  if ((p = pair("goggles", "vtx_cam_combo"))) {
    const [g, a] = p;
    if (!g.specs.videoLinks?.length || !a.specs.videoLink) out.push(unknown("video link"));
    else if (!g.specs.videoLinks.includes(a.specs.videoLink)) {
      out.push(clash(`${g.name} can't show ${LINK_LABELS[a.specs.videoLink]} — they show ${g.specs.videoLinks.map((l) => LINK_LABELS[l]).join(" / ")}`));
    }
  }
  for (const analog of ["camera", "vtx"] as const) {
    if ((p = pair("goggles", analog))) {
      const [g, v] = p;
      if (!g.specs.videoLinks?.length) out.push(unknown("video link"));
      else if (!g.specs.videoLinks.includes("analog")) out.push(clash(`${g.name} can't show analog video from ${v.name}`));
    }
  }
  return out;
}

const VIDEO_WORDS: Record<BuildTarget["video"], string> = {
  dji: "DJI digital",
  walksnail: "Walksnail digital",
  hdzero: "HDZero digital",
  analog: "analog",
  none: "line of sight",
};

/** A part against the build's own answers: size class, cells, video system, plug. */
function factTarget(x: CheckedPart, t: Pick<BuildTarget, "frameClass" | "cells" | "video">): Outcome[] {
  const cells = Number(t.cells.replace("S", ""));
  const s = x.specs;
  const out: Outcome[] = [];
  switch (x.slot) {
    case "frame":
      if (s.frameClass && s.frameClass !== t.frameClass) {
        out.push(clash(`${x.name} is a ${FRAME_SIZE_LABELS[s.frameClass]} frame, the build is ${FRAME_SIZE_LABELS[t.frameClass]}`));
      }
      break;
    case "motor": {
      if (s.cellsMin !== undefined && s.cellsMax !== undefined && (cells < s.cellsMin || cells > s.cellsMax)) {
        out.push(clash(`${x.name} is rated ${s.cellsMin}–${s.cellsMax}S, the build is ${t.cells}`));
      }
      const band = KV_RANGE_BY_FRAME_AND_CELL[t.frameClass]?.[t.cells];
      if (band && s.kv !== undefined && (s.kv < band.min || s.kv > band.max)) {
        out.push(clash(`${x.name} is ${s.kv}KV, a ${FRAME_SIZE_LABELS[t.frameClass]} on ${t.cells} needs ${band.min}–${band.max}KV`));
      }
      break;
    }
    case "aio_fc_esc":
      if (s.cellsMin !== undefined && s.cellsMax !== undefined && (cells < s.cellsMin || cells > s.cellsMax)) {
        out.push(clash(`${x.name} is rated ${s.cellsMin}–${s.cellsMax}S, the build is ${t.cells}`));
      }
      if (s.builtInAnalogVtx && t.video !== "analog" && t.video !== "none") out.push(clash(`${x.name} has an analog VTX built in, the build is ${VIDEO_WORDS[t.video]}`));
      break;
    case "battery":
      if (s.cells !== undefined && s.cells !== cells) out.push(clash(`${x.name} is ${s.cells}S, the build is ${t.cells}`));
      if (s.connector && s.connector !== BATTERY_CONNECTOR_BY_CLASS[t.frameClass]) {
        out.push(clash(`${x.name} has an ${s.connector} plug, a ${FRAME_SIZE_LABELS[t.frameClass]} build uses ${BATTERY_CONNECTOR_BY_CLASS[t.frameClass]}`));
      }
      break;
    case "vtx_cam_combo":
      if (s.videoLink && linkFamily(s.videoLink) !== t.video) out.push(clash(`${x.name} is ${LINK_LABELS[s.videoLink]}, the build is ${VIDEO_WORDS[t.video]}`));
      if (s.cellsMin !== undefined && s.cellsMax !== undefined && (cells < s.cellsMin || cells > s.cellsMax)) {
        out.push(clash(`${x.name} takes ${s.cellsMin}–${s.cellsMax}S, the build is ${t.cells}`));
      }
      break;
    case "camera":
    case "vtx":
      if (t.video !== "analog") out.push(clash(`${x.name} is analog video, the build is ${VIDEO_WORDS[t.video]}`));
      break;
  }
  return out;
}

/** One pair: the exact engine when both parts are verified, the fact rules otherwise. */
export function pairOutcome(x: CheckedPart, y: CheckedPart): { clash: string | null; unknown: string[] } {
  if (x.sheet && y.sheet) {
    const v = pairVerdict(x.sheet, y.sheet);
    return { clash: v.ok ? null : v.reason, unknown: [] };
  }
  const outcomes = factPair(x, y);
  const bad = outcomes.find((o): o is { kind: "clash"; reason: string } => o.kind === "clash");
  return { clash: bad?.reason ?? null, unknown: outcomes.filter((o): o is { kind: "unknown"; what: string } => o.kind === "unknown").map((o) => o.what) };
}

/** One part against the build's answers: the first clash, or null. */
export function targetOutcome(x: CheckedPart, t: Pick<BuildTarget, "frameClass" | "cells" | "video">): string | null {
  const bad = factTarget(x, t).find((o): o is { kind: "clash"; reason: string } => o.kind === "clash");
  return bad?.reason ?? null;
}

export interface Clash {
  parts: [CheckedPart, CheckedPart] | [CheckedPart];
  reason: string;
}

export interface BuildCheck {
  clashes: Clash[];
  /** Per part name: interfaces that could not be checked for lack of a fact. */
  unconfirmed: Map<string, Set<string>>;
  pairs: number;
  clean: number;
}

/** Every part against the build's answers and against every other part. */
export function checkBuild(parts: CheckedPart[], t: Pick<BuildTarget, "frameClass" | "cells" | "video">): BuildCheck {
  const clashes: Clash[] = [];
  const unconfirmed = new Map<string, Set<string>>();
  const note = (name: string, what: string) => {
    if (!unconfirmed.has(name)) unconfirmed.set(name, new Set());
    unconfirmed.get(name)!.add(what);
  };
  let pairs = 0;
  let clean = 0;

  for (const x of parts) {
    for (const o of factTarget(x, t)) if (o.kind === "clash") clashes.push({ parts: [x], reason: o.reason });
  }
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const [x, y] = [parts[i], parts[j]];
      if (x.sheet && y.sheet) {
        // Both verified: the exact engine decides.
        const v = pairVerdict(x.sheet, y.sheet);
        pairs++;
        if (v.ok) clean++;
        else clashes.push({ parts: [x, y], reason: v.reason });
        continue;
      }
      const outcomes = factPair(x, y);
      if (outcomes.length === 0) continue;
      pairs++;
      const bad = outcomes.find((o) => o.kind === "clash");
      if (bad && bad.kind === "clash") {
        clashes.push({ parts: [x, y], reason: bad.reason });
        continue;
      }
      const missing = outcomes.filter((o): o is { kind: "unknown"; what: string } => o.kind === "unknown");
      if (missing.length === 0) clean++;
      // The gap belongs to the part whose fact is missing — a verified sheet states all of its own,
      // so a verified part is never the one marked unconfirmed.
      for (const m of missing) {
        if (!x.sheet) note(x.name, m.what);
        if (!y.sheet) note(y.name, m.what);
      }
    }
  }
  return { clashes, unconfirmed, pairs, clean };
}

// ── Showing the facts ───────────────────────────────────────────────────────────────────────

const range = (s: PartSpecs) => (s.cellsMin !== undefined && s.cellsMax !== undefined ? `${s.cellsMin}–${s.cellsMax}S` : undefined);

/** The facts a builder would check, in their words. */
export function factsFor(slot: ContractCategory, s: PartSpecs): Fact[] {
  const rows: Array<[string, string | number | undefined]> = (() => {
    switch (slot) {
      case "frame":
        return [
          ["Size", s.frameClass && FRAME_SIZE_LABELS[s.frameClass]],
          ["Motor mount", s.motorMounts?.join(" / ")],
          ["Stack mount", s.stackMounts?.join(" / ")],
          ["Props up to", s.maxPropInch !== undefined ? `${s.maxPropInch}"` : undefined],
          ["Camera width", s.cameraWidthsMm?.length ? `${s.cameraWidthsMm.join("/")}mm` : undefined],
          ["Air unit mount", s.airUnits?.map((l) => LINK_LABELS[l]).join(" / ")],
        ];
      case "motor":
        return [["Stator", s.stator], ["KV", s.kv], ["Cells", range(s)], ["Mount", s.mount], ["Shaft", s.shaft]];
      case "props":
        return [["Size", s.diameterInch !== undefined ? `${s.diameterInch}"` : undefined], ["Hub", s.hub], ["Blades", s.blades]];
      case "aio_fc_esc":
        return [
          ["Mount", s.mount],
          ["ESC", s.escContinuousA !== undefined ? `${s.escContinuousA}A` : undefined],
          ["Cells", range(s)],
          ["Built-in receiver", s.builtInRx && LINK_LABELS[s.builtInRx]],
        ];
      case "camera":
        return [["Width", s.cameraWidthMm !== undefined ? `${s.cameraWidthMm}mm` : undefined]];
      case "vtx":
        return [["Mount", s.vtxMounts?.join(" / ")]];
      case "vtx_cam_combo":
        return [["System", s.videoLink && LINK_LABELS[s.videoLink]], ["Cells", range(s)], ["Camera width", s.cameraWidthMm !== undefined ? `${s.cameraWidthMm}mm` : undefined]];
      case "rx":
        return [["Link", s.radioLink && LINK_LABELS[s.radioLink]]];
      case "battery":
        return [["Cells", s.cells !== undefined ? `${s.cells}S` : undefined], ["Capacity", s.mah !== undefined ? `${s.mah}mAh` : undefined], ["Plug", s.connector], ["Discharge", s.dischargeC !== undefined ? `${s.dischargeC}C` : undefined]];
      case "radio":
        return [["Links", s.radioLinks?.map((l) => LINK_LABELS[l]).join(" / ")]];
      case "goggles":
        return [["Shows", s.videoLinks?.map((l) => LINK_LABELS[l]).join(" / ")]];
    }
  })();
  return rows.filter((r): r is [string, string | number] => r[1] !== undefined && r[1] !== "").map(([label, value]) => ({ label, value: String(value) }));
}
