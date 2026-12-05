/**
 * How many parts each airframe class can actually use: for every class and cell count, every part
 * that belongs to at least one complete, fully compatible build of it (`offersFor` with nothing
 * chosen yet), counted per category across every video system.
 *
 *   npm run harvest:coverage
 */
import { VERIFIED_PARTS } from "../../src/lib/compat/catalog";
import { categoriesFor, offersFor, type BuildTarget, type ContractCategory } from "../../src/lib/compat/contracts";
import { VALID_CELL_COUNTS_BY_FRAME_SIZE } from "../../src/lib/compatibility/lookupTables";
import type { FrameSizeClass } from "../../src/types/taxonomy";

const CATS: ContractCategory[] = ["frame", "motor", "props", "aio_fc_esc", "camera", "vtx", "vtx_cam_combo", "rx", "battery", "radio", "goggles"];
const SHORT: Record<string, string> = { aio_fc_esc: "stack", vtx_cam_combo: "airunit" };

console.log(`class        cells  ${CATS.map((c) => (SHORT[c] ?? c).padStart(7)).join("")}   distinct`);
let grand = new Set<string>();
for (const [frameClass, cellsList] of Object.entries(VALID_CELL_COUNTS_BY_FRAME_SIZE)) {
  for (const cells of cellsList) {
    const usable = new Map<ContractCategory, Set<string>>();
    for (const video of ["analog", "dji", "walksnail", "hdzero", "none"] as const) {
      const t = { frameClass: frameClass as FrameSizeClass, cells, video } as BuildTarget;
      for (const c of categoriesFor(t)) {
        const ids = offersFor(c, [], VERIFIED_PARTS, t).filter((o) => o.blocked === null).map((o) => o.product.id);
        const set = usable.get(c) ?? new Set<string>();
        for (const id of ids) set.add(id);
        usable.set(c, set);
      }
    }
    const all = new Set([...usable.values()].flatMap((s) => [...s]));
    grand = new Set([...grand, ...all]);
    console.log(`${frameClass.padEnd(13)}${cells.padEnd(7)}${CATS.map((c) => String(usable.get(c)?.size ?? 0).padStart(7)).join("")}   ${all.size}`);
  }
}
console.log(`\nparts usable in at least one complete build: ${grand.size} of ${VERIFIED_PARTS.length} on sale`);
