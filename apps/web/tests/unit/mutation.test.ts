import type { MutatorResultDetails } from "@rocicorp/zero";

import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Effect } from "effect";

import { Rejection } from "@cs-grenade/sync";

import { MutationError, MutationFailure, submitMutation } from "@/features/sync/mutation";
import { mutationErrorMessage } from "@/features/sync/mutation-message";

const success = Promise.resolve<MutatorResultDetails>({ type: "success" });
const rejection = Rejection.cases.CannotEditRole.make({ roleId: "role" });

const refusal = Promise.resolve<MutatorResultDetails>({
  type: "error",
  error: { type: "app", message: "", details: rejection },
});

const refusedOn = (phase: "client" | "server") =>
  new MutationError({ reason: MutationFailure.cases.Refused.make({ phase, rejection }) });

it.effect("a client refusal fails without waiting for a server response", () =>
  Effect.gen(function* () {
    const mutation = submitMutation(() => ({ client: refusal, server: new Promise(() => {}) }));
    const failure = yield* Effect.flip(mutation);

    deepStrictEqual(failure, refusedOn("client"));
  }),
);

it.effect("a successful client result does not hide a server refusal", () =>
  Effect.gen(function* () {
    const mutation = submitMutation(() => ({ client: success, server: refusal }));
    const failure = yield* Effect.flip(mutation);

    deepStrictEqual(failure, refusedOn("server"));
  }),
);

for (const phase of ["client", "server"] as const) {
  it.effect(`${phase} rejection preserves the transport cause`, () =>
    Effect.gen(function* () {
      const cause = new Error("disconnected");
      const mutation = submitMutation(() => ({
        client: success,
        server: success,
        [phase]: Promise.reject(cause),
      }));
      const failure = yield* Effect.flip(mutation);

      deepStrictEqual(
        failure,
        new MutationError({
          reason: MutationFailure.cases.ConfirmationFailed.make({ phase, cause }),
        }),
      );
      assert.strictEqual(
        mutationErrorMessage(failure),
        phase === "client"
          ? "This device could not confirm your changes. Check whether your changes were saved."
          : "The server could not confirm your changes. Check whether your changes were saved.",
      );
    }),
  );
}

it.effect("a mutator error that isn't a Rejection counts as a failure, not as a refusal", () =>
  Effect.gen(function* () {
    const cause = { type: "app", message: "private link", details: undefined } as const;
    const failure = yield* Effect.flip(
      submitMutation(() => ({
        client: success,
        server: Promise.resolve({ type: "error", error: cause }),
      })),
    );

    deepStrictEqual(
      failure,
      new MutationError({
        reason: MutationFailure.cases.MutatorFailed.make({ phase: "server", cause }),
      }),
    );
    assert.notInclude(mutationErrorMessage(failure), cause.message);
  }),
);

it.effect("internal Zero errors keep diagnostics out of the display message", () =>
  Effect.gen(function* () {
    const error = { type: "zero", message: "private link" } as const;
    const failure = yield* Effect.flip(
      submitMutation(() => ({
        client: success,
        server: Promise.resolve({ type: "error", error }),
      })),
    );
    deepStrictEqual(
      failure,
      new MutationError({
        reason: MutationFailure.cases.SyncFailed.make({ phase: "server", cause: error }),
      }),
    );
    assert.notInclude(mutationErrorMessage(failure), error.message);
  }),
);
