import { NAMEABLE_PARTS, VERIFIED_PARTS } from "@/lib/compat/catalog";
import { categoriesFor, notNeeded } from "@/lib/compat/contracts";
import { assemble, type BuildRow } from "./assemble";
import { factsFor, specsOfSheet } from "./aiSheets";
import { amazonSearchUrl, type BuiltPart, type DescribedBuild, type Reading } from "./types";

/**
 * The offline engine: the verified catalogue alone (assemble.ts), shown in the same shape as a
 * Gemini build. Used when Gemini is not configured or every model is down — it can only keep the
 * parts the catalogue carries, so the page says so.
 */
export function fromCatalogue(text: string, drop: string[] = [], reason?: string): DescribedBuild {
  const first = assemble(text, VERIFIED_PARTS, NAMEABLE_PARTS);
  const dropped = new Set(drop.map((d) => d.toLowerCase()));
  const ignore = first.request.mentions.map((m, i) => (dropped.has(m.text.toLowerCase()) ? i : -1)).filter((i) => i >= 0);
  const r = ignore.length ? assemble(text, VERIFIED_PARTS, NAMEABLE_PARTS, { ignore }) : first;

  const clashing = new Set(r.conflicts.flatMap((c) => c.mentions));
  const reading: Reading[] = r.request.mentions.map((m, i) => ({
    said: m.text,
    readAs: m.parts[0] ? `${m.parts[0].brand} ${m.parts[0].model}` : "",
    slot: m.category,
    confidence: "sure",
    status: ignore.includes(i) ? "dropped" : clashing.has(i) ? "conflict" : m.status === "unknown" ? "unknown" : m.owned ? "owned" : "kept",
  }));

  const toPart = (row: BuildRow): BuiltPart => ({
    slot: row.category,
    brand: row.part.brand,
    model: row.part.model,
    named: row.origin === "named",
    owned: row.origin === "owned",
    said: row.mention !== undefined ? r.request.mentions[row.mention]?.text : undefined,
    why: row.why,
    verifiedId: row.part.id,
    specSource: "verified",
    facts: factsFor(row.category, specsOfSheet(row.part)),
    sources: row.part.sources.slice(0, 2).map((s) => ({ url: s.url, says: s.says[0] })),
    unconfirmed: [],
    listing: row.origin === "owned" ? null : row.part.listing,
    listingSource: row.origin === "owned" || !row.part.listing ? "none" : "verified",
    quantity: 1,
    searchUrl: amazonSearchUrl(row.part.brand, row.part.model),
  });

  const parts = [...r.rows, ...r.owned].map(toPart);
  // What the build needs and another part already is: the receiver in a whoop board. Said as a row,
  // so the list reads complete.
  const needed = r.target ? categoriesFor(r.target) : [];
  const builtIn = notNeeded([...r.rows, ...r.owned].map((x) => x.part))
    .filter((n) => needed.includes(n.category))
    .map((n) => ({ slot: n.category, bySlot: n.by.category, why: n.reason }));
  return {
    status: r.status,
    engine: "catalogue",
    text: r.request.text,
    reading,
    target: r.target ? { frameClass: r.target.frameClass, cells: r.target.cells, video: r.target.video } : undefined,
    priority: r.request.priority,
    parts,
    conflicts: r.conflicts.map((c) => ({ said: c.mentions.map((i) => r.request.mentions[i]?.text ?? "").filter(Boolean), reason: c.reason })),
    notes: [
      ...(reason ? [`${reason} This build uses only the verified catalogue, so parts it doesn't carry were left out.`] : []),
      ...r.notes,
    ],
    totalUsd: r.totalUsd,
    mount: r.mount,
    builtIn,
    checks: { pairs: (parts.length * (parts.length - 1)) / 2, clean: (parts.length * (parts.length - 1)) / 2 },
  };
}
