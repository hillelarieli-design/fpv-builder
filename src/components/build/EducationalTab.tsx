"use client";

import { useState } from "react";
import { EDUCATIONAL_CONTENT } from "@/lib/content/educationalContent";

export function EducationalTab({ topicId, label = "New to FPV? Learn about" }: { topicId: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const topic = EDUCATIONAL_CONTENT[topicId];
  if (!topic) return null;

  return (
    <div className="text-sm">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 text-muted hover:text-ink transition-colors"
        aria-expanded={open}
      >
        <span className={`text-xs transition-transform ${open ? "rotate-90" : ""}`}>›</span>
        <span>
          💡 {label} <span className="underline decoration-dotted underline-offset-2">{topic.title}</span>
        </span>
      </button>
      {open && (
        <div className="mt-2 ml-5 space-y-2 rounded-md border border-line bg-paper p-3 text-ink">
          <p className="font-medium not-italic text-ink">{topic.whatItIs}</p>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <p className="text-[#16A34A] font-bold text-xs uppercase tracking-wide mb-1">Pros</p>
              <ul className="list-disc list-inside space-y-1 font-medium not-italic text-ink">
                {topic.pros.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[#DC2626] font-bold text-xs uppercase tracking-wide mb-1">Cons</p>
              <ul className="list-disc list-inside space-y-1 font-medium not-italic text-ink">
                {topic.cons.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          </div>
          <p className="font-medium not-italic text-ink pt-1">{topic.guidance}</p>
        </div>
      )}
    </div>
  );
}
