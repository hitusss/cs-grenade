import type { Map as GameMap } from "@cs-grenade/sync";

import { MapIcon } from "lucide-react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MapLogo } from "./map-logo";

export function MapName({ map }: { map: GameMap }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <MapLogo mediaId={map.logoMediaId} className="size-6" />
      <span className="truncate">{map.name}</span>
    </span>
  );
}

const mapOption =
  "h-10 rounded-md pr-8 text-sm [&>span:first-child]:min-w-0 [&>span:first-child]:shrink";

export function MapPicker({
  maps,
  value,
  onChange,
  disabled = false,
  allowAll = false,
}: {
  maps: ReadonlyMap<string, GameMap>;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  allowAll?: boolean;
}) {
  const selected = maps.get(value);
  const placeholder = (
    <span className="flex items-center gap-2">
      <MapIcon className="size-6 p-0.5 text-muted-foreground" />
      {allowAll ? "All Maps" : "Choose a Map"}
    </span>
  );
  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5 sm:w-48">
      <span className="text-sm font-semibold">Map</span>
      <Select
        disabled={disabled}
        value={value || (allowAll ? "" : null)}
        onValueChange={(id) => {
          if (id !== null) onChange(id);
        }}
      >
        <SelectTrigger aria-label="Map" className="w-full text-sm data-[size=default]:h-10">
          <SelectValue className="min-w-0">
            {selected ? <MapName map={selected} /> : placeholder}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} className="bg-popover p-1">
          {allowAll && (
            <SelectItem className={mapOption} value="">
              {placeholder}
            </SelectItem>
          )}
          {[...maps.values()].map((map) => (
            <SelectItem className={mapOption} key={map.id} value={map.id} label={map.name}>
              <MapName map={map} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
