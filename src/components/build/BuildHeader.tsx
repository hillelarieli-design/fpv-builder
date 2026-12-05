import Link from "next/link";
import { ModeSwitch, type Mode } from "@/components/ui/ModeSwitch";

/** The step-by-step builder's top bar: the brand, a label, and the tabs. */
export function BuildHeader({ current, label }: { current: Mode; label?: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper px-4 py-2.5">
      <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-3.5">
        <Link href="/" className="flex items-center gap-2.5 text-ink no-underline">
          <span className="brand-mark" aria-hidden="true" />
          <b className="display whitespace-nowrap text-[22px] font-black leading-none tracking-[0.02em] sm:text-[26px]">
            FPV <i className="not-italic text-flag">Builder</i>
          </b>
        </Link>
        <div className="flex items-center gap-4">
          {label && <p className="eyebrow hidden md:block">{label}</p>}
          <ModeSwitch current={current} />
        </div>
      </div>
    </header>
  );
}
