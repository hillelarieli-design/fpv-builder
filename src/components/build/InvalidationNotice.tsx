"use client";

import { useBuildStore } from "@/store/buildStore";
import type { InvalidatedPart } from "@/types/buildState";

/**
 * Reasons a part left the build because it isn't NEEDED any more — gear the builder already owns, a
 * receiver a DJI remote makes unnecessary — rather than because it stopped fitting. Those were shown
 * as "no longer compatible … please re-pick them", which told the builder to buy a radio they own.
 */
const NOT_NEEDED = /^(you already own|not needed|line of sight needs no)/i;

const reasonText = (p: InvalidatedPart) => p.reason.replace(/^Incompatible:\s*/, "");

/**
 * Tells the user when changing an earlier step auto-removed parts further down the build.
 * Silently emptying someone's selections would be far worse than an extra banner, so this
 * names every dropped part and why — each part and reason once, and split into the parts that no
 * longer fit (re-pick them) and the ones that simply aren't needed (nothing to do).
 */
export function InvalidationNotice() {
  const invalidated = useBuildStore((s) => s.build.invalidatedParts);
  const acknowledge = useBuildStore((s) => s.acknowledgeInvalidations);

  const unique = invalidated.filter(
    (p, i, all) => all.findIndex((q) => q.label === p.label && reasonText(q) === reasonText(p)) === i
  );
  if (unique.length === 0) return null;

  const notNeeded = unique.filter((p) => NOT_NEEDED.test(reasonText(p)));
  const misfits = unique.filter((p) => !NOT_NEEDED.test(reasonText(p)));
  const count = (n: number) => `${n} ${n === 1 ? "part was" : "parts were"}`;

  return (
    <div className="rounded-lg border-2 border-flag bg-flag-soft p-3.5" role="alert">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-2.5">
          {misfits.length > 0 && (
            <Group
              title={`${count(misfits.length)} removed — no longer compatible`}
              items={misfits}
              footer={`Please re-pick ${misfits.length === 1 ? "it" : "them"}.`}
            />
          )}
          {notNeeded.length > 0 && (
            <Group
              title={`${count(notNeeded.length)} taken off your list — not needed`}
              items={notNeeded}
              footer="Nothing to do: your build doesn't need to buy these."
            />
          )}
        </div>
        <button type="button" onClick={acknowledge} className="shrink-0 btn btn-ghost min-h-0 px-3 py-1 text-xs">
          Dismiss
        </button>
      </div>
    </div>
  );
}

function Group({ title, items, footer }: { title: string; items: InvalidatedPart[]; footer: string }) {
  return (
    <div>
      <p className="text-sm font-bold text-ink">{title}</p>
      <ul className="mt-1.5 space-y-1">
        {items.map((item) => (
          <li key={`${item.category}-${item.reason}`} className="text-xs font-medium text-ink">
            <span className="font-bold">{item.label}:</span> {reasonText(item)}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-ink-2">{footer}</p>
    </div>
  );
}
