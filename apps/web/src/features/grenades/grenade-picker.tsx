import { grenades, type Grenade } from "@cs-grenade/contracts/grenades";

import { SegmentedControl } from "@/components/segmented-control";
import { GrenadeIcon } from "./grenade-icon";
import { grenadeLabels } from "./labels";

export type GrenadeChoice = Grenade | "all";

const allGrenadeChoices: ReadonlyArray<GrenadeChoice> = ["all", ...grenades];

const allGrenadeNames: globalThis.Record<GrenadeChoice, string> = {
  all: "All Grenades",
  ...grenadeLabels,
};

type GrenadePickerProps =
  | { allowAll: true; value: GrenadeChoice; onChange: (grenade: GrenadeChoice) => void }
  | { allowAll?: false; value: Grenade; onChange: (grenade: Grenade) => void };

export function GrenadePicker(props: GrenadePickerProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">Grenade</span>
      {props.allowAll ? (
        <GrenadeControl options={allGrenadeChoices} value={props.value} onChange={props.onChange} />
      ) : (
        <GrenadeControl options={grenades} value={props.value} onChange={props.onChange} />
      )}
    </div>
  );
}

function GrenadeControl<Choice extends GrenadeChoice>({
  options,
  value,
  onChange,
}: {
  options: ReadonlyArray<Choice>;
  value: Choice;
  onChange: (grenade: Choice) => void;
}) {
  return (
    <SegmentedControl<Choice>
      label="Grenade"
      options={options}
      names={allGrenadeNames}
      value={value}
      onChange={onChange}
      appearance="icons"
      render={(grenade) =>
        grenade === "all" ? "All" : <GrenadeIcon grenade={grenade} className="size-6" />
      }
    />
  );
}
