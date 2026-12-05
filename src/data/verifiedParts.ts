import type { AnySheet } from "@/lib/compat/contracts";

/**
 * THE VERIFIED CATALOGUE — every part the app can offer, with every interface it has.
 *
 * Each entry is a spec sheet in the shape `contracts.ts` defines, so the compiler refuses one that
 * is missing any interface field: a part cannot be listed here until its maker publishes every
 * number that compatibility depends on. Each fact carries the page it was read from and the words
 * on that page, verbatim, so any value can be checked against its source.
 *
 * Read in September–October 2026 from the makers' own pages where they publish specs, and from
 * the Amazon listing itself where the listing is the only place a fact appears (pack quantity, a
 * battery's plug). Search-engine summaries were never used as a source: one of them reported the
 * HGLRC Zeus nano's 20x20 holes as "M2/M3" where HGLRC's own page says M3 only.
 *
 * Left out on purpose, because no source publishes a fact they need:
 *   - Caddx Ratel 2 / Ratel 2 V2 — neither Caddx's page nor the listing gives the camera's width.
 *   - Foxeer Razer Mini — it is 21.8mm wide, so it does not fit a 19/20mm camera cage, though its
 *     listing calls it "Nano" and the old catalogue filed it as a 19mm micro camera.
 *   - DJI O4 Air Unit (non-Pro) — DJI rates it "3.7-13.2 V", i.e. 1S–3S: it cannot run on the 4S
 *     and 6S builds this catalogue covers.
 *   - The original DJI FPV Air Unit — the Volador VX5's listing says outright it is not compatible.
 *   - Budget no-name frames (Readytosky 250mm, "FPVDrone" 224mm/225mm, YoungRC) — none publish
 *     their camera width or motor mount.
 *   - HGLRC ELRS 915MHz receiver — "Currently unavailable" on Amazon.
 *   - Skyzone Cobra SD goggles — listed at $340 by a paint seller with one review.
 *   - HDZero goggles — not sold on amazon.com.
 *   - DJI O3 Air Unit — no new listing on amazon.com, and no frame here names it.
 *   - iFlight XING-E Pro 2207 2450KV (B0FRMYP27Z) — its listing's title says "5mm Shaft" and a
 *     bullet says "4MM steel hollow shaft". A shaft that might not take M5-hub props is left out.
 *   - True whoops (65–75mm, 1S) — BetaFPV's own Air65 II spec page gives the real reason: its
 *     motors bolt on with 3 screws at M1.4 thread ("3-M1.4-6.6mm"), not the 4-hole M2/M3 square
 *     every other class here uses, and its camera sits in a canopy with no published width. Both
 *     facts fall outside what HolePattern/CameraSheet can represent — a model gap, not a sourcing one.
 *   - 7" long range — every well-documented frame (TBS/RDQ Source One, iFlight Chimera7) either
 *     omits its motor mount or camera width, or is sold on Amazon only by no-name resellers with
 *     zero reviews and templated listing text. Not added on that evidence.
 *   - 2S toothpick/cinewhoop — the only verified motor (iFlight XING2 1404) is rated "3S-4S" by
 *     iFlight; nothing sourced here is verified for 2S, so that cell count stays closed.
 *
 * `asin` ties a sheet to the Amazon listing it is sold under; src/lib/compat/catalog.ts attaches
 * the listing (price, rating, link) from the saved pool. A null `asin` is a part verified to fit
 * but not sold new on amazon.com at a fair price: it is shown, never offered as a purchase —
 * UNLESS `directListingId` is set, which buys it straight from the maker's own store instead
 * (src/data/directListings.ts). That is the one exception to "Amazon only," used only where no
 * Amazon listing sells the real part in the real quantity a build needs.
 */

type SpecOnly<T> = T extends unknown ? Omit<T, "listing"> & { asin: string | null; directListingId?: string } : never;
export type VerifiedSpec = SpecOnly<AnySheet>;

const FLYFISH_VD5 = "https://www.flyfish-rc.com/products/volador-ii-vd5-o4-pro-deadcat-fpv-t700-frame-kit";
const FLYFISH_VX5 = "https://www.flyfish-rc.com/products/volador-ii-vx5-o4-pro-fpv-freestyle-t700-frame-kit";
const IFLIGHT_XING_E_PRO = "https://shop.iflight.com/xing-e-pro-2207-2-6s-fpv-nextgen-motor-pro874";
const IFLIGHT_XING2 = "https://shop.iflight.com/xing2-2207-4s-6s-fpv-motor-unibell-pro1464";
const DJI_O4_SPECS = "https://www.dji.com/o4-air-unit/specs";
const DJI_O3_SPECS = "https://www.dji.com/global/support/product/o3-air-unit";
const CADDX_AVATAR_PRO_DUAL = "https://caddxfpv.com/products/walksnail-avatar-hd-pro-kit-dual-antenna";
const RDQ_AVATAR_PRO_DUAL =
  "https://www.racedayquads.com/products/pre-order-walksnail-avatar-hd-pro-kit-20x20-25x25-vtx-kit-w-micro-camera-pro-dual-antennas-version";
const FLYFISH_VX3 = "https://www.flyfish-rc.com/products/volador-vx3-vx3-5-o4-pro-freestyle-frame-kit";
const HGLRC_TALON_2IN = "https://www.hglrc.com/products/hglrc-2-inch-talon-frame-for-cinewhoop";
const IFLIGHT_XING2_1404 = "https://shop.iflight.com/xing2-1404-toothpick-ultralight-build-unibell-pro1482";
const HGLRC_SPECTER_25A_AIO =
  "https://www.hglrc.com/products/hglrc-specter-25a-aio-hd-analog-vtx-wireless-bluetooth-tuning-parameter-adjustment-integrated-aio";
const BETAFPV_PAVO20_PRO_II_FRAME = "https://betafpv.com/products/pavo20-pro-ii-brushless-whoop-frame";
const BETAFPV_LAVA_1104 = "https://betafpv.com/products/lava-series-1104-brushless-motors";
const BETAFPV_F722_35A_AIO = "https://betafpv.com/products/toothpick-f722-2-6s-aio-brushless-flight-controller-35ablheli_s";
const IFLIGHT_CHIMERA7_O4 = "https://shop.iflight.com/Chimera7-O4-Frame-Kit-Pro2286";
const RDQ_CHIMERA7_ECO = "https://www.racedayquads.com/products/iflight-chimera7-eco-7-frame-kit";
const IFLIGHT_XING2_2809 = "https://shop.iflight.com/XING2-2809-FPV-Motor-Unibell-Pro1673";
const BETAFPV_METEOR65_PRO_II_FRAME = "https://betafpv.com/products/meteor65-pro-ii-brushless-whoop-frame";
const BETAFPV_METEOR65_PRO_II_QUAD = "https://betafpv.com/products/meteor65-pro-ii-brushless-whoop-quadcopter";
const BETAFPV_0802_2026 = "https://betafpv.com/products/0802-brushless-motors-2026";
const BETAFPV_MATRIX_5IN1_II = "https://betafpv.com/products/matrix-1s-5in1-ii-brushless-flight-controller";
const BETAFPV_GEMFAN_1409 = "https://betafpv.com/products/gemfan-1409-3-blade-propellers-1-0mm-shaft";
const BETAFPV_C03 = "https://betafpv.com/products/c03-fpv-micro-camera";
const BETAFPV_LAVA_II_1S = "https://betafpv.com/products/lava-ii-1s-battery";
const DJI_O4_AIR_UNIT_SPECS = "https://www.dji.com/o4-air-unit/specs";
const PYRODRONE_DJI_O4 = "https://pyrodrone.com/products/dji-o4-air-unit-digital-transmission-system";
const BETAFPV_METEOR75_PRO_FRAME = "https://betafpv.com/products/meteor75-pro-brushless-whoop-frame";
const BETAFPV_METEOR75_PRO_O4 = "https://betafpv.com/products/meteor75-pro-o4-brushless-whoop-quadcopter";
const BETAFPV_CANOPY_O4 = "https://betafpv.com/products/canopy-for-o4-air-unit";
const BETAFPV_MATRIX_1S_HD = "https://betafpv.com/products/matrix-1s-brushless-flight-controller-hd";
const BETAFPV_1102_2026 = "https://betafpv.com/products/1102-brushless-motors-2026";
const BETAFPV_GEMFAN_45MM = "https://betafpv.com/products/gemfan-45mm-2-blade-3-blade-propellers-1-5mm-shaft-4pcs";
const amazon = (asin: string) => `https://www.amazon.com/dp/${asin}`;

