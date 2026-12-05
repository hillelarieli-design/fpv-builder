"use client";

import { useState } from "react";

/**
 * Copies text to the clipboard with visible success/failure feedback.
 *
 * navigator.clipboard is unavailable on non-HTTPS origins and can be permission-blocked,
 * so this falls back to a hidden textarea + execCommand. If both fail the button says so
 * rather than silently pretending it worked.
 */
export function CopyButton({
  getText,
  idleLabel,
  doneLabel = "Copied!",
  className = "",
}: {
  getText: () => string;
  idleLabel: string;
  doneLabel?: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "done" | "error">("idle");

  async function copy() {
    const text = getText();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error("execCommand copy failed");
      }
      setState("done");
    } catch {
      setState("error");
    }
    setTimeout(() => setState("idle"), 2000);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={`btn text-sm ${
        state === "error" ? "border-flag bg-flag-soft text-flag" : state === "done" ? "border-good text-good" : "btn-ghost"
      } ${className}`}
    >
      {state === "done" ? doneLabel : state === "error" ? "Copy failed — select manually" : idleLabel}
    </button>
  );
}
