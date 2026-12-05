import type { PartCategory } from "@/types/taxonomy";
import type { CuratedListingSeed } from "./curatedTypes";

import frameSeeds from "../../../data/curated/frame.json";
import motorSeeds from "../../../data/curated/motor.json";
import fcSeeds from "../../../data/curated/fc.json";
import escSeeds from "../../../data/curated/esc.json";
import aioSeeds from "../../../data/curated/aio_fc_esc.json";
import vtxSeeds from "../../../data/curated/vtx.json";
import cameraSeeds from "../../../data/curated/camera.json";
import comboSeeds from "../../../data/curated/vtx_cam_combo.json";
import rxSeeds from "../../../data/curated/rx.json";
import propsSeeds from "../../../data/curated/props.json";
import accessorySeeds from "../../../data/curated/accessory.json";

const SEEDS_BY_CATEGORY: Record<PartCategory, CuratedListingSeed[]> = {
  frame: frameSeeds as CuratedListingSeed[],
  motor: motorSeeds as CuratedListingSeed[],
  fc: fcSeeds as CuratedListingSeed[],
  esc: escSeeds as CuratedListingSeed[],
  aio_fc_esc: aioSeeds as CuratedListingSeed[],
  vtx: vtxSeeds as CuratedListingSeed[],
  camera: cameraSeeds as CuratedListingSeed[],
  vtx_cam_combo: comboSeeds as CuratedListingSeed[],
  rx: rxSeeds as CuratedListingSeed[],
  props: propsSeeds as CuratedListingSeed[],
  // No curated battery seed file exists yet — batteries come from live search only. An empty
  // list is the honest state; inventing packs with made-up prices and links would be worse.
  battery: [],
  // Radio and goggles are sold only from the verified catalogue (src/data/verifiedParts.ts).
  radio: [],
  goggles: [],
  accessory: accessorySeeds as CuratedListingSeed[],
};

export function getSeedsForCategory(category: PartCategory): CuratedListingSeed[] {
  return SEEDS_BY_CATEGORY[category] ?? [];
}