export const VERIFIED_SPECS: VerifiedSpec[] = [
  // ── Frames ──────────────────────────────────────────────────────────────────────────────
  {
    category: "frame",
    id: "flyfish-volador2-vd5-o4pro",
    brand: "FlyFishRC",
    model: "Volador II VD5 O4 Pro Deadcat",
    frameClass: "freestyle_5",
    motorMount: ["16x16 M3"],
    stackMount: ["20x20 M3", "30.5x30.5 M3"],
    vtxMount: ["20x20 M2", "25.5x25.5 M2"],
    cameraWidthMm: [19, 20],
    maxPropInch: 5.1,
    airUnits: [{ link: "dji_o4_pro", included: true }],
    asin: "B0F3KTBWZ1",
    sources: [
      {
        url: FLYFISH_VD5,
        says: [
          "Motor mounting holes: 16*16mm(φ3mm)",
          "Stack mounting holes: 20mm*20mm/30.5mm*30.5mm(M3)",
          "VTX mounting holes: 20mm*20mm/25.5mm*25.5mm(M2)",
          "FPV cam spacing: 19mm/20mm",
          "Propeller size: 5~5.1 inch",
        ],
      },
      {
        url: amazon("B0F3KTBWZ1"),
        says: [
          "Compatible with both 19/20mm FPV cameras",
          "The new CNC side plate is lighter and perfectly fits the O4 AU camera",
          "XT60 plug cutout on the top plate is now symmetrical",
        ],
      },
    ],
  },
  {
    category: "frame",
    id: "flyfish-volador2-vx5-o4pro",
    brand: "FlyFishRC",
    model: "Volador II VX5 O4 Pro True-X",
    frameClass: "freestyle_5",
    motorMount: ["16x16 M3"],
    stackMount: ["20x20 M3", "30.5x30.5 M3"],
    vtxMount: ["20x20 M2", "25.5x25.5 M2"],
    cameraWidthMm: [19, 20],
    maxPropInch: 5.1,
    airUnits: [{ link: "dji_o4_pro", included: true }],
    asin: "B0F3KXLCKF",
    sources: [
      {
        url: FLYFISH_VX5,
        says: [
          "Motor mounting holes: 16*16mm(φ3mm)",
          "Stack mounting holes: 20mm*20mm/30.5mm*30.5mm(M3)",
          "VTX mounting holes: 20mm*20mm/25.5mm*25.5mm(M2)",
          "FPV cam spacing: 19mm/20mm",
          "Propeller size: 5~5.1 inch",
        ],
      },
      {
        url: amazon("B0F3KXLCKF"),
        says: [
          "Compatible with D-J-I O4 Pro Air Unit, (Not compatible with D-JJ-II FPV Air Unit)",
          "The integrated XT60 connector for safety and reliabililty",
        ],
      },
    ],
  },

  {
    // FlyFishRC's 3"/3.5" sibling of the VD5/VX5 — same construction, same source quality. Sold on
    // Amazon as the VX3 (not VX3.5) variant; the spec page gives one set of holes for both sizes.
    category: "frame",
    id: "flyfish-volador-vx3-o4pro",
    brand: "FlyFishRC",
    model: "Volador VX3 O4 Pro Squashed-X",
    frameClass: "toothpick_3",
    motorMount: ["9x9 M2", "12x12 M2"],
    stackMount: ["20x20 M2", "25.5x25.5 M2"],
    vtxMount: ["20x20 M2", "25.5x25.5 M2"],
    cameraWidthMm: [19, 20],
    maxPropInch: 3.5,
    airUnits: [{ link: "dji_o4_pro", included: true }],
    asin: "B0F3KPS6D3",
    sources: [
      {
        url: FLYFISH_VX3,
        says: [
          "Propeller size: 3~3.5 inch",
          "FPV cam spacing: 19mm/20mm",
          "Stack mounting holes: 20mm*20mm/25.5mm*25.5mm(M2)",
          "VTX mounting holes: 20mm*20mm/25.5mm*25.5mm(M2)",
          "Motor mounting holes: 9*9mm/12*12mm(φ2mm)",
        ],
      },
      {
        url: amazon("B0F3KPS6D3"),
        says: [
          "Compatible with O4 Air Unit: Special designed for O3 HD Air Unit low-latency digital transmission",
          "19/20mm camera side plate with vibration dampers",
          "Stack mounting M2*20mm / 25.5mm",
        ],
      },
    ],
  },
  {
    // HGLRC's own product page gives every hole position but names a thread only for the flight
    // controller's own "SPECTER 25A AIO" board, which this frame is sold alongside — that board's
    // page states "25.5x25.5mm，M2" at the same spacing, and nothing in either part's hardware list
    // is M3. The 20x20mm position is left out of both mounts below: HGLRC's own Zeus nano VTX page
    // states 20x20 as M3, so 20x20 cannot be assumed M2 here without its own source.
    category: "frame",
    id: "hglrc-talon-2in-cinewhoop",
    brand: "HGLRC",
    model: "Talon 2\" Cinewhoop Frame",
    frameClass: "cinewhoop",
    motorMount: ["9x9 M2"],
    stackMount: ["25.5x25.5 M2"],
    vtxMount: ["25.5x25.5 M2"],
    cameraWidthMm: [19, 20],
    maxPropInch: 2,
    airUnits: [],
    asin: "B0DBG8KZMZ",
    sources: [
      {
        url: HGLRC_TALON_2IN,
        says: [
          "Flight control installation hole: 25.5mm*25.5mm",
          "Motor installation hole: 9mm*9mm",
          "Image transmission installation hole: 20mm*20mm, 25.5mm*25.5mm",
          "Comes with a special silicone shock-absorbing pad for 19mm and 20mm cameras",
          "Applicable propeller blade diameter: 2 inches",
        ],
      },
      {
        url: HGLRC_SPECTER_25A_AIO,
        says: ["Installation hole position: 25.5x25.5mm，M2"],
      },
      {
        url: amazon("B0DBG8KZMZ"),
        says: [
          "It has 25.5*25.5mm and 20*20mm fixed positions for the image transmission system",
          "Comes with a special silicone shock-absorbing pad for 19mm and 20mm cameras",
        ],
      },
    ],
  },
  {
    // The only cinewhoop found this pass that a maker names as DJI O4 compatible by model — every
    // other cinewhoop frame on the market pairs with Walksnail/HDZero/analog only (see HGLRC's
    // Talon above). BetaFPV's own page states the DJI pairing, the camera spacing, the FC hole and
    // the motor hole; vtxMount is left empty because nothing analog is ever named for this frame —
    // flying it digital means flying it on a DJI O4 family air unit, which fits by name, not by hole.
    category: "frame",
    id: "betafpv-pavo20-pro-ii",
    brand: "BETAFPV",
    model: "Pavo20 Pro II Brushless Whoop Frame (O4 Air Unit Pro Frame)",
    frameClass: "cinewhoop",
    motorMount: ["9x9 M2"],
    stackMount: ["26x26 M2"],
    vtxMount: [],
    cameraWidthMm: [20],
    maxPropInch: 2.2,
    airUnits: [
      { link: "dji_o4_pro", included: true },
      { link: "dji_o4", included: true },
    ],
    asin: "B0G6KW59K4",
    sources: [
      {
        url: BETAFPV_PAVO20_PRO_II_FRAME,
        says: [
          "offering expanded compatibility with both DJI O4 Air Unit, O4 Wide Air Unit and O4 Air Unit Pro through its new carbon plate",
          "Camera Mounting Spacing: 20mm",
          "FC Mounting Hole Size: 26×26mm",
          "Motor Mounting Hole Size: 4-M2-φ9mm",
          "Recommended Parts ... Motors: LAVA Series 1104 Brushless Motors ... Propellers: Gemfan D2.2 3-Blade Propellers",
        ],
      },
      {
        url: amazon("B0G6KW59K4"),
        says: ["BETAFPV Pavo20 Pro II Whoop Frame with HD Bracket Buzzer& GPS for O4 Wide"],
      },
    ],
  },
  {
    // iFlight's own store gives every mount and names the DJI air units. Its stack line reads
    // "30*30/Φ3mm" where its VTX line on the same page reads "30.5*30.5 φ3mm"; the Chimera7 ECO —
    // the same chassis (327mm wheelbase, L270*W199*H34) — states "30.5x30.5mm /φ3mm" for the
    // stack, so 30.5 it is. The 25*25 φ1.6mm VTX position is left out: neither the spacing nor the
    // M1.6 thread is one any VTX here uses. No analog camera width is published — this frame is
    // built around the DJI air unit, which fits it by name.
    category: "frame",
    id: "iflight-chimera7-pro-v2-o4",
    brand: "iFlight",
    model: "Chimera7 Pro V2 O4 7.5\" Long Range",
    frameClass: "long_range_7",
    motorMount: ["16x16 M3", "19x19 M3"],
    stackMount: ["30.5x30.5 M3"],
    vtxMount: ["30.5x30.5 M3", "20x20 M2"],
    cameraWidthMm: [],
    maxPropInch: 7.5,
    airUnits: [
      { link: "dji_o4_pro", included: true },
      { link: "dji_o3", included: true },
    ],
    asin: null,
    directListingId: "iflight-chimera7-pro-v2-o4-frame",
    sources: [
      {
        url: IFLIGHT_CHIMERA7_O4,
        says: [
          "Flight Stack Mounting: 30*30/Φ3mm",
          "Motor Mounting: 16x16mm / 19*19mm Φ3mm",
          "VTX Mounting: 30.5*30.5 φ3mm / 25*25 φ1.6mm / 20*20 φ2mm",
          "Compatibility:DJI O4 Air Unit Pro/DJI O3 Air Unit",
          "it pairs best with 2809 motors for optimal 7.5\" prop performance",
          "Wheelbase: 327mm",
        ],
      },
      { url: RDQ_CHIMERA7_ECO, says: ["Wheelbase: 327mm", "Frame Dimension: L270xW199xH34 mm", "Flight Stack Mounting: 30.5x30.5mm /φ3mm"] },
    ],
  },
  {
    // A 1S whoop. Its motors bolt on with three M1.4 screws, not a square pattern, and its camera
    // clips into a canopy: BetaFPV's own Meteor65 Pro II quad is this frame with the "Canopy for
    // Micro Camera 2022", and the C03 camera is sold with that same canopy. Its FC holes are
    // 26*26mm; the thread is the one BetaFPV's Matrix 5IN1 II board ships its screws in, M1.4 —
    // the same board BetaFPV builds this frame with.
    category: "frame",
    id: "betafpv-meteor65-pro-ii",
    brand: "BETAFPV",
    model: "Meteor65 Pro II 1S Whoop Frame (2 pack)",
    frameClass: "whoop",
    motorMount: ["3-hole ø6.6 M1.4"],
    stackMount: ["26x26 M1.4"],
    vtxMount: [],
    cameraWidthMm: [],
    namedCameras: ["betafpv-c03"],
    // 35mm props (Gemfan 1409) are the ones BetaFPV flies this frame on: 35 / 25.4 = 1.38".
    maxPropInch: 1.38,
    airUnits: [],
    asin: "B0H94KFY17",
    sources: [
      {
        url: BETAFPV_METEOR65_PRO_II_FRAME,
        says: ["Motor Mounting Hole: 3-M1.4-φ6.6mm", "FC Mounting Hole: 26*26mm", "Wheelbase: 70mm"],
      },
      {
        url: BETAFPV_METEOR65_PRO_II_QUAD,
        says: [
          "Frame: Meteor65 Pro II Brushless Whoop Frame",
          "Canopy: Canopy for Micro Camera 2022",
          "Propellers: GF 1409 3-Blade Props",
          "FC: Matrix 1S 5IN1 II FC",
        ],
      },
      { url: BETAFPV_C03, says: ["Canopy: BETAFPV Canopy for Micro Camera 2022", "It is supplied with a BETAFPV Micro Canopy"] },
      { url: BETAFPV_MATRIX_5IN1_II, says: ["Mounting hole size: 26mm x 26mm", "4 * M1.4*5 Self-tapping Screws"] },
      { url: amazon("B0H94KFY17"), says: ["BETAFPV 2pcs Meteor65 Pro II Brushless Whoop Frame Kit 70mm Wheelbase"] },
    ],
  },

  // ── Motors ──────────────────────────────────────────────────────────────────────────────
  // iFlight sells these singly ("1 x XING-E Pro 2207 motor"); the set of 4 is the listing's.
  {
    category: "motor",
    id: "iflight-xing-e-pro-2207-1800kv-4pcs",
    brand: "iFlight",
    model: "XING-E Pro 2207 1800KV (set of 4)",
    mount: "16x16 M3",
    shaft: "M5",
    kv: 1800,
    stator: "2207",
    cells: [2, 6],
    maxCurrentA: 35.22,
    setOf: 4,
    asin: "B0FS12G8LT",
    sources: [
      {
        url: IFLIGHT_XING_E_PRO,
        says: ["XING-E Pro 2207 2-6S FPV Motor", "Mounting Holes: 16*16 φ3mm", "Shaft Diameter: 5mm", "1800KV", "Peak Current: 35.22A"],
      },
      { url: amazon("B0FS12G8LT"), says: ["4pcs iFlight XING-E Pro 2207 1800KV Brushless Motor 6S"] },
    ],
  },
  {
    category: "motor",
    id: "iflight-xing2-2207-1855kv-4pcs",
    brand: "iFlight",
    model: "XING2 2207 1855KV (set of 4)",
    mount: "16x16 M3",
    shaft: "M5",
    kv: 1855,
    stator: "2207",
    cells: [6, 6],
    maxCurrentA: 35.08,
    setOf: 4,
    asin: "B0FXLZJF17",
    sources: [
      {
        url: IFLIGHT_XING2,
        says: ["Mounting Holes: 16×16 φ3mm", "Shaft Diameter: 5mm", "1855KV", "Input Volts: 24V", "Peak Current: 35.08A"],
      },
      { url: amazon("B0FXLZJF17"), says: ["iFlight 4pcs XING2 2207 FPV Brushless Motor 1855KV 6S"] },
    ],
  },
  {
    category: "motor",
    id: "iflight-xing-e-pro-2207-2750kv-4pcs",
    brand: "iFlight",
    model: "XING-E Pro 2207 2750KV (set of 4)",
    mount: "16x16 M3",
    shaft: "M5",
    kv: 2750,
    stator: "2207",
    cells: [2, 6],
    maxCurrentA: 50.03,
    setOf: 4,
    asin: "B0G4VFNTRS",
    sources: [
      {
        url: IFLIGHT_XING_E_PRO,
        says: ["XING-E Pro 2207 2-6S FPV Motor", "Mounting Holes: 16*16 φ3mm", "Shaft Diameter: 5mm", "2750KV", "Peak Current: 50.03A"],
      },
      { url: amazon("B0G4VFNTRS"), says: ["iFlight 4pcs XING-E Pro 2207 2750KV Brushless Motor 4S"] },
    ],
  },
  {
    category: "motor",
    id: "iflight-xing2-2207-2755kv-4pcs",
    brand: "iFlight",
    model: "XING2 2207 2755KV (set of 4)",
    mount: "16x16 M3",
    shaft: "M5",
    kv: 2755,
    stator: "2207",
    cells: [4, 4],
    maxCurrentA: 40.35,
    setOf: 4,
    asin: "B0FXM465C1",
    sources: [
      {
        url: IFLIGHT_XING2,
        says: ["Mounting Holes: 16×16 φ3mm", "Shaft Diameter: 5mm", "2755KV", "Input Volts: 16V", "Peak Current: 40.35A"],
      },
      { url: amazon("B0FXM465C1"), says: ["iFlight 4pcs XING2 2207 FPV Brushless Motor 2755KV 4S"] },
    ],
  },

  {
    // The maker's page gives three KV options (3000/3800/4600) but only 3800 and 4600 are sold on
    // Amazon; 3000 is left out for having no listing. Shaft diameter is not on iFlight's own page —
    // both listings state "1.5mm shaft" as a bullet, so it is sourced from there, the one place it
    // appears, same as a stack's battery lead or a pack's connector elsewhere in this file.
    category: "motor",
    id: "iflight-xing2-1404-3800kv-4pcs",
    brand: "iFlight",
    model: "XING2 1404 3800KV (set of 4)",
    mount: "9x9 M2",
    shaft: "1.5mm",
    kv: 3800,
    stator: "1404",
    cells: [3, 4],
    maxCurrentA: 15.84,
    setOf: 4,
    asin: "B0FRS4F7G9",
    sources: [
      {
        url: IFLIGHT_XING2_1404,
        says: ["KV: 3000KV / 3800KV / 4600KV", "Mounting Holes: 9*9 φ2mm", "Input Volts: 3S-4S", "Peak Current: 13.8A / 15.84A / 17.99A"],
      },
      { url: amazon("B0FRS4F7G9"), says: ["1.5mm shaft ,Recommend propeller: 3inch propellers 1.5mm hole", "Recommend battery 3S-4S"] },
    ],
  },
  {
    category: "motor",
    id: "iflight-xing2-1404-4600kv-4pcs",
    brand: "iFlight",
    model: "XING2 1404 4600KV (set of 4)",
    mount: "9x9 M2",
    shaft: "1.5mm",
    kv: 4600,
    stator: "1404",
    cells: [3, 4],
    maxCurrentA: 17.99,
    setOf: 4,
    asin: "B0DRG52RP3",
    sources: [
      {
        url: IFLIGHT_XING2_1404,
        says: ["KV: 3000KV / 3800KV / 4600KV", "Mounting Holes: 9*9 φ2mm", "Input Volts: 3S-4S", "Peak Current: 13.8A / 15.84A / 17.99A"],
      },
      { url: amazon("B0DRG52RP3"), says: ["1.5mm shaft ,Recommend propeller: 3inch propellers 1.5mm hole", "Recommend battery 3S-4S"] },
    ],
  },
  {
    // BetaFPV ties this KV specifically to 4S ("5500KV for 4S"; the 3S motor is a separate 7200KV
    // listing) — cells is [4,4], not a range, because the maker never states this winding for 2S.
    // Sold on Amazon one motor at a time; see src/data/directListings.ts for why this one buys
    // direct from betafpv.com instead, and for 4x the per-motor price.
    category: "motor",
    id: "betafpv-lava-1104-5500kv-4pcs",
    brand: "BETAFPV",
    model: "LAVA Series 1104 5500KV (set of 4)",
    mount: "9x9 M2",
    shaft: "1.5mm",
    kv: 5500,
    stator: "1104",
    cells: [4, 4],
    maxCurrentA: 7.7,
    setOf: 4,
    asin: null,
    directListingId: "betafpv-lava-1104-5500kv-x4",
    sources: [
      {
        url: BETAFPV_LAVA_1104,
        says: [
          "available in 5500KV for 4S and 7200KV for 3S, are designed specifically for 2.2\" quads",
          "Shaft Diameter: ø1.5mm",
          "Motor Mounting Hole Size: 4*M2 Ø9mm",
          "Maximum Current: 7.7A (5500KV)",
          "Recommended Parts ... Quad: Pavo20 Pro II Brushless Whoop Quadcopter",
        ],
      },
    ],
  },
  {
    // iFlight rates it "Input Volts: 24V" — 6S only — and lists three KVs whose peak currents run in
    // the same order: "800KV/1250KV/1600KV" and "25.63A/50A/62.24A". Bought direct from iFlight:
    // on Amazon it is sold only by resellers under "Compatible with IFlight" titles.
    category: "motor",
    id: "iflight-xing2-2809-1250kv-4pcs",
    brand: "iFlight",
    model: "XING2 2809 1250KV (set of 4)",
    mount: "19x19 M3",
    shaft: "M5",
    kv: 1250,
    stator: "2809",
    cells: [6, 6],
    maxCurrentA: 50,
    setOf: 4,
    asin: null,
    directListingId: "iflight-xing2-2809-1250kv-x4",
    sources: [
      {
        url: IFLIGHT_XING2_2809,
        says: [
          "KV: 800KV/1250KV/1600KV",
          "Input Volts: 24V",
          "Peak Current: 25.63A/50A/62.24A",
          "Mounting Holes: 19*19 φ3mm",
          "Shaft Diameter: 5mm",
        ],
      },
    ],
  },
  // BetaFPV's 0802 (2026) whoop motors: one page, three windings, the same mount and shaft. The
  // page lists them "Champion / Racing / Freestyle" with "28000KV / 25000KV / 22000KV" and
  // "Maximum Current 9A / 8.15A / 5.90A", rated "4.2V (1S)".
  ...([
    { kv: 22000, amps: 5.9, asin: "B0GYF9B17Y", name: "Freestyle" },
    { kv: 25000, amps: 8.15, asin: "B0GYF4666J", name: "Racing" },
    { kv: 28000, amps: 9, asin: "B0GYF9PNL8", name: "Champion" },
  ] as const).map(
    ({ kv, amps, asin, name }): VerifiedSpec => ({
      category: "motor",
      id: `betafpv-0802-${kv}kv-4pcs`,
      brand: "BETAFPV",
      model: `0802 ${kv}KV ${name} (set of 4)`,
      mount: "3-hole ø6.6 M1.4",
      shaft: "1mm",
      kv,
      stator: "0802",
      cells: [1, 1],
      maxCurrentA: amps,
      setOf: 4,
      asin,
      sources: [
        {
          url: BETAFPV_0802_2026,
          says: [
            "KV 28000KV 25000KV 22000KV",
            "Maximum Current 9A 8.15A 5.90A",
            "Rated Voltage 4.2V (1S)",
            "Shaft Diameter ø1.0mm",
            "Mounting Hole Size 3*M1.4 EQS Ø6.6mm",
          ],
        },
        { url: amazon(asin), says: [`BETAFPV 4pcs 0802 ${kv}KV Brushless Motor`] },
      ],
    })
  ),

  // ── Propellers ──────────────────────────────────────────────────────────────────────────
  {
    category: "props",
    id: "hqprop-ethix-s5-5x4x3",
    brand: "HQProp",
    model: "Ethix S5 5x4x3",
    diameterInch: 5,
    hub: "M5",
    blades: 3,
    asin: "B0BX9ZKD8M",
    sources: [
      { url: amazon("B0BX9ZKD8M"), says: ["16pcs HQProp Ethix S5 5x4x3 Smooth FPV Tri-Blade Props RC Drone Quad 5mm Shaft"] },
    ],
  },
  {
    category: "props",
    id: "gemfan-hurricane-51466-v2",
    brand: "Gemfan",
    model: "Hurricane 51466 V2",
    diameterInch: 5.1,
    hub: "M5",
    blades: 3,
    asin: "B0DHZKT55M",
    sources: [
      {
        url: "https://www.gemfanhobby.com/hurricane-51466-v2-pc-3-blade.html",
        says: ["Hurricane 51466 V2 PC 3 Blade", "Blades：3", "Center Hole Inner diameter：M5"],
      },
    ],
  },
  {
    category: "props",
    id: "gemfan-hurricane-51499",
    brand: "Gemfan",
    model: "Hurricane 51499",
    diameterInch: 5.1,
    hub: "M5",
    blades: 3,
    asin: "B0D3PL7RVB",
    sources: [
      {
        url: "https://www.gemfanhobby.com/51499-hurricane-pc-3-blade.html",
        says: ["51499 Hurricane PC 3 Blade", "Prop Diameter：128.8 mm (5.1 in)", "Center Hole Inner Diameter：5 mm"],
      },
    ],
  },

  {
    category: "props",
    id: "hqprop-t3x2x3",
    brand: "HQProp",
    model: "T3X2X3 3\" tri-blade",
    diameterInch: 3,
    hub: "1.5mm",
    blades: 3,
    asin: "B0BX6ZPF4C",
    sources: [{ url: amazon("B0BX6ZPF4C"), says: ["HQProp T3X2X3 3\" FPV Tri-Blade Props 1.5mm for Lightweight RC Drones"] }],
  },
  {
    category: "props",
    id: "gemfan-3016",
    brand: "Gemfan",
    model: "3016 3-blade",
    diameterInch: 3,
    hub: "1.5mm",
    blades: 3,
    asin: "B0DZPBVDD8",
    sources: [
      {
        url: amazon("B0DZPBVDD8"),
        says: ["16pcs GEMFAN 3016 3-Blade 3inch Propeller Props 1.5mm Hole for 1108-1308 Brushless Motors", "1.5mm center hole"],
      },
    ],
  },
  {
    category: "props",
    id: "gemfan-2015",
    brand: "Gemfan",
    model: "2015 2-blade",
    diameterInch: 2,
    hub: "1.5mm",
    blades: 2,
    asin: "B0DPB4WM4T",
    sources: [{ url: amazon("B0DPB4WM4T"), says: ["Diameter: 2 inch ,Weight: 0.5g,Blade: 2,Pitch: 1.5 inch,Mount: 1.5mm"] }],
  },
  {
    category: "props",
    id: "gemfan-d51-2020",
    brand: "Gemfan",
    model: "D51 2020 4-blade",
    diameterInch: 2,
    hub: "1.5mm",
    blades: 4,
    asin: "B0DR6816RV",
    sources: [
      {
        url: amazon("B0DR6816RV"),
        says: ["8Pairs Gemfan D51 2020 Propeller 51mm 4-Blade Props with 1.5mm Hole", "Gemfan 51mm Propeller , inner diameter of 1.5mm"],
      },
    ],
  },
  {
    // The prop BetaFPV's own Pavo20 Pro II page names for its 2.2" motor pairing.
    category: "props",
    id: "gemfan-d2.2-3blade",
    brand: "Gemfan",
    model: "D2.2 3-blade",
    diameterInch: 2.2,
    hub: "1.5mm",
    blades: 3,
    asin: "B0HDD2HF9L",
    sources: [
      { url: amazon("B0HDD2HF9L"), says: ["BETAFPV 12pcs Gemfan D2.2 3-B Propeller with 1.5mm Shaft"] },
      { url: BETAFPV_PAVO20_PRO_II_FRAME, says: ["Propellers: Gemfan D2.2 3-Blade Propellers"] },
    ],
  },
  {
    category: "props",
    id: "gemfan-7035-3blade-8pcs",
    brand: "Gemfan",
    model: "Hurricane Cinelifter 7035 7\" tri-blade (8 pcs)",
    diameterInch: 7,
    hub: "M5",
    blades: 3,
    asin: "B094VKN1MG",
    sources: [
      {
        url: amazon("B094VKN1MG"),
        says: ["SPECS: 7035-3 blade props with 7 inch diameter, 3.5 inch pitch, 178.6mm paddle diameter, 7mm pad thickness, 5mm Center Hole Inner diameter"],
      },
    ],
  },
  {
    category: "props",
    id: "gemfan-7035-3blade-4pcs",
    brand: "Gemfan",
    model: "Cinelifter 7035 7\" tri-blade (set of 4)",
    diameterInch: 7,
    hub: "M5",
    blades: 3,
    asin: "B0B993CLYJ",
    sources: [{ url: amazon("B0B993CLYJ"), says: ["Gemfan Cinelifter 7035 7x3.5x3 3-Blade 7\" Propeller (Set of 4) - 5mm - Black"] }],
  },
  {
    // The prop BetaFPV flies its Meteor65 Pro II on.
    category: "props",
    id: "gemfan-1409-3blade",
    brand: "Gemfan",
    model: "1409 35mm 3-blade (12 pcs)",
    diameterInch: 1.38,
    hub: "1mm",
    blades: 3,
    asin: "B0H96T1BNK",
    sources: [
      { url: BETAFPV_GEMFAN_1409, says: ["Propeller diameter: 35mm", "Center hole inner diameter: 1.0mm"] },
      { url: amazon("B0H96T1BNK"), says: ["BETAFPV 12pcs Gemfan 1409 3-Blade Propellers 1.0mm Shaft"] },
    ],
  },

  // ── Flight stacks ───────────────────────────────────────────────────────────────────────
  {
    category: "aio_fc_esc",
    id: "sologood-f405-55a-stack",
    brand: "SoloGood",
    model: "F405 55A Stack",
    mount: "30.5x30.5 M3",
    escContinuousA: 55,
    cells: [3, 6],
    asin: "B0CWNPZZXV",
    sources: [
      {
        url: amazon("B0CWNPZZXV"),
        says: ["Installing Hole: 30.5*30.5mm, M3", "Input voltage: 3-6S Lipo(11v-26v max)", "Continuous current: 55A"],
      },
    ],
  },
  {
    category: "aio_fc_esc",
    id: "sologood-f722-60a-stack",
    brand: "SoloGood",
    model: "F722 60A Stack",
    mount: "30.5x30.5 M3",
    escContinuousA: 60,
    cells: [3, 6],
    asin: "B0CPY31H6S",
    sources: [
      {
        url: amazon("B0CPY31H6S"),
        says: [
          "Installation hole: 30.5x30.5mm (4mm aperture)",
          "Input voltage: 3-6S lithium battery (11-26V MAX)",
          "Continuous current: 60A",
        ],
      },
      {
        // The same 38.5x38.5mm SoloGood board, whose page names the thread for the 4mm aperture.
        url: amazon("B0CWNPZZXV"),
        says: ["Installing Hole: 30.5*30.5mm, M3", "Installation hole: 30.5x30.5mm (4mm aperture)"],
      },
    ],
  },

  {
    // Ships with a loose XT60 lead AND a loose XT30 lead ("1x 14AWG 100mm XT60 Power cord, 1x
    // 18AWG 70mm XT30 Power cord") rather than one soldered on — the builder solders whichever
    // matches their pack, so no batteryLead is recorded (same as every 4-in-1 ESC's solder pads).
    category: "aio_fc_esc",
    id: "hglrc-specter-25a-aio-m2",
    brand: "HGLRC",
    model: "SPECTER 25A AIO",
    mount: "25.5x25.5 M2",
    escContinuousA: 25,
    cells: [3, 6],
    asin: "B0H8LYDRS8",
    sources: [
      {
        url: HGLRC_SPECTER_25A_AIO,
        says: [
          "Flight controller : HGLRC SPECTER 25A AIO",
          "Input voltage：11.1V-22.8V/3-6S LIPO",
          "Installation hole position: 25.5x25.5mm，M2",
        ],
      },
      { url: amazon("B0H8LYDRS8"), says: ["HGLRC SPECTER 25A AIO M2 HD/Analog VTX tuning parameter adjustment integrated AIO for FPV drone"] },
    ],
  },
  {
    // The 26x26mm M2 mount the Pavo20 Pro II needs; nothing at 26x26 is sold on Amazon under the
    // real brand (every Amazon match for "26x26" or this board's name is a different mount size
    // or a different board entirely) — bought direct, see src/data/directListings.ts.
    category: "aio_fc_esc",
    id: "betafpv-toothpick-f722-35a-aio",
    brand: "BETAFPV",
    model: "F722 35A AIO (BLHeli_32, ICM42688)",
    mount: "26x26 M2",
    escContinuousA: 35,
    cells: [2, 6],
    asin: null,
    directListingId: "betafpv-toothpick-f722-35a-aio",
    sources: [
      {
        url: BETAFPV_F722_35A_AIO,
        says: [
          "Mounting hole size: 26mm*26mm",
          "4 * M2x10mm Screws",
          "8 * M2 Nuts",
          "It can handle 35A continuous current (40A burst)",
          "Input voltage: 2S-6S Lipo",
        ],
      },
    ],
  },
  {
    // A whoop board is five parts in one: FC, ESC, OSD, ELRS receiver and analog VTX. The build
    // buys no separate receiver or VTX with it — see `builtIn` in contracts.ts. Its BT2.0 plug is
    // soldered on at the factory, so it is recorded as the battery lead.
    category: "aio_fc_esc",
    id: "betafpv-matrix-1s-5in1-ii",
    brand: "BETAFPV",
    model: "Matrix 1S 5IN1 II (built-in ELRS RX + analog VTX)",
    mount: "26x26 M1.4",
    escContinuousA: 12,
    cells: [1, 1],
    batteryLead: "BT2.0",
    builtIn: { rx: "elrs_2_4", vtx: "analog" },
    asin: "B0H94JBWJ7",
    sources: [
      {
        url: BETAFPV_MATRIX_5IN1_II,
        says: [
          "RX: Serial ELRS 2.4GHz (V3.4.3)",
          "VTX: 5.8GHz 48 channels, Max 400mW",
          "Battery connector: BT2.0",
          "Mounting hole size: 26mm x 26mm",
          "Power input: 1S Only",
          "Current: 12A continuous, 18A peak",
          "4 * M1.4*5 Self-tapping Screws",
        ],
      },
      {
        url: amazon("B0H94JBWJ7"),
        says: ["Combines FC, ESC, OSD, Serial ELRS 2.4GHz RX, and a 5.8G 400m VTX into a single compact unit"],
      },
    ],
  },

  // ── Digital air unit ────────────────────────────────────────────────────────────────────
  {
    category: "vtx_cam_combo",
    id: "dji-o4-air-unit-pro",
    brand: "DJI",
    model: "O4 Air Unit Pro",
    link: "dji_o4_pro",
    cells: [2, 6],
    cameraWidthMm: 20,
    // DJI gives the module size (33.5×33.5mm) but not its hole pattern, so it fits only frames that name it.
    boardMounts: [],
    controlLinks: ["dji_rc2", "dji_rc3"],
    asin: "B07FTGVX27",
    sources: [
      {
        url: DJI_O4_SPECS,
        says: [
          "O4 Air Unit Pro — Input Voltage: 7.4-26.4 V",
          "Camera Module Dimensions: 25.55×20×23.30 mm (L×W×H)",
          "DJI Goggles 3 + DJI FPV Remote Controller 3",
          "DJI Goggles N3 + DJI FPV Remote Controller 3",
          "DJI Goggles 2/ Goggles Integra + DJI FPV Remote Controller 2",
        ],
      },
    ],
  },

  {
    // Caddx gives the hole spacing but not the thread; the kit's own hardware settles it — every
    // screw in the box is M2. The frame route then needs a 19mm cage and M2 20x20 or 25.5x25.5 holes.
    category: "vtx_cam_combo",
    id: "walksnail-avatar-hd-pro-kit-dual",
    brand: "Walksnail",
    model: "Avatar HD Pro Kit (dual antenna)",
    link: "walksnail",
    cells: [2, 6],
    cameraWidthMm: 19,
    boardMounts: ["25.5x25.5 M2", "20x20 M2"],
    controlLinks: [],
    asin: "B0F3BWZZSY",
    sources: [
      {
        url: CADDX_AVATAR_PRO_DUAL,
        says: [
          "Avatar HD Pro Camera — Dimensions: 19*19*24mm",
          "Avatar V2 Pro Module(Dual Antenna) — Mounting Holes: 25.5*25.5mm; 20*20mm",
          "Wide Power Input: 6V-25.2V",
        ],
      },
      {
        url: RDQ_AVATAR_PRO_DUAL,
        says: ["Mounting Holes: 25.5x25.5mm; 20x20mm", "8x M2x4mm screws", "4x M2x5mm screws", "4x M2x6mm screws"],
      },
      {
        url: amazon("B0F3BWZZSY"),
        says: [
          "Smart layout fits both 20×20mm and 25.5×25.5mm mounting patterns",
          "Fully works with Walksnail Avatar HD Goggles X and L",
        ],
      },
    ],
  },

  // ── Analog cameras ──────────────────────────────────────────────────────────────────────
  {
    category: "camera",
    id: "runcam-phoenix2-joshua",
    brand: "RunCam",
    model: "Phoenix 2 Joshua Edition",
    link: "analog",
    widthMm: 19,
    asin: "B0C2TK5JGR",
    sources: [
      { url: "https://shop.runcam.com/runcam-phoenix-2/", says: ["Dimensions: 19mm*19mm*19mm", "1000TVL", "Joshua Edition"] },
    ],
  },
  {
    category: "camera",
    id: "runcam-phoenix2",
    brand: "RunCam",
    model: "Phoenix 2",
    link: "analog",
    widthMm: 19,
    asin: "B0C2VBLM7W",
    sources: [{ url: "https://shop.runcam.com/runcam-phoenix-2/", says: ["Dimensions: 19mm*19mm*19mm", "1000TVL"] }],
  },
  {
    category: "camera",
    id: "runcam-phoenix2-spv3",
    brand: "RunCam",
    model: "Phoenix 2 SP V3",
    link: "analog",
    widthMm: 19,
    asin: "B0BQ2FVKWN",
    sources: [{ url: amazon("B0BQ2FVKWN"), says: ["19*19mm Micro size compatible with most fpv drone"] }],
  },
  {
    // A whoop camera: it fits by the canopy it is sold with, not by a cage width (see the Meteor65
    // Pro II frame's namedCameras). widthMm is the first of BetaFPV's "11*15*14mm" — no cage in
    // this catalogue is 11mm, so it can never match a caged frame by accident.
    category: "camera",
    id: "betafpv-c03",
    brand: "BETAFPV",
    model: "C03 1200TVL micro camera (with Micro Canopy)",
    link: "analog",
    widthMm: 11,
    asin: "B0G32DWH6X",
    sources: [
      {
        url: BETAFPV_C03,
        says: [
          "Dimensions: 11*15*14mm",
          "Signal System: NTSC (4:3)",
          "It is supplied with a BETAFPV Micro Canopy, which perfectly fits for C03 camera",
          "Canopy: BETAFPV Canopy for Micro Camera 2022",
        ],
      },
      {
        url: amazon("B0G32DWH6X"),
        says: ["Comes with BETAFPV Micro Canopy, and 20°/30° camera mounts, which fully match the C03 camera"],
      },
    ],
  },

  // ── Analog VTX ──────────────────────────────────────────────────────────────────────────
  {
    category: "vtx",
    id: "hglrc-zeus-nano-350mw",
    brand: "HGLRC",
    model: "Zeus nano 350mW",
    link: "analog",
    mounts: ["16x16 M2", "25.5x25.5 M2", "20x20 M3"],
    asin: "B08MQ4ZDVF",
    sources: [
      {
        url: "https://www.hglrc.com/products/hglrc-zeus-nano-vtx-350mw-for-fpv-racing-drone",
        says: ["Installing Hole:16X16/25.5X25.5mm.M2 20X20mm.M3"],
      },
      { url: amazon("B08MQ4ZDVF"), says: ["HGLRC Zeus350mW VTX 5V M2 M3 16x16 20x20 25.5x25.5 5.8GHz VTX"] },
    ],
  },

  // ── Receivers ───────────────────────────────────────────────────────────────────────────
  {
    category: "rx",
    id: "radiomaster-rp1",
    brand: "RadioMaster",
    model: "RP1 ELRS 2.4GHz",
    link: "elrs_2_4",
    asin: "B0BZY2M4BS",
    sources: [{ url: amazon("B0BZY2M4BS"), says: ["RadioMaster 2.4GHz RP1 ELRS FPV Receiver ExpressLRS Nano Receiver"] }],
  },
  {
    category: "rx",
    id: "radiomaster-rp3",
    brand: "RadioMaster",
    model: "RP3 ELRS 2.4GHz",
    link: "elrs_2_4",
    asin: "B0BGBKG635",
    sources: [{ url: amazon("B0BGBKG635"), says: ["RadioMaster RP3 ELRS Receiver 2.4GHz ExpressLRS Nano Receiver"] }],
  },
  {
    category: "rx",
    id: "happymodel-ep1",
    brand: "Happymodel",
    model: "EP1 ELRS 2.4GHz",
    link: "elrs_2_4",
    asin: "B092J2QJ8S",
    sources: [{ url: amazon("B092J2QJ8S"), says: ["Happymodel ELRS PP 2.4GHz RX SX1280 EXPRESSLRS Nano Long Range Receiver (EP1 RX)"] }],
  },
  {
    category: "rx",
    id: "radiomaster-bandit-br3-915",
    brand: "RadioMaster",
    model: "Bandit BR3 ELRS 915MHz",
    link: "elrs_900",
    asin: "B0HCTWSDLX",
    sources: [
      {
        url: amazon("B0HCTWSDLX"),
        says: [
          "RadioMaster Bandit BR3 915MHz ExpressLRS Receiver",
          "Includes two 915/868MHz T-antennas for improved signal stability and diversity",
        ],
      },
    ],
  },
  {
    category: "rx",
    id: "tbs-crossfire-nano-rx-se",
    brand: "TBS",
    model: "Crossfire Nano RX (SE)",
    link: "crossfire",
    asin: "B079WW2YG5",
    sources: [
      {
        url: amazon("B079WW2YG5"),
        says: ["Team Blacksheep TBS Crossfire Nano Rx (Special Edition)", "With the TBS Crossfire Nano RX"],
      },
    ],
  },
  {
    category: "rx",
    id: "flysky-fs-a8s",
    brand: "FlySky",
    model: "FS-A8S AFHDS 2A",
    link: "flysky_afhds",
    asin: "B07KT9XFSL",
    sources: [
      {
        url: amazon("B07KT9XFSL"),
        says: [
          "It uses the AFHDS 2A (Automatic Frequency Hopping Digital System) protocol",
          "The receiver is suitable for FS-i4, FS-i6, FS-i6S",
        ],
      },
    ],
  },
  {
    // FrSky changed ACCST to V2 in 2020 and the two do not bind. This receiver's listing tells the
    // builder to flash the radio's module to V2 — said on the part itself so it is not a surprise.
    category: "rx",
    id: "frsky-r-xsr",
    brand: "FrSky",
    model: "R-XSR ACCST D16 (bind with the radio's module on ACCST V2)",
    link: "frsky_d16",
    asin: "B074QHJRBC",
    sources: [
      {
        url: amazon("B074QHJRBC"),
        says: [
          "FrSky R-XSR Mini Redundancy Receiver 16CH SBUS/CPPM Output Full Range Telemetry ACCST D16 & ACCESS Compatible",
          "Flash the internal RF module of the ACCST transmitter to V2 version, and then bind the XM+ RXSR receiver",
        ],
      },
    ],
  },

  // ── Batteries ───────────────────────────────────────────────────────────────────────────
  {
    category: "battery",
    id: "ovonic-6s-1300-xt60",
    brand: "OVONIC",
    model: "6S 1300mAh 100C",
    cells: 6,
    connector: "XT60",
    mah: 1300,
    dischargeC: 100,
    asin: "B07JPB4BCD",
    sources: [{ url: amazon("B07JPB4BCD"), says: ["OVONIC 6S Lipo Battery 100C 1300mAh 22.2V Lipo Battery with XT60 Connector"] }],
  },
  {
    category: "battery",
    id: "zeee-6s-1300-xt60-2pk",
    brand: "Zeee",
    model: "6S 1300mAh 120C (2 pack)",
    cells: 6,
    connector: "XT60",
    mah: 1300,
    dischargeC: 120,
    asin: "B0CGR7TQ44",
    sources: [{ url: amazon("B0CGR7TQ44"), says: ["Zeee 6S Lipo Battery 1300mAh 22.2V 120C with XT60 Plug (2 Pack)"] }],
  },
  {
    category: "battery",
    id: "zeee-6s-1500-xt60-2pk",
    brand: "Zeee",
    model: "6S 1500mAh 120C (2 pack)",
    cells: 6,
    connector: "XT60",
    mah: 1500,
    dischargeC: 120,
    asin: "B0CGRBYCY7",
    sources: [{ url: amazon("B0CGRBYCY7"), says: ["Zeee 6S 1500mAh Lipo Battery 22.2V 120C with XT60 Plug (2 Pack)"] }],
  },
  {
    category: "battery",
    id: "ovonic-4s-1300-xt60",
    brand: "OVONIC",
    model: "4S 1300mAh 100C",
    cells: 4,
    connector: "XT60",
    mah: 1300,
    dischargeC: 100,
    asin: "B0784BB8F5",
    sources: [{ url: amazon("B0784BB8F5"), says: ["OVONIC 4s Lipo Battery 100C 1300mAh 14.8V Lipo Battery with XT60 Connector"] }],
  },
  {
    category: "battery",
    id: "zeee-4s-1500-xt60",
    brand: "Zeee",
    model: "4S 1500mAh 120C",
    cells: 4,
    connector: "XT60",
    mah: 1500,
    dischargeC: 120,
    asin: "B07Y68JX7H",
    sources: [{ url: amazon("B07Y68JX7H"), says: ["Zeee 4S Lipo Battery 1500mAh 14.8V 120C Graphene Battery with XT60 Plug"] }],
  },
  {
    category: "battery",
    id: "ovonic-4s-1550-xt60",
    brand: "OVONIC",
    model: "4S 1550mAh 100C",
    cells: 4,
    connector: "XT60",
    mah: 1550,
    dischargeC: 100,
    asin: "B0821YX6JB",
    sources: [{ url: amazon("B0821YX6JB"), says: ["OVONIC 4s Lipo Battery 100C 1550mAh 14.8V Lipo Battery with XT60 Connector"] }],
  },
  {
    category: "battery",
    id: "tattu-rline-v6-6s-1300-160c",
    brand: "Tattu",
    model: "R-Line V6.0 6S 1300mAh 160C",
    cells: 6,
    connector: "XT60",
    mah: 1300,
    dischargeC: 160,
    asin: "B0FCS9NJ1K",
    sources: [
      { url: amazon("B0FCS9NJ1K"), says: ["TATTU R-Line Version 6.0 6S Lipo Battery 22.2V 160C 1300mAh Lipo Battery Pack with XT60 Plug"] },
    ],
  },
  {
    category: "battery",
    id: "tattu-rline-v5-6s-1400-150c",
    brand: "Tattu",
    model: "R-Line V5.0 6S 1400mAh 150C",
    cells: 6,
    connector: "XT60",
    mah: 1400,
    dischargeC: 150,
    asin: "B0BG85S1WZ",
    sources: [
      {
        url: amazon("B0BG85S1WZ"),
        says: ["Configuration：6S1P； Capacity：1400mAh；Discharge: 150C Plug: XT60 Plug"],
      },
    ],
  },
  {
    category: "battery",
    id: "cnhl-6s-1300-130c-2pk",
    brand: "CNHL",
    model: "6S 1300mAh 130C (2 pack)",
    cells: 6,
    connector: "XT60",
    mah: 1300,
    dischargeC: 130,
    asin: "B0DN1P32DM",
    sources: [
      {
        url: amazon("B0DN1P32DM"),
        says: ["CNHL 1300mAh 6S Lipo Battery 22.2V 130C with XT60 Plug (2 Packs)", "Configuration: 6S; Cell voltage: 3.7~4.2V; Capacity: 1300mAh; Discharge: 130C; Plug: XT60"],
      },
    ],
  },
  {
    category: "battery",
    id: "cnhl-black-4s-1500-130c-2pk",
    brand: "CNHL",
    model: "Black Series 4S 1500mAh 130C (2 pack)",
    cells: 4,
    connector: "XT60",
    mah: 1500,
    dischargeC: 130,
    asin: "B0DN67PXJ6",
    sources: [
      {
        url: amazon("B0DN67PXJ6"),
        says: ["CNHL Black Series 1500mAh 4S Lipo Battery 14.8V 130C XT60 Plug (2 Packs)", "Configuration: 4S1P; Cell voltage: 3.7~4.2V; Capacity: 1500mAh; Discharge: 130C; Plug: XT60"],
      },
    ],
  },
  {
    category: "battery",
    id: "ovonic-4s-1300-120c-2pk",
    brand: "OVONIC",
    model: "4S 1300mAh 120C (2 pack)",
    cells: 4,
    connector: "XT60",
    mah: 1300,
    dischargeC: 120,
    asin: "B0891QDKWD",
    sources: [
      {
        url: amazon("B0891QDKWD"),
        says: ["Voltage: 14.8V, Cell: 4S, Capacity: 1300mAh, Discharge: 120C, Charging plug: JST-XHR-5P, Discharging plug: XT60"],
      },
    ],
  },

  {
    // The only XT30 packs in the catalogue — toothpick and cinewhoop builds take XT30, not the
    // XT60 every battery above uses (BATTERY_CONNECTOR_BY_CLASS).
    category: "battery",
    id: "tattu-4s-850-95c-xt30",
    brand: "Tattu",
    model: "R-Line 4S 850mAh 95C XT30",
    cells: 4,
    connector: "XT30",
    mah: 850,
    dischargeC: 95,
    asin: "B07DNSRP5W",
    sources: [{ url: amazon("B07DNSRP5W"), says: ["Tattu 850mAh 4s 95C 14.8V R-Line Lipo Battery Pack with XT30 Plug"] }],
  },
  {
    category: "battery",
    id: "zeee-4s-650-100c-xt30-2pk",
    brand: "Zeee",
    model: "Premium Series 4S 650mAh 100C XT30 (2 pack)",
    cells: 4,
    connector: "XT30",
    mah: 650,
    dischargeC: 100,
    asin: "B08GLQT3TX",
    sources: [
      {
        url: amazon("B08GLQT3TX"),
        says: ["Battery Voltage: 14.8V; Configuration: 4S1P; Capacity: 650mAh; Discharge: 100C; Connector: XT30 Connector"],
      },
    ],
  },
  {
    category: "battery",
    id: "ovonic-4s-750-110c-xt30-2pk",
    brand: "OVONIC",
    model: "4S 750mAh 110C XT30 (2 pack)",
    cells: 4,
    connector: "XT30",
    mah: 750,
    dischargeC: 110,
    asin: "B0D2Y382K8",
    sources: [
      {
        url: amazon("B0D2Y382K8"),
        says: ["OVONIC 4S 750mAh Lipo Battery 14.8V 110C Battery with XT30 Plug", "Configuration: 4S1P"],
      },
    ],
  },

  {
    // The pack BetaFPV names for the Meteor65 Pro II's battery slot ("widened to 16.1 * 6.3mm,
    // accommodating larger and more powerful LAVA II 1S 480mAh batteries"). Not on Amazon in this
    // size — bought direct from betafpv.com.
    category: "battery",
    id: "betafpv-lava-ii-1s-480mah-4pcs",
    brand: "BETAFPV",
    model: "LAVA II 1S 480mAh 95C BT2.0 (4 pack)",
    cells: 1,
    connector: "BT2.0",
    mah: 480,
    dischargeC: 95,
    asin: null,
    directListingId: "betafpv-lava-ii-1s-480mah-4pcs",
    sources: [
      {
        url: BETAFPV_LAVA_II_1S,
        says: ["LAVA II 1S 480mAh Battery", "Dimensions (mm) ... 61*15.5*6", "C-rate 95C", "Connector BT2.0"],
      },
      {
        url: BETAFPV_METEOR65_PRO_II_FRAME,
        says: ["the battery slot has been widened to 16.1 * 6.3mm, accommodating larger and more powerful LAVA II 1S 480mAh batteries"],
      },
    ],
  },

  // ── Radio ───────────────────────────────────────────────────────────────────────────────
  {
    category: "radio",
    id: "radiomaster-pocket-elrs",
    brand: "RadioMaster",
    model: "Pocket ELRS",
    links: ["elrs_2_4"],
    asin: "B0CG93QM4T",
    sources: [
      {
        url: "https://radiomasterrc.com/products/pocket-radio-controller-m2",
        says: ["Internal RF Options: CC2500 multi-protocol / ELRS 2.4GHz", "Operating frequency: 2.400GHz-2.480GHz"],
      },
      { url: amazon("B0CG93QM4T"), says: ["Radiomaster Pocket ELRS Hall Gimbal Transmitter"] },
    ],
  },
  {
    category: "radio",
    id: "radiomaster-boxer-elrs",
    brand: "RadioMaster",
    model: "Boxer ELRS",
    links: ["elrs_2_4"],
    asin: "B0BTN1KXMT",
    sources: [
      { url: amazon("B0BTN1KXMT"), says: ["RadioMaster Boxer 2.4GHz 16CH Hall Gimbals Radio Controller with Carrying Case, Mode 2 (ELRS)"] },
    ],
  },
  {
    category: "radio",
    id: "radiomaster-tx16s-mk2-elrs",
    brand: "RadioMaster",
    model: "TX16S Mark II ELRS",
    links: ["elrs_2_4"],
    asin: "B09XWSNTR8",
    sources: [
      {
        url: amazon("B09XWSNTR8"),
        says: ["RadioMaster TX16S Mark II 2.4GHz 16 Channel EdgeTX Radio Transmitter Mode 2 (ELRS w/Hall Gimbals)"],
      },
    ],
  },
  {
    category: "radio",
    id: "radiomaster-tx16s-mk3-gemini",
    brand: "RadioMaster",
    model: "TX16S MK3 ELRS dual band (2.4GHz + 900MHz)",
    links: ["elrs_2_4", "elrs_900"],
    asin: "B0GVW2RKBF",
    sources: [
      {
        url: amazon("B0GVW2RKBF"),
        says: [
          "RadioMaster TX16S MK3 ELRS 2.4GHz/900MHz Dual Band 16Ch Gemini Remote Controller",
          "Internal RF Module: Dual-band Gemini system supporting 2.4GHz and Sub-GHz 900MHz operation",
        ],
      },
    ],
  },
  {
    category: "radio",
    id: "flysky-fs-i6x-ia10b",
    brand: "FlySky",
    model: "FS-i6X AFHDS 2A (includes an FS-iA10B receiver)",
    links: ["flysky_afhds"],
    asin: "B0BYK9Y149",
    sources: [
      {
        url: amazon("B0BYK9Y149"),
        says: [
          "FS-i6X Transmitter and FS-iA10B 10-CH Receiver for RC Models Flysky",
          "The 2.4GHz AFHDS2A has stable signal",
          "FS-i6X is compatible with AFHDS2A series receivers",
        ],
      },
    ],
  },
  {
    category: "radio",
    id: "c8-elrs-v3",
    brand: "C8",
    model: "ELRS V3 (includes a CR8 receiver)",
    links: ["elrs_2_4"],
    asin: "B0FJFL51RV",
    sources: [
      {
        url: amazon("B0FJFL51RV"),
        says: [
          "Designed around 2.4GHz ExpressLRS with fixed 100mW output",
          "Compatible with 2.4GHz ExpressLRS receivers using ELRS V3.0–3.3.2 firmware",
        ],
      },
    ],
  },

  // ── Goggles ─────────────────────────────────────────────────────────────────────────────
  {
    category: "goggles",
    id: "dji-goggles-3",
    brand: "DJI",
    model: "Goggles 3",
    links: ["dji_o4_pro", "dji_o4", "dji_o3"],
    remotes: ["dji_rc3"],
    asin: "B0CS6L6D6J",
    sources: [
      { url: DJI_O4_SPECS, says: ["O4 Air Unit Pro / O4 Air Unit — DJI Goggles 3 + DJI FPV Remote Controller 3"] },
      { url: DJI_O3_SPECS, says: ["Supported DJI Goggles: DJI Goggles 3, DJI Goggles Integra, DJI Goggles 2, and DJI FPV Goggles V2"] },
    ],
  },
  {
    category: "goggles",
    id: "dji-goggles-3-lens-kit",
    brand: "DJI",
    model: "Goggles 3 (bundle with lens cleaning kit)",
    links: ["dji_o4_pro", "dji_o4", "dji_o3"],
    remotes: ["dji_rc3"],
    asin: "B0H51LYFRG",
    sources: [
      {
        url: amazon("B0H51LYFRG"),
        says: [
          "Compatible with DJI Neo, DJI Avata 2, DJI Mini 4 Pro, DJI Air 3, DJI RC Motion 3, DJI FPV Remote Controller 3, DJI O3 Air Unit, DJI O4 Air Unit and DJI O4 Air Unit Pro",
          "BONUS LENS CLEANING KIT INCLUDED",
        ],
      },
    ],
  },
  // The other goggles DJI pairs with its air units. Each is verified against DJI's own pages, but
  // none is sold new on amazon.com at a fair price today: Goggles 2 and FPV Goggles V2 only used
  // ($549–$599), Integra and N3 only from resellers at 2–7× DJI's price under generic brands
  // ("Kopryye", "Compatible with DJI…"). They are shown on the goggles step as compatible-but-not-
  // on-Amazon so a builder who wants one knows it fits, and are never offered as a purchase.
  {
    category: "goggles",
    id: "dji-goggles-n3",
    brand: "DJI",
    model: "Goggles N3",
    // DJI's O4 page lists N3 under both "DJI O4 Air Unit" and "DJI O4 Air Unit Pro". Read as the
    // Pro alone until 2026-11-15, which left every N3 owner out of the digital whoops (plain O4).
    links: ["dji_o4_pro", "dji_o4"],
    remotes: ["dji_rc3"],
    asin: null,
    sources: [{ url: DJI_O4_SPECS, says: ["DJI O4 Air Unit / DJI O4 Air Unit Pro — DJI Goggles N3 + DJI FPV Remote Controller 3"] }],
  },
  {
    category: "goggles",
    id: "dji-goggles-2",
    brand: "DJI",
    model: "Goggles 2",
    // Listed under both O4 air units on DJI's page (the plain one writes "2/Goggles", the Pro
    // "2/ Goggles"). Read as the Pro alone until 2026-11-15, which kept them off digital whoops.
    links: ["dji_o4_pro", "dji_o4", "dji_o3"],
    remotes: ["dji_rc2"],
    asin: null,
    sources: [
      { url: DJI_O4_SPECS, says: ["DJI Goggles 2/Goggles Integra + DJI FPV Remote Controller 2", "DJI Goggles 2/ Goggles Integra + DJI FPV Remote Controller 2"] },
      { url: DJI_O3_SPECS, says: ["Supported DJI Goggles: DJI Goggles 3, DJI Goggles Integra, DJI Goggles 2, and DJI FPV Goggles V2"] },
    ],
  },
  {
    category: "goggles",
    id: "dji-goggles-integra",
    brand: "DJI",
    model: "Goggles Integra",
    // As Goggles 2: DJI lists them under the plain O4 Air Unit too, so a digital whoop takes them.
    links: ["dji_o4_pro", "dji_o4", "dji_o3"],
    remotes: ["dji_rc2"],
    asin: null,
    sources: [
      { url: DJI_O4_SPECS, says: ["DJI Goggles 2/Goggles Integra + DJI FPV Remote Controller 2", "DJI Goggles 2/ Goggles Integra + DJI FPV Remote Controller 2"] },
      { url: DJI_O3_SPECS, says: ["Supported DJI Goggles: DJI Goggles 3, DJI Goggles Integra, DJI Goggles 2, and DJI FPV Goggles V2"] },
    ],
  },
  {
    // DJI lists V2 for the O3 Air Unit but not for the O4, so it cannot show this catalogue's air
    // unit. DJI's O3 page names its remotes for the system as a whole, not per goggles, so no
    // remote pairing is claimed for V2.
    category: "goggles",
    id: "dji-fpv-goggles-v2",
    brand: "DJI",
    model: "FPV Goggles V2",
    links: ["dji_o3"],
    remotes: [],
    asin: null,
    sources: [
      {
        url: DJI_O3_SPECS,
        says: [
          "Supported DJI Goggles: DJI Goggles 3, DJI Goggles Integra, DJI Goggles 2, and DJI FPV Goggles V2",
          "After switching to DJI Digital FPV System mode, DJI FPV Goggles V2 supports the AV IN function, which allows it to be used with analog video transmission receivers",
        ],
      },
    ],
  },
  {
    category: "goggles",
    id: "walksnail-goggles-l",
    brand: "Walksnail",
    model: "Avatar Goggles L",
    links: ["walksnail"],
    remotes: [],
    asin: "B0F3C6P5LV",
    sources: [
      {
        url: amazon("B0F3C6P5LV"),
        says: [
          "Designed only for Walksnail Avatar HD System air units; it does not receive analog video and has no HDMI input",
        ],
      },
      { url: amazon("B0F3BWZZSY"), says: ["Fully works with Walksnail Avatar HD Goggles X and L"] },
    ],
  },
  {
    category: "goggles",
    id: "sologood-ev800d",
    brand: "SoloGood",
    model: "EV800D 5.8G 40CH analog goggles",
    links: ["analog"],
    remotes: [],
    asin: "B08ZXQW67F",
    sources: [
      {
        url: amazon("B08ZXQW67F"),
        says: [
          "EV800D FPV Goggles with DVR 5.8G 40CH 5 Inch 800x480 Build in Antenna for Analog FPV Camera and Transmitter",
          "Diversity RaceBand 40ch Auto-Searching",
        ],
      },
    ],
  },
  {
    category: "goggles",
    id: "fatshark-recon-echo",
    brand: "Fat Shark",
    model: "Recon Echo (analog; the kit also includes a camera and VTX)",
    links: ["analog"],
    remotes: [],
    asin: "B08377635N",
    sources: [
      {
        url: "https://www.readymaderc.com/products/details/fatshark-echo-analog-fpv-goggles",
        says: ["FatShark ECHO Analog FPV Goggles", "5.8GHz 40-Channel Receiver"],
      },
      { url: amazon("B08377635N"), says: ["INCLUDES: Headset, Camera, VTX, Cleaning Cloth, Linear Antenna, Headband"] },
    ],
  },
  {
    category: "goggles",
    id: "speedybee-5g8-40ch-goggles",
    brand: "SpeedyBee",
    model: "5.8G 40CH analog goggles",
    links: ["analog"],
    remotes: [],
    asin: "B0CDLPG247",
    sources: [
      {
        url: amazon("B0CDLPG247"),
        says: [
          "5.8G FPV Goggles with Antennas: 3 Inch Screen 5.8G 40CH Build in Battery Video Headset for Analog FPV camera and Transmitter",
          "RaceBand's 40 channels",
        ],
      },
    ],
  },

  // ── The digital 1S whoop: BetaFPV's Meteor75 Pro O4, part by part ──────────────────────
  // The builder's tip: "a VTX and camera that can work on a mini whoop is the O4 air unit, not
  // the pro, the normal O4". DJI rates it "3.7-13.2 V" — 1S to 3S — at 8.2g with its camera.
  {
    category: "vtx_cam_combo",
    id: "dji-o4-air-unit",
    brand: "DJI",
    model: "O4 Air Unit",
    link: "dji_o4",
    cells: [1, 3],
    cameraWidthMm: 13.44,
    // DJI gives the module sizes, not a hole pattern: it fits only frames that name it.
    boardMounts: [],
    controlLinks: ["dji_rc2", "dji_rc3"],
    asin: null,
    directListingId: "pyrodrone-dji-o4-air-unit",
    sources: [
      {
        url: DJI_O4_AIR_UNIT_SPECS,
        says: [
          "Input Voltage 3.7-13.2 V",
          "Air Unit (camera module included): Approx. 8.2 g",
          "Transmission Module: 30×30× 6 mm (L×W×H)",
          "Camera Module: 13.44×12.36×16.50 mm (L×W×H)",
          "DJI Goggles 3 + DJI FPV Remote Controller 3",
          "DJI Goggles N3 + DJI FPV Remote Controller 3",
          "DJI Goggles 2/Goggles Integra + DJI FPV Remote Controller 2",
        ],
      },
      { url: PYRODRONE_DJI_O4, says: ["DJI O4 Air Unit - Digital Transmission System"] },
    ],
  },
  {
    // BetaFPV's own Meteor75 Pro O4 is this frame + the Matrix 1S 3IN1 HD board + the O4 in the
    // "Canopy for O4 Air Unit". The frame page says "26*26mm" for the FC and the board says
    // "25.5mm x 25.5mm" — BetaFPV builds them together anyway, so the board is named (see
    // `namedBoards` in contracts.ts) rather than the hole rule loosened for everything.
    category: "frame",
    id: "betafpv-meteor75-pro",
    brand: "BETAFPV",
    model: "Meteor75 Pro Brushless Whoop Frame",
    frameClass: "whoop",
    motorMount: ["3-hole ø6.6 M1.4"],
    stackMount: ["26x26 M1.4"],
    vtxMount: [],
    cameraWidthMm: [],
    namedBoards: ["betafpv-matrix-1s-3in1-hd"],
    // 45mm props: 45 / 25.4 = 1.77".
    maxPropInch: 1.77,
    airUnits: [{ link: "dji_o4", included: false, mountListingId: "betafpv-canopy-o4-air-unit" }],
    asin: null,
    directListingId: "betafpv-meteor75-pro-frame",
    sources: [
      {
        url: BETAFPV_METEOR75_PRO_FRAME,
        says: ["Wheelbase: 80.8mm", "Motor Mounting Hole: 3-M1.4-φ6.6mm", "FC Mounting Hole: 26*26mm", "Compatible Props: 45mm 2-Blade/3-Blade"],
      },
      {
        url: BETAFPV_METEOR75_PRO_O4,
        says: [
          "Frame: Meteor75 Pro Brushless Whoop Frame (Transparent Gray)",
          "FC: Matrix 1S 3IN1 HD FC",
          "VTX: DJI O4 Air Unit",
          "Canopy: Canopy for O4 Air Unit",
          "Propellers: Gemfan 45mm 3-Blade Propellers",
        ],
      },
      { url: BETAFPV_CANOPY_O4, says: ["Meteor65 Pro Frame, Meteor75 Pro Frame", "DJI O4 Camera Bracket, Shock-absorbing Mount for DJI O4 Camera"] },
      { url: BETAFPV_MATRIX_5IN1_II, says: ["4 * M1.4*5 Self-tapping Screws"] },
    ],
  },
  {
    // FC, ESC and ELRS receiver; no analog VTX or OSD — made for the O4.
    category: "aio_fc_esc",
    id: "betafpv-matrix-1s-3in1-hd",
    brand: "BETAFPV",
    model: "Matrix 1S 3IN1 HD (built-in ELRS RX, for DJI O4)",
    mount: "25.5x25.5 M1.4",
    escContinuousA: 12,
    cells: [1, 1],
    batteryLead: "BT2.0",
    builtIn: { rx: "elrs_2_4" },
    asin: null,
    directListingId: "betafpv-matrix-1s-3in1-hd",
    sources: [
      {
        url: BETAFPV_MATRIX_1S_HD,
        says: [
          "Mounting Size: 25.5mm x 25.5mm",
          "M1.2×4 and M1.4×5 self-tapping screws",
          "12A continuous, 18A peak",
          "Serial ELRS 2.4GHz (V3.4.3)",
          "SH1.0-6Pin HD digital port",
          "Battery Connector: BT2.0",
          "1S LiPo",
        ],
      },
    ],
  },
  {
    category: "motor",
    id: "betafpv-1102-2026-21000kv-4pcs",
    brand: "BETAFPV",
    model: "1102 21000KV (2026) (set of 4)",
    mount: "3-hole ø6.6 M1.4",
    shaft: "1.5mm",
    kv: 21000,
    stator: "1102",
    cells: [1, 1],
    maxCurrentA: 9.2,
    setOf: 4,
    asin: null,
    directListingId: "betafpv-1102-2026-21000kv-x4",
    sources: [
      {
        url: BETAFPV_1102_2026,
        says: ["Maximum Current 9.2A", "Rated Voltage 4.2V (1S)", "Shaft Diameter ø1.5mm", "Mounting Pattern 3*M1.4 EQS ø6.6", "4 motors + 16 screws"],
      },
    ],
  },
  {
    category: "props",
    id: "gemfan-45mm-3blade",
    brand: "Gemfan",
    model: "45mm 3-blade (1.5mm shaft, 4 pcs)",
    diameterInch: 1.77,
    hub: "1.5mm",
    blades: 3,
    asin: null,
    directListingId: "betafpv-gemfan-45mm-3blade",
    sources: [
      {
        url: BETAFPV_GEMFAN_45MM,
        says: ["Propeller Diameter: 45mm", "Shaft hole: 1.5mm", "3-Blade", "4PCS", "Meteor75 Pro Brushless Whoop Frame"],
      },
    ],
  },
];
