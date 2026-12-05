import type { ProductListing } from "@/types/product";

/**
 * Listings bought straight from the maker's own store, for the rare verified part no Amazon
 * listing actually sells properly.
 *
 * Everything else in this app is Amazon-only — one marketplace, one "Order" link, one set of
 * ratings. This file is the deliberate exception, used only where Amazon has no genuine listing
 * of the real part in the quantity a build needs:
 *   - BetaFPV's LAVA 1104 5500KV motor and F722 35A AIO (the DJI-compatible cinewhoop): Amazon
 *     sells the motor one at a time and has no genuine listing of the 26x26mm board.
 *   - iFlight's Chimera7 Pro V2 O4 frame and XING2 2809 motor (the 7" long range): on Amazon only
 *     from no-name resellers at 1.5–2x iFlight's price with no reviews.
 *   - BetaFPV's LAVA II 1S 480mAh battery (the whoop): the size BetaFPV names for the Meteor65 Pro
 *     II frame's battery slot, not on Amazon in that capacity.
 *
 * `id` is referenced by `directListingId` on a VerifiedSpec in verifiedParts.ts, the same way
 * `asin` references a key in verifiedListings.json. src/lib/compat/catalog.ts reads this file
 * for any part whose asin is null but whose directListingId is set.
 */

type Entry = Omit<ProductListing, "providerId" | "seller" | "inStock" | "fetchedAt">;

const directListing = (store: string, entry: Entry): ProductListing => ({
  ...entry,
  providerId: "direct",
  seller: { name: `${store} (official store)`, verified: true },
  inStock: true,
  fetchedAt: "2026-10-01T00:00:00.000Z",
});

