import * as Schema from "effect/Schema";

import { nothing, readable } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";

const ByMap = Schema.Struct({ mapId: Schema.String });
const ById = Schema.Struct({ id: Schema.String });

export const grenadeLineupQueries = {
  landingSpots: defineQuery(({ ctx }) =>
    (readable(ctx, "grenadeLineup.read") ? zql.landingSpot : nothing.landingSpot()).related(
      "grenadeLineups",
    ),
  ),
  landingSpotsOfMap: defineQuery(Schema.toStandardSchemaV1(ByMap), ({ args, ctx }) =>
    (readable(ctx, "grenadeLineup.read") ? zql.landingSpot : nothing.landingSpot())
      .whereExists("radar", (radar) => radar.where("mapId", args.mapId))
      .related("grenadeLineups", (grenadeLineups) => grenadeLineups.orderBy("name", "asc"))
      .orderBy("name", "asc"),
  ),
  byId: defineQuery(Schema.toStandardSchemaV1(ById), ({ args, ctx }) =>
    (readable(ctx, "grenadeLineup.read") ? zql.grenadeLineup : nothing.grenadeLineup())
      .where("id", args.id)
      .related("images", (image) => image.orderBy("sortOrder", "asc"))
      .related("landingSpot", (landingSpot) =>
        landingSpot.related("radar", (radar) => radar.related("map")),
      )
      .one(),
  ),
};
