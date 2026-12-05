"use client";

import { useMemo, useState } from "react";
import type { ProductListing } from "@/types/product";
import type { AnySheet, BuildTarget, ContractCategory } from "@/lib/compat/contracts";
import { fitsBuild, offersFor } from "@/lib/compat/contracts";
import { UNLISTED_PARTS, VERIFIED_PARTS } from "@/lib/compat/catalog";
import { rankForPriority } from "@/lib/compat/ranking";
import { specLine } from "@/lib/compat/specLine";
import type { ResolvedPriority } from "@/lib/build/recommendation";
import { ProductCard } from "./ProductCard";

/**
 * A step's parts, from the verified catalogue, each already checked against everything chosen.
 *
 * Every card that can be picked has passed every interface rule against every part on the build
 * AND leaves a complete build reachable — scripts/testBuildGuarantee.ts walks every path through
 * these offers and proves no path ends incompatible or stuck. A part that cannot be picked is
 * still shown, greyed, with the exact reason: hiding it would leave the builder wondering why a
 * product they expected is missing.
 */

/** Parts shown before "Show all": enough to compare, few enough to read. */
const SHOWN_FIRST = 12;

export function VerifiedPartsList({
  category,
  chosen,
  target,
  selectedListingId,
  onSelect,
  priority,
}: {
  category: ContractCategory;
  chosen: AnySheet[];
  target: BuildTarget;
  selectedListingId?: string;
  onSelect: (listing: ProductListing) => void;
  /** Orders the parts that fit — never decides which fit. See src/lib/compat/ranking.ts. */
  priority: ResolvedPriority;
}) {
  const offers = useMemo(() => offersFor(category, chosen, VERIFIED_PARTS, target), [category, chosen, target]);
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [whyOpen, setWhyOpen] = useState(false);

  const pickable = offers.filter((o) => o.blocked === null && o.product.listing);
  const blocked = offers.filter((o) => o.blocked !== null && o.product.listing);

  // Ordered for the builder's priority among parts that fit, never across them.
  const ranked = rankForPriority(
    pickable.map((o) => o.product),
    priority
  );
  const recommended = ranked[0];
  // Hundreds of parts fit some steps now: the best few first, the rest one click away, and a
  // filter by name. The part already chosen always stays on screen.
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matching = words.length
    ? ranked.filter(({ part }) => words.every((w) => `${part.brand} ${part.model} ${specLine(part)}`.toLowerCase().includes(w)))
    : ranked;
  const visible = showAll || words.length ? matching : matching.filter((r, i) => i < SHOWN_FIRST || r.part.listing?.id === selectedListingId);

  // Verified to fit but not sold new on Amazon at a fair price (DJI's other goggles): said
  // whether each would work, so a builder who wants one can buy it elsewhere knowing it fits.
  const others = chosen.filter((p) => p.category !== category);
  const unlisted = UNLISTED_PARTS.filter((p) => p.category === category).map((p) => ({ part: p, fit: fitsBuild(p, others, target) }));

  if (offers.length === 0) {
    return (
      <div className="banner" role="status">
        No verified parts for this build yet. Every part this app offers has had its maker&apos;s spec sheet checked
        against the rest of the build, and none has been checked for this combination.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="num text-[11px] uppercase tracking-[0.08em] text-muted" role="status">
        {pickable.length} of {offers.length} fit your build · every interface checked against its spec sheet
      </p>

      {pickable.length === 0 && (
        <div className="banner" role="status">
          Nothing here fits what you have already chosen. Go back a step to change an earlier part.
        </div>
      )}

      {pickable.length > SHOWN_FIRST && (
        <label className="block">
          <span className="sr-only">Filter parts by name or spec</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Filter ${pickable.length} parts — brand, model, KV, mAh…`}
            className="w-full rounded-sm border-[1.5px] border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none"
          />
        </label>
      )}

      <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
        {visible.map(({ part: product, why, headline }) => (
          <ProductCard
            key={product.id}
            listing={product.listing!}
            selected={selectedListingId === product.listing!.id}
            onSelect={() => onSelect(product.listing!)}
            aiNote={`${specLine(product)}${product.includes?.length ? ` · comes with ${product.includes.map((i) => i.name).join(" + ")}` : ""}`}
            noteLabel={product.origin ? `Fits · specs from ${product.origin.shop}` : "Verified fit"}
            titleSpecs={false}
            recommendation={
              product === recommended?.part
                ? { headline, explanation: `${product.brand} ${product.model} — ${why}` }
                : undefined
            }
          />
        ))}
      </div>

      {words.length > 0 && matching.length === 0 && (
        <p className="text-[13px] text-muted">No part that fits matches “{query}”.</p>
      )}
      {!showAll && !words.length && matching.length > visible.length && (
        <button type="button" className="btn" onClick={() => setShowAll(true)}>
          Show all {matching.length} parts that fit
        </button>
      )}

      {blocked.length > 0 && (
        <details className="group" onToggle={(e) => setWhyOpen((e.currentTarget as HTMLDetailsElement).open)}>
          <summary className="cursor-pointer text-[13px] text-ink-2">
            {blocked.length} more {blocked.length === 1 ? "doesn't" : "don't"} fit this build — see why
          </summary>
          {/* Rendered only when opened: a battery step can refuse two hundred packs. */}
          {whyOpen && (
          <div className="mt-2.5 grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
            {blocked.map(({ product, blocked: reason }) => (
              <ProductCard
                key={product.id}
                listing={product.listing!}
                selected={false}
                onSelect={() => undefined}
                incompatibleReason={reason ?? undefined}
                titleSpecs={false}
              />
            ))}
          </div>
          )}
        </details>
      )}

      {unlisted.length > 0 && (
        <section className="space-y-2 pt-1" aria-label="Verified, with no price found">
          <p className="num text-[11px] uppercase tracking-[0.08em] text-muted">
            Also verified · no fair price found for these right now
          </p>
          <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
            {unlisted.map(({ part, fit }) => (
              <li key={part.id} className="card border-dashed p-3">
                <p className="text-[13px] font-bold text-ink">
                  {part.brand} {part.model}
                </p>
                <p className="num mt-0.5 text-[11px] text-muted">{specLine(part)}</p>
                <p className={`mt-1.5 text-[12.5px] leading-snug ${fit.ok ? "text-good" : "text-ink-2"}`}>
                  {fit.ok ? "✓ Works with this build, if you have one or find one" : `✗ ${fit.reason}`}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
