import type { MutatorResultDetails } from "@rocicorp/zero";

import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Effect, Option } from "effect";

import { Rejection } from "@cs-grenade/sync";

import {
  submitMutation,
  MutationSubmissionError,
  MutationClientError,
  MutationServerError,
  MutationSyncError,
  MutationTransportError,
} from "@/features/sync/mutation";
import { mutationErrorMessage } from "@/features/sync/mutation-message";

const success = Promise.resolve<MutatorResultDetails>({ type: "success" });
const reason = Rejection.cases.CannotEditRole.make({ roleId: "role" });

const rejection = { type: "app", message: "", details: reason } as const;

const refusal = Promise.resolve<MutatorResultDetails>({
  type: "error",
  error: rejection,
});

it.effect("a synchronous submission exception becomes a typed failure", () =>
  Effect.gen(function* () {
    const cause = new Error("offline");
    const failure = yield* Effect.flip(
      submitMutation(() => {
        throw cause;
      }),
    );
    deepStrictEqual(failure, new MutationSubmissionError({ cause }));
  }),
);

it.effect("a client refusal fails without waiting for a server response", () =>
  Effect.gen(function* () {
    const mutation = submitMutation(() => ({ client: refusal, server: new Promise(() => {}) }));
    const failure = yield* Effect.flip(mutation);

    deepStrictEqual(
      failure,
      new MutationClientError({ reason: Option.some(reason), cause: rejection }),
    );
  }),
);

it.effect("a successful client result does not hide a server refusal", () =>
  Effect.gen(function* () {
    const mutation = submitMutation(() => ({ client: success, server: refusal }));
    const failure = yield* Effect.flip(mutation);

    deepStrictEqual(
      failure,
      new MutationServerError({ reason: Option.some(reason), cause: rejection }),
    );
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

      deepStrictEqual(failure, new MutationTransportError({ phase, cause }));
      assert.strictEqual(
        mutationErrorMessage(failure),
        phase === "client"
          ? "Local sync stopped before confirming your changes. Check whether your changes were saved."
          : "Server sync stopped before confirming your changes. Check whether your changes were saved.",
      );
    }),
  );
}

it.effect("internal Zero errors keep diagnostics out of the display message", () =>
  Effect.gen(function* () {
    const error = { type: "zero", message: "private link" } as const;
    const failure = yield* Effect.flip(
      submitMutation(() => ({
        client: success,
        server: Promise.resolve({ type: "error", error }),
      })),
    );
    deepStrictEqual(failure, new MutationSyncError({ phase: "server", cause: error }));
    assert.notInclude(mutationErrorMessage(failure), error.message);
  }),
);

it.effect("an app error without a Rejection is a refusal with no reason", () =>
  Effect.gen(function* () {
    const error = { type: "app", message: "Describe the movement.", details: undefined } as const;
    const failure = yield* Effect.flip(
      submitMutation(() => ({
        client: Promise.resolve({ type: "error", error }),
        server: new Promise(() => {}),
      })),
    );

    deepStrictEqual(failure, new MutationClientError({ reason: Option.none(), cause: error }));
  }),
);

it("a refusal is shown with its Rejection's wording", () => {
  const failure = new MutationServerError({ reason: Option.some(reason), cause: rejection });

  assert.strictEqual(
    mutationErrorMessage(failure),
    "You can't edit Roles. Ask the Owner to review your Permissions.",
  );
});

it.effect("confirmation requires both successful results", () =>
  Effect.gen(function* () {
    const result = yield* submitMutation(() => ({ client: success, server: success }));

    assert.isUndefined(result);
  }),
);
