import fs from "fs";
import path from "path";
import type { PartCategory } from "@/types/taxonomy";
import { type CatalogList, readCatalogList } from "./catalogStore";

/**
 * Reading the WHOLE catalog, for the verification script only.
 *
 * This lives apart from catalogStore on purpose. Scanning a directory is filesystem access the
 * bundler cannot resolve statically, and because the picks route imports catalogStore, that one
 * scan made Turbopack trace the entire project into the server bundle — every source file and the
 * public folder shipped with it. The app only ever reads ONE list by a known path, which traces
 * cleanly; the directory walk belongs with the tooling that actually needs it.
 */

/** The directory the catalog is read from, mirroring catalogStore's own resolution. */
function catalogDir(): string {
  return process.env.FPV_CATALOG_DIR ?? path.join(process.cwd(), "data", "catalog");
}

/** Every list on disk. */
export function readWholeCatalog(): CatalogList[] {
  const lists: CatalogList[] = [];
  let categories: string[] = [];
  try {
    categories = fs.readdirSync(catalogDir());
  } catch {
    return lists;
  }
  for (const category of categories) {
    let files: string[] = [];
    try {
      files = fs.readdirSync(path.join(catalogDir(), category));
    } catch {
      continue;
    }
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      const list = readCatalogList(category as PartCategory, file.replace(/\.json$/, ""));
      if (list) lists.push(list);
    }
  }
  return lists;
}

