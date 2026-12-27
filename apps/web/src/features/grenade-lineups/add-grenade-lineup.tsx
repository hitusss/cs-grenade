import { useQuery } from "@rocicorp/zero/react";
import { Array, Option, pipe } from "effect";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { queries } from "@cs-grenade/sync";

import { LoadFailure } from "@/components/content-state";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MapName } from "@/features/maps/map-name";
import { viewedRadarOf } from "@/features/maps/viewed-radar";
import { EmptyReason, emptyReasonOf } from "@/features/sync/empty-reason";
import { defaultFilter } from "./grenade-lineup-filter";
import { useGrenadeLineupEditor } from "./use-grenade-lineup-editor";

export function AddGrenadeLineup() {
  const [maps, mapDetails] = useQuery(queries.maps.list());
  const [mapId, setMapId] = useState<string>();
  const [landingSpots] = useQuery(
    mapId !== undefined && queries.grenadeLineups.landingSpotsOfMap({ mapId }),
  );
  const radars = pipe(
    maps,
    Array.findFirst((map) => map.id === mapId),
    Option.match({ onNone: () => [], onSome: (map) => Array.map(map.radars, viewedRadarOf) }),
  );
  const editor = useGrenadeLineupEditor({
    radars,
    landingSpots: landingSpots ?? [],
    filter: defaultFilter,
    onSaved: () => {},
  });

  if (Array.isReadonlyArrayEmpty(maps)) {
    return EmptyReason.$match(emptyReasonOf(mapDetails), {
      Loading: () => null,
      Missing: () => (
        <p className="text-sm text-muted-foreground">Add a Map before adding a Grenade Lineup.</p>
      ),
      Failed: ({ retry }) => <LoadFailure subject="Maps" onRetry={retry} />,
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button />}>
          <PlusIcon />
          Add Grenade Lineup
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Choose a Map</DropdownMenuLabel>
            {Array.map(maps, (map) => (
              <DropdownMenuItem
                key={map.id}
                onClick={() => {
                  setMapId(map.id);
                  editor.add();
                }}
              >
                <MapName map={map} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {editor.dialog}
    </>
  );
}
