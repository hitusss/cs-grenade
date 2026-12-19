import type { Side } from "@cs-grenade/contracts/grenade-lineups";

import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  PlusIcon,
  RotateCcwIcon,
  WaypointsIcon,
  SearchIcon,
} from "lucide-react";
import { useState } from "react";

import { can, queries } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAccess } from "@/features/access/access-provider";
import { SideIcon } from "@/features/grenade-lineups/grenade-icon";
import { sideNames } from "@/features/grenade-lineups/grenade-lineup-filter";
import { SidePicker } from "@/features/grenade-lineups/side-picker";
import { MapName, MapPicker } from "@/features/maps/map-picker";
import { RestrictedPage } from "@/features/shell/restricted-page";

export function TacticsPage() {
  const access = useAccess();
  if (!can(access, "tactic.read")) return <RestrictedPage title="Tactics" />;
  return (
    <div className="mx-auto w-full max-w-5xl">
      <TacticsTable />
    </div>
  );
}

const columns = ["Name", "Map", "Side"] as const;
type Column = (typeof columns)[number];

export function TacticsTable({ profile }: { profile?: { memberId: string; emptyHint: string } }) {
  const memberId = profile?.memberId;
  const access = useAccess();
  const [entries, details] = useQuery(
    queries.tactics.list(memberId === undefined ? {} : { memberId }),
  );
  const [search, setSearch] = useState("");
  const [mapId, setMapId] = useState("");
  const [side, setSide] = useState<Side>("any");
  const [sort, setSort] = useState<{ column: Column; descending: boolean }>({
    column: "Name",
    descending: false,
  });
  const available = entries.flatMap((entry) =>
    entry.map ? [{ entry: { ...entry, side: entry.side ?? "any" }, map: entry.map }] : [],
  );
  const maps = new Map(
    available
      .map(({ map }) => map)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((map) => [map.id, map]),
  );
  const selected = maps.has(mapId) ? mapId : "";
  const term = search.trim().toLowerCase();
  const rows = available.filter(
    ({ entry, map }) =>
      (!selected || map.id === selected) &&
      (side === "any" || entry.side === "any" || entry.side === side) &&
      entry.name.toLowerCase().includes(term),
  );
  const value = ({ entry, map }: (typeof rows)[number]) =>
    sort.column === "Map" ? map.name : sort.column === "Side" ? sideNames[entry.side] : entry.name;
  rows.sort((a, b) => value(a).localeCompare(value(b)) * (sort.descending ? -1 : 1));
  const loading = !available.length && details.type !== "complete";
  const Heading = memberId === undefined ? "h1" : "h2";
  return (
    <section aria-labelledby="tactics" className="space-y-3">
      <div className="flex items-center gap-3">
        <Heading id="tactics" className="mr-auto text-lg font-semibold">
          Tactics
        </Heading>
        {!loading && (
          <span role="status" className="text-sm tabular-nums text-muted-foreground">
            {rows.length} of {available.length}
          </span>
        )}
        {memberId === undefined && can(access, "tactic.create") && (
          <Link className={buttonVariants()} to="/tactics/new">
            <PlusIcon />
            Add Tactic
          </Link>
        )}
      </div>
      {!available.length ? (
        loading ? (
          <LoadingState label="Loading Tactics…" />
        ) : (
          <ContentState
            icon={WaypointsIcon}
            title="No Tactics yet"
            hint={
              profile?.emptyHint ??
              (can(access, "tactic.create")
                ? "Add your team’s first Tactic."
                : "Tactics your team adds show up here.")
            }
          />
        )
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Input
              type="search"
              className="h-10 flex-[1_1_15rem]"
              placeholder="Search Tactics by name"
              aria-label="Search Tactics by name"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <MapPicker allowAll maps={maps} value={selected} onChange={setMapId} />
            <SidePicker value={side} onChange={setSide} />
            <Button
              variant="outline"
              size="icon"
              className="size-10"
              aria-label="Reset Tactic filters"
              disabled={!search && !selected && side === "any"}
              onClick={() => {
                setSearch("");
                setMapId("");
                setSide("any");
              }}
            >
              <RotateCcwIcon />
            </Button>
          </div>
          <div className="overflow-hidden rounded-lg border">
            <Table aria-label="Tactics" className="table-fixed">
              <TableHeader>
                <TableRow>
                  {columns.map((column) => {
                    const active = sort.column === column;
                    const Icon = active
                      ? sort.descending
                        ? ArrowDownIcon
                        : ArrowUpIcon
                      : ArrowUpDownIcon;
                    return (
                      <TableHead
                        key={column}
                        aria-sort={active ? (sort.descending ? "descending" : "ascending") : "none"}
                      >
                        <button
                          className="flex cursor-pointer items-center gap-1"
                          onClick={() =>
                            setSort({ column, descending: active && !sort.descending })
                          }
                        >
                          {column}
                          <Icon className="size-4" />
                        </button>
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(({ entry, map }) => (
                  <TableRow key={entry.id} className="relative">
                    <TableCell>
                      <Link
                        className="block truncate font-medium after:absolute after:inset-0"
                        to="/tactics/$tacticId"
                        params={{ tacticId: entry.id }}
                      >
                        {entry.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <MapName map={map} />
                    </TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        <SideIcon side={entry.side} className="size-5" />
                        {sideNames[entry.side]}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
                {!rows.length && (
                  <TableRow>
                    <TableCell colSpan={3} className="whitespace-normal">
                      <ContentState
                        icon={SearchIcon}
                        title="No matching Tactics"
                        hint="Try a different search or reset the filters."
                      />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}
