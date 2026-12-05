"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { BuildTarget, ContractCategory } from "@/lib/compat/contracts";
import { NAMEABLE_PARTS, VERIFIED_PARTS } from "@/lib/compat/catalog";
import type { DescribedBuild } from "@/lib/describe/types";
import { fromCatalogue } from "@/lib/describe/fromCatalogue";
import { parseRequest } from "@/lib/describe/parseRequest";
import { handoffBlocker, partsListText, toBuildState } from "@/lib/describe/handoff";
import { encodeBuild, SHARE_PARAM } from "@/lib/build/shareLink";
import { FRAME_SIZE_LABELS } from "@/types/taxonomy";
import { CopyButton } from "@/components/build/CopyButton";
import { ModeSwitch } from "@/components/ui/ModeSwitch";
import { BuildList, ConflictCard, SentenceEcho } from "@/components/describe/ResultView";
import { useVoice } from "@/components/describe/useVoice";

/**
 * Describe it, on the static site: the sentence is read and the drone built right here in the
 * browser, from the verified catalogue alone — no AI, no server, no key. The reader fixes typos and
 * says so; when it still can't tell the size or the video system, it asks rather than quietly
 * building the default 5" DJI.
 */

/** Sentences that show what it understands — the typo one on purpose, the last one doesn't fit together. */
const EXAMPLES = [
  "I want a five inch drone with a SpeedyBee F405 V5 stack, neon motors and an O4 Pro air unit",
  "Cheap 3 inch toothpick, analog",
  "An analog whoop. I already have a RadioMaster Pocket",
  "5 inhc freestlye, walksnal",
  "Volador VD5 frame with XING2 1404 motors",
];

/** Named parts that settle a build answer on their own: a frame sets the size, an air unit the video. */
const SETS_SIZE = new Set<ContractCategory>(["frame", "motor", "props"]);
const SETS_VIDEO = new Set<ContractCategory>(["vtx_cam_combo", "camera", "vtx", "goggles"]);

/** What the sentence left open: no size word and no part that sets it, likewise for video. */
function leftOpen(text: string): { size: boolean; video: boolean } {
  const r = parseRequest(text, [...VERIFIED_PARTS, ...NAMEABLE_PARTS]);
  const named = r.mentions.filter((m) => m.status === "matched" && m.category);
  return {
    size: !r.frameClass && !named.some((m) => SETS_SIZE.has(m.category!)),
    video: !r.video && !named.some((m) => SETS_VIDEO.has(m.category!)),
  };
}

const SIZE_CHOICES: Array<[label: string, words: string]> = [
  ["Whoop (tiny, indoor)", "whoop"],
  ["Cinewhoop (ducted)", "cinewhoop"],
  ['3" toothpick', "3 inch"],
  ['5" freestyle', "5 inch"],
  ['7" long range', "7 inch long range"],
];
const VIDEO_CHOICES: Array<[label: string, words: string]> = [
  ["Analog (cheapest)", "analog"],
  ["DJI digital", "DJI"],
  ["Walksnail digital", "walksnail"],
  ["HDZero digital", "hdzero"],
];
const VIDEO_LABELS: Record<BuildTarget["video"], string> = {
  analog: "analog video",
  dji: "DJI digital video",
  walksnail: "Walksnail digital video",
  hdzero: "HDZero digital video",
  none: "no camera",
};

