import type { Side } from "@cs-grenade/contracts/sides";

import { sides } from "@cs-grenade/contracts/sides";

import { SegmentedControl } from "@/components/segmented-control";
import { Field, FieldTitle } from "@/components/ui/field";
import { sideLabels } from "./labels";
import { SideIcon } from "./side-icon";

export function SidePicker({ value, onChange }: { value: Side; onChange: (side: Side) => void }) {
  return (
    <Field className="w-auto gap-1.5">
      <FieldTitle className="text-sm font-semibold">Side</FieldTitle>
      <SegmentedControl<Side>
        label="Side"
        options={sides}
        labels={sideLabels}
        value={value}
        onChange={onChange}
        appearance="icons"
        render={(side) => <SideIcon side={side} className="size-7" />}
      />
    </Field>
  );
}
