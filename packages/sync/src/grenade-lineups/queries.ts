import { Schema } from "effect";

import { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import { MapId } from "@cs-grenade/contracts/maps";

import { nothing, readable } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";

const ByMap = Schema.Struct({ mapId: MapId });
const ById = Schema.Struct({ id: GrenadeLineupId });

const withImages = (grenadeLineups: typeof zql.grenadeLineup) =>
  grenadeLineups.related("images", (image) => image.orderBy("sortOrder", "asc"));

export const grenadeLineupQueries = {
  countsByThrowRadar: defineQuery(({ ctx }) =>
    (readable(ctx, "grenadeLineup.read") ? zql.grenadeLineup : nothing.grenadeLineup())
      .groupBy("throwRadarId")
      .count(),
  ),
  landingSpots: defineQuery(({ ctx }) =>
    (readable(ctx, "grenadeLineup.read") ? zql.landingSpot : nothing.landingSpot()).related(
      "grenadeLineups",
      withImages,
    ),
  ),
  landingSpotsOfMap: defineQuery(Schema.toStandardSchemaV1(ByMap), ({ args, ctx }) =>
    (readable(ctx, "grenadeLineup.read") ? zql.landingSpot : nothing.landingSpot())
      .whereExists("radar", (radar) => radar.where("mapId", args.mapId))
      .related("grenadeLineups", (grenadeLineups) =>
        withImages(grenadeLineups).orderBy("name", "asc"),
      )
      .orderBy("name", "asc"),
  ),
  byId: defineQuery(Schema.toStandardSchemaV1(ById), ({ args, ctx }) =>
    withImages(readable(ctx, "grenadeLineup.read") ? zql.grenadeLineup : nothing.grenadeLineup())
      .where("id", args.id)
      .related("landingSpot", (landingSpot) =>
        landingSpot.related("radar", (radar) => radar.related("map")),
      )
      .one(),
  ),
};
