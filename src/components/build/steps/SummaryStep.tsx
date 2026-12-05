"use client";

import { useMemo, useState } from "react";
import { useBuildStore } from "@/store/buildStore";
import { StepLayout } from "@/components/build/StepLayout";
import { CopyButton } from "@/components/build/CopyButton";
import { buildSummaryFromState, formatPartsListText, type CompatibilityStatus } from "@/lib/build/buildSummary";
import { buildShareUrl } from "@/lib/build/shareLink";
import { isNoGear } from "@/lib/compat/catalog";
import { selectionDisplayName } from "@/types/input";

// The theme's status inks: topo green for "fits", contour brown for "can't confirm", and the
// flag orange — the eye-catcher — reserved for a real conflict.
const STATUS_STYLES: Record<CompatibilityStatus, { box: string; icon: string }> = {
  verified: { box: "border-good text-good", icon: "✓" },
  unverified: { box: "border-dashed border-contour text-contour", icon: "!" },
  conflict: { box: "border-flag bg-flag-soft text-flag", icon: "✕" },
};

function StatCard({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="rounded-md border border-line bg-card p-3">
      <p className="eyebrow">{label}</p>
      <p className={`display mt-1.5 text-[24px] font-extrabold leading-none ${accent ? "text-flag" : "text-ink"}`}>
        {value}
      </p>
      {sub && <p className="mt-1 text-[12px] text-muted">{sub}</p>}
    </div>
  );
}

/**
 * Start over, on purpose.
 *
 * This throws away every answer and every chosen part, which is exactly what it is for and also
 * exactly why it asks first: the button sits next to "Copy Parts List" on a screen someone reaches
 * after fifteen steps of work, and a single stray click there should not be able to erase it.
 */
function RebuildButton() {
  const reset = useBuildStore((s) => s.reset);
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="btn btn-ghost">
        ↻ Rebuild from scratch
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-2 rounded-md border-[1.5px] border-flag bg-flag-soft px-2.5 py-1.5">
      <span className="text-[13px] font-semibold text-flag">Erase this build and start over?</span>
      <button type="button" onClick={() => reset()} className="btn btn-go min-h-0 px-3 py-1 text-[12px]">
        Yes, wipe it
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="btn btn-ghost min-h-0 px-3 py-1 text-[12px]"
      >
        Keep it
      </button>
    </span>
  );
}