export function DescribeBuilder() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [build, setBuild] = useState<DescribedBuild | null>(null);
  const [open, setOpen] = useState<{ size: boolean; video: boolean } | null>(null);
  const [drop, setDrop] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emptyHint, setEmptyHint] = useState(false);
  const before = useRef("");
  const answerRef = useRef<HTMLElement>(null);
  const ideaRef = useRef<HTMLTextAreaElement>(null);

  /**
   * Builds the sentence. `guess` builds even when the size or video was left open — the builder
   * pressed "pick for me" — and then says what it picked.
   */
  const run = useCallback((sentence: string, dropped: string[] = [], guess = false) => {
    const trimmed = sentence.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setDrop(dropped);
    // A tick first, so "Building…" shows before the catalogue search holds the page.
    window.setTimeout(() => {
      try {
        const result = fromCatalogue(trimmed, dropped);
        const missing = leftOpen(trimmed);
        // Asked only for a build that would otherwise come out: a conflict is shown as it is.
        if (!guess && result.status === "built" && (missing.size || missing.video)) {
          setOpen(missing);
          setBuild(null);
        } else {
          const picked = [
            ...(guess && missing.size && result.target ? [`You didn't say a size, so it picked a ${FRAME_SIZE_LABELS[result.target.frameClass]}.`] : []),
            ...(guess && missing.video && result.target ? [`You didn't say a video system, so it picked ${VIDEO_LABELS[result.target.video]}.`] : []),
          ];
          setOpen(null);
          setBuild({ ...result, notes: [...picked, ...result.notes] });
        }
        window.history.replaceState(null, "", `${window.location.pathname}?q=${encodeURIComponent(trimmed)}`);
        // On a phone the answer lands below the examples; bring it up.
        if (window.matchMedia("(max-width: 1023px)").matches) {
          requestAnimationFrame(() => answerRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong building that. Try again.");
      } finally {
        setLoading(false);
      }
    }, 0);
  }, []);

  // A sentence in the address bar (a reload, or Back from the step-by-step builder) is built again.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q")?.trim().slice(0, 600);
    if (!q) return;
    const t = window.setTimeout(() => {
      setText(q);
      run(q);
    }, 0);
    return () => window.clearTimeout(t);
  }, [run]);

  const [heardIt, setHeardIt] = useState(false);
  const buildButton = useRef<HTMLButtonElement>(null);
  const voice = useVoice(
    useMemo(
      () => ({
        onPreview: (heard: string) => setText(`${before.current} ${heard}`.trim()),
        onFinal: (heard: string) => {
          setText(`${before.current} ${heard}`.trim());
          setHeardIt(true);
          requestAnimationFrame(() => buildButton.current?.focus());
        },
      }),
      []
    )
  );

  function toggleMic() {
    if (voice.state === "listening") return void voice.stop();
    before.current = text.trim();
    setHeardIt(false);
    voice.start();
  }

  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!text.trim()) {
      setEmptyHint(true);
      ideaRef.current?.focus();
      return;
    }
    run(text);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
  }

  /** An answer to "what size?" or "what video?" is added to their sentence, then it builds again. */
  function answer(words: string) {
    const next = `${text.trim().replace(/[.,;\s]+$/, "")}, ${words}`;
    setText(next);
    run(next, drop);
  }

  function openInSteps() {
    if (!build) return;
    const state = toBuildState(build);
    if (state) router.push(`/build?${SHARE_PARAM}=${encodeBuild(state)}`);
  }

  const blocker = build ? handoffBlocker(build) : null;
  const listening = voice.state === "listening";

  return (
    <div className="flex min-h-full flex-col pb-16">
      <header className="sticky top-0 z-20 border-b border-line bg-paper px-4 py-2.5">
        <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-3.5">
          <Link href="/" className="flex items-center gap-2.5 text-ink no-underline">
            <span className="brand-mark" aria-hidden="true" />
            <b className="display whitespace-nowrap text-[22px] font-black leading-none tracking-[0.02em] sm:text-[26px]">
              FPV <i className="not-italic text-flag">Builder</i>
            </b>
          </Link>
          <ModeSwitch current="describe" />
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-[1180px] items-start gap-9 px-4 pt-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <section className="lg:sticky lg:top-[84px]">
          <h1 className="display m-0 text-[clamp(44px,7vw,84px)] font-black leading-[0.88] [text-wrap:balance]">
            Say the quad you want
          </h1>
          <p className="mb-6 mt-4 max-w-[46ch] text-[16px] text-ink-2">
            Type or say it. The whole drone is built from parts this site has checked, and every part is checked against
            every other. Typos are fine, and if it can&apos;t tell what you mean, it asks.
          </p>

          <form onSubmit={submit} className="card p-0 shadow-card focus-within:border-flag focus-within:shadow-[0_0_0_1px_var(--flag)]">
            <label htmlFor="idea" className="block px-[18px] pt-4 text-[13px] font-semibold text-ink-2">
              Your quad, in your words
            </label>
            <textarea
              ref={ideaRef}
              id="idea"
              name="idea"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setEmptyHint(false);
              }}
              aria-invalid={emptyHint || undefined}
              aria-describedby="idea-hint"
              onKeyDown={onKeyDown}
              rows={4}
              maxLength={600}
              autoComplete="off"
              spellCheck={false}
              placeholder="A 5 inch with a SpeedyBee F405 V5 stack and an O4 Pro air unit. I already have a RadioMaster Boxer…"
              className="block w-full resize-y border-0 bg-transparent px-[18px] pb-3 pt-2 text-[18px] leading-relaxed placeholder:text-muted focus-visible:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-3 py-3">
              <button
                type="button"
                onClick={toggleMic}
                disabled={voice.state === "unsupported" || voice.state === null}
                aria-pressed={listening}
                aria-label={listening ? "Stop listening" : "Speak your idea"}
                className={`btn min-h-[44px] gap-2 ${listening ? "border-flag bg-flag-soft text-flag" : ""}`}
              >
                <MicIcon />
                <span>{listening ? "Listening… tap when done" : "Speak"}</span>
              </button>
              <button ref={buildButton} type="submit" className="btn btn-go min-h-[44px] px-5" disabled={loading} aria-busy={loading}>
                {loading ? "Building…" : "Build it"}
              </button>
            </div>
          </form>
          <p
            id="idea-hint"
            className={`mt-2 text-[12px] ${emptyHint || voice.error ? "text-flag" : heardIt ? "font-semibold text-topo" : "text-muted"}`}
            aria-live="polite"
          >
            {(emptyHint ? "Type or say the quad you want first, then build it." : null) ??
              voice.error ??
              (heardIt
                ? "That's what I heard. Fix any word in the box, then press Build it."
                : listening
                  ? "Talk naturally. Tap again when you're done."
                  : voice.state === "unsupported"
                    ? "Voice input isn't available in this browser. Typing works the same."
                    : "Enter builds it. Shift + Enter for a new line.")}
          </p>

          <div className="mt-6">
            <p className="m-0 text-[13px] font-semibold text-ink-2">Try one</p>
            <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
              {EXAMPLES.map((ex) => (
                <li key={ex} className="max-w-full">
                  <button
                    type="button"
                    className="chip max-w-full text-left [overflow-wrap:anywhere] hover:border-ink"
                    onClick={() => {
                      setText(ex);
                      run(ex);
                    }}
                  >
                    {ex}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section ref={answerRef} aria-live="polite" aria-busy={loading} className="grid min-w-0 scroll-mt-[72px] gap-5">
          {error && (
            <p className="banner m-0 border-flag text-flag" role="alert">
              {error}
            </p>
          )}

          {loading && (
            <p className="card m-0 p-5 display text-[22px] font-extrabold leading-none" role="status">
              Building your drone…
            </p>
          )}

          {!loading && open && <Questions open={open} onAnswer={answer} onGuess={() => run(text, drop, true)} />}

          {!build && !open && !error && !loading && <EmptyState />}

          {!loading && build && build.status !== "empty" && (
            <>
              <SentenceEcho build={build} />

              {drop.length > 0 && (
                <p className="m-0 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
                  Left out:
                  {drop.map((d) => (
                    <button key={d} type="button" className="chip" onClick={() => run(text, drop.filter((x) => x !== d))} aria-label={`Put “${d}” back in`}>
                      {d} <span aria-hidden="true">↺</span>
                    </button>
                  ))}
                </p>
              )}

              {build.notes.length > 0 && (
                <ul className="m-0 grid list-none gap-2 p-0">
                  {build.notes.map((n) => (
                    <li key={n} className="banner">
                      {n}
                    </li>
                  ))}
                </ul>
              )}

              {build.status === "conflict" && <ConflictCard build={build} onDrop={(said) => run(text, [...drop, said])} />}

              {build.status === "built" && (
                <BuildList
                  build={build}
                  actions={
                    <>
                      <CopyButton getText={() => partsListText(build)} idleLabel="Copy parts list" className="btn btn-ghost" />
                      <button type="button" className="btn" onClick={openInSteps} disabled={Boolean(blocker)} title={blocker ?? undefined}>
                        Open in step by step
                      </button>
                    </>
                  }
                />
              )}
              {build.status === "built" && (
                <p className="m-0 -mt-2 text-[12px] text-muted">
                  {blocker ?? "Opening it in step by step replaces the build saved there, and you can change any step from that point."}
                </p>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}

/** The size or video the sentence left open, asked instead of guessed. */
function Questions({ open, onAnswer, onGuess }: { open: { size: boolean; video: boolean }; onAnswer: (words: string) => void; onGuess: () => void }) {
  // One at a time: the size first, since what fits it decides which video systems can go on it.
  const [title, choices] = open.size ? ["What size drone?", SIZE_CHOICES] : ["Which video system?", VIDEO_CHOICES];
  return (
    <div className="card grid gap-3 p-5">
      <h2 className="display m-0 text-[26px] font-extrabold leading-none">{title}</h2>
      <p className="m-0 text-[14px] text-ink-2">
        Your sentence didn&apos;t say{open.size && open.video ? " the size or the video system" : open.size ? " the size" : " the video system"}, so instead of
        guessing, pick one.
      </p>
      <div className="flex flex-wrap gap-2">
        {choices.map(([label, words]) => (
          <button key={words} type="button" className="chip hover:border-ink" onClick={() => onAnswer(words)}>
            {label}
          </button>
        ))}
      </div>
      <button type="button" className="justify-self-start text-[13px] text-ink-2 underline underline-offset-[3px] hover:text-ink" onClick={onGuess}>
        Not sure — pick for me
      </button>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="card hatch grid gap-3 border-line bg-transparent p-6">
      <h2 className="display m-0 text-[26px] font-extrabold leading-none">How it builds</h2>
      <dl className="m-0 grid gap-2.5 text-[14px]">
        <Row term="Your parts">A part this site has checked is kept exactly: “SpeedyBee F405 V5 stack”, “O4 Pro”. One it doesn&apos;t know is said out loud, never swapped.</Row>
        <Row term="The rest">Every other part is picked from the checked parts, so the whole drone works.</Row>
        <Row term="Checked">Every part is checked against every other: mounts and screw threads, voltage, prop size, video and radio links.</Row>
        <Row term="Your gear">“I have a Boxer” or “my DJI Goggles 3” is used, not bought again.</Row>
        <Row term="Typos">“anolog” or “walksnal” is read as you meant it, and it tells you so.</Row>
      </dl>
      <p className="m-0 text-[13px] text-muted">If two parts you name can&apos;t share a quad, it tells you which and why, instead of swapping one.</p>
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-3">
      <dt className="font-semibold text-ink">{term}</dt>
      <dd className="m-0 text-ink-2">{children}</dd>
    </div>
  );
}

function MicIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}
