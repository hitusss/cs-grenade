import { useQuery } from "@rocicorp/zero/react";
import { CrosshairIcon, RotateCcwIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { grenades, type Grenade, type Side } from "@cs-grenade/contracts/grenade-lineups";
import { queries } from "@cs-grenade/sync";

import { SegmentedControl } from "@/components/segmented-control";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GrenadeIcon } from "@/features/grenade-lineups/grenade-icon";
import { grenadeLabels } from "@/features/grenade-lineups/labels";
import { SidePicker } from "@/features/grenade-lineups/side-picker";
import { MapPicker } from "@/features/maps/map-picker";
import { MemberGrenadeLineupTable, useMemberTable } from "./member-grenade-lineup-table";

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
            <MapPicker
              allowAll
              maps={maps}
              value={mapId}
              onChange={(mapId) => setFilters({ ...filters, mapId })}
            />
            <SidePicker value={side} onChange={(side) => setFilters({ ...filters, side })} />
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
