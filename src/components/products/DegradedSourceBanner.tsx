export function DegradedSourceBanner({ sourceProviderId, degraded }: { sourceProviderId: string; degraded: boolean }) {
  if (!degraded && sourceProviderId !== "curated") return null;

  return (
    <p className="text-xs text-muted">
      {sourceProviderId === "curated"
        ? "Showing reference listings — prices/links are representative, not real-time."
        : "Live prices unavailable — showing cached results."}
    </p>
  );
}
