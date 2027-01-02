import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Effect, Option } from "effect";

import { mutators, Rejection } from "@cs-grenade/sync";

import { transferOwnership } from "@/features/members/member-actions";
import { MutationServerError, runMutation } from "@/features/sync/mutation";

it.effect(
  "an Ownership Transfer submits only the selected Member and returns the server rejection",
  () =>
    Effect.gen(function* () {
      const workflow = transferOwnership("other");
      const reason = Rejection.cases.OwnershipRequired.make({ userId: "owner" });
      const cause = { type: "app", message: "", details: reason } as const;
      const rejected = yield* Effect.flip(
        runMutation(workflow, (request) => {
          assert.deepEqual<unknown>(request, mutators.ownership.transfer({ userId: "other" }));

          return {
            client: Promise.resolve({ type: "success" }),
            server: Promise.resolve({
              type: "error",
              error: cause,
            }),
          };
        }),
      );
      deepStrictEqual(rejected, new MutationServerError({ reason: Option.some(reason), cause }));
    }),
);
