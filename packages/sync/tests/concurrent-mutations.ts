import type { postgresForSuite } from "@cs-grenade/db/testing";
import type { Transaction } from "@rocicorp/zero";
import type { Rejection } from "../src/rejection.ts";
import type { SyncSchema } from "../src/schema.ts";
import type { Request } from "./zero.ts";

import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Effect, Option } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { waitForBlockedTransactions } from "@cs-grenade/db/testing";

import { MutationRejected } from "../src/errors.ts";
import { runMutationWithFreshAccess } from "../src/run-mutation.ts";
import { schema } from "../src/schema.ts";

interface MemberRequest {
  readonly userId: string;
  readonly request: Request;
}

export const concurrentMutations = (database: ReturnType<typeof postgresForSuite>) => {
  const runRequests = Effect.fnUntraced(function* ({
    ongoing,
    next,
  }: {
    readonly ongoing?: MemberRequest;
    readonly next: MemberRequest;
  }) {
    const context = yield* Effect.context();
    const run = Effect.runPromiseWith(context);

    return yield* Effect.promise(async (signal) => {
      const zql = zeroDrizzle(schema, database());
      const mutate = (tx: Transaction<SyncSchema>, { userId, request }: MemberRequest) =>
        run(
          runMutationWithFreshAccess(tx, {
            userId: UserId.make(userId),
            name: request.mutator.mutatorName,
            args: request.args,
          }),
          { signal },
        );

      const runNext = async () => {
        try {
          await zql.transaction((tx) => mutate(tx, next));

          return Option.none<Rejection>();
        } catch (error) {
          if (error instanceof MutationRejected) {
            return Option.some(error.reason);
          }

          throw error;
        }
      };

      if (ongoing) {
        const { rejection } = await zql.transaction(async (tx) => {
          await mutate(tx, ongoing);
          const rejection = runNext();
          await waitForBlockedTransactions(database().$client, 1);

          return { rejection };
        });

        return rejection;
      } else {
        return runNext();
      }
    });
  });

  const rejectionOf = (next: MemberRequest) => runRequests({ next });

  const rejectionDuring = (requests: {
    readonly ongoing: MemberRequest;
    readonly next: MemberRequest;
  }) => runRequests(requests);

  return { rejectionOf, rejectionDuring };
};
