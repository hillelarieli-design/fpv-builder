import Link from "next/link";
import { Topo } from "@/components/ui/Topo";
import { ModeSwitch } from "@/components/ui/ModeSwitch";

/** What each hardware step enforces — every line here is a rule the build actually applies. */
const ROUTE: Array<{ step: string; rule: string }> = [
  { step: "Frame", rule: "Locked to the size class you pick" },
  { step: "Motors", rule: "Full sets of 4, KV matched to your voltage" },
  { step: "Props", rule: "Tri-blade only, fitted to your motor shaft" },
  { step: "Flight stack", rule: "FC + ESC together, sized to your frame" },
  { step: "Camera", rule: "Digital shows DJI only · analog shows analog only" },
  { step: "VTX", rule: "Analog only — a DJI air unit already is one" },
  { step: "Receiver", rule: "Matched to your radio's protocol" },
  { step: "Battery", rule: "Packs matched to your cell count" },
];

export default function Home() {
  return (
    <div className="flex min-h-full flex-col pb-12">
      <header className="sticky top-0 z-20 border-b border-line bg-paper px-4 py-2.5">
        <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-3.5">
          <span className="flex items-center gap-2.5">
            <span className="brand-mark" aria-hidden="true" />
            <b className="display whitespace-nowrap text-[22px] font-black leading-none tracking-[0.02em] sm:text-[26px]">
              FPV <i className="not-italic text-flag">Builder</i>
            </b>
          </span>
          <ModeSwitch />
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-[1180px] items-start gap-10 px-4 pt-9 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <section>
          <p className="eyebrow">Field guide · first quad</p>
          <h1 className="display mb-[18px] mt-2.5 text-[clamp(52px,9vw,112px)] font-black leading-[0.86] [text-wrap:balance]">
            Build a quad that <span className="text-flag">actually flies</span>
          </h1>
          <p className="mb-5 max-w-[48ch] text-[16px] text-ink-2">
            Say the quad you want in a sentence, or answer a few questions and pick every part from a board that only
            shows what fits. Either way: no guesswork on mounting holes, no single motors sold as a set.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/describe" className="btn btn-go">
              Describe your quad
            </Link>
            <Link href="/build" className="btn">
              Build step by step
            </Link>
          </div>

          <div className="mt-8 grid max-w-[520px] grid-cols-3 gap-2">
            {[
              ["Answer", "5 questions"],
              ["Pick", "One part per step"],
              ["Fly", "Checked for fit"],
            ].map(([word, note]) => (
              <div key={word} className="border-t-2 border-ink pt-1.5">
                <b className="display block text-[18px] font-extrabold leading-tight">{word}</b>
                <span className="num text-[12px] text-muted">{note}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card relative overflow-hidden p-[22px] shadow-card">
          <Topo className="absolute -right-12 -top-10 h-[260px] w-[260px] text-contour opacity-25" />
          <div className="relative">
            <p className="eyebrow">What gets checked</p>
            <h2 className="display mb-1 mt-1.5 text-[30px] font-extrabold leading-none">The route</h2>
            <p className="mb-4 text-[14px] text-muted">One part per step, each one locked to the answers before it.</p>

            <ol className="m-0 grid list-none p-0">
              {ROUTE.map(({ step, rule }, i) => (
                <li
                  key={step}
                  className={`grid grid-cols-[22px_1fr] items-baseline gap-2.5 py-2.5 ${i === 0 ? "" : "border-t border-line"}`}
                >
                  <span className="num text-[12px] text-flag">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <b className="display block text-[17px] font-extrabold leading-none">{step}</b>
                    <span className="text-[13px] text-ink-2">{rule}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
    </div>
  );
}
