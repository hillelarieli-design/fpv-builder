import Link from "next/link";

export type Mode = "steps" | "describe";

/**
 * The site's tabs, in every header: building step by step, and saying the quad you want in a
 * sentence. Both run on the same verified catalogue, in the browser — the static site has no server.
 */
export function ModeSwitch({ current }: { current?: Mode }) {
  const item = (mode: Mode, href: string, label: string, short: string) => (
    <Link
      href={href}
      aria-current={current === mode ? "page" : undefined}
      className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-semibold no-underline transition-colors ${
        current === mode ? "bg-ink text-paper" : "text-ink-2 hover:bg-card-2 hover:text-ink"
      }`}
    >
      <span className="sm:hidden">{short}</span>
      <span className="hidden sm:inline">{label}</span>
    </Link>
  );
  return (
    <nav aria-label="Shop and builders" className="flex items-center gap-1 rounded-lg border border-line bg-card p-1">
      {item("steps", "/build", "Step by step", "Build")}
      {item("describe", "/describe", "Describe it", "Describe")}
    </nav>
  );
}
