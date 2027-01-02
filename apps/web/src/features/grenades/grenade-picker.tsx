import type { Grenade } from "@cs-grenade/contracts/grenades";

import { grenades } from "@cs-grenade/contracts/grenades";

import { SegmentedControl } from "@/components/segmented-control";
import { Field, FieldTitle } from "@/components/ui/field";
import { GrenadeIcon } from "./grenade-icon";
import { grenadeLabels } from "./labels";

export type GrenadeChoice = Grenade | "all";

const allGrenadeChoices: ReadonlyArray<GrenadeChoice> = ["all", ...grenades];

const grenadeChoiceLabels: globalThis.Record<GrenadeChoice, string> = {
  all: "All Grenades",
  ...grenadeLabels,
};

type GrenadePickerProps =
  | { allowAll: true; value: GrenadeChoice; onChange: (grenade: GrenadeChoice) => void }
  | { allowAll?: false; value: Grenade; onChange: (grenade: Grenade) => void };

export function GrenadePicker(props: GrenadePickerProps) {
  return (
    <Field className="w-auto gap-1.5">
      <FieldTitle className="text-sm font-semibold">Grenade</FieldTitle>
      {props.allowAll ? (
        <GrenadeControl options={allGrenadeChoices} value={props.value} onChange={props.onChange} />
      ) : (
        <GrenadeControl options={grenades} value={props.value} onChange={props.onChange} />
      )}
    </Field>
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
      labels={grenadeChoiceLabels}
      value={value}
      onChange={onChange}
      appearance="icons"
      render={(grenade) =>
        grenade === "all" ? "All" : <GrenadeIcon grenade={grenade} className="size-6" />
      }
    />
  );
}
