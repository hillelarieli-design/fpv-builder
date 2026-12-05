export type FlightStyle = "FPV" | "LOS";

export type FrameSizeClass =
  | "whoop"
  | "toothpick_3"
  | "freestyle_5"
  | "long_range_7"
  | "cinewhoop";

export const FRAME_SIZE_LABELS: Record<FrameSizeClass, string> = {
  whoop: "Whoop (65-75mm)",
  toothpick_3: '3" Toothpick',
  freestyle_5: '5" Freestyle',
  long_range_7: '7" Long Range',
  cinewhoop: "Cinewhoop (ducted)",
};

export type CellCount = "1S" | "2S" | "4S" | "6S";

export type MountingPattern = "16x16" | "20x20" | "25.5x25.5" | "30.5x30.5" | "AIO" | "unknown";

/** FPV camera body form factors, by the industry-standard face width. */
export type CameraFormFactor = "nano_14mm" | "micro_19mm" | "full_28mm";

export const CAMERA_FORM_FACTOR_LABELS: Record<CameraFormFactor, string> = {
  nano_14mm: "14mm Nano",
  micro_19mm: "19mm Micro",
  full_28mm: "28mm Full-size",
};

export type GoggleEcosystem =
  | "analog"
  | "dji_o3"
  | "dji_o4"
  | "walksnail"
  | "hdzero"
  | "none";

export const GOGGLE_ECOSYSTEM_LABELS: Record<GoggleEcosystem, string> = {
  analog: "Analog",
  dji_o3: "DJI O3 (Goggles 2 / Integra)",
  dji_o4: "DJI O4 (Goggles 3)",
  walksnail: "Walksnail Avatar",
  hdzero: "HDZero",
  none: "None",
};

export type RadioProtocol =
  | "elrs_2_4"
  | "elrs_900"
  | "crossfire"
  | "dji_native"
  | "flysky_afhds"
  | "frsky_d16"
  | "none"
  | "unknown";

export const RADIO_PROTOCOL_LABELS: Record<RadioProtocol, string> = {
  elrs_2_4: "ExpressLRS 2.4GHz",
  elrs_900: "ExpressLRS 900MHz",
  crossfire: "TBS Crossfire",
  dji_native: "DJI O3/O4 Native Link",
  flysky_afhds: "FlySky AFHDS",
  frsky_d16: "FrSky D16",
  none: "None",
  unknown: "Unknown",
};

/** What the user says matters most, collected before any part selection begins. */
export type BuildPriority = "ease_of_build" | "budget" | "performance" | "durability" | "other";

export const BUILD_PRIORITY_LABELS: Record<BuildPriority, string> = {
  ease_of_build: "Ease of Build",
  budget: "Best Price / Budget",
  performance: "Maximum Performance",
  durability: "Durability & Crash Resilience",
  other: "Other",
};

export type PartCategory =
  | "frame"
  | "motor"
  | "fc"
  | "esc"
  | "aio_fc_esc"
  | "vtx"
  | "camera"
  | "vtx_cam_combo"
  | "rx"
  | "props"
  | "battery"
  | "radio"
  | "goggles"
  | "accessory";

/**
 * Digital or analog video. Asked up front with the other "what kind of drone" questions,
 * because it decides which cameras and transmitters exist for the build at all — a digital
 * air unit and an analog 5.8GHz VTX are not interchangeable parts.
 */
export type VideoSystem = "digital" | "analog";

export const VIDEO_SYSTEM_LABELS: Record<VideoSystem, string> = {
  digital: "Digital HD",
  analog: "Analog",
};

/**
 * Which video architecture the build ends up with. No longer asked as a question — it is
 * derived from what the user picks at the video step: choosing a combo unit means the VTX is
 * already covered, choosing a bare camera means a separate VTX still has to be selected.
 */
export type VideoArchitecture = "aio_digital" | "separate_vtx_cam";

