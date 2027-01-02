import type { Map } from "@cs-grenade/sync";

import { Array, Option, String } from "effect";
import { MapIcon } from "lucide-react";

import { Field, FieldTitle } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MapName } from "./map-name";

const mapOption =
  "h-10 rounded-md pr-8 text-sm [&>span:first-child]:min-w-0 [&>span:first-child]:shrink";

export function MapPicker({
  maps,
  value,
  onChange,
  disabled = false,
  allowAll = false,
}: {
  maps: ReadonlyMap<string, Map>;
  value: Option.Option<string>;
  onChange: (id: Option.Option<string>) => void;
  disabled?: boolean;
  allowAll?: boolean;
}) {
  const selected = Option.flatMap(value, (id) => Option.fromNullishOr(maps.get(id)));
  const selectedId = Option.getOrElse(value, () => (allowAll ? "" : null));
  const placeholder = (
    <span className="flex items-center gap-2">
      <MapIcon className="size-6 p-0.5 text-muted-foreground" />
      {allowAll ? "All Maps" : "Choose a Map"}
    </span>
  );

  return (
    <Field className="min-w-0 gap-1.5 sm:w-48">
      <FieldTitle className="text-sm font-semibold">Map</FieldTitle>
      <Select
        disabled={disabled}
        value={selectedId}
        onValueChange={(id) => {
          if (id !== null) {
            onChange(Option.liftPredicate(id, String.isNonEmpty));
          }
        }}
      >
        <SelectTrigger aria-label="Map" className="w-full text-sm data-[size=default]:h-10">
          <SelectValue className="min-w-0">
            {Option.isSome(selected) ? <MapName map={selected.value} /> : placeholder}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} className="bg-popover p-1">
          {allowAll && (
            <SelectItem className={mapOption} value="">
              {placeholder}
            </SelectItem>
          )}
          {Array.map([...maps.values()], (map) => (
            <SelectItem className={mapOption} key={map.id} value={map.id} label={map.name}>
              <MapName map={map} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
