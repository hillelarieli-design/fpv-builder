import prebuiltData from "@/data/prebuiltDrones.json";
import listingData from "@/data/shopListings.json";
import { VERIFIED_PARTS } from "@/lib/compat/catalog";
import type { ContractCategory } from "@/lib/compat/contracts";
import { specLine } from "@/lib/compat/specLine";
import { rxLabel, videoLabel } from "@/lib/prebuilt/labels";
import type { PrebuiltDrone } from "@/lib/prebuilt/types";
import { storeShop } from "./stores";
import type { Department, ShopItem, ShopListing } from "./types";

/**
 * Everything the shop sells, built on the server:
 *   - the pre-built drone library (src/data/prebuiltDrones.json);
 *   - every part on sale in the verified catalogue — fit checked, the same parts the builder offers;
 *   - parts sold as listed (src/data/shopListings.json) — real, in stock, NOT checked for builds.
 * The page gets these slim records. Each carries the price it was read at and when: the static site
 * shows that, since there is no server to ask the shops again.
 */

const DEPARTMENT_OF: Record<ContractCategory, Department> = {
  frame: "frames",
  motor: "motors",
  props: "props",
  aio_fc_esc: "stacks",
  camera: "cameras",
  vtx: "vtx",
  vtx_cam_combo: "air_units",
  rx: "receivers",
  battery: "batteries",
  radio: "radios",
  goggles: "goggles",
};

const shopName = (url: string): string => {
  try {
    const host = new URL(url).hostname;
    if (/(^|\.)amazon\./i.test(host)) return "Amazon";
    return storeShop(host)?.name ?? host.replace(/^www\./, "");
  } catch {
    return "the shop";
  }
};

const unique = (xs: string[]) => [...new Set(xs)];
const hostOf = (id: string) => id.slice(0, id.indexOf(":"));

const items: ShopItem[] = [];
const prebuilt = prebuiltData as { generatedAt: string; drones: PrebuiltDrone[] };
const listed = listingData as { generatedAt: string; listings: ShopListing[] };

for (const d of prebuilt.drones) {
  const host = hostOf(d.id);
  items.push({
    id: d.id,
    department: "drones",
    currency: storeShop(host)?.currency ?? "USD",
    name: d.name,
    brand: d.brand,
    shop: d.shop,
    url: d.url,
    image: d.image,
    tags: [d.size.label, ...unique(d.versions.map((v) => videoLabel(v.video))), ...unique(d.versions.map((v) => rxLabel(v.rx)))],
    savedCents: d.listedCents,
    pricedOn: prebuilt.generatedAt,
    drone: {
      kind: d.kind,
      kitContents: d.kitContents,
      sizeGroup: d.size.group,
      versions: d.versions.map((v) => v.label).filter(Boolean),
    },
  });
}

for (const part of VERIFIED_PARTS) {
  const listing = part.listing;
  if (!listing) continue;
  items.push({
    id: listing.id,
    department: DEPARTMENT_OF[part.category],
    currency: "USD",
    checked: true,
    name: listing.title,
    brand: part.brand,
    shop: shopName(listing.purchaseUrl),
    url: listing.purchaseUrl,
    image: listing.imageUrl || null,
    tags: specLine(part).split(" · "),
    savedCents: Math.round(listing.price.amount * 100),
    pricedOn: listing.fetchedAt,
    includes: part.includes?.map((i) => i.name),
  });
}

for (const l of listed.listings) {
  items.push({
    id: l.id,
    department: DEPARTMENT_OF[l.category],
    currency: l.currency,
    checked: false,
    name: l.name,
    brand: l.brand,
    shop: l.shop,
    url: l.url,
    image: l.image,
    tags: [],
    savedCents: l.priceCents,
    pricedOn: listed.generatedAt,
  });
}

export const SHOP_ITEMS: readonly ShopItem[] = items;
