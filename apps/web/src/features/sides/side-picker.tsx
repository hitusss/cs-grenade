import { sides, type Side } from "@cs-grenade/contracts/sides";

import { SegmentedControl } from "@/components/segmented-control";
import { sideNames } from "./labels";
import { SideIcon } from "./side-icon";

export function SidePicker({ value, onChange }: { value: Side; onChange: (side: Side) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">Side</span>
      <SegmentedControl<Side>
        label="Side"
        options={sides}
        names={sideNames}
        value={value}
        onChange={onChange}
        appearance="icons"
        render={(side) => <SideIcon side={side} className="size-7" />}
      />
    </div>
  );
}
