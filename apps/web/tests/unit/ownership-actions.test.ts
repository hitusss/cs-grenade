import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Effect } from "effect";

import { mutators, Rejection } from "@cs-grenade/sync";

import { transferOwnership } from "@/features/ownership/ownership-actions";
import { MutationError, MutationFailure, runMutation } from "@/features/sync/mutation";

it.effect(
  "an Ownership Transfer submits only the selected Member and returns the server rejection",
  () =>
    Effect.gen(function* () {
      const workflow = transferOwnership("other");
      const rejection = Rejection.cases.OwnershipRequired.make({ userId: "owner" });
      const rejected = yield* Effect.flip(
        runMutation(workflow, (request) => {
          assert.deepEqual<unknown>(request, mutators.ownership.transfer({ userId: "other" }));

          return {
            client: Promise.resolve({ type: "success" }),
            server: Promise.resolve({
              type: "error",
              error: { type: "app", message: "", details: rejection },
            }),
          };
        }),
      );
      deepStrictEqual(
        rejected,
        new MutationError({
          reason: MutationFailure.cases.Refused.make({ phase: "server", rejection }),
        }),
      );
    }),
);
