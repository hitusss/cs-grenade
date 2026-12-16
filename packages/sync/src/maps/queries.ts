import { Schema } from "effect";

import { MapId } from "@cs-grenade/contracts/maps";

import { nothing, readable } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";
import { radarsUppermostFirst } from "./radar-order.ts";

const MapById = Schema.Struct({ id: MapId });

export const mapQueries = {
  list: defineQuery(({ ctx }) =>
    (readable(ctx, "map.read") ? zql.map : nothing.map())
      .related("radars", radarsUppermostFirst)
      .orderBy("name", "asc"),
  ),
  byId: defineQuery(Schema.toStandardSchemaV1(MapById), ({ args, ctx }) =>
    (readable(ctx, "map.read") ? zql.map : nothing.map())
      .where("id", args.id)
      .related("radars", radarsUppermostFirst)
      .one(),
  ),
};
