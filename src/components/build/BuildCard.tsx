"use client";

import { useMemo } from "react";
import { useBuildStore } from "@/store/buildStore";
import { BUILD_STEP_ORDER, FRAME_SIZE_LABELS, VIDEO_SYSTEM_LABELS } from "@/types/taxonomy";
import type { PartCategory } from "@/types/taxonomy";
import { buildSummaryFromState } from "@/lib/build/buildSummary";
import { Topo } from "@/components/ui/Topo";

/**
 * The build's "ID card" — the field-guide theme's character sheet, pointed at a quad.
 *
 * Every figure comes from buildSummaryFromState, which reports honestly: the cost carries a "+"
 * when a chosen part has no resolved price, and weight is a frame-class estimate because the
 * catalogue has no per-part weights. The striped bar tracks steps cleared, the way XP fills.
 */
export function BuildCard() {
  const build = useBuildStore((s) => s.build);
  const summary = useMemo(() => buildSummaryFromState(build), [build]);

  const stepsDone = BUILD_STEP_ORDER.filter((id) => build.completedSteps.has(id) || build.skippedSteps.has(id)).length;
  const total = BUILD_STEP_ORDER.length;
  const pct = Math.round((stepsDone / total) * 100);

  // Exact split, not toFixed(0) — that rounds, and a big "$313" over ".40" reads as $313.40.
  const [dollars, cents] = summary.totalCost.toFixed(2).split(".");

  const partCount = new Set<PartCategory>([
    ...(Object.keys(build.selections) as PartCategory[]),
    ...(Object.keys(build.resolvedListings) as PartCategory[]),
  ]).size;

  const title = build.frameSizeClass ? FRAME_SIZE_LABELS[build.frameSizeClass] : "Untitled quad";
  const subtitle = [build.cellCount, build.videoSystem ? VIDEO_SYSTEM_LABELS[build.videoSystem] : null]
    .filter(Boolean)
    .join(" · ");

  const compatDot =
    summary.mounting.status === "verified" ? "text-good" : summary.mounting.status === "conflict" ? "text-flag" : "text-muted";

  return (
    <section className="card relative overflow-hidden" aria-label="Your build">
      <Topo className="absolute -right-10 -top-8 h-[240px] w-[240px] text-contour opacity-30" />

      <div className="relative">
        <p className="eyebrow">Your build</p>
        <h2 className="display mt-1.5 text-[28px] font-extrabold leading-none">{title}</h2>
        <p className="mt-1 text-[13px] text-muted">{subtitle || "Answer the questions to lock in a class"}</p>
      </div>

      <div className="relative mt-4 flex items-baseline justify-between gap-2">
        <p className="display text-[48px] font-black leading-[0.9]">
          ${dollars}
          {summary.totalIsPartial && <span className="text-flag">+</span>}
          <small className="num ml-1 align-baseline text-[13px] font-semibold normal-case tracking-normal text-muted">
            .{cents} USD
          </small>
        </p>
        <p className="text-right">
          <span className="eyebrow block">Parts</span>
          <b className="display text-[20px] font-extrabold leading-none text-flag">{partCount}</b>
        </p>
      </div>

      <div className="bar relative mt-3" role="progressbar" aria-valuenow={stepsDone} aria-valuemin={0} aria-valuemax={total} aria-label="Build progress">
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="num relative mt-1.5 flex justify-between text-[12px] text-muted">
        <span>
          {stepsDone} / {total} steps
        </span>
        <span>{pct}%</span>
      </div>

      <div className="relative mt-3.5 flex flex-wrap gap-1.5">
        {summary.cellCount && (
          <span className="tag text-water">
            <span className="dot" />
            {summary.cellCount}
            {summary.nominalVoltage ? ` ${summary.nominalVoltage.toFixed(1)}V` : ""}
          </span>
        )}
        {summary.estimatedDryWeightG && (
          <span className="tag text-contour">
            <span className="dot" />
            {summary.estimatedDryWeightG.min}–{summary.estimatedDryWeightG.max} g
          </span>
        )}
        <span className={`tag ${compatDot}`}>
          <span className="dot" />
          {summary.mounting.label}
        </span>
      </div>
    </section>
  );
}
