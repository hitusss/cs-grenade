import type { MutatorResultDetails } from "@rocicorp/zero";

import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { submitMutation } from "@/features/sync/mutation";

const success = Promise.resolve<MutatorResultDetails>({ type: "success" });
const refusal = Promise.resolve<MutatorResultDetails>({
  type: "error",
  error: { type: "app", message: "Not allowed", details: undefined },
});

it.effect("a synchronous submission exception becomes a typed failure", () =>
  Effect.gen(function* () {
    const cause = new Error("offline");
    const failure = yield* Effect.flip(
      submitMutation(() => {
        throw cause;
      }),
    );
    expect(failure).toMatchObject({ _tag: "MutationSubmissionError", cause });
  }),
);

it.effect("a client refusal fails without waiting for a server response", () =>
  Effect.gen(function* () {
    const mutation = submitMutation(() => ({ client: refusal, server: new Promise(() => {}) }));
    expect(yield* Effect.flip(mutation)).toMatchObject({
      _tag: "MutationClientError",
      message: "Not allowed",
    });
  }),
);

it.effect("a successful client result does not hide a server refusal", () =>
  Effect.gen(function* () {
    const mutation = submitMutation(() => ({ client: success, server: refusal }));
    expect(yield* Effect.flip(mutation)).toMatchObject({
      _tag: "MutationServerError",
      message: "Not allowed",
    });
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
      expect(yield* Effect.flip(mutation)).toMatchObject({
        _tag: "MutationTransportError",
        phase,
        cause,
      });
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
    expect(failure.cause).toBe(error);
    expect(failure.message).not.toContain(error.message);
  }),
);

it.effect("confirmation requires both successful results", () =>
  submitMutation(() => ({ client: success, server: success })),
);
