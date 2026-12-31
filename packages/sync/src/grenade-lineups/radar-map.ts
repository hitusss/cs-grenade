import { Schema } from "effect";

import { MapId } from "@cs-grenade/contracts/maps";

export const RadarMap = Schema.Struct({ mapId: MapId });
