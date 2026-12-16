import { useQuery } from "@rocicorp/zero/react";
import { CrosshairIcon, MapIcon, RotateCcwIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { grenades, sides, type Grenade, type Side } from "@cs-grenade/contracts/grenade-lineups";
import { queries, type Map as GameMap } from "@cs-grenade/sync";

import { SegmentedControl } from "@/components/segmented-control";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GrenadeIcon, SideIcon } from "@/features/grenade-lineups/grenade-icon";
import { sideNames } from "@/features/grenade-lineups/grenade-lineup-filter";
import { grenadeLabels } from "@/features/grenade-lineups/labels";
import { MapName, MemberGrenadeLineupTable, useMemberTable } from "./member-grenade-lineup-table";

const mapOption =
  "h-10 rounded-md pr-8 text-sm [&>span:first-child]:min-w-0 [&>span:first-child]:shrink";
const allMaps = (
  <span className="flex items-center gap-2">
    <MapIcon className="size-6 p-0.5 text-muted-foreground" />
    All Maps
  </span>
);

function MapFilter({
  maps,
  value,
  onChange,
}: {
  maps: ReadonlyMap<string, GameMap>;
  value: string;
  onChange: (id: string) => void;
}) {
  const selected = maps.get(value);
  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5 sm:w-48">
      <span className="text-sm font-semibold">Map</span>
      <Select value={value} onValueChange={(id) => onChange(id ?? "")}>
        <SelectTrigger aria-label="Map" className="w-full text-sm data-[size=default]:h-10">
          <SelectValue className="min-w-0">
            {selected ? <MapName map={selected} /> : allMaps}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} className="bg-popover p-1">
          <SelectItem className={mapOption} value="">
            {allMaps}
          </SelectItem>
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

interface Filters {
  search: string;
  mapId: string;
  side: Side;
  grenade: Grenade | "all";
}
const defaults: Filters = { search: "", mapId: "", side: "any", grenade: "all" };

export function MemberGrenadeLineups({
  memberId,
  emptyHint,
}: {
  memberId: string;
  emptyHint: string;
}) {
  const [entries, details] = useQuery(queries.grenadeLineups.byCreator({ memberId }));
  const [filters, setFilters] = useState(defaults);
  const { search, side, grenade } = filters;
  const available = useMemo(
    () =>
      entries.flatMap((entry) => {
        const landingSpot = entry.landingSpot;
        const map = landingSpot?.radar?.map;
        return landingSpot && map ? [{ entry, landingSpot, map }] : [];
      }),
    [entries],
  );
  const maps = useMemo(
    () =>
      new Map(
        available
          .map(({ map }) => map)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((map) => [map.id, map]),
      ),
    [available],
  );
  const mapId = maps.has(filters.mapId) ? filters.mapId : "";
  const columnFilters = useMemo(
    () =>
      [
        { id: "name", value: search.trim().toLowerCase() },
        { id: "map", value: mapId },
        { id: "side", value: side === "any" ? "" : side },
        { id: "grenade", value: grenade === "all" ? "" : grenade },
      ].filter((filter) => filter.value !== ""),
    [search, mapId, side, grenade],
  );
  const table = useMemberTable(available, columnFilters);
  if (!available.length && details.type !== "complete") return null;
  return (
    <section className="space-y-3" aria-labelledby="grenade-lineups">
      <div className="flex items-center justify-between gap-2">
        <h2 id="grenade-lineups" className="text-lg font-semibold">
          Grenade Lineups
        </h2>
        <span role="status" className="text-sm tabular-nums text-muted-foreground">
          {table.getRowModel().rows.length} of {available.length}
        </span>
      </div>
      {!available.length ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-10 text-center">
          <CrosshairIcon className="size-6 text-muted-foreground" />
          <p className="text-sm font-medium">No Grenade Lineups yet</p>
          <p className="text-sm text-muted-foreground">{emptyHint}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Input
              type="search"
              className="h-10 flex-[1_1_15rem]"
              aria-label="Search by name or Landing Spot"
              placeholder="Search by name or Landing Spot"
              value={search}
              onChange={(event) => setFilters({ ...filters, search: event.target.value })}
            />
            <MapFilter
              maps={maps}
              value={mapId}
              onChange={(mapId) => setFilters({ ...filters, mapId })}
            />
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">Side</span>
              <SegmentedControl<Side>
                label="Side"
                options={sides}
                names={sideNames}
                value={side}
                onChange={(side) => setFilters({ ...filters, side })}
                appearance="icons"
                render={(value) => <SideIcon side={value} className="size-7" />}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">Grenade</span>
              <SegmentedControl<Grenade | "all">
                label="Grenade"
                options={["all", ...grenades]}
                names={{ all: "All Grenades", ...grenadeLabels }}
                value={grenade}
                onChange={(grenade) => setFilters({ ...filters, grenade })}
                appearance="icons"
                render={(value) =>
                  value === "all" ? "All" : <GrenadeIcon grenade={value} className="size-6" />
                }
              />
            </div>
            <Button
              variant="outline"
              size="icon"
              className="size-10"
              aria-label="Reset filters"
              title="Reset filters"
              disabled={!search && !columnFilters.length}
              onClick={() => setFilters(defaults)}
            >
              <RotateCcwIcon className="size-4" />
            </Button>
          </div>
          <MemberGrenadeLineupTable table={table} />
        </>
      )}
    </section>
  );
}
