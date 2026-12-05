"use client";

import { Fragment, type ReactNode } from "react";
import type { BuildTarget, ContractCategory } from "@/lib/compat/contracts";
import type { BuiltPart, DescribedBuild, Reading } from "@/lib/describe/types";
import { FRAME_SIZE_LABELS } from "@/types/taxonomy";

export const SLOT_LABELS: Record<ContractCategory, string> = {
  frame: "Frame",
  motor: "Motors",
  props: "Props",
  aio_fc_esc: "Flight stack",
  camera: "Camera",
  vtx: "Video transmitter",
  vtx_cam_combo: "Air unit",
  rx: "Receiver",
  battery: "Battery",
  radio: "Radio",
  goggles: "Goggles",
};

const VIDEO_LABELS: Record<BuildTarget["video"], string> = {
  dji: "DJI digital",
  walksnail: "Walksnail digital",
  hdzero: "HDZero digital",
  analog: "Analog video",
  none: "No camera",
};

const usd = (n: number) => `$${n.toFixed(2)}`;

/** The marks each phrase gets in the echoed sentence. */
const MARK_STYLES: Record<Reading["status"], string> = {
  kept: "decoration-topo decoration-[3px] underline underline-offset-[6px]",
  owned: "decoration-water decoration-[3px] underline underline-offset-[6px]",
  unknown: "decoration-contour decoration-2 decoration-dotted underline underline-offset-[6px]",
  conflict: "bg-flag-soft decoration-flag decoration-[3px] underline underline-offset-[6px]",
  dropped: "text-muted line-through decoration-muted",
};
const LEGEND: Record<Reading["status"], string> = {
  kept: "Kept in your build",
  owned: "You have it",
  unknown: "Not found",
  conflict: "Doesn't fit",
  dropped: "Left out",
};

/** Where each phrase sits in the sentence: the first unclaimed place it appears. */
function placePhrases(text: string, reading: Reading[]) {
  const lower = text.toLowerCase();
  const taken: Array<[number, number]> = [];
  return reading
    .map((r, i) => {
      let at = lower.indexOf(r.said.toLowerCase());
      while (at >= 0 && taken.some(([s, e]) => at < e && at + r.said.length > s)) at = lower.indexOf(r.said.toLowerCase(), at + 1);
      if (at < 0) return null;
      taken.push([at, at + r.said.length]);
      return { r, i, start: at, end: at + r.said.length };
    })
    .filter((x): x is { r: Reading; i: number; start: number; end: number } => x !== null)
    .sort((a, b) => a.start - b.start);
}

/**
 * The builder's own sentence, given back with every phrase that named a part marked, and what
 * each one was taken to mean — so "neon motors → Flywoo NIN V2" is never a silent guess.
 */
export function SentenceEcho({ build }: { build: DescribedBuild }) {
  const placed = placePhrases(build.text, build.reading);
  const pieces: ReactNode[] = [];
  let at = 0;
  for (const { r, i, start, end } of placed) {
    pieces.push(build.text.slice(at, start));
    pieces.push(
      <span key={i} className={`rounded-[2px] ${MARK_STYLES[r.status]}`}>
        {build.text.slice(start, end)}
        <sup className="num ml-0.5 text-[11px] font-semibold text-muted no-underline">{i + 1}</sup>
      </span>
    );
    at = end;
  }
  pieces.push(build.text.slice(at));
  const used = new Set(build.reading.map((r) => r.status));
  const readings = build.reading.filter((r) => r.readAs && r.status !== "dropped");

  return (
    <figure className="m-0">
      <blockquote className="m-0 max-w-[60ch] text-[clamp(19px,2.4vw,24px)] font-medium leading-[1.65] text-ink [overflow-wrap:anywhere]">
        {pieces}
      </blockquote>
      {used.size > 0 && (
        <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
          {(Object.keys(LEGEND) as Reading["status"][])
            .filter((s) => used.has(s))
            .map((s) => (
              <span key={s} className={MARK_STYLES[s]}>
                {LEGEND[s]}
              </span>
            ))}
        </figcaption>
      )}
      {readings.length > 0 && (
        <ol className="m-0 mt-4 grid list-none gap-1.5 p-0 text-[14px]">
          {readings.map((r) => (
            <li key={r.said} className="flex flex-wrap items-baseline gap-x-2">
              <span className="num text-[11px] font-semibold text-muted">{build.reading.indexOf(r) + 1}</span>
              <span className="text-ink-2">“{r.said}”</span>
              <span aria-hidden="true" className="text-muted">
                →
              </span>
              <span className="font-semibold text-ink">{r.readAs}</span>
              {r.confidence === "guess" && <span className="tag bg-[color-mix(in_srgb,var(--contour)_14%,var(--card))] text-contour">Best guess</span>}
            </li>
          ))}
        </ol>
      )}
    </figure>
  );
}

