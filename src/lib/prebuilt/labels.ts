import { LINK_LABELS } from "@/lib/compat/contracts";
import type { RxReading, VideoReading } from "./types";

/** A drone's video system as a shopper reads it on the card. */
export function videoLabel(v: VideoReading): string {
  if (v.kind === "link") return v.link === "analog" ? "Analog video" : `${LINK_LABELS[v.link]} video`;
  if (v.kind === "none") return "No camera / VTX";
  return "Video not stated";
}

/** A drone's receiver as a shopper reads it on the card. */
export function rxLabel(r: RxReading): string {
  if (r.kind === "link") return LINK_LABELS[r.link];
  if (r.kind === "dji") return "DJI remote";
  if (r.kind === "pnp") return r.djiRemote ? "No receiver (or DJI remote)" : "No receiver (PNP)";
  return "Receiver not stated";
}
