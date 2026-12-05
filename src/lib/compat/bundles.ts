import type { AnySheet, Included } from "./contracts";

/**
 * WHAT ELSE IS IN THE BOX. Read from a part's own name and listing title, for every part in the
 * catalogue: a goggles kit "with Camera & Transmitter", a receiver that is "RX+VTX", a radio "with
 * Nano Receiver CR8". Each included part is a build part in its own right — the engine refuses a
 * build that would buy it twice, and a receiver that comes with the radio means none to buy.
 *
 * Accessories in the box (cases, straps, antennas, a goggle's GM3 module) are not build parts and
 * are not listed.
 */
export function includedParts(p: AnySheet): Included[] {
  // The listing is what is actually bought (its title carries the version chosen); the part's own
  // name is the fallback for a part with no listing.
  const text = (p.listing?.title ?? `${p.brand} ${p.model}`).toLowerCase();
  const out: Included[] = [];
  if (p.category === "goggles") {
    // "Goggles and Camera & Transmitter Combo" is in the box; "goggles … for Analog FPV Camera and
    // Transmitter" only says what they work with.
    const cam = text.match(/cam(?:era)?\s*(?:&|and|\+)\s*(?:vtx|transmitter)|camera and vtx|vtx\s*(?:&|and|\+)\s*cam/);
    if (cam && !/\bfor\b[^,|;]{0,30}$/.test(text.slice(0, cam.index))) {
      out.push({ category: "camera", name: "camera" }, { category: "vtx", name: "VTX" });
    }
    // Walksnail goggles sold with an air unit: "Goggles L + Kit V2", "+ Moonlight Kit", "+ Lite VTX Kit".
    const kit = text.match(/\+\s*((?:[a-z0-9-]+\s+){0,3}?kit(?:\s*v\d)?)\b/);
    if (kit) out.push({ category: "vtx_cam_combo", name: kit[1].replace(/\s+/g, " ").trim() });
  }
  if (p.category === "rx" && /\b(?:rx|receiver)\s*\+\s*vtx\b|\+\s*vtx\b/.test(text)) out.push({ category: "vtx", name: "VTX" });
  if (p.category === "radio" && p.links.length === 1) {
    const rx = text.match(/(?:with|includes?|and|\+)\s+(?:an?\s+)?((?:[a-z0-9-]+\s+){0,3}(?:nano\s+)?receiver(?:\s+[a-z0-9-]+)?)/);
    if (rx) out.push({ category: "rx", name: rx[1].trim(), link: p.links[0] });
  }
  return out;
}
