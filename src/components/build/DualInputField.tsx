"use client";

import { useMemo, useRef, useState } from "react";
import type { CatalogItem, PartSelection } from "@/types/input";
import { selectionDisplayName } from "@/types/input";
import type { BuildStepId, PartCategory } from "@/types/taxonomy";
import type { BuildState } from "@/types/buildState";
import { getCatalogItems } from "@/lib/taxonomy/catalogCatalog";
import { evaluateSpec } from "@/lib/compatibility/engine";
import { shortReasonFor } from "@/lib/compatibility/shortReasons";
import { parseFreeText } from "@/lib/parser/freeTextSpecParser";

interface DualInputFieldProps {
  placeholder?: string;
  value: PartSelection;
  onChange: (selection: PartSelection) => void;
  state: BuildState;
  stepId: BuildStepId;
  category: PartCategory | "controller" | "goggles";
  catalogItems?: CatalogItem[];
}

const MAX_SUGGESTIONS = 8;

export function DualInputField({ placeholder, value, onChange, state, stepId, category, catalogItems }: DualInputFieldProps) {
  const [query, setQuery] = useState(() => (value.kind === "none" ? "" : selectionDisplayName(value)));
  const [open, setOpen] = useState(false);
  const blurTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const items = catalogItems ?? getCatalogItems(category as PartCategory);
  const evaluated = useMemo(
    () =>
      items.map((item) => ({
        item,
        ...evaluateSpec(state, stepId, category as PartCategory, item.specs),
      })),
    [items, state, stepId, category]
  );

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = evaluated.filter(
      (e) => !q || e.item.displayName.toLowerCase().includes(q) || e.item.aliases?.some((a) => a.toLowerCase().includes(q))
    );
    const compatible = matches.filter((m) => m.compatible);
    const incompatible = matches.filter((m) => !m.compatible);
    return [...compatible, ...incompatible].slice(0, MAX_SUGGESTIONS);
  }, [query, evaluated]);

  const currentWarning =
    value.kind === "freetext"
      ? shortReasonFor(evaluateSpec(state, stepId, category as PartCategory, value.parsed.extracted).blockedReasonCodes)
      : value.kind === "catalog"
        ? shortReasonFor(evaluated.find((e) => e.item.id === value.item.id)?.blockedReasonCodes ?? [])
        : null;

  function commitCatalogItem(item: CatalogItem) {
    setQuery(item.displayName);
    onChange({ kind: "catalog", item });
    setOpen(false);
  }

  function commitFreeText(text: string) {
    const trimmed = text.trim();
    if (!trimmed) {
      onChange({ kind: "none" });
      return;
    }
    const exactMatch = items.find((i) => i.displayName.toLowerCase() === trimmed.toLowerCase());
    if (exactMatch) {
      commitCatalogItem(exactMatch);
      return;
    }
    const parsed = parseFreeText(trimmed);
    onChange({ kind: "freetext", rawText: trimmed, parsed });
  }

  return (
    <div className="relative">
      <input
        type="text"
        value={query}
        placeholder={placeholder ?? "Search or type a part name…"}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimeout.current = setTimeout(() => {
            setOpen(false);
            commitFreeText(query);
          }, 150);
        }}
        className="w-full rounded-sm border-[1.5px] border-line bg-paper px-4 py-3 text-base text-ink placeholder:text-muted focus:border-ink focus:outline-none"
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md border border-line bg-card shadow-card">
          {suggestions.map(({ item, compatible, blockedReasonCodes }) => (
            <li key={item.id}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (blurTimeout.current) clearTimeout(blurTimeout.current);
                  commitCatalogItem(item);
                }}
                className="w-full flex items-center justify-between gap-2 text-left px-4 py-2.5 text-sm text-ink hover:bg-card-2"
              >
                <span>{item.displayName}</span>
                {!compatible && (
                  <span className="shrink-0 tag tag-flag">
                    ⚠️ {shortReasonFor(blockedReasonCodes)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {currentWarning && (
        <p className="mt-1.5 text-xs text-flag">
          ⚠️ {currentWarning}
        </p>
      )}
    </div>
  );
}
