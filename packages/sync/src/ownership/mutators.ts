import { Option, Clock, Effect, Schema } from "effect";

import { instanceId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";

import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";

const TransferOwnership = Schema.Struct({ userId: UserId });

export const ownershipMutators = {
  transfer: defineWorkflow("Ownership.transfer", {
    schema: TransferOwnership,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server") {
        if (!ctx.access.isOwner) {
          return yield* Effect.fail(
            Rejection.cases.OwnershipRequired.make({ userId: args.userId }),
          );
        }

        const member = yield* query("Ownership.member", {
          schema: Schema.OptionFromUndefinedOr(Schema.Struct({ id: UserId })),
          run: () => tx.run(zql.user.where("id", args.userId).one()),
        });
        if (Option.isNone(member)) {
          return yield* Effect.fail(Rejection.cases.MissingMember.make({ userId: args.userId }));
        }
      }

      const nextUpdatedAt = yield* Clock.currentTimeMillis;

      yield* operation("Ownership.update", () =>
        tx.mutate.instance.update({
          id: instanceId,
          ownerId: args.userId,
          updatedAt: nextUpdatedAt,
        }),
      );
    },
  }),
};
