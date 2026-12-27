import type { postgresForSuite } from "@cs-grenade/db/testing";
import type { Transaction } from "@rocicorp/zero";
import type { Rejection } from "../src/rejection.ts";
import type { SyncSchema } from "../src/schema.ts";
import type { Request } from "./zero.ts";

import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Effect, Option } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { waitForBlockedTransaction } from "@cs-grenade/db/testing";

import { MutationRejected } from "../src/errors.ts";
import { runMutation } from "../src/run-mutation.ts";
import { schema } from "../src/schema.ts";

interface MemberRequest {
  readonly userID: string;
  readonly request: Request;
}

export const concurrentMutations = (database: ReturnType<typeof postgresForSuite>) => {
  const mutate = (tx: Transaction<SyncSchema>, { userID, request }: MemberRequest) =>
    Effect.runPromise(
      runMutation(tx, {
        userID: UserId.make(userID),
        name: request.mutator.mutatorName,
        args: request.args,
      }),
    );

  const rejectionOf = async (memberRequest: MemberRequest) => {
    try {
      await zeroDrizzle(schema, database()).transaction((tx) => mutate(tx, memberRequest));

      return Option.none<Rejection>();
    } catch (error) {
      if (error instanceof MutationRejected) {
        return Option.some(error.reason);
      }

      throw error;
    }
  };

  const rejectionDuring = async ({
    ongoing,
    next,
  }: {
    readonly ongoing: MemberRequest;
    readonly next: MemberRequest;
  }) => {
    const { rejection } = await zeroDrizzle(schema, database()).transaction(async (tx) => {
      await mutate(tx, ongoing);
      const rejection = rejectionOf(next);
      await waitForBlockedTransaction(database().$client);

      return { rejection };
    });

    return rejection;
  };

  return { rejectionOf, rejectionDuring };
};
