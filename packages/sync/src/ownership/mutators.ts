import * as Schema from "effect/Schema";

import { defineMutator } from "../define.ts";
import { reject } from "../errors.ts";
import { zql } from "../schema.ts";

const TransferOwnership = Schema.Struct({ userId: Schema.String });

export const ownershipMutators = {
  transfer: defineMutator(
    Schema.toStandardSchemaV1(TransferOwnership),
    async ({ tx, ctx, args }) => {
      if (ctx.location === "server") {
        if (!ctx.access.isOwner) reject("Only the Owner can transfer ownership.");
        const member = await tx.run(zql.user.where("id", args.userId).one());
        if (member === undefined) reject("That Member no longer exists.");
      }
      await tx.mutate.instance.update({
        id: "instance",
        ownerId: args.userId,
        updatedAt: Date.now(),
      });
    },
  ),
};
