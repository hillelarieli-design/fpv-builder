import type { RadioLink, VideoLink } from "@/lib/compat/contracts";

/**
 * A pre-built drone, read from a shop's own product page by `npm run prebuilt:build`
 * (scripts/prebuilt/buildPrebuilts.ts → src/data/prebuiltDrones.json).
 *
 * Prices are deliberately not carried: a number saved here would go stale. Each card asks the shop
 * for its price when it is shown (src/lib/prebuilt/livePrice.ts, GET /api/prebuilt/prices).
 */
export interface PrebuiltDrone {
  /** `${shop host}:${product handle}` — stable across rebuilds. */
  id: string;
  name: string;
  brand: string;
  /** The shop it was read from, and its product page. */
  shop: string;
  url: string;
  /** The shop's own product photo, or null when the page has none. */
  image: string | null;
  /**
   * "drone": the aircraft alone (BNF / PNP / built and tuned).
   * "kit": a ready-to-fly box — the drone AND gear to fly it. Never a frame kit or an unassembled
   * build kit; those are not pre-built and are left out.
   */
  kind: "drone" | "kit";
  /** What a kit comes with besides the drone, as its page lists it. Empty when the page doesn't say. */
  kitContents: KitItem[];
  /**
   * The lowest in-stock price when the library was read, in the shop's currency's minor units (the
   * lowest of all when none was in stock). Shown only while the live price loads or when it can't
   * be had — never in place of a live one.
   */
  listedCents: number | null;
  size: SizeReading;
  /**
   * The versions the shop sells that differ in a fact this page checks (video system or receiver).
   * A drone sold "ELRS 2.4GHz | TBS Crossfire | PNP" has three; colours and stick modes don't count.
   */
  versions: PrebuiltVersion[];
}

export type KitItem = "goggles" | "radio" | "batteries" | "charger";

export const KIT_ITEM_LABELS: Record<KitItem, string> = {
  goggles: "goggles",
  radio: "a radio",
  batteries: "batteries",
  charger: "a charger",
};

export type SizeGroup = "whoop" | "cinewhoop" | "micro" | "three_five" | "five" | "long_range" | "xl" | "other";

export const SIZE_GROUP_LABELS: Record<SizeGroup, string> = {
  whoop: "Whoops",
  cinewhoop: "Cinewhoops",
  micro: '2–3"',
  three_five: '3.5–4"',
  five: '5"',
  long_range: '6–7"',
  xl: '8"+',
  other: "Other",
};

export interface SizeReading {
  group: SizeGroup;
  /** As a builder reads it on the card: 'Whoop · 75mm', 'Cinewhoop · 2.5"', '5"'. */
  label: string;
}

/** What the page says about the video system. */
export type VideoReading =
  | { kind: "link"; link: VideoLink; quote: string }
  /** Sold without a camera / video transmitter ("Without FPV System", "DJI O4 Ready"). */
  | { kind: "none"; quote: string }
  | { kind: "unknown"; said?: string };

/** What the page says about the receiver. */
export type RxReading =
  | { kind: "link"; link: RadioLink; quote: string }
  /** No receiver of its own: flies with a DJI FPV remote through its DJI air unit. */
  | { kind: "dji"; quote: string }
  /** PNP — no receiver. `djiRemote` when the page says it binds to a DJI FPV remote instead. */
  | { kind: "pnp"; djiRemote: boolean; quote: string }
  | { kind: "unknown"; said?: string };

export interface PrebuiltVersion {
  /** The shop's own name for this version, or "" when the drone is sold one way only. */
  label: string;
  video: VideoReading;
  rx: RxReading;
}
