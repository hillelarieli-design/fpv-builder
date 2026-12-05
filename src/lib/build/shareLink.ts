import type { BuildState } from "@/types/buildState";
import { createInitialBuildState } from "@/types/buildState";
import type { BuildStepId } from "@/types/taxonomy";

/** Query parameter carrying an encoded build. */
export const SHARE_PARAM = "b";

type SerializedBuild = Omit<BuildState, "completedSteps" | "skippedSteps"> & {
  completedSteps: BuildStepId[];
  skippedSteps: BuildStepId[];
};

function toBase64Url(input: string): string {
  const base64 = typeof window === "undefined" ? Buffer.from(input, "utf8").toString("base64") : btoa(unescape(encodeURIComponent(input)));
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input: string): string {
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  return typeof window === "undefined"
    ? Buffer.from(padded, "base64").toString("utf8")
    : decodeURIComponent(escape(atob(padded)));
}

export function encodeBuild(state: BuildState): string {
  const serialized: SerializedBuild = {
    ...state,
    completedSteps: Array.from(state.completedSteps),
    skippedSteps: Array.from(state.skippedSteps),
  };
  return toBase64Url(JSON.stringify(serialized));
}

/** Returns null when the payload is absent, malformed, or not a recognisable build. */
export function decodeBuild(encoded: string | null | undefined): BuildState | null {
  if (!encoded) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as Partial<SerializedBuild>;
    if (!parsed || typeof parsed !== "object" || !parsed.selections) return null;
    const base = createInitialBuildState();
    return {
      ...base,
      ...parsed,
      completedSteps: new Set(parsed.completedSteps ?? []),
      skippedSteps: new Set(parsed.skippedSteps ?? []),
    } as BuildState;
  } catch {
    return null;
  }
}

export function buildShareUrl(state: BuildState, origin: string): string {
  // The site may live under a sub-path (GitHub Pages: /<repo>), which Next sets at build time.
  return `${origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/build?${SHARE_PARAM}=${encodeBuild(state)}`;
}
