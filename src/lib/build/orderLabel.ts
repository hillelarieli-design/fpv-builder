import { SHOPS } from "@/lib/describe/shops";

/** The words on a part's buy link: which shop the builder is about to leave for. */
export function orderLabel(url: string): string {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return "Order ↗";
  }
  if (/(^|\.)amazon\./i.test(host)) return "Order on Amazon ↗";
  if (/(^|\.)aliexpress\./i.test(host)) return "Order on AliExpress ↗";
  if (/(^|\.)betafpv\.com$/i.test(host)) return "Order on BETAFPV ↗";
  // A shop that ships globally (src/lib/describe/shops.ts): its own name — "Order from Pyrodrone".
  const bare = host.replace(/^www\./, "");
  const shop = SHOPS.find((s) => s.host.replace(/^www\./, "") === bare);
  if (shop) return `Order from ${shop.name} ↗`;
  // Any other direct-store host (src/data/directListings.ts): name the maker, not the domain —
  // "Order on betafpv.com" reads fine, "Order on flyfish-rc.com" does not.
  const brand = host.replace(/^www\./, "").split(".")[0];
  return brand ? `Order direct from ${brand} ↗` : "Order ↗";
}
