import { Schema } from "effect";

import { TacticId } from "@cs-grenade/contracts/tactics";

import { nothing, readable } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { OptionallyByMember } from "../members/optionally-by-member.ts";
import { zql } from "../schema.ts";

const ById = Schema.Struct({ id: TacticId });

export const tacticQueries = {
  list: defineQuery(Schema.toStandardSchemaV1(OptionallyByMember), ({ args, ctx }) => {
    const tactics = readable(ctx, "tactic.read") ? zql.tactic : nothing.tactic();
    return (args.memberId === undefined ? tactics : tactics.where("createdById", args.memberId))
      .related("map")
      .related("links")
      .orderBy("name", "asc");
  }),
  byId: defineQuery(Schema.toStandardSchemaV1(ById), ({ args, ctx }) =>
    (readable(ctx, "tactic.read") ? zql.tactic : nothing.tactic())
      .where("id", args.id)
      .related("links")
      .one(),
  ),
};
