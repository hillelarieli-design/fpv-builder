import type { ReactNode } from "react";

/**
 * A step on the board: big condensed uppercase title with a rule running off to the right —
 * the field-guide theme's tier header — then the step's own content.
 */
export function StepLayout({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="display m-0 text-[clamp(30px,4.2vw,44px)] font-black leading-[0.92] [text-wrap:balance]">
            {title}
          </h2>
          <span className="min-w-[30px] flex-1 border-t border-line" aria-hidden="true" />
        </div>
        {description && <p className="mt-2 max-w-[60ch] text-[15px] text-ink-2">{description}</p>}
      </div>
      {children}
    </div>
  );
}