/** Parts the builder named that can't share a quad, each with the reason, and a way out. */
export function ConflictCard({ build, onDrop }: { build: DescribedBuild; onDrop: (said: string) => void }) {
  const involved = [...new Set(build.conflicts.flatMap((c) => c.said))];
  return (
    <section className="card border-flag shadow-[inset_4px_0_0_var(--flag)]" aria-labelledby="conflict-title">
      <h2 id="conflict-title" className="display m-0 text-[28px] font-extrabold leading-none text-flag">
        These parts don&apos;t fit together
      </h2>
      <p className="mb-4 mt-2 text-[14px] text-ink-2">Nothing was swapped. Every part below is one you named, so the fix is your call.</p>
      <ul className="m-0 grid list-none gap-3 p-0">
        {build.conflicts.map((c, k) => (
          <li key={k} className="rounded-md border border-line bg-paper p-3">
            <p className="m-0 flex flex-wrap items-center gap-1.5 text-[14px] font-semibold">
              {c.said.map((s, j) => (
                <span key={s} className="contents">
                  {j > 0 && (
                    <span className="text-muted" aria-hidden="true">
                      +
                    </span>
                  )}
                  <span className="rounded bg-flag-soft px-1.5 py-0.5 text-flag">{s}</span>
                </span>
              ))}
            </p>
            <p className="mb-0 mt-2 text-[14px] leading-relaxed text-ink">{c.reason}</p>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        {involved.map((s) => (
          <button key={s} type="button" className="btn btn-ghost min-h-[38px] text-[14px]" onClick={() => onDrop(s)}>
            Build without “{s}”
          </button>
        ))}
      </div>
    </section>
  );
}

function OriginTag({ part }: { part: BuiltPart }) {
  if (part.owned) return <span className="tag bg-[color-mix(in_srgb,var(--water)_12%,var(--card))] text-water">You have it</span>;
  if (part.named) return <span className="tag bg-[color-mix(in_srgb,var(--topo)_14%,var(--card))] text-topo">You named it</span>;
  if (part.filledBy === "gemini") return <span className="tag bg-[color-mix(in_srgb,var(--contour)_14%,var(--card))] text-contour">Gemini&apos;s pick</span>;
  return <span className="tag">Picked for you</span>;
}

/**
 * How many come in the pack, when the title says: shops sell one set of props ("2CW+2CCW"),
 * Amazon often a bag of ten — so prices beside each other need the count beside them.
 */
function packNote(title: string): string | null {
  const cw = title.match(/(\d+)\s*CW\s*\+\s*(\d+)\s*CCW/i);
  if (cw) return `${Number(cw[1]) + Number(cw[2])} props`;
  const pairs = title.match(/(\d+)\s*pairs?\b/i);
  if (pairs) return `${Number(pairs[1]) * 2} props`;
  const pcs = title.match(/(\d+)\s*(?:pcs|pieces|pack)\b/i) ?? title.match(/\b(?:set|pack) of (\d+)\b/i);
  return pcs ? `pack of ${pcs[1]}` : null;
}

/**
 * What it costs and where that price was seen. No buy links: the site names the part and what it
 * must fit, and the builder buys it wherever they like.
 */
function BuyColumn({ part }: { part: BuiltPart }) {
  const { listing } = part;
  if (part.owned) return <span className="num text-[13px] text-muted">Owned</span>;
  if (!listing) return <span className="text-[13px] text-muted">No price found</span>;
  return (
    <>
      <span className="num text-[15px] font-semibold">{usd(listing.price.amount * part.quantity)}</span>
      {part.quantity > 1 && <span className="num text-[12px] text-muted">{usd(listing.price.amount)} each</span>}
      {part.quantity === 1 && packNote(listing.title) && <span className="text-[12px] text-muted">{packNote(listing.title)}</span>}
      <span className="text-[12px] text-muted">Price seen at {listing.seller.name}</span>
    </>
  );
}
/** Every slot this kind of build needs, ticked — a part left out can't hide. */
function SlotChecklist({ slots }: { slots: NonNullable<DescribedBuild["slots"]> }) {
  const gaps = slots.filter((s) => !s.filled);
  return (
    <div className="border-b border-line px-[18px] py-3">
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Parts this build needs">
        {slots.map((s) => (
          <li key={s.slot} className={`tag ${s.filled ? "" : "tag-flag"}`}>
            <span aria-hidden="true">{s.filled ? "✓" : "✕"}</span>
            {SLOT_LABELS[s.slot]}
            <span className="sr-only">{s.filled ? " has a part" : " is missing"}</span>
          </li>
        ))}
      </ul>
      {gaps.map((g) => (
        <p key={g.slot} className="m-0 mt-2 text-[13px] text-flag">
          No {SLOT_LABELS[g.slot].toLowerCase()} yet: {g.reason}
        </p>
      ))}
    </div>
  );
}

const SPEC_SOURCE: Record<BuiltPart["specSource"], { label: string; className: string }> = {
  verified: { label: "Verified specs", className: "text-topo" },
  maker: { label: "Specs read from the maker's page", className: "text-water" },
  gemini: { label: "Specs from Gemini, not checked on a maker page", className: "text-contour" },
};

function PartRow({ part, onDifferent }: { part: BuiltPart; onDifferent?: (part: BuiltPart) => void }) {
  const { listing } = part;
  const source = SPEC_SOURCE[part.specSource];
  const sourceLink = part.sources.find((s) => s.url);
  return (
    <li className="grid grid-cols-[56px_minmax(0,1fr)] gap-3 border-t border-line py-3.5 first:border-t-0 sm:grid-cols-[64px_minmax(0,1fr)_auto]">
      <div className="h-14 w-14 overflow-hidden rounded-md border border-line bg-white sm:h-16 sm:w-16">
        {listing?.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={listing.imageUrl} alt="" loading="lazy" width={64} height={64} className="h-full w-full object-contain p-1" />
        )}
      </div>
      <div className="min-w-0">
        <p className="m-0 flex flex-wrap items-center gap-2">
          <span className="eyebrow">{SLOT_LABELS[part.slot]}</span>
          <OriginTag part={part} />
        </p>
        <p className="mb-0 mt-1 text-[15px] font-bold leading-snug [overflow-wrap:anywhere]">
          {part.quantity > 1 && <span className="num font-semibold text-ink-2">{part.quantity} × </span>}
          {part.brand} {part.model}
        </p>
        {part.said && part.named && <p className="m-0 text-[13px] text-ink-2">You said “{part.said}”</p>}
        <p className="m-0 text-[13px] text-muted">{part.why}</p>
        {part.facts.length > 0 && (
          <p className="num m-0 mt-1 text-[12px] text-ink-2 [overflow-wrap:anywhere]">
            {part.facts.map((f) => `${f.label} ${f.value}`).join(", ")}
          </p>
        )}
        <p className={`m-0 mt-1 text-[12px] ${source.className}`}>
          {source.label}
          {sourceLink?.says && <span className="text-muted"> — “{sourceLink.says}”</span>}
        </p>
        {part.unconfirmed.length > 0 && (
          <p className="m-0 mt-1 text-[12px] text-contour">Not confirmed by any source: {part.unconfirmed.join(", ")}</p>
        )}
        {onDifferent && !part.named && !part.owned && (
          <button
            type="button"
            className="mt-1.5 text-[13px] font-semibold text-ink-2 underline decoration-line underline-offset-[3px] hover:text-ink"
            onClick={() => onDifferent(part)}
            aria-label={`Try a different ${SLOT_LABELS[part.slot].toLowerCase()} instead of the ${part.brand} ${part.model}`}
          >
            Try a different one
          </button>
        )}
      </div>
      <div className="col-start-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 sm:col-start-3 sm:flex-col sm:flex-nowrap sm:items-end sm:justify-start sm:text-right">
        <BuyColumn part={part} />
      </div>
    </li>
  );
}

/**
 * The canopy the frame needs for its air unit, as a row like any part: as a note under the list it
 * was missed, and a mini whoop looked like it had nothing holding the camera.
 */
function MountRow({ mount }: { mount: NonNullable<DescribedBuild["mount"]> }) {
  const { listing } = mount;
  return (
    <li className="grid grid-cols-[56px_minmax(0,1fr)] gap-3 border-t border-line py-3.5 sm:grid-cols-[64px_minmax(0,1fr)_auto]">
      <div className="h-14 w-14 overflow-hidden rounded-md border border-line bg-white sm:h-16 sm:w-16">
        {listing?.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={listing.imageUrl} alt="" loading="lazy" width={64} height={64} className="h-full w-full object-contain p-1" />
        )}
      </div>
      <div className="min-w-0">
        <p className="m-0 flex flex-wrap items-center gap-2">
          <span className="eyebrow">Canopy</span>
          <span className="tag">Needed for your frame</span>
        </p>
        <p className="mb-0 mt-1 text-[15px] font-bold leading-snug [overflow-wrap:anywhere]">{mount.name}</p>
        <p className="m-0 text-[13px] text-muted">{mount.why}</p>
      </div>
      <div className="col-start-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 sm:col-start-3 sm:flex-col sm:flex-nowrap sm:items-end sm:justify-start sm:text-right">
        {listing ? (
          <>
            <span className="num text-[15px] font-semibold">{usd(listing.price.amount)}</span>
            <span className="text-[12px] text-muted">Price seen at {listing.seller.name}</span>
          </>
        ) : (
          <span className="text-[13px] text-muted">None verified yet</span>
        )}
      </div>
    </li>
  );
}

/**
 * A part the build needs and already has inside another: a whoop board with its receiver built in.
 * A row like any part, so the list reads complete. Left out, the build looked like it had no receiver.
 */
function BuiltInRow({ item }: { item: NonNullable<DescribedBuild["builtIn"]>[number] }) {
  return (
    <li className="grid grid-cols-[56px_minmax(0,1fr)] gap-3 border-t border-line py-3.5 sm:grid-cols-[64px_minmax(0,1fr)_auto]">
      <div className="grid h-14 w-14 place-items-center rounded-md border border-dashed border-line text-[20px] text-good sm:h-16 sm:w-16" aria-hidden="true">
        ✓
      </div>
      <div className="min-w-0">
        <p className="m-0 flex flex-wrap items-center gap-2">
          <span className="eyebrow">{SLOT_LABELS[item.slot]}</span>
          <span className="tag">Built in</span>
        </p>
        <p className="mb-0 mt-1 text-[15px] font-bold leading-snug [overflow-wrap:anywhere]">Already in your build</p>
        <p className="m-0 text-[13px] text-muted">{item.why}.</p>
      </div>
      <div className="col-start-2 sm:col-start-3 sm:text-right">
        <span className="num text-[13px] text-muted">Nothing to buy</span>
      </div>
    </li>
  );
}

/** The finished build: what it is, every part with where it came from, and the total. */
export function BuildList({
  build,
  onDifferent,
  actions,
}: {
  build: DescribedBuild;
  onDifferent?: (part: BuiltPart) => void;
  actions: ReactNode;
}) {
  const t = build.target!;
  const { pairs, clean } = build.checks;
  const open = pairs - clean;
  const unpriced = build.parts.filter((p) => !p.owned && !p.listing).length + (build.mount && !build.mount.listing ? 1 : 0);
  return (
    <section className="card p-0 shadow-card" aria-labelledby="build-title">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-[18px] pb-3 pt-4">
        <div>
          <h2 id="build-title" className="display m-0 text-[30px] font-extrabold leading-none">
            Your build
          </h2>
          <p className="m-0 mt-2 flex flex-wrap gap-1.5">
            <span className="tag">{FRAME_SIZE_LABELS[t.frameClass]}</span>
            <span className="tag">{t.cells}</span>
            <span className="tag">{VIDEO_LABELS[t.video]}</span>
          </p>
        </div>
        <p className={`m-0 max-w-[30ch] text-right text-[13px] font-semibold ${open === 0 ? "text-good" : "text-contour"}`}>
          {open === 0
            ? `✓ All ${pairs} fit checks passed`
            : `${clean} of ${pairs} fit checks passed, ${open} not confirmed`}
          <span className="block font-normal text-muted">{build.engine === "gemini" ? `Designed by ${build.model ?? "Gemini"}` : "Verified catalogue only"}</span>
        </p>
      </header>
      {build.slots && build.slots.length > 0 && <SlotChecklist slots={build.slots} />}
      <ul className="m-0 list-none px-[18px] py-1">
        {build.parts.map((part) => (
          <Fragment key={`${part.slot}-${part.brand}-${part.model}`}>
            <PartRow part={part} onDifferent={onDifferent} />
            {part.slot === "frame" && build.mount && <MountRow mount={build.mount} />}
            {(build.builtIn ?? [])
              .filter((b) => b.bySlot === part.slot)
              .map((b) => (
                <BuiltInRow key={b.slot} item={b} />
              ))}
          </Fragment>
        ))}
      </ul>
      <footer className="flex flex-wrap items-end justify-between gap-4 border-t border-line bg-card-2 px-[18px] py-4 [border-bottom-left-radius:14px] [border-bottom-right-radius:14px]">
        <div>
          <p className="m-0 text-[13px] text-muted">
            Total{build.parts.some((p) => p.owned) ? ", without what you have" : ""}
            {unpriced > 0 ? `, without ${unpriced} part${unpriced === 1 ? "" : "s"} with no listing` : ""}
          </p>
          <p className="display num m-0 text-[40px] font-black leading-none text-flag">{usd(build.totalUsd)}</p>
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </footer>
    </section>
  );
}
