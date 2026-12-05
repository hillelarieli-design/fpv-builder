import type { PartCategory } from "@/types/taxonomy";
import type { CatalogItem } from "@/types/input";
import type { CuratedListingSeed } from "@/lib/products/curatedTypes";
import { getSeedsForCategory } from "@/lib/products/curatedSeeds";

function seedToCatalogItem(seed: CuratedListingSeed, category: PartCategory): CatalogItem {
  return {
    id: seed.id,
    category,
    displayName: seed.title,
    specs: seed.specs,
    aliases: [seed.brand],
  };
}

export function getCatalogItems(category: PartCategory): CatalogItem[] {
  return getSeedsForCategory(category).map((seed) => seedToCatalogItem(seed, category));
}

export const CONTROLLER_CATALOG: CatalogItem[] = [
  { id: "ctrl-none", category: "controller", displayName: "None", specs: { protocol: "none" } },
  {
    id: "ctrl-radiomaster-pocket",
    category: "controller",
    displayName: "RadioMaster Pocket (ExpressLRS 2.4GHz)",
    specs: { protocol: "elrs_2_4" },
    aliases: ["RadioMaster"],
  },
  {
    id: "ctrl-radiomaster-tx16s",
    category: "controller",
    displayName: "RadioMaster TX16S (ExpressLRS 2.4GHz)",
    specs: { protocol: "elrs_2_4" },
    aliases: ["RadioMaster"],
  },
  {
    id: "ctrl-elrs-900",
    category: "controller",
    displayName: "ExpressLRS 900MHz Transmitter Module",
    specs: { protocol: "elrs_900" },
  },
  {
    id: "ctrl-tbs-tango2",
    category: "controller",
    displayName: "TBS Tango 2 (Crossfire)",
    specs: { protocol: "crossfire" },
    aliases: ["TBS"],
  },
  {
    // "DJI RC 2" is the remote for DJI's camera drones; the FPV one is the FPV Remote Controller 2.
    id: "ctrl-dji-rc2",
    category: "controller",
    displayName: "DJI FPV Remote Controller 2 (pairs with Goggles 2 / Integra)",
    specs: { protocol: "dji_native" },
    aliases: ["DJI"],
  },
  {
    id: "ctrl-dji-rc3",
    category: "controller",
    displayName: "DJI FPV Remote Controller 3 (pairs with Goggles 3 / N3)",
    specs: { protocol: "dji_native" },
    aliases: ["DJI"],
  },
  {
    id: "ctrl-frsky-taranis",
    category: "controller",
    displayName: "FrSky Taranis (D16)",
    specs: { protocol: "frsky_d16" },
    aliases: ["FrSky"],
  },
  {
    id: "ctrl-flysky-fsi6",
    category: "controller",
    displayName: "FlySky FS-i6 (AFHDS)",
    specs: { protocol: "flysky_afhds" },
    aliases: ["FlySky"],
  },
];

export const GOGGLES_CATALOG: CatalogItem[] = [
  { id: "ggl-none", category: "goggles", displayName: "None", specs: { goggleEcosystem: "none" } },
  {
    id: "ggl-analog",
    category: "goggles",
    displayName: "Analog Goggles (e.g. Fatshark)",
    specs: { goggleEcosystem: "analog" },
  },
  {
    id: "ggl-dji-goggles2",
    category: "goggles",
    displayName: "DJI Goggles 2 / Integra (O3)",
    specs: { goggleEcosystem: "dji_o3" },
    aliases: ["DJI"],
  },
  {
    id: "ggl-dji-goggles3",
    category: "goggles",
    displayName: "DJI Goggles 3 (O4)",
    specs: { goggleEcosystem: "dji_o4" },
    aliases: ["DJI"],
  },
  {
    id: "ggl-dji-n3",
    category: "goggles",
    displayName: "DJI Goggles N3 (O4)",
    specs: { goggleEcosystem: "dji_o4" },
    aliases: ["DJI"],
  },
  {
    id: "ggl-dji-fpv-v2",
    category: "goggles",
    displayName: "DJI FPV Goggles V2 (O3)",
    specs: { goggleEcosystem: "dji_o3" },
    aliases: ["DJI"],
  },
  {
    id: "ggl-walksnail",
    category: "goggles",
    displayName: "Walksnail Avatar Goggles (X / L)",
    specs: { goggleEcosystem: "walksnail" },
  },
  {
    id: "ggl-hdzero",
    category: "goggles",
    displayName: "HDZero Goggle 2 (built-in analog receiver)",
    specs: { goggleEcosystem: "hdzero" },
  },
  {
    id: "ggl-hdzero-1",
    category: "goggles",
    displayName: "HDZero Goggle (original)",
    specs: { goggleEcosystem: "hdzero" },
  },
];
