export interface EducationalTopic {
  id: string;
  title: string;
  whatItIs: string;
  pros: string[];
  cons: string[];
  guidance: string;
}

export const EDUCATIONAL_CONTENT: Record<string, EducationalTopic> = {
  flight_style: {
    id: "flight_style",
    title: "FPV vs. Line of Sight (LOS)",
    whatItIs:
      "FPV (First-Person View) flies the aircraft using a live video feed to goggles or a screen. LOS means flying while watching the aircraft directly, using a standard RC transmitter and no video system at all.",
    pros: [
      "FPV: immersive, camera's-eye view enables precise flying through gaps, close to obstacles, and at range where you couldn't otherwise judge orientation.",
      "LOS: far simpler and cheaper — no goggles, VTX, or camera needed at all.",
    ],
    cons: [
      "FPV: requires goggles/VTX/camera, adds cost and setup complexity, and legally may require a spotter in some jurisdictions.",
      "LOS: loses precision and range quickly as the aircraft gets small or far away; no immersive feel.",
    ],
    guidance:
      "Pick FPV if you want the immersive flying experience (freestyle, racing, long range) and are willing to add a video system. Pick LOS if you just want a simple, minimal-part-count aircraft you fly by eye.",
  },

  frame_whoop: {
    id: "frame_whoop",
    title: "Whoop (65–75mm)",
    whatItIs: "Tiny, typically fully-ducted brushless quad small enough to fly safely indoors and bounce off walls.",
    pros: ["Safe to fly indoors and around people.", "Cheap, durable, easy to repair.", "Great first FPV build."],
    cons: ["Very short flight range and low top speed.", "Windy outdoor conditions are tough on such a light aircraft."],
    guidance: "Best pick for beginners, indoor flying, or anyone wanting a low-stakes, low-cost first build.",
  },
  frame_toothpick_3: {
    id: "frame_toothpick_3",
    title: '3" Toothpick',
    whatItIs: "Small, lightweight open-frame quad, larger than a whoop but still light and nimble; usually sub-250g.",
    pros: ["Nimble and fast for its size.", "Often under weight-registration thresholds.", "Cheap to build and crash."],
    cons: ["No prop guards — more dangerous around people than a whoop.", "Still limited range vs. a 5\"."],
    guidance: "Good step up from a whoop once you want more speed/power while staying light and cheap.",
  },
  frame_freestyle_5: {
    id: "frame_freestyle_5",
    title: '5" Freestyle',
    whatItIs: "The most common FPV size — the sweet spot of power, agility, and parts availability for freestyle and racing.",
    pros: ["Huge parts ecosystem and community support.", "Best power-to-weight for tricks and racing.", "Widest motor/prop/battery choice."],
    cons: ["Heavier and louder than smaller sizes.", "Needs more open space to fly safely."],
    guidance: "The default recommendation for most builders — pick this unless you have a specific reason (indoor, ultra-long-range) not to.",
  },
  frame_long_range_7: {
    id: "frame_long_range_7",
    title: '7" Long Range',
    whatItIs: "Larger frame built to carry bigger batteries efficiently for long flight times and long-range links.",
    pros: ["Much longer flight time and range than 5\".", "Smoother, more stable flight characteristics."],
    cons: ["Significantly more expensive.", "Heavier, less agile — not suited to tight freestyle/racing.", "Needs a long-range-capable radio link."],
    guidance: "Choose this if range and flight time matter more to you than raw agility.",
  },
  frame_cinewhoop: {
    id: "frame_cinewhoop",
    title: "Cinewhoop",
    whatItIs: "Ducted quad (usually 3–4\") designed to carry a camera smoothly and safely fly close to people/objects for cinematic footage.",
    pros: ["Ducts protect props — safest option for flying near people.", "Smooth flight characteristics suited to filming."],
    cons: ["Ducts add drag/weight, reducing agility and speed vs. an open-frame equivalent.", "Usually needs a heavier action camera payload, shortening flight time further."],
    guidance: "Pick this specifically for cinematic indoor/close-proximity filming — not the best choice for pure speed or racing.",
  },

  cell_1s: {
    id: "cell_1s",
    title: "1S (3.7V)",
    whatItIs: "Single lithium cell — the standard for whoops and the smallest builds.",
    pros: ["Lightest, cheapest batteries.", "Safe for indoor/beginner use."],
    cons: ["Very limited power and flight time (often 2–4 min)."],
    guidance: "Use for whoop-class builds only; not viable for anything larger.",
  },
  cell_2s: {
    id: "cell_2s",
    title: "2S (7.4V)",
    whatItIs: "Two cells in series — common for toothpicks and small cinewhoops.",
    pros: ["More punch than 1S while staying light.", "Still fairly cheap and widely available."],
    cons: ["Still limited compared to 4S/6S for anything bigger than a toothpick."],
    guidance: "A good match for 3\" toothpicks and small cinewhoops.",
  },
  cell_4s: {
    id: "cell_4s",
    title: "4S (14.8V)",
    whatItIs: "Four cells in series — a very common voltage for 5\" freestyle builds, especially outside the US where battery import rules favor smaller packs.",
    pros: ["Cheaper batteries than 6S.", "Widely supported motor/ESC ecosystem."],
    cons: ["Lower top speed and punch than 6S at the same frame size."],
    guidance: "A solid, budget-friendly default for 5\" freestyle if you don't need 6S's extra power.",
  },
  cell_6s: {
    id: "cell_6s",
    title: "6S (22.2V)",
    whatItIs: "Six cells in series — the current standard for higher-performance 5\" and 7\" builds.",
    pros: ["More power and efficiency (lower current draw for the same power) than 4S.", "Standard choice for modern freestyle/racing/long-range."],
    cons: ["More expensive batteries.", "Requires ESCs/motors/FCs explicitly rated for 6S voltage."],
    guidance: "Recommended default for 5\" and 7\" builds unless you have a specific reason to stay on 4S.",
  },

  mounting_pattern: {
    id: "mounting_pattern",
    title: "Stack Mounting Patterns (20x20 / 25.5x25.5 / 30.5x30.5 / AIO)",
    whatItIs: "The screw-hole spacing (in mm) on your frame's mounting plate that the flight controller/ESC stack must match.",
    pros: ["Standardized patterns make most stacks interchangeable within the same size class."],
    cons: ["A mismatched pattern means the stack physically won't bolt to the frame."],
    guidance: "Always match your FC/ESC stack's mounting pattern to your frame's — 20x20 for whoops/toothpicks/cinewhoops, 30.5x30.5 for most modern 5\"/7\" builds. 'AIO' boards are built into the frame or use flexible/soft-mount points instead of a rigid bolt pattern.",
  },

  goggle_analog: {
    id: "goggle_analog",
    title: "Analog Video",
    whatItIs: "Legacy composite-video FPV transmission — low latency, low resolution, and susceptible to visual noise/interference.",
    pros: ["Cheapest system by far.", "Lowest possible latency.", "Huge, mature parts ecosystem."],
    cons: ["Noticeably lower image quality than any digital system.", "Prone to static/interference near the edge of range."],
    guidance: "Good budget choice or for racing where ultra-low latency matters more than image quality.",
  },
  goggle_dji_o3: {
    id: "goggle_dji_o3",
    title: "DJI O3 (Goggles 2 / Integra)",
    whatItIs: "DJI's earlier digital HD FPV system — integrated air unit combining VTX and camera.",
    pros: ["Much clearer image than analog.", "Reliable, mature digital link."],
    cons: ["Higher latency than analog (though still flyable).", "Locked into DJI's ecosystem and air unit form factor.", "More expensive than analog."],
    guidance: "Good digital HD option if you already own O3 goggles or want proven, widely-supported DJI hardware.",
  },
  goggle_dji_o4: {
    id: "goggle_dji_o4",
    title: "DJI O4 (Goggles 3)",
    whatItIs: "DJI's current-generation digital HD system with improved range, latency, and (on the Pro air unit) sensor size.",
    pros: ["Best-in-class image quality and range in the DJI lineup.", "Air Unit Pro's larger sensor performs much better in low light."],
    cons: ["Most expensive digital option.", "Still tied to DJI's ecosystem and air unit hardware."],
    guidance: "Best choice if budget allows and you want the current top-tier DJI digital experience.",
  },
  goggle_walksnail: {
    id: "goggle_walksnail",
    title: "Walksnail Avatar",
    whatItIs: "A non-DJI digital HD FPV system, offering an alternative ecosystem with its own goggles and air units.",
    pros: ["Competitive image quality to DJI at a lower price point.", "Independent ecosystem — more brand choice for compatible parts."],
    cons: ["Smaller community/support base than DJI.", "Locked into the Walksnail ecosystem once chosen."],
    guidance: "A solid budget-conscious alternative to DJI digital if you don't need DJI-specific features.",
  },
  goggle_hdzero: {
    id: "goggle_hdzero",
    title: "HDZero",
    whatItIs: "A low-latency digital HD system that, unlike DJI/Walksnail, pairs with standard standalone analog-style cameras rather than an integrated air unit.",
    pros: ["Lower latency than DJI/Walksnail — popular for digital racing.", "Camera choice is flexible since it uses standard cameras, not a fixed air unit."],
    cons: ["Slightly lower image quality ceiling than DJI O4.", "Smaller ecosystem than DJI."],
    guidance: "Best pick if low latency matters most to you but you still want a digital HD image, and you'd like camera flexibility.",
  },

  protocol_elrs: {
    id: "protocol_elrs",
    title: "ExpressLRS (ELRS)",
    whatItIs: "A popular open-source, low-latency long-range radio link protocol, available in 2.4GHz (better latency/penetration) and 900MHz (better range) variants.",
    pros: ["Extremely low latency.", "Open-source, cheap, and widely supported.", "Frequent community-driven improvements."],
    cons: ["900MHz variant needs region-specific frequency compliance.", "Requires flashing/configuring firmware on both TX module and RX."],
    guidance: "The default recommendation for most new builds today given its cost, performance, and community support.",
  },
  protocol_crossfire: {
    id: "protocol_crossfire",
    title: "TBS Crossfire",
    whatItIs: "A proprietary long-range radio link protocol from Team BlackSheep, an early pioneer of long-range FPV control links.",
    pros: ["Very mature, reliable, well-tested in the field.", "Excellent range."],
    cons: ["More expensive than ELRS.", "Closed ecosystem vs. ELRS's open-source ELRS community."],
    guidance: "A reliable choice if you already have Crossfire gear or prefer TBS's ecosystem and support.",
  },
  protocol_dji_native: {
    id: "protocol_dji_native",
    title: "DJI Native Link",
    whatItIs: "DJI's proprietary control link, used by DJI's own remote controllers alongside their digital FPV system.",
    pros: ["Tight integration with DJI goggles/air units.", "Simple pairing, minimal configuration."],
    cons: ["Locked into DJI hardware.", "Less flexible than swapping RX modules on an open radio."],
    guidance: "Makes sense only if you're committed to an all-DJI FPV stack.",
  },
  protocol_legacy: {
    id: "protocol_legacy",
    title: "Legacy Protocols (FrSky D16, FlySky AFHDS)",
    whatItIs: "Older, still-functional RC link protocols predating ExpressLRS's rise in popularity.",
    pros: ["Often already owned by pilots with older radios.", "Cheap, plentiful used hardware."],
    cons: ["Shorter range and higher latency than ELRS/Crossfire.", "Shrinking community support as the hobby moves to ELRS."],
    guidance: "Fine to keep using if you already own the gear; not recommended as a new purchase today.",
  },

  integrated_camera_combo: {
    id: "integrated_camera_combo",
    title: "Integrated VTX + Camera Combo",
    whatItIs: "A single unit combining the video transmitter and camera into one part (e.g. DJI O3/O4 Air Unit, Walksnail Avatar Kit).",
    pros: ["Simpler build — one part instead of two, less wiring.", "Usually smaller/lighter than separate VTX+camera."],
    cons: ["Can't upgrade or swap the camera independently of the VTX.", "If one half fails, you lose both."],
    guidance: "The default for most digital HD systems (DJI, Walksnail) — the app auto-skips the standalone camera step when you pick one of these.",
  },
  standalone_camera: {
    id: "standalone_camera",
    title: "Standalone Camera",
    whatItIs: "A separate FPV camera, wired independently to a separate VTX — the traditional analog/HDZero approach.",
    pros: ["Freely mix-and-match camera and VTX brands/models.", "Easier to upgrade just the camera or just the VTX later."],
    cons: ["More parts, more wiring, slightly more build complexity."],
    guidance: "Needed for analog or HDZero video systems, which don't ship integrated combo units.",
  },
};
