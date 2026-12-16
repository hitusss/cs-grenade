import { Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";

import { nothing, readable } from "../access/guards.ts";
import { defineQuery } from "../define.ts";
import { zql } from "../schema.ts";

const ById = Schema.Struct({ id: UserId });

export const memberQueries = {
  list: defineQuery(({ ctx }) =>
    (readable(ctx, "member.read") ? zql.user : nothing.user())
      .related("memberRoles", (memberRole) => memberRole.related("role"))
      .orderBy("name", "asc"),
  ),
  byId: defineQuery(Schema.toStandardSchemaV1(ById), ({ args, ctx }) =>
    (args.id === ctx.userID || readable(ctx, "member.read") ? zql.user : nothing.user())
      .where("id", args.id)
      .related("memberRoles", (memberRole) => memberRole.related("role"))
      .one(),
  ),
};