export function SummaryStep() {
  const build = useBuildStore((s) => s.build);
  const goToStep = useBuildStore((s) => s.goToStep);

  // The parts list includes what holds the air unit when the frame doesn't, and a row for each
  // part another part already is, like a board's built-in receiver (buildSummary.ts).
  const summary = useMemo(() => buildSummaryFromState(build), [build]);
  const status = STATUS_STYLES[summary.mounting.status];

  return (
    <StepLayout
      title="Build Summary & Specifications"
      description="Your complete build. Each price is what that shop charged when it was checked. Buy the parts wherever you like."
    >
      {/* ── Calculated specs dashboard ── */}
      <div className="card space-y-3 bg-card-2">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <StatCard
            label="Total Cost"
            value={`$${summary.totalCost.toFixed(2)}${summary.totalIsPartial ? "+" : ""}`}
            sub={summary.totalIsPartial ? "Partial — some parts unpriced" : undefined}
            accent
          />
          <StatCard
            label="Power"
            value={summary.cellCount ?? "—"}
            sub={summary.nominalVoltage ? `${summary.nominalVoltage.toFixed(1)}V nominal` : undefined}
          />
          <StatCard label="Video" value={summary.videoEcosystemLabel} />
          <StatCard
            label="Est. Dry Weight"
            value={summary.estimatedDryWeightG ? `${summary.estimatedDryWeightG.min}–${summary.estimatedDryWeightG.max}g` : "—"}
            sub="Class estimate, excl. battery"
          />
          <StatCard label="Prop Size" value={summary.propSizeLabel ?? "—"} />
          <StatCard label="Class" value={summary.frameSizeLabel ?? "—"} />
        </div>

        <div className={`flex items-start gap-2.5 rounded-md border-[1.5px] bg-card px-3 py-2.5 ${status.box}`}>
          <span className="num font-bold">{status.icon}</span>
          <div>
            <p className="num text-[12px] font-semibold uppercase tracking-[0.08em]">Mounting: {summary.mounting.label}</p>
            <p className="mt-0.5 text-[13px] text-ink-2">{summary.mounting.detail}</p>
          </div>
        </div>

        {/* Weights are class-level estimates, not summed from part data — say so plainly. */}
        <p className="text-xs text-muted">
          Weight is a typical range for this build class, not a sum of your exact parts — the catalogue carries no
          per-part weights.
        </p>
      </div>

      {/* ── Build actions ── */}
      <div className="flex flex-wrap gap-2">
        <CopyButton
          getText={() => formatPartsListText(summary)}
          idleLabel="📋 Copy Parts List"
        />
        <CopyButton
          getText={() => buildShareUrl(build, window.location.origin)}
          idleLabel="🔗 Copy Share Link"
          doneLabel="Link copied!"
        />
        <RebuildButton />
      </div>

      {/* ── Parts overview ── */}
      {summary.parts.length === 0 ? (
        <p className="text-sm text-muted">No parts selected yet.</p>
      ) : (
        <ul className="space-y-2.5">
          {summary.parts.map((part) => (
            <li key={`${part.category}-${part.label}`} className="card flex gap-3 p-3">
              {/* Same white photo plate as the product cards — marketplace shots are shot on white. */}
              {part.builtIn ? (
                <div
                  className="grid h-20 w-20 shrink-0 place-items-center rounded-md border border-dashed border-line text-[26px] text-good"
                  aria-hidden="true"
                >
                  ✓
                </div>
              ) : (
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-md border border-line bg-white">
                  {part.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={part.imageUrl} alt={part.name} className="h-full w-full object-contain p-1" />
                  )}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="eyebrow">{part.label}</p>
                    <p className="mt-1 text-[15px] font-bold leading-snug text-ink">{part.name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => goToStep(part.stepId)}
                    className="btn btn-ghost min-h-0 shrink-0 px-3 py-1 text-[12px]"
                  >
                    Modify
                  </button>
                </div>

                {part.specs.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {part.specs.map((spec) => (
                      <span key={spec} className="tag">
                        {spec}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  {part.builtIn ? (
                    <span className="display text-[18px] font-black uppercase leading-none text-good">Included</span>
                  ) : (
                    <span
                      className={`display text-[22px] font-black leading-none ${part.price != null ? "text-flag" : "text-locked"}`}
                    >
                      {part.price != null ? `$${part.price.toFixed(2)}` : "No price"}
                    </span>
                  )}
                  {/* No buy links: the site names the part, the builder buys it wherever they like. */}
                  {part.soldBy && !part.builtIn && (
                    <span className="num text-[11px] uppercase tracking-[0.08em] text-muted">Price seen at {part.soldBy}</span>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* ── Gear the builder already owns: part of the build, not of the total ── */}
      {(!isNoGear(build.initialGear.controller) || !isNoGear(build.initialGear.goggles)) && (
        <section className="space-y-2" aria-labelledby="owned-gear">
          <h3 id="owned-gear" className="display text-[18px] font-black uppercase tracking-[0.02em] text-ink">
            Already yours
          </h3>
          <ul className="m-0 grid list-none gap-2 p-0">
            {(
              [
                ["Radio", "initial_gear", build.initialGear.controller],
                ["Goggles", "initial_gear", build.initialGear.goggles],
              ] as const
            )
              .filter(([, , sel]) => !isNoGear(sel))
              .map(([label, step, sel]) => (
                <li key={label} className="card flex items-center justify-between gap-3 p-3">
                  <span className="min-w-0">
                    <span className="eyebrow">{label}</span>
                    <span className="block text-[15px] font-bold text-ink">{selectionDisplayName(sel)}</span>
                    <span className="text-[12px] text-muted">You said you have this, so it isn&apos;t in the total. Want to buy one instead? Change it to “Not yet”.</span>
                  </span>
                  <button type="button" onClick={() => goToStep(step)} className="btn btn-ghost min-h-0 shrink-0 px-3 py-1 text-[12px]">
                    Change
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}

    </StepLayout>
  );
}