export const VIDEO_ARCHITECTURE_LABELS: Record<VideoArchitecture, string> = {
  aio_digital: "Camera + VTX combo",
  separate_vtx_cam: "Separate camera and VTX",
};

/**
 * One part per step: every hardware step shops exactly one thing, and Continue moves to the
 * next. Stacking two lists on one screen (motors above props, camera above VTX) made the board
 * hard to read and hid which pick Continue was waiting on. The questionnaire prelude before
 * them supplies the size class, cell count and digital/analog answer those steps are locked to.
 */
export type BuildStepId =
  | "priority"
  | "initial_gear"
  | "flight_style"
  | "video_system"
  | "frame_size"
  | "cell_count"
  | "frame"
  | "motors"
  | "props"
  | "fc_esc_stack"
  | "camera"
  | "vtx"
  | "receiver"
  | "battery"
  | "radio"
  | "goggles"
  | "summary";

export const BUILD_STEP_ORDER: BuildStepId[] = [
  "priority",
  "initial_gear",
  // No "flight_style": line of sight was removed (2026-11-16). Every build here is flown FPV.
  "video_system",
  "frame_size",
  "cell_count",
  "frame",
  "motors",
  "props",
  "fc_esc_stack",
  "camera",
  "vtx",
  "battery",
  // The radio before the receiver: the receiver must speak the radio's link, and a DJI FPV remote
  // (which flies through the air unit) leaves no receiver to choose at all.
  "radio",
  "receiver",
  "goggles",
  "summary",
];

export const STEP_LABELS: Record<BuildStepId, string> = {
  priority: "Build Priority",
  initial_gear: "Existing Gear",
  flight_style: "Flight Style",
  video_system: "Video System Type",
  frame_size: "Build Type / Frame Size",
  cell_count: "Power Architecture",
  frame: "Frame",
  motors: "Motors",
  props: "Propellers",
  fc_esc_stack: "Flight Stack",
  camera: "Camera",
  vtx: "Video Transmitter",
  receiver: "Receiver",
  battery: "Battery",
  radio: "Radio Controller",
  goggles: "FPV Goggles",
  summary: "Build Summary",
};

/** Steps the build can pass without a pick — Continue is always open on them. */
export const OPTIONAL_STEPS: ReadonlySet<BuildStepId> = new Set<BuildStepId>([]);

/**
 * The step each part category is chosen on. One source of truth: revalidation reopens this
 * step when its part is cleared, and the summary's "Modify" links jump to it.
 *
 * A camera + VTX combo is chosen on the CAMERA step — on a digital build the camera IS an air
 * unit (DJI does not sell the camera separately), and picking one skips the VTX step.
 */
export const CATEGORY_STEP: Record<PartCategory, BuildStepId> = {
  frame: "frame",
  motor: "motors",
  props: "props",
  fc: "fc_esc_stack",
  esc: "fc_esc_stack",
  aio_fc_esc: "fc_esc_stack",
  camera: "camera",
  vtx_cam_combo: "camera",
  vtx: "vtx",
  rx: "receiver",
  battery: "battery",
  radio: "radio",
  goggles: "goggles",
  // No step shops for accessories any more; "Modify" on a legacy one just opens the summary.
  accessory: "summary",
};

/**
 * Builds saved (or shared) before the one-part-per-step split carry step ids that no longer
 * exist. Map them to where that work now happens instead of dropping the user back at step 1.
 */
const LEGACY_STEP_IDS: Record<string, BuildStepId> = {
  vtx_camera: "camera",
  // The FPV / line-of-sight question is gone; a build saved on it carries on at the video question.
  flight_style: "video_system",
  power_system: "battery",
  // The accessories step was removed; a build mid-way through it (or a shared link to it) lands
  // on the summary instead of being silently dropped.
  accessories: "summary",
};

export function migrateStepId(id: string): BuildStepId | null {
  if ((BUILD_STEP_ORDER as string[]).includes(id)) return id as BuildStepId;
  return LEGACY_STEP_IDS[id] ?? null;
}
