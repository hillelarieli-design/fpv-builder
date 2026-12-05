import type { KitItem, SizeGroup } from "@/lib/prebuilt/types";

/**
 * The shop: everything the site sells, on one front page — pre-built drones and every part in the
 * verified catalogue. Built on the server (items.ts) and sent to the page as these slim records.
 */

export type Department =
  | "drones"
  | "frames"
  | "motors"
  | "props"
  | "stacks"
  | "cameras"
  | "vtx"
  | "air_units"
  | "receivers"
  | "batteries"
  | "radios"
  | "goggles";

export const DEPARTMENTS: Department[] = [
  "drones",
  "frames",
  "motors",
  "props",
  "stacks",
  "cameras",
  "vtx",
  "air_units",
  "receivers",
  "batteries",
  "radios",
  "goggles",
];

export const DEPARTMENT_LABELS: Record<Department, string> = {
  drones: "Drones",
  frames: "Frames",
  motors: "Motors",
  props: "Props",
  stacks: "Flight controllers",
  cameras: "Cameras",
  vtx: "Video transmitters",
  air_units: "Digital air units",
  receivers: "Receivers",
  batteries: "Batteries",
  radios: "Radios",
  goggles: "Goggles",
};

/**
 * A part the shop sells as listed — read from a storefront shop's catalogue but NOT in the verified
 * catalogue, so its fit is not checked and the builder never offers it. scripts/shop/buildListings.ts.
 */
export interface ShopListing {
  /** `${host}:${handle}` (a WooCommerce product's id stands in for the handle). */
  id: string;
  category: import("@/lib/compat/contracts").ContractCategory;
  name: string;
  brand: string;
  shop: string;
  host: string;
  platform: "shopify" | "woocommerce";
  currency: "USD" | "GBP";
  url: string;
  image: string | null;
  /** The lowest in-stock price when read, in the shop's currency's minor units. */
  priceCents: number;
}

export interface ShopItem {
  /** A pre-built drone's id, or a part's listing id. */
  id: string;
  department: Department;
  /** The currency its price is in — the shop's own, never converted. */
  currency: "USD" | "GBP";
  /**
   * For parts: whether it is in the verified catalogue — its fit checked, offered by the builder — or
   * sold as the shop lists it. Undefined for drones.
   */
  checked?: boolean;
  name: string;
  brand: string;
  /** The shop that sells it, and its product page. */
  shop: string;
  url: string;
  image: string | null;
  /** Spec tags on the card — also what search reads. */
  tags: string[];
  /** The price when the item was read, in minor units — the price the static site shows. */
  savedCents: number | null;
  /** When that price was read (ISO date). Shown beside it: a static site can't ask the shop again. */
  pricedOn: string;
  /** Pre-built drones only. */
  drone?: {
    kind: "drone" | "kit";
    kitContents: KitItem[];
    sizeGroup: SizeGroup;
    /** The shop's names for its versions, when it sells more than one ("ELRS 2.4GHz", "TBS Crossfire"). */
    versions: string[];
  };
  /** Other parts in the box ("a 2.4GHz ExpressLRS receiver"), when a part is sold as a bundle. */
  includes?: string[];
}
