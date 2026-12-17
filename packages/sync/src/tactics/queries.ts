import { Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { TacticId } from "@cs-grenade/contracts/tactics";

import { nothing, readable } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";

export const tacticQueries = {
  list: defineQuery(
    Schema.toStandardSchemaV1(Schema.Struct({ memberId: Schema.optionalKey(UserId) })),
    ({ args, ctx }) => {
      const tactics = readable(ctx, "tactic.read") ? zql.tactic : nothing.tactic();
      return (args.memberId === undefined ? tactics : tactics.where("createdById", args.memberId))
        .related("map")
        .related("links")
        .orderBy("name", "asc");
    },
  ),
  byId: defineQuery(Schema.toStandardSchemaV1(Schema.Struct({ id: TacticId })), ({ args, ctx }) =>
    (readable(ctx, "tactic.read") ? zql.tactic : nothing.tactic())
      .where("id", args.id)
      .related("links")
      .one(),
  ),
};
