"use client";

import { useState } from "react";
import type { ProductListing } from "@/types/product";

const SPEC_LABELS: Record<string, string> = {
  protocol: "Protocol",
  mountingPattern: "Mounting",
  cellCounts: "Cell count",
  kv: "KV",
  currentRatingA: "Current rating",
  shaftDiameterMm: "Shaft diameter",
  goggleEcosystem: "Goggle ecosystem",
  frameSizeClass: "Frame size",
};

export interface CardRecommendation {
  headline: string;
  explanation: string;
}

export function ProductCard({
  listing,
  selected,
  onSelect,
  incompatibleReason,
  recommendation,
  aiNote,
  noteLabel = "Gemini",
  photoScore,
  titleSpecs = true,
}: {
  listing: ProductListing;
  selected: boolean;
  onSelect: () => void;
  /** When set, the card is disabled and this explains the exact mismatch. */
  incompatibleReason?: string;
  /** A one-line reason this part fits the build. */
  aiNote?: string;
  /**
   * Who wrote that reason. Defaults to Gemini because that is usually who did — but a list built
   * from the saved-listing pool has no Gemini in it, and stamping its notes "✓ Gemini" would
   * credit a judgement that never happened.
   */
  noteLabel?: string;
  /** Gemini's look at the listing photo: how good a buy it is, out of 10. */
  photoScore?: { score: number; note: string };
  /** When set, this is the single recommended pick for the user's stated build priority. */
  recommendation?: CardRecommendation;
  /**
   * Show the spec chips guessed from the listing title. Off for verified parts: their checked spec
   * line says the same thing correctly, while a title guess can be wrong ("WHOOP" on a radio whose
   * listing mentions Tiny Whoops).
   */
  titleSpecs?: boolean;
}) {
  const [showWhy, setShowWhy] = useState(false);
  const [showDescription, setShowDescription] = useState(false);
  // Only a description saved with the listing: the static site has no server to ask Amazon for one.
  const description = listing.description ?? null;
  const specEntries = titleSpecs
    ? Object.entries(listing.matchedSpec ?? {}).filter(([key, value]) => key !== "raw" && value != null && SPEC_LABELS[key])
    : [];
  const disabled = !!incompatibleReason;

  // Split from the exact two-decimal string, never toFixed(0): that ROUNDS, so $28.98 would show
  // a big "$29" over ".98" and read as $29.98.
  const [dollars, cents] = listing.price.amount.toFixed(2).split(".");

  // The badge itself always reads "⭐ RECOMMENDED"; the headline's priority clause ("for
  // Best Price / Budget") rides alongside it as context, so the badge stays scannable at a
  // glance while the reason it won is still on screen without expanding anything.
  const recommendationContext = recommendation?.headline.replace(/^Recommended\s*/i, "").trim();


  // A quest card's state, the field-guide way: the recommended pick wears gold (border + inset
  // bar), a picked part gets a green inset bar, and an incompatible part is hatched like a
  // locked tier. Border width never changes, so no card shifts its neighbours when its state does.
  const stateClass = disabled
    ? "hatch border-line opacity-60"
    : recommendation
      ? "border-gold shadow-[inset_3px_0_0_var(--gold)]"
      : selected
        ? "border-ink shadow-[inset_3px_0_0_var(--good)]"
        : "border-line hover:-translate-y-px hover:border-ink";

  return (
    <article
      // `title` gives the native hover tooltip on the whole card, so the reason is
      // reachable even though the button itself is disabled (disabled controls do not
      // reliably fire hover events in every browser).
      title={incompatibleReason}
      className={`flex flex-col overflow-hidden rounded-md border bg-card transition-[border-color,transform] duration-150 ${stateClass}`}
    >
      {recommendation && !disabled && (
        <div className="border-b border-gold/40 bg-gold-soft">
          <button
            type="button"
            onClick={() => setShowWhy((w) => !w)}
            aria-expanded={showWhy}
            className="w-full px-3.5 py-2 text-left"
          >
            <span className="flex items-center gap-1.5">
              {/* nowrap: in a narrow grid cell the badge would otherwise break at its own
                  space, stranding the star on a line by itself. */}
              <span className="num whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.08em] text-gold-ink">
                <span className="text-gold">★</span> Recommended
              </span>
              <span
                className={`ml-auto text-xs text-gold-ink transition-transform ${showWhy ? "rotate-180" : ""}`}
                aria-hidden="true"
              >
                ▾
              </span>
            </span>
            {/* Own line rather than inline beside the badge: at three-column widths the
                clause truncated to a useless "for E…". Full width, it survives intact. */}
            {recommendationContext && (
              <span className="block truncate text-[12px] leading-tight text-ink-2">{recommendationContext}</span>
            )}
          </button>
          {showWhy && (
            <p role="note" className="px-3.5 pb-2.5 text-[13px] leading-snug text-ink-2">
              {recommendation.explanation}
            </p>
          )}
        </div>
      )}

      {/* A white photo plate: marketplace shots are shot on white, so framing them in white keeps
          them looking deliberate on the sage paper and on the dark theme alike. */}
      <div className="border-b border-line bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={listing.imageUrl}
          alt={listing.title}
          className={`h-[132px] w-full object-contain p-2 ${disabled ? "grayscale" : ""}`}
        />
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3.5">
        <div className="flex items-start justify-between gap-3">
          <p className="line-clamp-2 text-[15px] font-bold leading-snug text-ink">{listing.title}</p>
          {/* The price is the card's "XP" — the one big number you compare across the board. */}
          <p
            className={`display whitespace-nowrap text-right text-[26px] font-black leading-none ${
              disabled ? "text-locked" : "text-flag"
            }`}
          >
            ${dollars}
            <small className="num block text-[10px] font-semibold tracking-[0.08em] text-muted">.{cents} USD</small>
          </p>
        </div>

        {/* Provenance: who makes it, how it's rated, how many have sold — the evidence. */}
        <p className="text-[13px] text-ink-2">
          Price seen at {listing.seller.name}
          {listing.rating != null && ` · ★ ${listing.rating.toFixed(1)}`}
          {listing.ratingsCount != null && ` (${listing.ratingsCount.toLocaleString()})`}
          {listing.orderCount != null && ` · ${listing.orderCount.toLocaleString()} sold`}
        </p>

        {specEntries.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {specEntries.map(([key, value]) => (
              <span key={key} className="tag" title={SPEC_LABELS[key]}>
                {Array.isArray(value) ? value.join("/") : String(value).replace(/_/g, " ")}
              </span>
            ))}
          </div>
        )}

        {incompatibleReason ? (
          <p className="rounded-sm border border-dashed border-contour px-2.5 py-1.5 text-[12px] text-ink-2" role="note">
            ⚠ {incompatibleReason}
          </p>
        ) : (
          aiNote && (
            <p className="line-clamp-2 text-[12px] leading-snug text-good" title={aiNote}>
              <b className="num text-[10px] uppercase tracking-[0.08em]">✓ {noteLabel}</b> {aiNote}
            </p>
          )
        )}

        {photoScore && !incompatibleReason && (
          <p className="text-[12px] leading-snug text-ink-2" title={photoScore.note}>
            {/* score 0 means Gemini never returned a verdict for this listing — say so rather
                than let an unchecked listing look approved. */}
            <span
              className={`tag mr-1.5 ${photoScore.score === 0 ? "text-contour" : ""}`}
              aria-label={photoScore.score === 0 ? "Photo not checked" : `Photo check ${photoScore.score} out of 10`}
            >
              📷 {photoScore.score === 0 ? "not checked" : `${photoScore.score}/10`}
            </span>
            <span className="line-clamp-2 align-middle">{photoScore.note}</span>
          </p>
        )}

        <button
          type="button"
          onClick={onSelect}
          disabled={disabled}
          title={incompatibleReason}
          aria-pressed={selected}
          className={`btn mt-1 w-full ${selected && !disabled ? "border-ink bg-ink text-paper hover:bg-ink" : ""}`}
        >
          {disabled ? "Incompatible" : selected ? "✓ Selected" : "Select Part"}
        </button>

        {description && showDescription && <p className="text-[12.5px] leading-relaxed text-ink-2">{description}</p>}

        <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-[12px]">
          {description ? (
            <button
              type="button"
              onClick={() => setShowDescription((s) => !s)}
              className="text-ink-2 underline underline-offset-[3px] hover:text-ink"
            >
              {showDescription ? "Hide description" : "Full description"}
            </button>
          ) : (
            <span />
          )}
          {/* No "View listing" link: the site names the part, the builder buys it wherever they like. */}
        </div>
      </div>
    </article>
  );
}
