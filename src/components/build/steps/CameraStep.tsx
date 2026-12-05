"use client";

import { useBuildStore } from "@/store/buildStore";
import { StepLayout } from "@/components/build/StepLayout";
import { PartCategoryPicker } from "@/components/build/PartCategoryPicker";
import { deriveGoggleEcosystem } from "@/lib/compatibility/derive";

/**
 * The camera, shaped by the digital/analog answer from the start of the build.
 *
 * Digital: the list is air units. DJI does not sell its digital camera on its own — it comes
 * built into the air unit with the transmitter — so picking one here also covers the VTX, and
 * Continue goes straight past that step. Only DJI is shown, unless the goggles declared at the
 * start are Walksnail or HDZero, in which case it is that system (a DJI unit would not talk to
 * them).
 *
 * Analog: analog cameras only, and the VTX gets its own step next.
 */
export function CameraStep() {
  const build = useBuildStore((s) => s.build);

  if (build.videoSystem === "digital") {
    const ecosystem = deriveGoggleEcosystem(build.initialGear.goggles);
    const brand = ecosystem === "walksnail" ? "Walksnail" : ecosystem === "hdzero" ? "HDZero" : "DJI";
    return (
      <StepLayout
        title="Pick your camera"
        description={`${brand} digital cameras come built into an air unit — camera and video transmitter in one — so there is no separate VTX step on this build.`}
      >
        {brand === "DJI" && <O3OrO4 />}
        <PartCategoryPicker
          stepId="camera"
          category="vtx_cam_combo"
          title={`${brand} Air Unit`}
          educationalTopicId="integrated_camera_combo"
        />
      </StepLayout>
    );
  }

  return (
    <StepLayout title="Pick your camera" description="Analog cameras only. Your video transmitter comes next.">
      <PartCategoryPicker stepId="camera" category="camera" title="Analog Camera" educationalTopicId="standalone_camera" />
    </StepLayout>
  );
}

/**
 * Builders ask why the O3 isn't here. Its one real perk is the older goggles it works with —
 * DJI's O3 page lists FPV Goggles V2, its O4 page doesn't — and it isn't sold new anymore, so the
 * catalogue can't offer it. Everything else favours the O4 Pro.
 */
function O3OrO4() {
  return (
    <details className="card p-4 text-[14px]">
      <summary className="cursor-pointer font-semibold text-ink">O3 or O4? Why only O4 here</summary>
      <div className="mt-3 grid gap-2 text-ink-2">
        <p className="m-0">
          <b className="text-ink">O4 Air Unit Pro</b> is DJI&apos;s newer unit: a bigger camera sensor, 4K at up to 120fps, and
          longer range than the O3. It works with DJI Goggles 3, N3, 2 and Integra.
        </p>
        <p className="m-0">
          <b className="text-ink">O3 Air Unit</b> is the older one. Its only real advantage is that it also works with the
          original <b>DJI FPV Goggles V2</b>, which the O4 doesn&apos;t, and a used one can be cheaper.
        </p>
        <p className="m-0">
          The O3 isn&apos;t offered because it&apos;s no longer sold new at a fair price, so there&apos;s no listing to send you
          to. If you already own FPV Goggles V2, that&apos;s the case where an O3 makes sense.
        </p>
        <p className="m-0 text-[13px]">
          The plain <b>O4 Air Unit</b> (not Pro) is the tiny 8 g one for 1S–3S micros: it&apos;s what a digital whoop uses,
          and it can&apos;t run on a 4S or 6S build.
        </p>
      </div>
    </details>
  );
}
