import type { AnySheet } from "./contracts";
import { LINK_LABELS } from "./contracts";

/** "4S" for a single rating, "2–6S" for a range. */
const cellRange = ([lo, hi]: readonly [number, number]) => (lo === hi ? `${lo}S` : `${lo}–${hi}S`);

/** The interfaces that decided compatibility, in a line the builder can check against the box. */
export function specLine(p: AnySheet): string {
  switch (p.category) {
    case "frame": {
      const camera = p.namedCameras
        ? "camera in its canopy"
        : p.cameraWidthMm.length
          ? `camera ${p.cameraWidthMm.join("/")}mm`
          : "digital air unit only";
      return `Stack ${p.stackMount.join(" / ")} · motors ${p.motorMount.join(" / ")} · ${camera} · props up to ${p.maxPropInch}"`;
    }
    case "motor":
      return `${p.stator} ${p.kv}KV · ${p.mount} · ${p.shaft} shaft · ${cellRange(p.cells)} · ${p.maxCurrentA}A peak`;
    case "props":
      return `${p.diameterInch}" ${p.blades}-blade · ${p.hub} hub`;
    case "aio_fc_esc": {
      const builtIn = [
        p.builtIn?.rx ? `${LINK_LABELS[p.builtIn.rx]} receiver` : null,
        p.builtIn?.vtx ? "analog VTX" : null,
      ].filter(Boolean);
      return `${p.mount} · ${p.escContinuousA}A ESC · ${cellRange(p.cells)}${builtIn.length ? ` · built-in ${builtIn.join(" + ")}` : ""}`;
    }
    case "camera":
      return `${p.widthMm}mm wide · analog`;
    case "vtx":
      return `Mounts ${p.mounts.join(" / ")} · analog`;
    case "vtx_cam_combo":
      return `${LINK_LABELS[p.link]} · ${cellRange(p.cells)}`;
    case "rx":
      return LINK_LABELS[p.link];
    case "battery":
      return `${p.cells}S ${p.mah}mAh ${p.dischargeC}C · ${p.connector}`;
    case "radio":
      return p.links.map((l) => LINK_LABELS[l]).join(" / ");
    case "goggles":
      return `Shows ${p.links.map((l) => LINK_LABELS[l]).join(" / ")}`;
  }
}
