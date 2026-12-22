import { Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import { MapId } from "@cs-grenade/contracts/maps";

import { nothing, readable } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";

const ByMap = Schema.Struct({ mapId: MapId });
const ById = Schema.Struct({ id: GrenadeLineupId });
const OptionallyByMember = Schema.Struct({ memberId: Schema.optionalKey(UserId) });

const withImages = (grenadeLineups: typeof zql.grenadeLineup) =>
  grenadeLineups.related("images", (image) => image.orderBy("sortOrder", "asc"));

export const grenadeLineupQueries = {
  countsByThrowRadar: defineQuery(({ ctx }) =>
    (readable(ctx, "grenadeLineup.read") ? zql.grenadeLineup : nothing.grenadeLineup())
      .groupBy("throwRadarId")
      .count(),
  ),
  landingSpotsOfMap: defineQuery(Schema.toStandardSchemaV1(ByMap), ({ args, ctx }) =>
    (readable(ctx, "grenadeLineup.read") ? zql.landingSpot : nothing.landingSpot())
      .whereExists("radar", (radar) => radar.where("mapId", args.mapId))
      .related("grenadeLineups", (grenadeLineups) =>
        withImages(grenadeLineups).orderBy("name", "asc"),
      )
      .orderBy("name", "asc"),
  ),
  list: defineQuery(Schema.toStandardSchemaV1(OptionallyByMember), ({ args, ctx }) => {
    const grenadeLineups = withImages(
      readable(ctx, "grenadeLineup.read") ? zql.grenadeLineup : nothing.grenadeLineup(),
    );
    return (
      args.memberId === undefined
        ? grenadeLineups
        : grenadeLineups.where("createdById", args.memberId)
    )
      .related("landingSpot", (landingSpot) =>
        landingSpot.related("radar", (radar) => radar.related("map")),
      )
      .orderBy("createdAt", "desc");
  }),
  byId: defineQuery(Schema.toStandardSchemaV1(ById), ({ args, ctx }) =>
    withImages(readable(ctx, "grenadeLineup.read") ? zql.grenadeLineup : nothing.grenadeLineup())
      .where("id", args.id)
      .related("landingSpot", (landingSpot) =>
        landingSpot.related("radar", (radar) => radar.related("map")),
      )
      .one(),
  ),
};
