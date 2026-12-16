import { Clock, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";

import { defineWorkflow } from "../define.ts";
import { operation, query, reject } from "../errors.ts";
import { zql } from "../schema.ts";

const TransferOwnership = Schema.Struct({ userId: UserId });

export const ownershipMutators = {
  transfer: defineWorkflow("Ownership.transfer", TransferOwnership, function* ({ tx, ctx, args }) {
    if (ctx.location === "server") {
      if (!ctx.access.isOwner) return yield* reject("Only the Owner can transfer ownership.");
      const member = yield* query(
        "Ownership.member",
        Schema.UndefinedOr(Schema.Struct({ id: UserId })),
        () => tx.run(zql.user.where("id", args.userId).one()),
      );
      if (member === undefined) return yield* reject("That Member no longer exists.");
    }
    const updatedAt = yield* Clock.currentTimeMillis;
    yield* operation("Ownership.update", () =>
      tx.mutate.instance.update({ id: "instance", ownerId: args.userId, updatedAt }),
    );
  }),
};
