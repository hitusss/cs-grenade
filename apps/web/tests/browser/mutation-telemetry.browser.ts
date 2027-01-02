import type { MutatorResultDetails } from "@rocicorp/zero";

import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { Rejection } from "@cs-grenade/sync";

import { removeMember } from "@/features/members/member-actions";
import { runMutation } from "@/features/sync/mutation";
import { reportedEvents, startReporting } from "./reported-events";

const reportedAfter = Effect.fnUntraced(function* (server: Promise<MutatorResultDetails>) {
  startReporting();
  const client = Promise.resolve<MutatorResultDetails>({ type: "success" });
  yield* Effect.flip(runMutation(removeMember("other"), () => ({ client, server })));

  return reportedEvents();
});

it.effect("a save the Server refuses is reported as a refusal, without what it was about", () =>
  Effect.gen(function* () {
    const details = Rejection.cases.CannotRemoveMembers.make({ userId: "private-canary" });
    const events = yield* reportedAfter(
      Promise.resolve({ type: "error", error: { type: "app", message: "", details } }),
    );

    assert.deepEqual(events, [{ type: "mutation", reason: "Refused", phase: "server" }]);
  }),
);

it.effect("a save whose mutator breaks on the Server is reported as a failure", () =>
  Effect.gen(function* () {
    const events = yield* reportedAfter(
      Promise.resolve({
        type: "error",
        error: { type: "app", message: "private-canary", details: undefined },
      }),
    );

    assert.deepEqual(events, [{ type: "mutation", reason: "MutatorFailed", phase: "server" }]);
  }),
);
