import type { Mention } from "@/components/markdown/mentions";

import { Array } from "effect";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { matchesMention } from "@/components/markdown/mention-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function GrenadeLineupPicker({
  options,
  onAdd,
  disabled,
}: {
  options: ReadonlyArray<Mention>;
  onAdd: (id: string) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const matches = Array.filter(options, (option) => matchesMention(option, search));

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setSearch("");
      }}
    >
      <PopoverTrigger render={<Button variant="outline" disabled={disabled} />}>
        <PlusIcon />
        Add Grenade Lineup
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[90vw]">
        <Input
          type="search"
          aria-label="Search Grenade Lineups"
          placeholder="Search by name or Landing Spot"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="max-h-60 overflow-y-auto">
          {Array.map(matches, (item) => (
            <Button
              variant="ghost"
              key={item.id}
              className="h-auto w-full flex-col items-start whitespace-normal"
              onClick={() => {
                onAdd(item.id);
                setOpen(false);
                setSearch("");
              }}
            >
              {item.name}
              <span className="text-xs text-muted-foreground">{item.detail}</span>
            </Button>
          ))}
          {Array.isReadonlyArrayEmpty(matches) && (
            <p className="text-sm text-muted-foreground">
              No more matching Grenade Lineups on this Map.
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
