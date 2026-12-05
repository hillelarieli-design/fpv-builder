const SHORT_REASON_BY_CODE: Record<string, string> = {
  KV_OUT_OF_RANGE: "Wrong KV for your battery",
  STATOR_OUT_OF_RANGE: "Wrong motor size for your frame",
  FRAME_SIZE_MISMATCH: "Doesn't fit your frame size",
  CELL_COUNT_MISMATCH: "Wrong voltage rating",
  MOUNT_MISMATCH: "Wrong mounting size",
  CURRENT_TOO_LOW: "Not enough amp rating",
  GOGGLE_ECOSYSTEM_MISMATCH: "Doesn't match your goggles",
  VTX_BAY_TOO_SMALL: "Too big for your frame",
  BEC_VOLTAGE_TOO_LOW: "Needs a 9V BEC",
  CAMERA_FORM_FACTOR_MISMATCH: "Wrong camera size",
  PROTOCOL_MISMATCH: "Doesn't match your radio",
  PROP_TOO_LARGE: "Props too large for frame",
  SHAFT_MISMATCH: "Wrong prop bore size",
};

/** Short, friendly badge text for a blocked reason code — falls back to a generic notice. */
export function shortReasonFor(reasonCodes: string[]): string | null {
  if (reasonCodes.length === 0) return null;
  return SHORT_REASON_BY_CODE[reasonCodes[0]] ?? "May not be compatible with your build";
}
