import * as Schema from "effect/Schema";

import { nothing, readable } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";

const MapById = Schema.Struct({ id: Schema.String });

export const mapQueries = {
  list: defineQuery(({ ctx }) =>
    (readable(ctx, "map.read") ? zql.map : nothing.map())
      .related("radars", (radar) => radar.orderBy("sortOrder", "asc"))
      .orderBy("name", "asc"),
  ),
  byId: defineQuery(Schema.toStandardSchemaV1(MapById), ({ args, ctx }) =>
    (readable(ctx, "map.read") ? zql.map : nothing.map())
      .where("id", args.id)
      .related("radars", (radar) => radar.orderBy("sortOrder", "asc"))
      .one(),
  ),
};
