import type { PartSpec } from "@/types/input";

/** Hand-authored seed shape stored in data/curated/<category>.json. */
export interface CuratedListingSeed {
  id: string;
  title: string;
  brand: string;
  priceUsd: number;
  specs: PartSpec;
  rating: number;
  orderCount: number;
  sellerName: string;
  sellerVerified: boolean;
  inStock: boolean;
}