export const DIRECT_LISTINGS: Record<string, ProductListing> = {
  // ── The digital 1S whoop: BetaFPV's Meteor75 Pro O4, part by part (prices read 2026-10-03) ──
  // The plain O4 isn't on Amazon here; Pyrodrone ships worldwide ("For reliable international
  // delivery, we recommend selecting DHL Express at checkout").
  "pyrodrone-dji-o4-air-unit": {
    id: "direct-pyrodrone-dji-o4-air-unit",
    providerId: "direct",
    title: "DJI O4 Air Unit - Digital Transmission System",
    imageUrl: "https://cdn.shopify.com/s/files/1/2778/6650/files/dji_o4_square_images_1__1.webp?v=1736437151",
    price: { amount: 139, currency: "USD" },
    purchaseUrl: "https://pyrodrone.com/products/dji-o4-air-unit-digital-transmission-system",
    seller: { name: "Pyrodrone", verified: true },
    inStock: true,
    fetchedAt: "2026-10-03T00:00:00.000Z",
  },
  "betafpv-meteor75-pro-frame": directListing("BETAFPV", {
    id: "direct-betafpv-meteor75-pro-frame",
    title: "BETAFPV Meteor75 Pro Brushless Whoop Frame",
    imageUrl: "https://cdn.shopify.com/s/files/1/1778/6615/products/fc5c15b0efaca7433a404b65da841a73_8fa87a72-be3d-4f6f-b734-d61a7ad49bf4.jpg?v=1676356562",
    price: { amount: 4.99, currency: "USD" },
    purchaseUrl: "https://betafpv.com/products/meteor75-pro-brushless-whoop-frame",
  }),
  "betafpv-matrix-1s-3in1-hd": directListing("BETAFPV", {
    id: "direct-betafpv-matrix-1s-3in1-hd",
    title: "BETAFPV Matrix 1S Brushless Flight Controller 3IN1 HD (BMI270, ELRS 2.4G, for DJI O4)",
    imageUrl: "https://cdn.shopify.com/s/files/1/1778/6615/files/Matrix_1S_3IN1_HD_FC_front_view.jpg?v=1750833221",
    price: { amount: 39.99, currency: "USD" },
    purchaseUrl: "https://betafpv.com/products/matrix-1s-brushless-flight-controller-hd",
  }),
  "betafpv-1102-2026-21000kv-x4": directListing("BETAFPV", {
    id: "direct-betafpv-1102-2026-21000kv-x4",
    title: "BETAFPV 1102 Brushless Motors (2026) 21000KV — 4 motors",
    imageUrl: "https://cdn.shopify.com/s/files/1/1778/6615/files/1102_Brushless_Motors_2026_4PCS.jpg?v=1782984889",
    price: { amount: 39.99, currency: "USD" },
    purchaseUrl: "https://betafpv.com/products/1102-brushless-motors-2026",
  }),
  "betafpv-gemfan-45mm-3blade": directListing("BETAFPV", {
    id: "direct-betafpv-gemfan-45mm-3blade",
    title: "Gemfan 45mm 3-Blade Propellers (1.5mm Shaft) 2CW+2CCW",
    imageUrl: "https://cdn.shopify.com/s/files/1/1778/6615/products/27132e2021077d40d7ce9b80dafc0689.jpg?v=1676431842",
    price: { amount: 2.49, currency: "USD" },
    purchaseUrl: "https://betafpv.com/products/gemfan-45mm-2-blade-3-blade-propellers-1-5mm-shaft-4pcs",
  }),
  "betafpv-canopy-o4-air-unit": directListing("BETAFPV", {
    id: "direct-betafpv-canopy-o4-air-unit",
    title: "BETAFPV Canopy for O4 Air Unit (with DJI O4 camera bracket and shock-absorbing mount)",
    imageUrl: "https://cdn.shopify.com/s/files/1/1778/6615/files/d92e076f69cb1a6f81c9bab8cd8f57a2.jpg?v=1734944671",
    price: { amount: 5.99, currency: "USD" },
    purchaseUrl: "https://betafpv.com/products/canopy-for-o4-air-unit",
  }),
  "betafpv-lava-1104-5500kv-x4": directListing("BETAFPV", {
    id: "direct-betafpv-lava-1104-5500kv-x4",
    title: "BETAFPV LAVA Series 1104 5500KV Brushless Motor — set of 4 (buy qty 4 on betafpv.com)",
    imageUrl: "https://m.media-amazon.com/images/I/31VcdQBpZsL._SX342_SY445_QL70_ML2_.jpg",
    // betafpv.com sells this motor one at a time at $12.99; the price here is 4x that, because
    // a quad needs four and nothing else on this listing changes the per-motor price.
    price: { amount: 51.96, currency: "USD" },
    purchaseUrl: "https://betafpv.com/products/lava-series-1104-brushless-motors",
  }),
  "betafpv-toothpick-f722-35a-aio": directListing("BETAFPV", {
    id: "direct-betafpv-toothpick-f722-35a-aio",
    title: "BETAFPV F722 35A AIO Brushless Flight Controller (ICM42688 / BLHeli_32)",
    imageUrl: "https://betafpv.com/cdn/shop/products/74b96dbb2d19db9758ba306fc55ad040_c15e4dea-7daa-4f35-99e0-4301d3c20334_1200x630.jpg",
    price: { amount: 50.99, currency: "USD" },
    purchaseUrl: "https://betafpv.com/products/toothpick-f722-2-6s-aio-brushless-flight-controller-35ablheli_s",
  }),
  "iflight-chimera7-pro-v2-o4-frame": directListing("iFlight", {
    id: "direct-iflight-chimera7-pro-v2-o4-frame",
    title: "iFlight Chimera7 Pro V2 O4 Frame Kit (7.5\" long range, DJI O4 Pro / O3)",
    imageUrl: "https://cdn.iflight.com/store/product/Drone-Frame/Chimera7-Pro-Frame/Chimera7-O4-F1.png",
    price: { amount: 109.99, currency: "USD" },
    purchaseUrl: "https://shop.iflight.com/Chimera7-O4-Frame-Kit-Pro2286",
  }),
  "iflight-xing2-2809-1250kv-x4": directListing("iFlight", {
    id: "direct-iflight-xing2-2809-1250kv-x4",
    title: "iFlight XING2 2809 1250KV Motor — set of 4 (choose 1250KV, buy qty 4 on shop.iflight.com)",
    imageUrl: "https://cdn.iflight.com/oss/20260226/140648/admin15/61623.png",
    // iFlight sells this motor one at a time at $37.99; the price here is 4x that.
    price: { amount: 151.96, currency: "USD" },
    purchaseUrl: "https://shop.iflight.com/XING2-2809-FPV-Motor-Unibell-Pro1673",
  }),
  "betafpv-lava-ii-1s-480mah-4pcs": directListing("BETAFPV", {
    id: "direct-betafpv-lava-ii-1s-480mah-4pcs",
    title: "BETAFPV LAVA II 1S 480mAh 95C LiHV Battery, BT2.0 (4 pack — choose 480mAh on betafpv.com)",
    imageUrl: "https://betafpv.com/cdn/shop/files/LAVA_II_1S_280mAh_Battery_top_view_1200x630.jpg",
    price: { amount: 21.99, currency: "USD" },
    purchaseUrl: "https://betafpv.com/products/lava-ii-1s-battery",
  }),
};
