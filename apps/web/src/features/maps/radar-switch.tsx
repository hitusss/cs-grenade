import type { RadarsUppermostFirst, ViewedRadar } from "./viewed-radar";

import { Array, Option } from "effect";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function RadarSwitch({
  radars,
  radar,
  onChange,
}: {
  radars: RadarsUppermostFirst;
  radar: ViewedRadar;
  onChange: (radarId: string) => void;
}) {
  const radarIndex = Array.findFirstIndex(radars, (item) => item === radar);
  const radarAbove = Option.flatMap(radarIndex, (index) => Array.get(radars, index - 1));
  const radarBelow = Option.flatMap(radarIndex, (index) => Array.get(radars, index + 1));
  const items = Array.map(radars, (item) => ({ value: item.id, label: item.name }));

  return (
    <div className="absolute top-3 left-3 z-1000 flex max-w-[calc(100%-4rem)] items-center gap-1.5">
      <Button
        variant="secondary"
        size="icon-lg"
        className="shadow-md"
        aria-label="Show the Radar above"
        disabled={Option.isNone(radarAbove)}
        onClick={() => Option.isSome(radarAbove) && onChange(radarAbove.value.id)}
      >
        <ChevronUpIcon />
      </Button>
      <Select
        items={items}
        value={radar.id}
        onValueChange={(value) => {
          if (value !== null) {
            onChange(value);
          }
        }}
      >
        <SelectTrigger
          aria-label="Radar"
          className="h-8! w-36 min-w-0 border-transparent bg-secondary! text-secondary-foreground shadow-md dark:bg-secondary!"
        >
          <SelectValue className="min-w-0 truncate" title={radar.name} />
        </SelectTrigger>
        <SelectContent>
          {Array.map(items, (item) => (
            <SelectItem key={item.value} value={item.value} className="*:min-w-0 *:shrink!">
              <span className="wrap-anywhere whitespace-normal">{item.label}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="secondary"
        size="icon-lg"
        className="shadow-md"
        aria-label="Show the Radar below"
        disabled={Option.isNone(radarBelow)}
        onClick={() => Option.isSome(radarBelow) && onChange(radarBelow.value.id)}
      >
        <ChevronDownIcon />
      </Button>
    </div>
  );
}
