import { SHOPS } from "@/lib/describe/shops";

/**
 * Every shop the storefront sells from. The builder's shops (src/lib/describe/shops.ts — the ones
 * the verified catalogue is read from) plus shops added for the storefront only, 2026-10-18: those
 * feed the shop's listings and the pre-built drone library, never the verified builder catalogue.
 *
 * The same rule as the builder's list: a shop is here only when its own pages say it ships to
 * Israel or internationally, quoted in `evidence`.
 */

export interface StoreShop {
  name: string;
  host: string;
  /** How its catalogue is read: Shopify's `/products.json`, or WooCommerce's Store API. */
  platform: "shopify" | "woocommerce";
  /** The currency its prices are in — shown as it is, never converted. */
  currency: "USD" | "GBP";
  evidence: { url: string; says: string };
}

/*
 * Left out on purpose: GEPRC (geprc.com). Its WooCommerce Store API answers 403 to any request that
 * names itself honestly as a program and only lets requests that pose as a web browser through —
 * a shop keeping bots out. That wish is respected rather than worked around (checked 2026-10-18).
 */

const STOREFRONT_ONLY: StoreShop[] = [
  {
    name: "DarwinFPV",
    host: "darwinfpv.com",
    platform: "shopify",
    currency: "USD",
    evidence: { url: "https://darwinfpv.com/meta.json", says: "\"ships_to_countries\" lists 235 countries, including \"IL\"" },
  },
  {
    name: "RushFPV",
    host: "rushfpv.net",
    platform: "shopify",
    currency: "USD",
    evidence: { url: "https://rushfpv.net/meta.json", says: "\"ships_to_countries\" lists 237 countries, including \"IL\"" },
  },
  {
    name: "Sub250",
    host: "sub250.com",
    platform: "shopify",
    currency: "USD",
    evidence: { url: "https://sub250.com/meta.json", says: "\"ships_to_countries\" lists 237 countries, including \"IL\"" },
  },
  {
    name: "Unmanned Tech",
    host: "www.unmannedtechshop.co.uk",
    platform: "shopify",
    currency: "GBP",
    evidence: { url: "https://www.unmannedtechshop.co.uk/meta.json", says: "\"ships_to_countries\" lists 63 countries, including \"IL\"" },
  },
];

export const STOREFRONT_SHOPS: readonly StoreShop[] = [
  ...SHOPS.filter((s) => s.shipsGlobally && s.evidence).map(
    (s): StoreShop => ({ name: s.name, host: s.host, platform: "shopify", currency: "USD", evidence: s.evidence! })
  ),
  ...STOREFRONT_ONLY,
];

const bare = (host: string) => host.replace(/^www\./, "");

/** The storefront shop for a host, matched with or without "www.". */
export const storeShop = (host: string): StoreShop | undefined => STOREFRONT_SHOPS.find((s) => bare(s.host) === bare(host));
