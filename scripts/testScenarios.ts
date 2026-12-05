/**
 * EVERY SCENARIO A BUILDER CAN BE IN — can any of them end up with no parts?
 *
 * test:guarantee walks every path through the PART steps for a handful of answer sets. This goes
 * one level up: it tries every answer to every question before the part steps — each radio and
 * each pair of goggles the gear step lets you say you own, line of sight or FPV, every video
 * system, airframe and cell count — exactly as the questionnaire offers them, and checks two things.
 *
 *   1. No question ever leaves the builder with nothing to pick. If you own a Flysky radio and no
 *      receiver for it is verified, every airframe would close, and you would be stuck on a
 *      question with every answer greyed out.
 *   2. Every combination of answers the questionnaire lets through has a complete build behind it.
 *
 * A scenario that fails either is a builder who sees no parts. The goal is zero.
 */
import { createInitialBuildState, type BuildState } from "../src/types/buildState";
import type { CatalogItem } from "../src/types/input";
import { CONTROLLER_CATALOG, GOGGLES_CATALOG } from "../src/lib/taxonomy/catalogCatalog";
import { cellCountChoices, flightStyleChoices, frameSizeChoices, videoSystemChoices } from "../src/lib/build/optionAvailability";
import { VERIFIED_PARTS, gearDeadEnd, targetFor } from "../src/lib/compat/catalog";
import { categoriesFor, completable } from "../src/lib/compat/contracts";

type Gear = { label: string; selection: BuildState["initialGear"]["controller"] };

const asOwned = (item: CatalogItem): Gear =>
  item.id.endsWith("-none")
    ? { label: "none", selection: { kind: "none" } }
    : { label: item.displayName, selection: { kind: "catalog", item } };

const radios: Gear[] = CONTROLLER_CATALOG.map(asOwned);
const goggles: Gear[] = GOGGLES_CATALOG.map(asOwned);

const stuck: string[] = [];
const hollow: string[] = [];
const flagged: string[] = [];
let scenarios = 0;
let builds = 0;

for (const radio of radios) {
  for (const goggle of goggles) {
    const gearState: BuildState = {
      ...createInitialBuildState(),
      initialGear: { controller: radio.selection, goggles: goggle.selection },
    };
    const who = `radio: ${radio.label} · goggles: ${goggle.label}`;

    // Gear that can never fly together, or that no verified build works with, is told so on the
    // gear step itself, where it can be
    // changed — that is handled, not stuck. Everything else has to reach a build.
    const conflict = gearDeadEnd(gearState);
    if (conflict) {
      flagged.push(`${who} → told on the gear step: ${conflict}`);
      continue;
    }

    const styles = flightStyleChoices(gearState).filter((c) => c.available);
    if (styles.length === 0) {
      stuck.push(`${who} → nothing to pick on Flight Style`);
      continue;
    }
    for (const style of styles) {
      const afterStyle: BuildState = { ...gearState, flightStyle: style.value };
      const videoOptions =
        style.value === "LOS" ? [undefined] : videoSystemChoices(afterStyle).filter((c) => c.available).map((c) => c.value);
      if (videoOptions.length === 0) {
        stuck.push(`${who} · ${style.value} → nothing to pick on Video Type`);
        continue;
      }
      for (const video of videoOptions) {
        const afterVideo: BuildState = { ...afterStyle, videoSystem: video };
        const frames = frameSizeChoices(afterVideo).filter((c) => c.available);
        if (frames.length === 0) {
          stuck.push(`${who} · ${style.value}${video ? ` · ${video}` : ""} → nothing to pick on Size`);
          continue;
        }
        for (const frame of frames) {
          const afterFrame: BuildState = { ...afterVideo, frameSizeClass: frame.value };
          const cells = cellCountChoices(afterFrame).filter((c) => c.available);
          if (cells.length === 0) {
            stuck.push(`${who} · ${frame.value} → nothing to pick on Cells`);
            continue;
          }
          for (const cell of cells) {
            scenarios++;
            const answered: BuildState = { ...afterFrame, cellCount: cell.value };
            const t = targetFor(answered);
            if (!t || !completable([], categoriesFor(t), VERIFIED_PARTS, t)) {
              hollow.push(`${who} · ${style.value} · ${video ?? "no video"} · ${frame.value} · ${cell.value} → let through, but no complete build`);
            } else {
              builds++;
            }
          }
        }
      }
    }
  }
}

console.log(`\n${radios.length} radios × ${goggles.length} goggles · ${scenarios} answer sets reached the part steps · ${builds} can be completed\n`);
if (flagged.length) {
  console.log(`GEAR WITH NO BUILD, TOLD ON THE GEAR STEP (${flagged.length}):`);
  for (const s of flagged) console.log(`  · ${s}`);
  console.log("");
}
if (stuck.length) {
  console.log(`STUCK ON A QUESTION (${stuck.length}):`);
  for (const s of stuck) console.log(`  ✗ ${s}`);
}
if (hollow.length) {
  console.log(`LET THROUGH WITH NO BUILD (${hollow.length}):`);
  for (const s of hollow.slice(0, 20)) console.log(`  ✗ ${s}`);
}
const failed = stuck.length + hollow.length;
console.log(`\n${failed === 0 ? "✓ no scenario leaves a builder without parts" : `✗ ${failed} scenarios leave a builder without parts`}`);
if (failed > 0) process.exitCode = 1;
